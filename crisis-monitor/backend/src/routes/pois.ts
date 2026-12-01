import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { first } from "../db";
import { cleanRings, createPoi, deletePoi, deletePoiImage, getPoiImage, savePoiImage, draftAnalysis, getPoi, getPoiByToken, nearestBeyond, saveAnalysis, saveLayout, saveBranding, setShare, listPois, MAX_POIS, MAX_RING_KM, POI_CATEGORIES, POI_CLASSES, poiIncidents, updatePoi, type Poi } from "../lib/pois";

/** Each person's points of interest and the incidents around them (lib/pois.ts). */
export const poisRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
poisRouter.use("*", requireAuth);

const fields = {
  name: z.string().trim().min(1).max(100_000),
  category: z.string().trim().min(1).max(100_000),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rings: z.array(z.number().positive().max(MAX_RING_KM)).min(1).max(6).optional(),
  notes: z.string().max(100_000).nullish(),
  alert_km: z.number().min(0.1).max(MAX_RING_KM).nullish(),
};
const createSchema = z.object(fields);
const patchSchema = z.object(fields).partial();

const present = (p: Poi) => ({
  id: p.id, name: p.name, category: p.category, lat: p.lat, lng: p.lng, rings: p.rings, notes: p.notes, alert_km: p.alert_km,
  analysis: p.analysis, branding: p.branding, share_token: p.share_token, share: p.share, layout: p.layout, created_at: p.created_at, updated_at: p.updated_at,
});

async function own(c: { env: Env; get: <K extends "userId" | "sharePoiIds">(k: K) => AuthedVariables[K] }, id: string): Promise<Poi | null> {
  const p = await getPoi(c.env, id);
  // Someone viewing a published dashboard sees only the points that dashboard shows.
  const shared = c.get("sharePoiIds");
  if (shared && !shared.includes(id)) return null;
  return p && p.owner_id === c.get("userId") ? p : null;
}

/** What a published link's viewer may see of a point: no notes, no share or alert settings. */
const presentShared = (p: Poi) => ({ ...present(p), notes: null, alert_km: null, share_token: null, share: null });

poisRouter.get("/", async (c) => {
  const shared = c.get("sharePoiIds");
  const pois = await listPois(c.env, c.get("userId"));
  return c.json({ pois: shared ? pois.filter((p) => shared.includes(p.id)).map(presentShared) : pois.map(present), categories: POI_CATEGORIES, classes: POI_CLASSES });
});

poisRouter.post("/", async (c) => {
  const parsed = createSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  if ((await listPois(c.env, c.get("userId"))).length >= MAX_POIS) return c.json({ error: `You can have up to ${MAX_POIS} points of interest.` }, 400);
  return c.json(present(await createPoi(c.env, c.get("userId"), parsed.data)), 201);
});

poisRouter.patch("/:id", async (c) => {
  if (!(await own(c, c.req.param("id")))) return c.json({ error: "Not found" }, 404);
  const parsed = patchSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  return c.json(present((await updatePoi(c.env, c.req.param("id"), parsed.data))!));
});

/** Pictures for image cards: added by the owner, read by the owner and by the point's shared link. */
const imageSchema = z.object({ data: z.string().max(3_000_000) });
poisRouter.post("/:id/images", async (c) => {
  const p = await own(c, c.req.param("id"));
  if (!p) return c.json({ error: "Not found" }, 404);
  const parsed = imageSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "The picture is too large (keep it under about 2 MB)." }, 400);
  try {
    return c.json({ id: await savePoiImage(c.env, p.id, parsed.data.data) }, 201);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Could not save the picture." }, 400);
  }
});
const sendImage = (img: { mime: string; bytes: Uint8Array }) =>
  new Response(img.bytes, { headers: { "Content-Type": img.mime, "Cache-Control": "private, max-age=86400" } });
poisRouter.get("/:id/images/:img", async (c) => {
  const p = await own(c, c.req.param("id"));
  const img = p ? await getPoiImage(c.env, p.id, c.req.param("img")) : null;
  return img ? sendImage(img) : c.json({ error: "Not found" }, 404);
});
poisRouter.delete("/:id/images/:img", async (c) => {
  const p = await own(c, c.req.param("id"));
  if (!p) return c.json({ error: "Not found" }, 404);
  await deletePoiImage(c.env, p.id, c.req.param("img"));
  return c.body(null, 204);
});

poisRouter.delete("/:id", async (c) => {
  if (!(await own(c, c.req.param("id")))) return c.json({ error: "Not found" }, 404);
  await deletePoi(c.env, c.req.param("id"));
  return c.body(null, 204);
});

