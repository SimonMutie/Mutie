import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin, requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import {
  deliverDigest, digestCountries, digestLayout, ensureDigestTables, CONTINENT, digestDayFor, eatDay, digestHtml, getDigest, isFollowing, listDigests, setDigestCountry, setFollowing, writeDigest,
  type DigestContent,
} from "../lib/dailyDigest";
import { isReviewCountry } from "../lib/reviewCollector";
import { AFRICA_GEO_COUNTRIES } from "../lib/africaGeo";
import { BASEMAP_STYLE, maptilerKey, servable, tileBytes } from "../lib/basemap";

/** Base-map tiles for the digest maps, for anyone (shared digests too): only the Lens's own style and region. */
export const basemapRouter = new Hono<{ Bindings: Env }>();
basemapRouter.get("/tile/:style/:z/:x/:yjpg", async (c) => {
  const [style, z, x] = [c.req.param("style"), Number(c.req.param("z")), Number(c.req.param("x"))];
  const y = Number(c.req.param("yjpg").replace(/\.jpg$/, ""));
  if (style !== BASEMAP_STYLE || !servable(style, z, x, y)) return c.text("Not found", 404);
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const hit = await cache?.match(c.req.raw).catch(() => undefined);
  if (hit) return hit;
  const referer = c.req.header("Referer");
  let origin: string | null = c.req.header("Origin") ?? null;
  try {
    origin ??= referer ? new URL(referer).origin : null;
  } catch {
    /* no origin */
  }
  const bytes = await tileBytes(c.env, style, z, x, y, origin);
  if (!bytes) return c.text("Tile unavailable", 502);
  const res = new Response(bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=2592000, immutable", "Access-Control-Allow-Origin": "*" } });
  await cache?.put(c.req.raw, res.clone()).catch(() => undefined);
  return res;
});

/** Daily country digests: read, follow, and (admins) choose the countries and write one now. */
export const digestsRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
digestsRouter.use("*", requireAuth);

digestsRouter.get("/", async (c) => {
  const [digests, countries] = await Promise.all([listDigests(c.env), digestCountries(c.env)]);
  const following = Object.fromEntries(await Promise.all(countries.map(async (k) => [k, await isFollowing(c.env, c.get("userId"), k)] as const)));
  const available = [
    { code: CONTINENT, name: "Africa (continental digest)" },
    ...Object.entries(AFRICA_GEO_COUNTRIES).map(([code, i]) => ({ code, name: i.name })).sort((a, b) => a.name.localeCompare(b.name)),
  ];
  return c.json({ digests, countries, following, available });
});

/**
 * The digest's page and the data its interactive PDF is built from. Its maps sit on MapTiler base maps when the
 * platform has a MapTiler key: the tiles come from this Worker (/api/basemap/tile, lib/basemap.ts).
 */
async function digestPayload(env: Env, content: DigestContent | null, apiOrigin: string) {
  if (!content) return { html: null, pdf: null };
  const tileBase = (await maptilerKey(env).catch(() => null)) ? `${apiOrigin}/api/basemap/tile` : undefined;
  const l = digestLayout(content, tileBase);
  return {
    html: digestHtml(content, tileBase),
    pdf: { content: { ...content, entries: l.ordered }, map: l.map, dashboard: l.dashboard, roads: l.roads, threat: l.threat, regional: l.regional, warnings: l.warnings },
  };
}
const activeShare = (env: Env, digestId: string) =>
  env.DB.prepare("SELECT token FROM digest_shares WHERE digest_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1").bind(digestId).first<{ token: string }>();

digestsRouter.get("/:id", async (c) => {
  const row = await getDigest(c.env, c.req.param("id"));
  if (!row) return c.json({ error: "Digest not found" }, 404);
  const content = row.content ? (JSON.parse(row.content) as DigestContent) : null;
  const share = await activeShare(c.env, row.id);
  return c.json({
    share: share ? `/shared-digest/${share.token}` : null,
    digest: { id: row.id, country_code: row.country_code, day: row.day, status: row.status, error: row.error, written_at: row.written_at },
    ...(await digestPayload(c.env, content, new URL(c.req.url).origin)),
    following: await isFollowing(c.env, c.get("userId"), row.country_code),
  });
});

/** Publish a link to the digest (the same link while it stays active), or revoke it. */
digestsRouter.post("/:id/share", async (c) => {
  const row = await getDigest(c.env, c.req.param("id"));
  if (!row || row.status === "failed" || !row.content) return c.json({ error: "This digest is not ready to share" }, 400);
  const existing = await activeShare(c.env, row.id);
  if (existing) return c.json({ path: `/shared-digest/${existing.token}` });
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await c.env.DB.prepare("INSERT INTO digest_shares (token, digest_id, created_by, created_at) VALUES (?,?,?,?)").bind(token, row.id, c.get("userId"), new Date().toISOString()).run();
  return c.json({ path: `/shared-digest/${token}` });
});
digestsRouter.delete("/:id/share", async (c) => {
  await c.env.DB.prepare("UPDATE digest_shares SET revoked_at = ? WHERE digest_id = ? AND revoked_at IS NULL").bind(new Date().toISOString(), c.req.param("id")).run();
  return c.json({ ok: true });
});

/** A published digest, for anyone with its link: the page and its PDF data, nothing else. */
export const publicDigestsRouter = new Hono<{ Bindings: Env }>();
publicDigestsRouter.get("/:token", async (c) => {
  await ensureDigestTables(c.env);
  const share = await c.env.DB.prepare("SELECT digest_id FROM digest_shares WHERE token = ? AND revoked_at IS NULL").bind(c.req.param("token")).first<{ digest_id: string }>();
  const row = share ? await getDigest(c.env, share.digest_id) : null;
  if (!row?.content) return c.json({ error: "This link is not active." }, 404);
  const content = JSON.parse(row.content) as DigestContent;
  return c.json({ title: `${content.country === CONTINENT ? "Africa" : content.countryName} Daily Intelligence Brief`, day: row.day, ...(await digestPayload(c.env, content, new URL(c.req.url).origin)) });
});

const followSchema = z.object({ country: z.string().min(2).max(3), following: z.boolean() });
digestsRouter.post("/follow", async (c) => {
  const p = followSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "country and following are required" }, 400);
  await setFollowing(c.env, c.get("userId"), p.data.country.toUpperCase(), p.data.following);
  return c.json({ ok: true });
});

