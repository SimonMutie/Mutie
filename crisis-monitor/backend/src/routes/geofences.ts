import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { createGeofence, deleteGeofence, fenceHits, getGeofence, listGeofences, MAX_FENCES, MAX_RADIUS_KM, MIN_RADIUS_KM, updateGeofence, type FenceHit, type Geofence } from "../lib/geofences";

/** Each person's own geofences: a point and a distance to watch. Alerts on them go through /api/alert-subscriptions
 *  with scope "geofence" and query_id set to the fence. */
export const geofencesRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
geofencesRouter.use("*", requireAuth);

const fields = {
  name: z.string().trim().min(1).max(100_000),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radius_km: z.number().min(MIN_RADIUS_KM).max(MAX_RADIUS_KM),
};
const createSchema = z.object(fields);
const patchSchema = z.object(fields).partial();

const present = (f: Geofence) => ({ id: f.id, name: f.name, lat: f.lat, lng: f.lng, radius_km: f.radius_km, created_at: f.created_at, updated_at: f.updated_at });

const presentHit = (h: FenceHit) =>
  h.kind === "incident"
    ? {
        kind: h.kind,
        id: h.incident.id,
        level: h.incident.level,
        title: h.incident.headline,
        place: h.incident.locationLabel ? `${h.incident.locationLabel}, ${h.incident.countryName}` : h.incident.countryName,
        lat: h.incident.lat,
        lng: h.incident.lon,
        date: h.incident.lastEventDate,
        approximate: h.incident.geoPrecision === "region",
        distance_km: h.distanceKm,
        direction: h.direction,
      }
    : { kind: h.kind, id: h.id, level: "hybrid", title: h.title, place: h.place, lat: h.lat, lng: h.lng, date: h.date, link: h.link, type: h.type, distance_km: h.distanceKm, direction: h.direction };

async function own(c: { env: Env; get: (k: "userId") => string }, id: string): Promise<Geofence | null> {
  const f = await getGeofence(c.env, id);
  return f && f.owner_id === c.get("userId") ? f : null;
}

geofencesRouter.get("/", async (c) => c.json({ geofences: (await listGeofences(c.env, c.get("userId"))).map(present) }));

geofencesRouter.post("/", async (c) => {
  const parsed = createSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  if ((await listGeofences(c.env, c.get("userId"))).length >= MAX_FENCES) return c.json({ error: `You can have up to ${MAX_FENCES} geofences.` }, 400);
  return c.json(present(await createGeofence(c.env, c.get("userId"), parsed.data)), 201);
});

geofencesRouter.patch("/:id", async (c) => {
  if (!(await own(c, c.req.param("id")))) return c.json({ error: "Not found" }, 404);
  const parsed = patchSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const f = await updateGeofence(c.env, c.req.param("id"), parsed.data);
  return c.json(present(f!));
});

geofencesRouter.delete("/:id", async (c) => {
  if (!(await own(c, c.req.param("id")))) return c.json({ error: "Not found" }, 404);
  await deleteGeofence(c.env, c.req.param("id"));
  return c.body(null, 204);
});

/** What is inside the fence right now, nearest first. */
geofencesRouter.get("/:id/hits", async (c) => {
  const f = await own(c, c.req.param("id"));
  if (!f) return c.json({ error: "Not found" }, 404);
  return c.json({ hits: (await fenceHits(c.env, f)).slice(0, 200).map(presentHit) });
});
