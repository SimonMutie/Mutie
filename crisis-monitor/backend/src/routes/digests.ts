import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin, requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import {
  deliverDigest, digestCountries, digestDayFor, digestHtml, getDigest, isFollowing, listDigests, setDigestCountry, setFollowing, writeDigest,
  type DigestContent,
} from "../lib/dailyDigest";
import { isReviewCountry } from "../lib/reviewCollector";

/** Daily country digests: read, follow, and (admins) choose the countries and write one now. */
export const digestsRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
digestsRouter.use("*", requireAuth);

digestsRouter.get("/", async (c) => {
  const [digests, countries] = await Promise.all([listDigests(c.env), digestCountries(c.env)]);
  const following = Object.fromEntries(await Promise.all(countries.map(async (k) => [k, await isFollowing(c.env, c.get("userId"), k)] as const)));
  return c.json({ digests, countries, following });
});

digestsRouter.get("/:id", async (c) => {
  const row = await getDigest(c.env, c.req.param("id"));
  if (!row) return c.json({ error: "Digest not found" }, 404);
  const content = row.content ? (JSON.parse(row.content) as DigestContent) : null;
  return c.json({
    digest: { id: row.id, country_code: row.country_code, day: row.day, status: row.status, error: row.error, written_at: row.written_at },
    html: content ? digestHtml(content) : null,
    following: await isFollowing(c.env, c.get("userId"), row.country_code),
  });
});

const followSchema = z.object({ country: z.string().length(2), following: z.boolean() });
digestsRouter.post("/follow", async (c) => {
  const p = followSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "country and following are required" }, 400);
  await setFollowing(c.env, c.get("userId"), p.data.country.toUpperCase(), p.data.following);
  return c.json({ ok: true });
});

const countrySchema = z.object({ country: z.string().length(2), on: z.boolean() });
digestsRouter.post("/countries", requireAdmin, async (c) => {
  const p = countrySchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success || !isReviewCountry(p.data.country.toUpperCase())) return c.json({ error: "A country code is required" }, 400);
  await setDigestCountry(c.env, p.data.country.toUpperCase(), p.data.on);
  return c.json({ countries: await digestCountries(c.env) });
});

const runSchema = z.object({ country: z.string().length(2), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), deliver: z.boolean().optional() });
/** Writes a digest now (yesterday's by default) and, if asked, sends it to the bell straight away. */
digestsRouter.post("/run", requireAdmin, async (c) => {
  const p = runSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "country is required; day as YYYY-MM-DD" }, 400);
  const code = p.data.country.toUpperCase();
  const row = await writeDigest(c.env, code, p.data.day ?? digestDayFor(Date.now()));
  if (p.data.deliver !== false && row.status === "ready") await deliverDigest(c.env, row);
  const fresh = await getDigest(c.env, row.id);
  return c.json({ digest: { id: row.id, status: fresh?.status, error: fresh?.error } }, row.content ? 200 : 502);
});
