import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { cleanRings, createPoi, deletePoi, getPoi, listPois, MAX_POIS, MAX_RING_KM, POI_CATEGORIES, POI_CLASSES, poiIncidents, updatePoi, type Poi } from "../lib/pois";

/** Each person's points of interest and the incidents around them (lib/pois.ts). */
export const poisRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
poisRouter.use("*", requireAuth);

const fields = {
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(40),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rings: z.array(z.number().positive().max(MAX_RING_KM)).min(1).max(6).optional(),
  notes: z.string().max(1000).nullish(),
  alert_km: z.number().min(0.1).max(MAX_RING_KM).nullish(),
};
const createSchema = z.object(fields);
const patchSchema = z.object(fields).partial();

const present = (p: Poi) => ({ id: p.id, name: p.name, category: p.category, lat: p.lat, lng: p.lng, rings: p.rings, notes: p.notes, alert_km: p.alert_km, created_at: p.created_at, updated_at: p.updated_at });

async function own(c: { env: Env; get: (k: "userId") => string }, id: string): Promise<Poi | null> {
  const p = await getPoi(c.env, id);
  return p && p.owner_id === c.get("userId") ? p : null;
}

poisRouter.get("/", async (c) => c.json({ pois: (await listPois(c.env, c.get("userId"))).map(present), categories: POI_CATEGORIES, classes: POI_CLASSES }));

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
  return c.json({ poi: present(p), rings, days, incidents: incidents.slice(0, 15000), truncated: incidents.length > 15000, classes: POI_CLASSES });
});
