import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin, requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import {
  deliverDigest, digestCountries, digestLayout, CONTINENT, digestDayFor, eatDay, digestHtml, getDigest, isFollowing, listDigests, setDigestCountry, setFollowing, writeDigest,
  type DigestContent,
} from "../lib/dailyDigest";
import { isReviewCountry } from "../lib/reviewCollector";
import { AFRICA_GEO_COUNTRIES } from "../lib/africaGeo";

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

digestsRouter.get("/:id", async (c) => {
  const row = await getDigest(c.env, c.req.param("id"));
  if (!row) return c.json({ error: "Digest not found" }, 404);
  const content = row.content ? (JSON.parse(row.content) as DigestContent) : null;
  return c.json({
    digest: { id: row.id, country_code: row.country_code, day: row.day, status: row.status, error: row.error, written_at: row.written_at },
    html: content ? digestHtml(content) : null,
    // For the interactive PDF, built in the browser: the content, and the map with its hover spots.
    pdf: content ? (() => { const l = digestLayout(content); return { content: { ...content, entries: l.ordered }, map: l.map, dashboard: l.dashboard, roads: l.roads, threat: l.threat, regional: l.regional, warnings: l.warnings }; })() : null,
    following: await isFollowing(c.env, c.get("userId"), row.country_code),
  });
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
  return c.json({ digest: { id: row.id, status: row.status, error: row.error } }, row.content ? 200 : 502);
});
