import { Hono } from "hono";
import { requireAdmin, requireAuth, type AuthedVariables } from "../middleware";
import { checkYouTubeKey, getYouTubeKey, searchYouTube, setYouTubeKey, type YouTubeVideo } from "../lib/youtube";
import { checkXToken, getXSettings, searchX, setXDailyLimit, setXToken, type XPost } from "../lib/xSearch";
import { xAccountHealth } from "../lib/xAccounts";
import { AFRICA_SOURCES } from "../data/africaSources";
import { GLOBAL_SOURCES } from "../data/globalSources";
import { listeningQueryProblem } from "../lib/xPolicy";
import type { Env } from "../bindings";
import { fetchGdeltPoints } from "./liveLayers";

/**
 * Keyword-driven "social listening": real-time monitoring of online coverage around a topic, with sentiment and
 * volume tracking, the part of commercial social-listening suites that fits a crisis-intelligence tool. Their
 * publishing and unified-inbox features were scoped out.
 *
 * Full social-platform firehoses are paid-enterprise-only or scraping-ToS
 * violations for a commercial product — checked directly before building
 * anything here, same discipline as every other source this session:
 *  - Twitter/X: paid API tiers, ToS bars scraping.
 *  - Reddit: its Data API Terms explicitly prohibit commercial use without
 *    a separately negotiated license (reported around $12k/month, plus a
 *    mandatory approval review as of mid-2026) — same category of blocker
 *    as UN Comtrade and Cloudflare Radar this session. Not built.
 *  - Instagram/TikTok/Facebook: no usable public read API at all without a
 *    business partnership. Not built.
 *
 * What's actually built here, both checked as genuinely open:
 *  - GDELT's DOC 2.0 API (already relied on elsewhere in this app for
 *    /activity-index and /news) scores real-time online news/blog
 *    coverage's average "tone" — a documented, published sentiment metric
 *    — for ANY keyword, not just this app's fixed conflict-related
 *    queries. That's the sentiment/volume trend below. Free, no key, same
 *    source already in production use. GDELT's `query` parameter natively
 *    supports boolean search — implicit AND between bare terms, uppercase
 *    OR, "quoted phrases", -negation, and (parenthetical grouping) — so a
 *    advanced boolean query is passed straight through with no
 *    translation layer; see buildBooleanQuery below for the one bit of
 *    normalization applied (stripping characters GDELT's query parser
 *    rejects outright).
 *  - Mastodon's public search API for actual live social posts mentioning
 *    the keyword — a fully open federated network with no commercial-use
 *    restriction found (unlike Reddit's explicit one). Needs a personal
 *    access token (free, instant, no approval wait — see
 *    MASTODON_ACCESS_TOKEN's comment in bindings.ts), since full-text
 *    status search needs an authenticated call even for public posts.
 *    Optional: this route works without it, just without the Mastodon
 *    section, same graceful-degradation pattern as every other optional
 *    key in this app. Mastodon's search does NOT support boolean operators
 *    — a raw AND/OR/NOT query is sent to it as literal text, which will
 *    usually just under-match; the frontend says this plainly rather than
 *    pretending Mastodon results respect the same query language as GDELT.
 *
 * BUG FIX (previously reported "nothing happens when I type a keyword"):
 * the original version of this route ran all four upstream calls through
 * Promise.allSettled and quietly turned every rejection into an empty
 * array, with no way for a caller to tell "no coverage exists for this
 * query" apart from "every upstream call actually failed". That is almost
 * certainly what the user was seeing: a request that succeeded with a
 * 200 and { toneTimeline: [], volumeTimeline: [], topArticles: [] }, an
 * empty-looking panel, and no error text anywhere. Fixed by:
 *  1. Treating a GDELT response that parses as JSON but has an
 *     error/status shape (GDELT returns these with HTTP 200) as a real
 *     failure instead of "zero data points".
 *  2. Surfacing a message from res.json() failing on a non-JSON body
 *     (e.g. an HTML error page) instead of letting that exception vanish
 *     into Promise.allSettled.
 *  3. Returning a `sourceErrors` object alongside the (still
 *     best-effort/partial) data, so the frontend can show *why* a section
 *     is empty instead of just rendering nothing.
 */
