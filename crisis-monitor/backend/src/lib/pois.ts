import { all, first, run, nowIso } from "../db";
import { newId } from "../ids";
import type { Env } from "../bindings";
import { getIncidentsInBox } from "../escalationIncidents";
import { effectiveReadScope } from "../routes/incidents";
import { boxAround, compassFrom, createGeofence, deleteGeofence, distanceKm, getGeofence, updateGeofence } from "./geofences";
import { CLASS_INFO, classify, type IncidentClass } from "./incidentClass";

/**
 * Points of interest: a place someone cares about (an office, a warehouse, a guesthouse, a border crossing, a site)
 * with distance rings around it (2, 5 and 10 km by default). Every incident of every kind within the outermost ring
 * is gathered for the point's dashboard: the asker's own incident database (crime, arrests, protests, attacks —
 * scoped exactly as their incident list is) and the Lens's own monitoring (escalation incidents), each with its
 * distance, its ring, its direction from the point, its kind and its toll.
 *
 * A point can also raise alerts: it then keeps a geofence of the chosen radius in step with itself, so the existing
 * geofence alerts (channels chosen in the Fence panel) cover it.
 */

export const POI_CATEGORIES = ["Office", "Residence", "Warehouse", "Project site", "Health facility", "School", "Hotel", "Airport", "Border crossing", "Checkpoint", "Camp", "Other"] as const;
export type PoiCategory = (typeof POI_CATEGORIES)[number];
export const MAX_POIS = 60;
export const DEFAULT_RINGS = [2, 5, 10];
export const MAX_RING_KM = 200;

export interface Poi {
  id: string;
  owner_id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  rings: number[];
  notes: string | null;
  alert_km: number | null;
  geofence_id: string | null;
  created_at: string;
  updated_at: string;
}
type PoiRow = Omit<Poi, "rings"> & { rings: string };

