import type { Env } from "../bindings";
import { first, nowIso, run } from "../db";

/**
 * X (Twitter) for social listening: recent posts matching a keyword, from the X API v2 recent search (last 7 days).
 *
 * X bills per post read (and possibly per author read), so three things keep the spend predictable:
 *  - each keyword's results are kept for 15 minutes, so a watch polled every few minutes costs one search per
 *    quarter hour, not one per look;
 *  - reposts are left out, which are mostly copies of posts already counted;
 *  - a daily read limit (posts plus authors), set by the admin; once reached, searches serve the last results
 *    until midnight UTC, when X's own day (and its free re-reads of the same post) resets.
 * Set a spending limit in X's Developer Console as well: this limit is the Lens's own count, not X's bill.
 *
 * The bearer token is set by the platform admin in Settings, kept in the database (never in the code), and only
 * ever used here on the server.
 */

export interface XPost {
  id: string;
  text: string;
  createdAt: string;
  lang: string | null;
  author: { name: string; username: string; verified: boolean; avatar: string | null };
  metrics: { reposts: number; replies: number; likes: number; quotes: number; views: number | null };
  media: { type: string; preview: string | null }[];
  url: string;
}

const CACHE_MINUTES = 15;
// Set as high as the Settings form allows, at Simon's request (2026-12-07): nothing missed. X's own spending limit
// in its Developer Console is the real cap on the bill.
const DEFAULT_DAILY_LIMIT = 200_000;
const PER_SEARCH = 100; // X's maximum per recent-search request
const ready = new WeakSet<D1Database>();
async function ensure(db: D1Database) {
  if (ready.has(db)) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS map_provider_keys (provider TEXT PRIMARY KEY, api_key TEXT, updated_at TEXT)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS x_search_cache (query TEXT PRIMARY KEY, body TEXT NOT NULL, fetched_at TEXT NOT NULL)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS x_usage (day TEXT PRIMARY KEY, reads INTEGER NOT NULL DEFAULT 0, searches INTEGER NOT NULL DEFAULT 0)`).run();
  ready.add(db);
}
const today = () => new Date().toISOString().slice(0, 10);

export interface XSettings {
  token: string | null;
  updatedAt: string | null;
  dailyLimit: number;
  usedToday: number;
  searchesToday: number;
  collection: XCollection;
}

/** How collection from the followed X accounts is going: shown under Settings, so a stall is seen at once. */
export interface XCollection {
  day: string;
  /** Posts collected today from the followed accounts and searches. */
  postsToday: number;
  readsOkToday: number;
  lastOkAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
}
const emptyCollection = (): XCollection => ({ day: today(), postsToday: 0, readsOkToday: 0, lastOkAt: null, lastError: null, lastErrorAt: null });

async function readCollection(db: D1Database): Promise<XCollection> {
  const row = await first<{ api_key: string | null }>(db, `SELECT api_key FROM map_provider_keys WHERE provider = 'x-status'`);
  try {
    const c = row?.api_key ? (JSON.parse(row.api_key) as XCollection) : emptyCollection();
    return c.day === today() ? c : { ...emptyCollection(), lastOkAt: c.lastOkAt, lastError: c.lastError, lastErrorAt: c.lastErrorAt };
  } catch {
    return emptyCollection();
  }
}

/** Notes one read of a followed X source: its posts, or why it failed. */
export async function recordXCollection(env: Env, r: { posts?: number; error?: string }): Promise<void> {
  try {
    await ensure(env.DB);
    const c = await readCollection(env.DB);
    const now = nowIso();
    if (r.error) Object.assign(c, { lastError: r.error.slice(0, 300), lastErrorAt: now });
    else Object.assign(c, { postsToday: c.postsToday + (r.posts ?? 0), readsOkToday: c.readsOkToday + 1, lastOkAt: now });
    await run(
      env.DB,
      `INSERT INTO map_provider_keys (provider, api_key, updated_at) VALUES ('x-status', ?, ?) ON CONFLICT(provider) DO UPDATE SET api_key = excluded.api_key, updated_at = excluded.updated_at`,
      [JSON.stringify(c), now]
    );
  } catch {
    // a note only
  }
}

export async function getXSettings(env: Env): Promise<XSettings> {
  await ensure(env.DB);
  const tok = await first<{ api_key: string | null; updated_at: string | null }>(env.DB, `SELECT api_key, updated_at FROM map_provider_keys WHERE provider = 'x'`);
  const lim = await first<{ api_key: string | null }>(env.DB, `SELECT api_key FROM map_provider_keys WHERE provider = 'x-limit'`);
  const use = await first<{ reads: number; searches: number }>(env.DB, `SELECT reads, searches FROM x_usage WHERE day = ?`, [today()]);
  const dailyLimit = Number(lim?.api_key) > 0 ? Number(lim?.api_key) : DEFAULT_DAILY_LIMIT;
  return { token: tok?.api_key ?? null, updatedAt: tok?.updated_at ?? null, dailyLimit, usedToday: use?.reads ?? 0, searchesToday: use?.searches ?? 0, collection: await readCollection(env.DB) };
}

/** Checks the token with X's usage endpoint, which reads no posts; returns X's reason when it is refused. */
export async function checkXToken(token: string): Promise<string | null> {
  const res = await fetch("https://api.x.com/2/usage/tweets", { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
  if (res.ok) return null;
  if (res.status === 401) return "X did not accept the bearer token (401). Copy the Bearer Token from your app's Keys and tokens page.";
  if (res.status === 403) return null; // valid token, but this endpoint is not on the app's plan: searching can still work.
  const body = (await res.json().catch(() => null)) as { title?: string; detail?: string } | null;
  return body?.detail || body?.title || `X returned HTTP ${res.status}.`;
}

export async function setXToken(env: Env, token: string | null): Promise<void> {
  await ensure(env.DB);
  await run(
    env.DB,
    `INSERT INTO map_provider_keys (provider, api_key, updated_at) VALUES ('x', ?, ?) ON CONFLICT(provider) DO UPDATE SET api_key = excluded.api_key, updated_at = excluded.updated_at`,
    [token, nowIso()]
  );
  await run(env.DB, `DELETE FROM x_search_cache`);
}

export async function setXDailyLimit(env: Env, limit: number): Promise<void> {
  await ensure(env.DB);
  await run(
    env.DB,
    `INSERT INTO map_provider_keys (provider, api_key, updated_at) VALUES ('x-limit', ?, ?) ON CONFLICT(provider) DO UPDATE SET api_key = excluded.api_key, updated_at = excluded.updated_at`,
    [String(Math.round(limit)), nowIso()]
  );
}

/** X refused a search or could not be read; `status` is X's HTTP code. */
export class XSearchError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Pages of a hundred read at most in one go when many posts have come in since the last read. */
const MAX_PAGES = 5;

/**
 * The collector's reading of its followed accounts: only posts newer than `sinceId` are asked for and nothing is
 * cached, so each post is read and paid for once. X gives the newest hundred first, so when more than that have come
 * in (a major event, or collection resuming after a stop) the older ones are fetched too. `complete` is false when a
 * later page failed or the daily limit cut it short: the caller then keeps its place and asks again.
 */
export async function searchXNew(env: Env, query: string, sinceId: string | null): Promise<{ posts: XPost[]; complete: boolean } | null> {
  const s = await getXSettings(env);
  if (!s.token) return null;
  if (s.usedToday + PER_SEARCH * 2 > s.dailyLimit) throw limitReached(s.dailyLimit);
  const first = await requestPage(env, s.token, query, sinceId, null);
  const posts = first.posts;
  let next = first.next;
  let used = s.usedToday + first.reads;
  // The first reading of a new source takes the newest hundred only, not a week's backlog.
  if (!sinceId) return { posts, complete: true };
  for (let page = 1; next && page < MAX_PAGES; page++) {
    if (used + PER_SEARCH * 2 > s.dailyLimit) return { posts, complete: false };
    try {
      const r = await requestPage(env, s.token, query, sinceId, next);
      posts.push(...r.posts);
      used += r.reads;
      next = r.next;
    } catch {
      return { posts, complete: false };
    }
  }
  return { posts, complete: true };
}

const limitReached = (limit: number) => new Error(`Today's X read limit (${limit} reads) is reached; it resets at 03:00 Nairobi time. An admin can raise it in Settings.`);

/** Recent posts (last 7 days, newest first, no reposts) for a keyword, kept 15 minutes; null when no token is set. */
export async function searchX(env: Env, query: string): Promise<XPost[] | null> {
  const s = await getXSettings(env);
  if (!s.token) return null;
  const q = query.trim().toLowerCase();
  const hit = await first<{ body: string; fetched_at: string }>(env.DB, `SELECT body, fetched_at FROM x_search_cache WHERE query = ?`, [q]);
  if (hit && Date.now() - Date.parse(hit.fetched_at) < CACHE_MINUTES * 60_000) return JSON.parse(hit.body) as XPost[];
  // A search can read up to PER_SEARCH posts and as many authors.
  if (s.usedToday + PER_SEARCH * 2 > s.dailyLimit) {
    if (hit) return JSON.parse(hit.body) as XPost[];
    throw limitReached(s.dailyLimit);
  }
  let posts: XPost[];
  try {
    posts = (await requestPage(env, s.token, query, null, null)).posts;
  } catch (err) {
    if (hit && err instanceof XSearchError && err.status === 429) return JSON.parse(hit.body) as XPost[];
    throw err;
  }
  await run(
    env.DB,
    `INSERT INTO x_search_cache (query, body, fetched_at) VALUES (?, ?, ?) ON CONFLICT(query) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at`,
    [q, JSON.stringify(posts), nowIso()]
  );
  return posts;
}

/** One page of X's recent search, its reads counted against the day. */
async function requestPage(env: Env, token: string, query: string, sinceId: string | null, nextToken: string | null): Promise<{ posts: XPost[]; next: string | null; reads: number }> {
  // X's query language takes AND (a space), OR, quotes, -negation and brackets, so the analyst's query passes
  // through as typed; only reposts are filtered out. X allows 512 characters.
  const xq = `(${query.trim()}) -is:retweet`.slice(0, 512);
  const params = new URLSearchParams({
    query: xq,
    max_results: String(PER_SEARCH),
    "tweet.fields": "created_at,lang,public_metrics,attachments",
    expansions: "author_id,attachments.media_keys",
    "user.fields": "name,username,verified,profile_image_url",
    "media.fields": "type,preview_image_url,url",
  });
  if (sinceId) params.set("since_id", sinceId);
  if (nextToken) params.set("next_token", nextToken);
  const res = await fetch(`https://api.x.com/2/tweets/search/recent?${params}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { title?: string; detail?: string; errors?: { message?: string }[] } | null;
    const why = body?.detail || body?.errors?.[0]?.message || body?.title || `HTTP ${res.status}`;
    const said = res.status === 402 || /credit/i.test(why) ? `X says the account is out of credits: ${why}` : res.status === 429 ? "X is limiting requests right now; try again in a few minutes." : `X search failed: ${why}`;
    throw new XSearchError(said, res.status);
  }
  const data = (await res.json()) as {
    data?: { id: string; text: string; created_at?: string; lang?: string; author_id?: string; public_metrics?: { retweet_count?: number; reply_count?: number; like_count?: number; quote_count?: number; impression_count?: number }; attachments?: { media_keys?: string[] } }[];
    meta?: { next_token?: string };
    includes?: { users?: { id: string; name: string; username: string; verified?: boolean; profile_image_url?: string }[]; media?: { media_key: string; type: string; preview_image_url?: string; url?: string }[] };
  };
  const users = new Map((data.includes?.users ?? []).map((u) => [u.id, u]));
  const media = new Map((data.includes?.media ?? []).map((m) => [m.media_key, m]));
  const posts: XPost[] = (data.data ?? []).map((t) => {
    const u = t.author_id ? users.get(t.author_id) : undefined;
    const username = u?.username ?? "i";
    return {
      id: t.id,
      text: t.text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"),
      createdAt: t.created_at ?? "",
      lang: t.lang ?? null,
      author: { name: u?.name ?? "Unknown", username, verified: !!u?.verified, avatar: u?.profile_image_url ?? null },
      metrics: {
        reposts: t.public_metrics?.retweet_count ?? 0,
        replies: t.public_metrics?.reply_count ?? 0,
        likes: t.public_metrics?.like_count ?? 0,
        quotes: t.public_metrics?.quote_count ?? 0,
        views: t.public_metrics?.impression_count ?? null,
      },
      media: (t.attachments?.media_keys ?? []).map((k) => media.get(k)).filter(Boolean).map((m) => ({ type: m!.type, preview: m!.preview_image_url ?? m!.url ?? null })),
      url: `https://x.com/${username}/status/${t.id}`,
    };
  });
  const reads = posts.length + users.size;
  await run(
    env.DB,
    `INSERT INTO x_usage (day, reads, searches) VALUES (?, ?, 1) ON CONFLICT(day) DO UPDATE SET reads = reads + excluded.reads, searches = searches + 1`,
    [today(), reads]
  );
  return { posts, next: data.meta?.next_token ?? null, reads };
}

/** The newest of the posts' ids (X ids are numbers too long for a JS number, so compared as text). */
export function newestPostId(posts: { id: string }[], current: string | null = null): string | null {
  let best = current;
  for (const p of posts) if (!best || p.id.length > best.length || (p.id.length === best.length && p.id > best)) best = p.id;
  return best;
}