export const socialListeningRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();

socialListeningRouter.use("*", requireAuth);

// Bumped from 180s: each call here can fire up to 4 parallel GDELT requests
// (tone, volume, articles, geo), and pinned queries poll this route every
// 60s from the left rail — GDELT's free API rate-limits aggressively under
// load (see the 429 handling below), so a longer cache window per unique
// query cuts real upstream request volume by ~2.5x for anything polled
// repeatedly, without making a one-off search feel stale.
const CACHE_TTL_SECONDS = 300;

async function cachedJson<T>(request: Request, build: () => Promise<T>, ttlSeconds = CACHE_TTL_SECONDS): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  let body: T;
  try {
    body = await build();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: "Social listening feed unavailable", detail: message }, { status: 502 });
  }

  const response = Response.json(body, { headers: { "Cache-Control": `public, max-age=${ttlSeconds}` } });
  await cache.put(cacheKey, response.clone());
  return response;
}

interface TonePoint {
  date: string;
  avgTone: number;
}
interface VolumePoint {
  date: string;
  count: number;
}
interface ListArticle {
  title: string;
  url: string;
  domain: string;
  seenAt: string | null;
  language: string | null;
}
interface MastodonPost {
  id: string;
  url: string;
  author: string;
  content: string;
  createdAt: string;
}
/** One country where coverage of this query clusters (aggregated from
 *  article sourcecountry, one point per country — see fetchGdeltPoints in
 *  liveLayers.ts for why: GDELT's separate true-geocoding GEO 2.0 API turned
 *  out to be dead) — plots the query as a map layer rather than leaving
 *  results confined to a side panel. A flat shape (not GeoJSON) since the
 *  frontend consumes this straight into a GlobePoint, same as every other
 *  layer. */
interface GeoPoint {
  id: string;
  lat: number;
  lng: number;
  title: string;
  detail: string;
  count: number;
}
interface SourceErrors {
  tone?: string;
  volume?: string;
  articles?: string;
  mastodon?: string;
  youtube?: string;
  x?: string;
  geo?: string;
}

/** GDELT timeline dates come back as "YYYYMMDDHHMMSS" — normalized to ISO
 *  so the frontend never has to know GDELT's own format. */
function parseGdeltDate(raw: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(raw);
  if (!m) return raw;
  const [, y, mo, d, h, mi, s] = m;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}Z`;
}

/** Passes a boolean query straight through to GDELT, which
 *  understands the same shape natively (bare terms = AND, OR, "phrase",
 *  -negate, (grouping)) — the only normalization needed is trimming
 *  whitespace and collapsing curly/smart quotes a browser autocorrect
 *  might introduce, since GDELT only recognizes straight double quotes. */
function buildBooleanQuery(raw: string): string {
  return raw.trim().replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
}

/** GDELT returns HTTP 200 even for a malformed/unsupported query, with a
 *  JSON (or, sometimes, HTML) body describing the problem instead of a
 *  `timeline`/`articles` field — this pulls that message out when present. */
function extractGdeltErrorMessage(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const obj = data as Record<string, unknown>;
  if (typeof obj.error === "string") return obj.error;
  if (obj.status === "error" && typeof obj.message === "string") return obj.message;
  return null;
}

// GDELT's free API is noticeably slower than most (its timeline modes scan
// its full rolling archive on every call) and has occasional slow spells —
// 10s was too tight and was aborting essentially every request, which is
// what produced the "timeout" errors across all three sections at once
// (tone/volume/articles are three separate GDELT calls, so if GDELT itself
// is briefly slow, all three fail together, exactly as observed). Bumped to
// 20s, plus one retry specifically for a timeout (not for a real HTTP
// error, which retrying won't fix) since a single slow response shouldn't
// need the person to manually hit Search again.
const GDELT_TIMEOUT_MS = 20000;

async function fetchGdeltJsonOnce(query: string, params: Record<string, string>, label: string): Promise<unknown> {
  const search = new URLSearchParams({ query, format: "json", timespan: "7d", ...params });
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?${search.toString()}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(GDELT_TIMEOUT_MS), headers: { "User-Agent": "Mozilla/5.0 (compatible; TheLensBot/1.0)" } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${label}: GDELT returned HTTP ${res.status}`);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    // GDELT serves an HTML "no results"/error page (not JSON) for some
    // malformed queries — surface a snippet rather than a bare parse error.
    throw new Error(`${label}: GDELT returned a non-JSON response (${text.slice(0, 160).replace(/\s+/g, " ")})`);
  }
  const gdeltError = extractGdeltErrorMessage(data);
  if (gdeltError) throw new Error(`${label}: ${gdeltError}`);
  return data;
}