let ready = new WeakSet<object>();
export function resetPoiTableCache(): void {
  ready = new WeakSet();
}
async function ensure(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS pois (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      rings TEXT NOT NULL,
      notes TEXT,
      alert_km REAL,
      geofence_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  ).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_pois_owner ON pois (owner_id)`).run();
  ready.add(env.DB);
}

/** Rings sorted, distinct, within limits; the defaults when none are usable. */
export function cleanRings(rings: unknown): number[] {
  const r = (Array.isArray(rings) ? rings : [])
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0 && n <= MAX_RING_KM)
    .map((n) => Math.round(n * 10) / 10);
  const out = [...new Set(r)].sort((a, b) => a - b).slice(0, 6);
  return out.length ? out : [...DEFAULT_RINGS];
}

const parse = (r: PoiRow): Poi => {
  let rings: number[] = DEFAULT_RINGS;
  try {
    rings = cleanRings(JSON.parse(r.rings));
  } catch {
    /* defaults */
  }
  return { ...r, rings };
};

export async function listPois(env: Env, ownerId: string): Promise<Poi[]> {
  await ensure(env);
  return (await all<PoiRow>(env.DB, "SELECT * FROM pois WHERE owner_id = ? ORDER BY name COLLATE NOCASE", [ownerId])).map(parse);
}
export async function getPoi(env: Env, id: string): Promise<Poi | null> {
  await ensure(env);
  const r = await first<PoiRow>(env.DB, "SELECT * FROM pois WHERE id = ?", [id]);
  return r ? parse(r) : null;
}

export interface PoiInput {
  name: string;
  category: string;
  lat: number;
  lng: number;
  rings?: number[];
  notes?: string | null;
  alert_km?: number | null;
}

/** Keeps the point's geofence in step: made when alerts are turned on, moved or resized with it, removed when off. */
async function syncFence(env: Env, p: Poi): Promise<string | null> {
  const fence = p.geofence_id ? await getGeofence(env, p.geofence_id) : null;
  if (!p.alert_km) {
    if (fence) await deleteGeofence(env, fence.id);
    return null;
  }
  const name = `${p.name} (point of interest)`.slice(0, 80);
  if (fence) {
    await updateGeofence(env, fence.id, { name, lat: p.lat, lng: p.lng, radius_km: p.alert_km });
    return fence.id;
  }
  return (await createGeofence(env, p.owner_id, { name, lat: p.lat, lng: p.lng, radius_km: p.alert_km })).id;
}

export async function createPoi(env: Env, ownerId: string, f: PoiInput): Promise<Poi> {
  await ensure(env);
  const id = newId();
  const now = nowIso();
  const rings = cleanRings(f.rings);
  await run(env.DB, "INSERT INTO pois (id, owner_id, name, category, lat, lng, rings, notes, alert_km, geofence_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", [
    id, ownerId, f.name, f.category, f.lat, f.lng, JSON.stringify(rings), f.notes ?? null, f.alert_km ?? null, null, now, now,
  ]);
  const p = (await getPoi(env, id))!;
  const fenceId = await syncFence(env, p);
  if (fenceId) await run(env.DB, "UPDATE pois SET geofence_id = ? WHERE id = ?", [fenceId, id]);
  return (await getPoi(env, id))!;
}

export async function updatePoi(env: Env, id: string, patch: Partial<PoiInput>): Promise<Poi | null> {
  const cur = await getPoi(env, id);
  if (!cur) return null;
  const next: Poi = { ...cur, ...patch, rings: patch.rings ? cleanRings(patch.rings) : cur.rings, notes: patch.notes === undefined ? cur.notes : patch.notes, alert_km: patch.alert_km === undefined ? cur.alert_km : patch.alert_km };
  const fenceId = await syncFence(env, next);
  await run(env.DB, "UPDATE pois SET name = ?, category = ?, lat = ?, lng = ?, rings = ?, notes = ?, alert_km = ?, geofence_id = ?, updated_at = ? WHERE id = ?", [
    next.name, next.category, next.lat, next.lng, JSON.stringify(next.rings), next.notes, next.alert_km, fenceId, nowIso(), id,
  ]);
  return getPoi(env, id);
}

export async function deletePoi(env: Env, id: string): Promise<void> {
  const p = await getPoi(env, id);
  if (!p) return;
  if (p.geofence_id) await deleteGeofence(env, p.geofence_id);
  await run(env.DB, "DELETE FROM pois WHERE id = ?", [id]);
}

// ── Incidents around a point ─────────────────────────────────────────────

export interface PoiIncident {
  id: string;
  source: "database" | "lens";
  date: string | null;
  time: string | null;
  lat: number;
  lng: number;
  distance_km: number;
  /** Index of the smallest ring the incident falls in. */
  ring: number;
  direction: string;
  cls: IncidentClass;
  category: string;
  severity: string | null;
  actor: string | null;
  place: string;
  title: string;
  details: string;
  deaths: number;
  injured: number;
  abducted: number;
}

interface DbRow {
  id: string; occurred_date: string | null; occurred_time: string | null; latitude: number; longitude: number; country: string | null; province: string | null; city: string | null; suburb: string | null; precise_location: string | null;
  sector: string | null; tactic: string | null; actor: string | null; severity: string | null; details: string | null; raw_row: string | null;
  civilian_death_child: number | null; civilian_death_female: number | null; civilian_death_male: number | null; civilian_death_unknown: number | null;
  civilian_injury_female: number | null; civilian_injury_male: number | null; civilian_injury_unknown: number | null; kidnappings_ngo: number | null;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
/** The extra tolls the daily review records (combatant deaths, injuries, abductions), when present in raw_row. */
function rawTolls(raw: string | null): { deaths: number; injured: number; abducted: number } {
  if (!raw) return { deaths: 0, injured: 0, abducted: 0 };
  try {
    const r = JSON.parse(raw) as Record<string, unknown>;
    let deaths = 0, injured = 0, abducted = 0;
    for (const [k, v] of Object.entries(r)) {
      const key = k.toLowerCase();
      if (/combatant[_ ]?death|death[_ ]?(non[_ ]?state|state[_ ]?security)|security[_ ]?death|ngo[_ ]?death|humanitarian[_ ]?death|foreign[_ ]?death/.test(key)) deaths += num(v);
      else if (/injur/.test(key) && /(security|non[_ ]?state|combatant|ngo|humanitarian)/.test(key)) injured += num(v);
      else if (/abduct|kidnap/.test(key) && !/kidnappings_ngo/.test(key)) abducted += num(v);
    }
    return { deaths, injured, abducted };
  } catch {
    return { deaths: 0, injured: 0, abducted: 0 };
  }
}

export async function poiIncidents(env: Env, ownerId: string, p: Pick<Poi, "lat" | "lng" | "rings">, opts: { days?: number | null } = {}): Promise<PoiIncident[]> {
  const rings = cleanRings(p.rings);
  const reach = rings[rings.length - 1];
  const box = boxAround(p.lat, p.lng, reach);
  const since = opts.days ? new Date(Date.now() - opts.days * 86_400_000).toISOString().slice(0, 10) : null;
  const ringOf = (d: number) => rings.findIndex((r) => d <= r);
  const out: PoiIncident[] = [];

  // The asker's own incidents, scoped exactly as their incident list is.
  try {
    const user = await first<{ role: string }>(env.DB, "SELECT role FROM users WHERE id = ?", [ownerId]);
    const scope = await effectiveReadScope(env.DB, user?.role ?? "client", ownerId);
    const params: unknown[] = [box.minLat, box.maxLat, box.minLon, box.maxLon];
    let where = "latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?";
    if (since) {
      where += " AND occurred_date >= ?";
      params.push(since);
    }
    if (scope) {
      where += ` AND owner_id IN (${scope.map(() => "?").join(",")})`;
      params.push(...scope);
    }
    const rows = await all<DbRow>(
      env.DB,
      `SELECT id, occurred_date, occurred_time, latitude, longitude, country, province, city, suburb, precise_location, sector, tactic, actor, severity, details, raw_row,
              civilian_death_child, civilian_death_female, civilian_death_male, civilian_death_unknown, civilian_injury_female, civilian_injury_male, civilian_injury_unknown, kidnappings_ngo
         FROM incidents WHERE ${where} LIMIT 20000`,
      params
    );
    for (const r of rows) {
      const d = distanceKm(p.lat, p.lng, r.latitude, r.longitude);
      const ring = ringOf(d);
      if (ring < 0) continue;
      const extra = rawTolls(r.raw_row);
      const cls = classify({ ids: [r.tactic, r.sector], text: [r.tactic, r.sector, r.details] });
      out.push({
        id: r.id, source: "database", date: r.occurred_date, time: r.occurred_time, lat: r.latitude, lng: r.longitude, distance_km: d, ring,
        direction: compassFrom(p.lat, p.lng, r.latitude, r.longitude), cls, category: r.tactic || r.sector || CLASS_INFO[cls].label, severity: r.severity, actor: r.actor,
        place: [r.precise_location, r.suburb, r.city, r.province].filter(Boolean).slice(0, 2).join(", ") || r.country || "",
        title: [r.tactic, r.sector].filter(Boolean).join(" · ") || CLASS_INFO[cls].label,
        details: (r.details ?? "").slice(0, 600),
        deaths: num(r.civilian_death_child) + num(r.civilian_death_female) + num(r.civilian_death_male) + num(r.civilian_death_unknown) + extra.deaths,
        injured: num(r.civilian_injury_female) + num(r.civilian_injury_male) + num(r.civilian_injury_unknown) + extra.injured,
        abducted: num(r.kidnappings_ngo) + extra.abducted,
      });
    }
  } catch (err) {
    console.error("[poi] incident database unavailable", err);
  }

  // The Lens's own monitoring.
  try {
    const lens = await getIncidentsInBox(env, box, { history: true, since, limit: 2000 });
    for (const i of lens) {
      if (i.geoPrecision === "country") continue;
      const d = distanceKm(p.lat, p.lng, i.lat, i.lon);
      const ring = ringOf(d);
      if (ring < 0) continue;
      const cls: IncidentClass = i.terrorism ? "terrorism" : classify({ ids: i.indicators.map((x) => x.id), text: [i.headline, i.summary] });
      out.push({
        id: `lens:${i.id}`, source: "lens", date: i.lastEventDate ?? i.firstEventDate, time: null, lat: i.lat, lng: i.lon, distance_km: d, ring,
        direction: compassFrom(p.lat, p.lng, i.lat, i.lon), cls, category: CLASS_INFO[cls].label, severity: i.level === "critical" ? "Critical" : i.level === "elevated" ? "High" : "Medium",
        actor: i.actors[0] ?? null, place: i.locationLabel ? `${i.locationLabel}, ${i.countryName}` : i.countryName, title: i.headline, details: (i.summary ?? "").slice(0, 600),
        deaths: i.fatalitiesMax ?? 0, injured: 0, abducted: 0,
      });
    }
  } catch (err) {
    console.error("[poi] Lens incidents unavailable", err);
  }
  return out.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.distance_km - b.distance_km);
}

/** The kinds, with labels and colours, for the page's legends and charts. */
export const POI_CLASSES = Object.fromEntries(Object.entries(CLASS_INFO).map(([k, v]) => [k, { label: v.label, short: v.short, color: v.color }]));