/** Every incident within the point's outermost ring (or the rings given), with distance, ring, direction and kind. */
poisRouter.get("/:id/incidents", async (c) => {
  const p = await own(c, c.req.param("id"));
  if (!p) return c.json({ error: "Not found" }, 404);
  const days = Number(c.req.query("days")) || null;
  const ringsQ = c.req.query("rings");
  const rings = cleanRings(ringsQ ? ringsQ.split(",").map(Number) : p.rings);
  const incidents = await poiIncidents(c.env, c.get("userId"), { lat: p.lat, lng: p.lng, rings }, { days });
  // Few or none inside the rings: say where the nearest ones are.
  const nearest = incidents.length < 5 ? await nearestBeyond(c.env, c.get("userId"), { lat: p.lat, lng: p.lng, rings }, { days }) : [];
  return c.json({ poi: present(p), rings, days, incidents: incidents.slice(0, 15000), truncated: incidents.length > 15000, classes: POI_CLASSES, nearest });
});

// ── The analyst's assessment ─────────────────────────────────────────────

const daysRings = (c: { req: { query: (k: string) => string | undefined } }, p: Poi) => ({
  days: Number(c.req.query("days")) || null,
  rings: cleanRings(c.req.query("rings") ? c.req.query("rings")!.split(",").map(Number) : p.rings),
});

/** AfrIntel drafts the assessment from the incidents; nothing is saved until the analyst saves it. */
poisRouter.post("/:id/analysis/draft", async (c) => {
  const p = await own(c, c.req.param("id"));
  if (!p) return c.json({ error: "Not found" }, 404);
  const { days, rings } = daysRings(c, p);
  const sources = c.req.query("sources");
  let incidents = await poiIncidents(c.env, c.get("userId"), { lat: p.lat, lng: p.lng, rings }, { days: days ? days * 2 : null });
  if (sources === "database" || sources === "lens") incidents = incidents.filter((i) => i.source === sources);
  try {
    return c.json(await draftAnalysis(c.env, p, incidents, { days, rings }));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Could not draft the assessment." }, 502);
  }
});

const analysisSchema = z.object({
  headline: z.string().trim().max(100_000),
  risk_level: z.enum(["Extreme", "High", "Moderate", "Low"]),
  trend: z.enum(["Rising", "Stable", "Falling"]),
  summary: z.string().max(100_000),
  key_points: z.array(z.string().max(100_000)).max(200),
  recommendations: z.array(z.string().max(100_000)).max(200),
  days: z.number().int().positive().max(3650).nullable(),
  rings: z.array(z.number().positive().max(MAX_RING_KM)).max(6),
});
/** Saves the assessment as the analyst left it. */
poisRouter.put("/:id/analysis", async (c) => {
  const p = await own(c, c.req.param("id"));
  if (!p) return c.json({ error: "Not found" }, 404);
  const body = await c.req.json().catch(() => null);
  if (body === null || body?.clear) {
    await c.env.DB.prepare("UPDATE pois SET analysis = NULL WHERE id = ?").bind(p.id).run();
    return c.json(present((await getPoi(c.env, p.id))!));
  }
  const parsed = analysisSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const me = await first<{ name: string | null; email: string }>(c.env.DB, "SELECT name, email FROM users WHERE id = ?", [c.get("userId")]).catch(() => null);
  await saveAnalysis(c.env, p.id, { ...parsed.data, key_points: parsed.data.key_points.filter((x) => x.trim()), recommendations: parsed.data.recommendations.filter((x) => x.trim()), edited_by: me?.name || me?.email || null });
  return c.json(present((await getPoi(c.env, p.id))!));
});

// ── The dashboard's arrangement ──────────────────────────────────────────

const views = ["decomposition", "map", "kinds", "rings", "rose", "trend", "when", "distance", "actors", "places", "list", "kpis", "radar", "gauge", "calendar", "cumulative", "change", "approach", "toll", "lethality", "treemap", "clock", "weekday", "closest", "quiet", "matrix", "severity", "sources", "multiples", "cloud", "note", "image"] as const;
const layoutSchema = z.object({
  cards: z.array(z.object({ id: z.string().max(60), view: z.enum(views), span: z.number().int().min(1).max(12), x: z.number().int().min(0).max(11).optional(), y: z.number().int().min(0).max(10_000).optional(), h: z.number().int().min(1).max(200).optional(), title: z.string().max(100_000).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    text: z.string().max(100_000).optional(), imageId: z.string().max(64).optional(), caption: z.string().max(100_000).optional(), fit: z.enum(["contain", "cover"]).optional(), group: z.string().max(64).optional(), bg: z.boolean().optional() })).max(60),
  theme: z.string().max(40).optional(),
  ink: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** The period the dashboard, and its shared link, open on (null: all time). */
  days: z.number().int().positive().max(36500).nullable().optional(),
  decomp: z.object({ dims: z.array(z.string().max(30)).max(10), picks: z.array(z.string().max(200).nullable()).max(10), measure: z.string().max(30).optional() }).optional(),
});
poisRouter.put("/:id/layout", async (c) => {
  const p = await own(c, c.req.param("id"));
  if (!p) return c.json({ error: "Not found" }, 404);
  const parsed = layoutSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  await saveLayout(c.env, p.id, parsed.data);
  return c.json({ ok: true });
});