function isTimeoutError(err: unknown): boolean {
  return err instanceof Error && /abort|timeout/i.test(err.message + err.name);
}
function isRateLimitError(err: unknown): boolean {
  return err instanceof Error && /\b429\b/.test(err.message);
}

async function fetchGdeltJson(query: string, params: Record<string, string>, label: string): Promise<unknown> {
  try {
    return await fetchGdeltJsonOnce(query, params, label);
  } catch (err) {
    // GDELT's free API rate-limits aggressively under concurrent load
    // (already observed and documented for the cron ingestion loop in
    // index.ts) — a short backoff before retrying gives it a moment
    // instead of immediately hitting the same limit again.
    if (isRateLimitError(err)) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      try {
        return await fetchGdeltJsonOnce(query, params, label);
      } catch (retryErr) {
        if (isRateLimitError(retryErr)) throw new Error(`${label}: GDELT rate-limited this request (429) even after backing off — try again in a minute`);
        throw retryErr;
      }
    }
    if (!isTimeoutError(err)) throw err;
    try {
      return await fetchGdeltJsonOnce(query, params, label);
    } catch (retryErr) {
      if (isTimeoutError(retryErr)) throw new Error(`${label}: GDELT did not respond within ${GDELT_TIMEOUT_MS / 1000}s (tried twice) — it may be under load, try again shortly`);
      throw retryErr;
    }
  }
}

async function fetchGdeltTimeline(query: string, mode: "timelinetone" | "timelinevolraw"): Promise<Array<{ date: string; value: number }>> {
  const data = (await fetchGdeltJson(query, { mode }, mode === "timelinetone" ? "Tone" : "Volume")) as {
    timeline?: Array<{ data?: Array<{ date: string; value: number }> }>;
  };
  return data.timeline?.[0]?.data ?? [];
}

async function fetchGdeltArticles(query: string): Promise<ListArticle[]> {
  const data = (await fetchGdeltJson(query, { mode: "artlist", maxrecords: "12", sort: "hybridrel" }, "Articles")) as {
    articles?: Array<{ title?: string; url?: string; domain?: string; seendate?: string; language?: string }>;
  };
  return (data.articles ?? []).map((a) => ({
    title: a.title ?? "(untitled)",
    url: a.url ?? "",
    domain: a.domain ?? "",
    seenAt: a.seendate ? parseGdeltDate(a.seendate) : null,
    language: a.language ?? null,
  }));
}

/** Country-level coverage locations for the query, for plotting on the
 *  map — country-level, not city-level (see fetchGdeltPoints's own comment
 *  for why). Only covers the last 24h (vs. the 7d window for
 *  tone/volume/articles), which is noted in the frontend rather than
 *  silently mismatched. */
async function fetchListeningGeoPoints(query: string): Promise<GeoPoint[]> {
  // fetchGdeltPoints (liveLayers.ts) already applies its own timeout + retry
  // — no need to duplicate that here.
  const features = await fetchGdeltPoints(query);
  return features.map((f) => ({
    id: f.properties.id,
    lat: f.geometry.coordinates[1],
    lng: f.geometry.coordinates[0],
    title: f.properties.title,
    detail: f.properties.detail,
    count: Math.round(f.properties.intensity * 40) || 1,
  }));
}

