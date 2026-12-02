import type { Env } from "../bindings";
import { first, nowIso, run } from "../db";

/**
 * YouTube for social listening: recent videos matching a keyword, from the YouTube Data API v3.
 *
 * The key is set by the platform admin in Settings and kept in the database (never in the code), in the same
 * table as the MapTiler key. Unlike the MapTiler key it is only ever used here on the server, so it is never sent
 * to a browser.
 *
 * Quota: a project gets 10,000 units a day and each search costs 100, so about 100 searches a day. Each keyword's
 * results are kept for 30 minutes, so the same search from several people or a live-polled watch costs one search
 * per half hour, not one per look.
 */

export interface YouTubeVideo {
  id: string;
  title: string;
  channel: string;
  channelId: string;
  publishedAt: string;
  description: string;
  thumb: string | null;
  url: string;
}

const CACHE_MINUTES = 30;
const ready = new WeakSet<D1Database>();
async function ensure(db: D1Database) {
  if (ready.has(db)) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS map_provider_keys (provider TEXT PRIMARY KEY, api_key TEXT, updated_at TEXT)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS youtube_search_cache (query TEXT PRIMARY KEY, body TEXT NOT NULL, fetched_at TEXT NOT NULL)`).run();
  ready.add(db);
}

export async function getYouTubeKey(env: Env): Promise<{ key: string | null; updatedAt: string | null }> {
  await ensure(env.DB);
  const row = await first<{ api_key: string | null; updated_at: string | null }>(env.DB, `SELECT api_key, updated_at FROM map_provider_keys WHERE provider = 'youtube'`);
  return { key: row?.api_key ?? null, updatedAt: row?.updated_at ?? null };
}

/** Makes one cheap call (1 unit) to check that YouTube accepts the key; returns YouTube's reason when it doesn't. */
export async function checkYouTubeKey(key: string): Promise<string | null> {
  const res = await fetch(`https://www.googleapis.com/youtube/v3/videoCategories?part=snippet&regionCode=KE&key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(10000) });
  if (res.ok) return null;
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return body?.error?.message?.replace(/<[^>]+>/g, "") || `YouTube refused the key (HTTP ${res.status}).`;
}

export async function setYouTubeKey(env: Env, key: string | null): Promise<void> {
  await ensure(env.DB);
  await run(
    env.DB,
    `INSERT INTO map_provider_keys (provider, api_key, updated_at) VALUES ('youtube', ?, ?) ON CONFLICT(provider) DO UPDATE SET api_key = excluded.api_key, updated_at = excluded.updated_at`,
    [key, nowIso()]
  );
  await run(env.DB, `DELETE FROM youtube_search_cache`);
}

/** Recent videos (newest first, last 14 days) for a keyword; null when no key is set. */
export async function searchYouTube(env: Env, query: string): Promise<YouTubeVideo[] | null> {
  const { key } = await getYouTubeKey(env);
  if (!key) return null;
  const q = query.trim().toLowerCase();
  const hit = await first<{ body: string; fetched_at: string }>(env.DB, `SELECT body, fetched_at FROM youtube_search_cache WHERE query = ?`, [q]);
  if (hit && Date.now() - Date.parse(hit.fetched_at) < CACHE_MINUTES * 60_000) return JSON.parse(hit.body) as YouTubeVideo[];

  const after = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const params = new URLSearchParams({ part: "snippet", type: "video", order: "date", maxResults: "15", q: query, publishedAfter: after, safeSearch: "none", key });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string; errors?: { reason?: string }[] } } | null;
    const reason = body?.error?.errors?.[0]?.reason;
    // Out of searches for today: serve the last results if there are any, rather than nothing.
    if (reason === "quotaExceeded" && hit) return JSON.parse(hit.body) as YouTubeVideo[];
    throw new Error(reason === "quotaExceeded" ? "Today's YouTube searches are used up; they reset at midnight US Pacific time (about 10:00–11:00 in Nairobi)." : body?.error?.message?.replace(/<[^>]+>/g, "") || `YouTube search returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    items?: { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string; channelId?: string; publishedAt?: string; description?: string; thumbnails?: { medium?: { url?: string }; high?: { url?: string }; default?: { url?: string } } } }[];
  };
  const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  const videos: YouTubeVideo[] = (data.items ?? [])
    .filter((it) => it.id?.videoId)
    .map((it) => ({
      id: it.id!.videoId!,
      title: decode(it.snippet?.title ?? ""),
      channel: decode(it.snippet?.channelTitle ?? ""),
      channelId: it.snippet?.channelId ?? "",
      publishedAt: it.snippet?.publishedAt ?? "",
      description: decode(it.snippet?.description ?? ""),
      thumb: it.snippet?.thumbnails?.medium?.url ?? it.snippet?.thumbnails?.high?.url ?? it.snippet?.thumbnails?.default?.url ?? null,
      url: `https://www.youtube.com/watch?v=${it.id!.videoId}`,
    }));
  await run(
    env.DB,
    `INSERT INTO youtube_search_cache (query, body, fetched_at) VALUES (?, ?, ?) ON CONFLICT(query) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at`,
    [q, JSON.stringify(videos), nowIso()]
  );
  return videos;
}