// ── Branding ─────────────────────────────────────────────────────────────

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const brandingSchema = z.object({
  client_name: z.string().trim().max(100_000).nullable(),
  // A small image (the page shrinks it before upload); 400 KB of data URL at most.
  logo_data: z.string().max(400_000).regex(/^data:image\/(png|jpeg|webp|svg\+xml);base64,/).nullable(),
  primary: hex,
  accent: hex,
});
poisRouter.put("/:id/branding", async (c) => {
  const p = await own(c, c.req.param("id"));
  if (!p) return c.json({ error: "Not found" }, 404);
  const body = await c.req.json().catch(() => ({}));
  if (body?.reset) {
    await saveBranding(c.env, p.id, null);
    return c.json(present((await getPoi(c.env, p.id))!));
  }
  const parsed = brandingSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Check the colours (#RRGGBB) and the logo (PNG, JPEG, WebP or SVG)." }, 400);
  await saveBranding(c.env, p.id, parsed.data);
  return c.json(present((await getPoi(c.env, p.id))!));
});

// ── Sharing by link ──────────────────────────────────────────────────────

const shareSchema = z.object({
  on: z.boolean(),
  days: z.number().int().positive().max(3650).nullable().optional(),
  sources: z.enum(["all", "database", "lens"]).optional(),
  show_list: z.boolean().optional(),
});
/** Publishes the dashboard as a read-only link, or withdraws it. Links are an admin-granted capability for clients, as for dashboards. */
poisRouter.put("/:id/share", async (c) => {
  const p = await own(c, c.req.param("id"));
  if (!p) return c.json({ error: "Not found" }, 404);
  const parsed = shareSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  if (parsed.data.on && c.get("role") !== "admin") {
    const me = await first<{ client_id: string | null }>(c.env.DB, "SELECT client_id FROM users WHERE id = ?", [c.get("userId")]);
    const client = me?.client_id ? await first<{ can_share_publicly: number }>(c.env.DB, "SELECT can_share_publicly FROM clients WHERE id = ?", [me.client_id]) : null;
    if (!client?.can_share_publicly) return c.json({ error: "Public sharing isn't switched on for your account. Ask your Afrilens contact to enable it." }, 403);
  }
  await setShare(c.env, p.id, parsed.data.on ? { days: parsed.data.days === undefined ? 365 : parsed.data.days, sources: parsed.data.sources ?? "all", show_list: parsed.data.show_list ?? true } : null);
  return c.json(present((await getPoi(c.env, p.id))!));
});

/** A shared point-of-interest dashboard, opened by its link without signing in (/shared-poi/<token>). */
export const publicPoisRouter = new Hono<{ Bindings: Env }>();
publicPoisRouter.get("/:token/images/:img", async (c) => {
  const p = await getPoiByToken(c.env, c.req.param("token"));
  const img = p ? await getPoiImage(c.env, p.id, c.req.param("img")) : null;
  return img ? sendImage(img) : c.json({ error: "Not found" }, 404);
});
publicPoisRouter.get("/:token", async (c) => {
  const p = await getPoiByToken(c.env, c.req.param("token"));
  if (!p || !p.share) return c.json({ error: "This link is no longer shared." }, 404);
  // The link shows what its owner sees, from the sources the owner chose.
  // The link opens on the period its owner saved; the viewer can then move to any period, "all" included.
  const q = c.req.query("days");
  const days = q === "all" ? null : Number(q) > 0 ? Math.min(Number(q), 36500) : savedDays(p);
  let incidents = await poiIncidents(c.env, p.owner_id, { lat: p.lat, lng: p.lng, rings: p.rings }, { days: days ? days * 2 : null });
  if (p.share.sources !== "all") incidents = incidents.filter((i) => i.source === p.share!.sources);
  if (!p.share.show_list) incidents = incidents.map((i) => ({ ...i, title: CLASS_INFO_LABEL(i.cls), details: "", actor: null, place: "" }));
  return c.json({
    poi: { id: p.id, name: p.name, category: p.category, lat: p.lat, lng: p.lng, rings: p.rings, notes: null, alert_km: null, created_at: p.created_at, updated_at: p.updated_at },
    rings: p.rings, days, incidents: incidents.slice(0, 15000), truncated: incidents.length > 15000, classes: POI_CLASSES,
    analysis: p.analysis, branding: p.branding, share: p.share, layout: p.layout,
  });
});
/** The period the owner saved the dashboard on, else the one chosen when it was published. */
const savedDays = (p: Poi): number | null => {
  const d = (p.layout as { days?: number | null } | null)?.days;
  return d !== undefined ? d : p.share ? p.share.days : 365;
};
const CLASS_INFO_LABEL = (cls: string) => (POI_CLASSES as Record<string, { label: string }>)[cls]?.label ?? "Incident";