async function fetchMastodonPosts(query: string, token: string): Promise<MastodonPost[]> {
  const url = `https://mastodon.social/api/v2/search?q=${encodeURIComponent(query)}&type=statuses&limit=15`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Mastodon search returned HTTP ${res.status}`);
  const data = (await res.json()) as {
    statuses?: Array<{ id: string; url: string; content: string; created_at: string; account?: { username?: string; display_name?: string } }>;
  };
  return (data.statuses ?? []).map((s) => ({
    id: s.id,
    url: s.url,
    author: s.account?.display_name || s.account?.username || "unknown",
    // Mastodon returns post bodies as HTML — stripped to plain text here
    // since this is a text summary panel, not a rich post renderer.
    content: s.content.replace(/<[^>]+>/g, "").slice(0, 400),
    createdAt: s.created_at,
  }));
}

/* ── YouTube key (platform admin) ─────────────────────────────────────────── */

/** Whether a YouTube key is set, shown masked; the key itself never leaves the server. */
socialListeningRouter.get("/youtube-key", requireAdmin, async (c) => {
  const { key, updatedAt } = await getYouTubeKey(c.env);
  return c.json({ set: !!key, masked: key ? `${key.slice(0, 4)}…${key.slice(-3)}` : null, updatedAt });
});
socialListeningRouter.put("/youtube-key", requireAdmin, async (c) => {
  const body = (await c.req.json().catch(() => null)) as { key?: unknown } | null;
  const key = typeof body?.key === "string" ? body.key.trim() : body?.key === null ? null : undefined;
  if (key === undefined) return c.json({ error: "Send { key } (or null to remove it)." }, 400);
  if (key && !/^[A-Za-z0-9_-]{30,60}$/.test(key)) return c.json({ error: "That does not look like a Google API key (it starts with AIza)." }, 400);
  if (key) {
    const problem = await checkYouTubeKey(key).catch((e) => (e instanceof Error ? e.message : "YouTube could not be reached."));
    if (problem) return c.json({ error: `YouTube refused the key: ${problem} Check that YouTube Data API v3 is enabled for the key's project and ticked in its API restrictions.` }, 400);
  }
  await setYouTubeKey(c.env, key);
  return c.json({ ok: true });
});

/* ── X bearer token and daily read limit (platform admin) ───────────────── */

socialListeningRouter.get("/x-settings", requireAdmin, async (c) => {
  const s = await getXSettings(c.env);
  const accounts = await xAccountHealth(c.env, [...AFRICA_SOURCES, ...GLOBAL_SOURCES]).catch(() => undefined);
  return c.json({ accounts, set: !!s.token, masked: s.token ? `${s.token.slice(0, 4)}…${s.token.slice(-3)}` : null, updatedAt: s.updatedAt, dailyLimit: s.dailyLimit, usedToday: s.usedToday, searchesToday: s.searchesToday, collection: s.collection });
});
socialListeningRouter.put("/x-settings", requireAdmin, async (c) => {
  const body = (await c.req.json().catch(() => null)) as { token?: unknown; dailyLimit?: unknown } | null;
  if (!body) return c.json({ error: "Send { token } and/or { dailyLimit }." }, 400);
  if (body.dailyLimit !== undefined) {
    const n = Number(body.dailyLimit);
    if (!Number.isFinite(n) || n < 50 || n > 200_000) return c.json({ error: "The daily read limit must be between 50 and 200,000." }, 400);
    await setXDailyLimit(c.env, n);
  }
  if (body.token !== undefined) {
    const token = typeof body.token === "string" ? body.token.trim() : null;
    if (token && !/^[A-Za-z0-9%_\-=+/.]{40,300}$/.test(token)) return c.json({ error: "That does not look like an X bearer token (a long string, usually starting with AAAA)." }, 400);
    if (token) {
      const problem = await checkXToken(token).catch((e) => (e instanceof Error ? e.message : "X could not be reached."));
      if (problem) return c.json({ error: problem }, 400);
    }
    await setXToken(c.env, token);
  }
  return c.json({ ok: true });
});