const countrySchema = z.object({ country: z.string().min(2).max(3), on: z.boolean() });
digestsRouter.post("/countries", requireAdmin, async (c) => {
  const p = countrySchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success || !(isReviewCountry(p.data.country.toUpperCase()) || p.data.country.toUpperCase() === CONTINENT)) return c.json({ error: "A country code is required" }, 400);
  await setDigestCountry(c.env, p.data.country.toUpperCase(), p.data.on);
  return c.json({ countries: await digestCountries(c.env) });
});

const runSchema = z.object({ country: z.string().min(2).max(3), day: z.union([z.literal("today"), z.literal("yesterday"), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).optional() });
/** An admin writes a digest now, for any country: yesterday's (the default) or today's so far. It goes to their own
 *  bell at once; followers still get the country's digest at 06:00 (a day written while it was under way is written
 *  again once it is over). */
digestsRouter.post("/run", requireAdmin, async (c) => {
  const p = runSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "country is required; day as today, yesterday or YYYY-MM-DD" }, 400);
  const code = p.data.country.toUpperCase();
  if (!isReviewCountry(code) && code !== CONTINENT) return c.json({ error: "Unknown country" }, 400);
  const day = p.data.day === "today" ? eatDay(Date.now()) : p.data.day && p.data.day !== "yesterday" ? p.data.day : digestDayFor(Date.now());
  const row = await writeDigest(c.env, code, day);
  if (row.content) await deliverDigest(c.env, row, c.get("userId"));
  // A failure says why, so the page can show it (14 Dec 2026: it showed only "Request failed: 502").
  if (!row.content) return c.json({ error: `The ${code === CONTINENT ? "Africa" : AFRICA_GEO_COUNTRIES[code]?.name ?? code} digest could not be written: ${row.error ?? "no reason was recorded"}. Try again in a few minutes.`, digest: { id: row.id, status: row.status, error: row.error } }, 502);
  return c.json({ digest: { id: row.id, status: row.status, error: row.error } }, 200);
});