socialListeningRouter.get("/", async (c) => {
  const raw = (c.req.query("q") ?? "").trim();
  if (!raw) return Response.json({ error: "Missing ?q= keyword" }, { status: 400 });
  if (raw.length > 300) return Response.json({ error: "Query too long (300 character limit)" }, { status: 400 });
  const q = buildBooleanQuery(raw);

  return cachedJson(c.req.raw, async () => {
    const [toneRes, volRes, artRes, mastoRes, geoRes, ytRes, xRes] = await Promise.allSettled([
      fetchGdeltTimeline(q, "timelinetone"),
      fetchGdeltTimeline(q, "timelinevolraw"),
      fetchGdeltArticles(q),
      c.env.MASTODON_ACCESS_TOKEN ? fetchMastodonPosts(q, c.env.MASTODON_ACCESS_TOKEN) : Promise.resolve(null as MastodonPost[] | null),
      fetchListeningGeoPoints(q),
      // YouTube takes the words as typed: its search has no boolean operators beyond quotes, | and -.
      searchYouTube(c.env, raw),
      // X's query language matches what analysts type here (quotes, OR, -, brackets), so the raw query is used.
      // X is read for topics and places only, never for an account, a person or protests (lib/xPolicy.ts), and
      // not at all for a client that may not receive X data.
      c.get("noXData") ? Promise.resolve(null as XPost[] | null) : listeningQueryProblem(raw) ? Promise.reject(new Error(listeningQueryProblem(raw)!)) : searchX(c.env, raw),
    ]);

    const sourceErrors: SourceErrors = {};
    const reasonMessage = (r: PromiseRejectedResult) => (r.reason instanceof Error ? r.reason.message : String(r.reason));

    const toneTimeline: TonePoint[] =
      toneRes.status === "fulfilled" ? toneRes.value.map((p) => ({ date: parseGdeltDate(p.date), avgTone: p.value })) : ((sourceErrors.tone = reasonMessage(toneRes)), []);
    const volumeTimeline: VolumePoint[] =
      volRes.status === "fulfilled" ? volRes.value.map((p) => ({ date: parseGdeltDate(p.date), count: p.value })) : ((sourceErrors.volume = reasonMessage(volRes)), []);
    const topArticles: ListArticle[] = artRes.status === "fulfilled" ? artRes.value : ((sourceErrors.articles = reasonMessage(artRes)), []);
    const mastodonPosts =
      mastoRes.status === "fulfilled" && mastoRes.value
        ? mastoRes.value
        : mastoRes.status === "rejected"
          ? ((sourceErrors.mastodon = reasonMessage(mastoRes)), [])
          : [];
    const geoPoints: GeoPoint[] = geoRes.status === "fulfilled" ? geoRes.value : ((sourceErrors.geo = reasonMessage(geoRes)), []);

    const youtubeVideos: YouTubeVideo[] = ytRes.status === "fulfilled" ? ytRes.value ?? [] : ((sourceErrors.youtube = reasonMessage(ytRes)), []);
    const youtubeAvailable = ytRes.status === "rejected" || ytRes.value !== null;
    const xPosts: XPost[] = xRes.status === "fulfilled" ? xRes.value ?? [] : ((sourceErrors.x = reasonMessage(xRes)), []);
    const xAvailable = xRes.status === "rejected" || xRes.value !== null;
    const latestTone = toneTimeline.length > 0 ? toneTimeline[toneTimeline.length - 1].avgTone : null;

    return {
      query: raw,
      effectiveQuery: q,
      latestTone,
      toneTimeline,
      volumeTimeline,
      topArticles,
      mastodonPosts,
      mastodonAvailable: Boolean(c.env.MASTODON_ACCESS_TOKEN),
      youtubeVideos,
      youtubeAvailable,
      xPosts,
      xAvailable,
      geoPoints,
      sourceErrors: Object.keys(sourceErrors).length > 0 ? sourceErrors : null,
      fetchedAt: new Date().toISOString(),
    };
  });
});
