import { all, first, run, nowIso } from "../db";
import { newId } from "../ids";
import type { Env } from "../bindings";
import { getIncidentsInBox } from "../escalationIncidents";
import { effectiveReadScope } from "../routes/incidents";
import { boxAround, compassFrom, createGeofence, deleteGeofence, distanceKm, getGeofence, updateGeofence } from "./geofences";
import { CLASS_INFO, classify, type IncidentClass } from "./incidentClass";
import { incidentDay } from "./incidentDate";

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
/** As far as a geofence can reach. */
export const MAX_RING_KM = 1000;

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
  /** The analyst's assessment, drafted by AfrIntel and edited before saving. */
  analysis: PoiAnalysis | null;
  /** Client branding for the dashboard and its shared link. */
  branding: PoiBranding | null;
  /** The public link, when shared, and what it shows. */
  share_token: string | null;
  share: PoiShareSettings | null;
  /** The dashboard's arrangement of cards, their colours, the theme and the decomposition path (frontend poi/PoiBoard.tsx). */
  layout: unknown | null;
  created_at: string;
  updated_at: string;
}
export interface PoiAnalysis {
  headline: string;
  risk_level: "Extreme" | "High" | "Moderate" | "Low";
  trend: "Rising" | "Stable" | "Falling";
  summary: string;
  key_points: string[];
  recommendations: string[];
  /** Period and rings the analysis was written for. */
  days: number | null;
  rings: number[];
  edited_by: string | null;
  updated_at: string;
}
export interface PoiBranding {
  client_name: string | null;
  /** A small image as a data URL. */
  logo_data: string | null;
  primary: string;
  accent: string;
}
export interface PoiShareSettings {
  days: number | null;
  sources: "all" | "database" | "lens";
  /** Whether the link shows the incident list (dates, places, details) or only the charts. */
  show_list: boolean;
}
type PoiRow = Omit<Poi, "rings" | "analysis" | "branding" | "share" | "layout"> & { rings: string; analysis: string | null; branding: string | null; share: string | null; layout: string | null; is_public: number | null };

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
  // Added after the first release: the analyst's assessment, branding and the public link.
  for (const col of ["analysis TEXT", "branding TEXT", "share TEXT", "share_token TEXT", "is_public INTEGER", "layout TEXT"]) {
    try {
      await env.DB.prepare(`ALTER TABLE pois ADD COLUMN ${col}`).run();
    } catch {
      /* already there */
    }
  }
  // Pictures placed on a point's dashboard (an image card): kept apart from the layout so it stays small.
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS poi_images (id TEXT PRIMARY KEY, poi_id TEXT NOT NULL, mime TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL)`
  ).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_poi_images_poi ON poi_images (poi_id)`).run();
  ready.add(env.DB);
}

/** A picture for a point's dashboard, from a data URL (png, jpeg, webp or gif). */
export async function savePoiImage(env: Env, poiId: string, dataUrl: string): Promise<string> {
  await ensure(env);
  const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new Error("That is not a picture the dashboard can show (PNG, JPEG, WebP or GIF).");
  const id = newId();
  await run(env.DB, "INSERT INTO poi_images (id, poi_id, mime, data, created_at) VALUES (?, ?, ?, ?, ?)", [id, poiId, m[1], m[2], nowIso()]);
  return id;
}
export async function getPoiImage(env: Env, poiId: string, id: string): Promise<{ mime: string; bytes: Uint8Array } | null> {
  await ensure(env);
  const r = await first<{ mime: string; data: string }>(env.DB, "SELECT mime, data FROM poi_images WHERE id = ? AND poi_id = ?", [id, poiId]);
  if (!r) return null;
  const bin = atob(r.data);
  const bytes = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
  return { mime: r.mime, bytes };
}
export async function deletePoiImage(env: Env, poiId: string, id: string): Promise<void> {
  await ensure(env);
  await run(env.DB, "DELETE FROM poi_images WHERE id = ? AND poi_id = ?", [id, poiId]);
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

const json = <T,>(s: string | null): T | null => {
  if (!s) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
};
const parse = (r: PoiRow): Poi => {
  const { is_public, ...rest } = r;
  return {
    ...rest,
    rings: cleanRings(json<number[]>(r.rings) ?? DEFAULT_RINGS),
    analysis: json<PoiAnalysis>(r.analysis),
    branding: json<PoiBranding>(r.branding),
    layout: json<unknown>(r.layout),
    share: is_public ? json<PoiShareSettings>(r.share) : null,
    share_token: is_public ? r.share_token : null,
  };
};

export async function saveAnalysis(env: Env, id: string, a: Omit<PoiAnalysis, "updated_at">): Promise<void> {
  await run(env.DB, "UPDATE pois SET analysis = ?, updated_at = ? WHERE id = ?", [JSON.stringify({ ...a, updated_at: nowIso() }), nowIso(), id]);
}
export async function saveLayout(env: Env, id: string, layout: unknown): Promise<void> {
  await run(env.DB, "UPDATE pois SET layout = ? WHERE id = ?", [JSON.stringify(layout), id]);
}
export async function saveBranding(env: Env, id: string, b: PoiBranding | null): Promise<void> {
  await run(env.DB, "UPDATE pois SET branding = ?, updated_at = ? WHERE id = ?", [b ? JSON.stringify(b) : null, nowIso(), id]);
}
/** Turns the public link on (a fresh token each time, so a revoked link never returns) or off. */
export async function setShare(env: Env, id: string, settings: PoiShareSettings | null): Promise<void> {
  if (!settings) {
    await run(env.DB, "UPDATE pois SET is_public = 0, share_token = NULL, updated_at = ? WHERE id = ?", [nowIso(), id]);
    return;
  }
  const cur = await getPoi(env, id);
  const token = cur?.share_token ?? newId();
  await run(env.DB, "UPDATE pois SET is_public = 1, share_token = ?, share = ?, updated_at = ? WHERE id = ?", [token, JSON.stringify(settings), nowIso(), id]);
}
export async function getPoiByToken(env: Env, token: string): Promise<Poi | null> {
  await ensure(env);
  const r = await first<PoiRow>(env.DB, "SELECT * FROM pois WHERE share_token = ? AND is_public = 1", [token]);
  return r ? parse(r) : null;
}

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
  const name = `${p.name} (point of interest)`;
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
  await run(env.DB, "DELETE FROM poi_images WHERE poi_id = ?", [id]).catch(() => undefined);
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
  id: string; occurred_date: string | null; occurred_time: string | null; occurred_at: string | null; latitude: number; longitude: number; country: string | null; province: string | null; city: string | null; suburb: string | null; precise_location: string | null;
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
    // The period is applied below, on the day read from occurred_at or occurred_date (lib/incidentDate.ts):
    // occurred_date is free text, so comparing it here would drop every date not written year first.
    if (scope) {
      where += ` AND owner_id IN (${scope.map(() => "?").join(",")})`;
      params.push(...scope);
    }
    const rows = await all<DbRow>(
      env.DB,
      `SELECT id, occurred_date, occurred_time, occurred_at, latitude, longitude, country, province, city, suburb, precise_location, sector, tactic, actor, severity, details, raw_row,
              civilian_death_child, civilian_death_female, civilian_death_male, civilian_death_unknown, civilian_injury_female, civilian_injury_male, civilian_injury_unknown, kidnappings_ngo
         FROM incidents WHERE ${where} LIMIT 20000`,
      params
    );
    for (const r of rows) {
      const day = incidentDay(r.occurred_at, r.occurred_date);
      if (since && (!day || day < since)) continue;
      const d = distanceKm(p.lat, p.lng, r.latitude, r.longitude);
      const ring = ringOf(d);
      if (ring < 0) continue;
      const extra = rawTolls(r.raw_row);
      const cls = classify({ ids: [r.tactic, r.sector], text: [r.tactic, r.sector, r.details] });
      out.push({
        id: r.id, source: "database", date: day, time: r.occurred_time, lat: r.latitude, lng: r.longitude, distance_km: d, ring,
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
    const lens = await getIncidentsInBox(env, box, { history: true, since, limit: 10000 });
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

/**
 * When the rings hold little, where the nearest incidents are: the closest few beyond the outer ring, within 500 km
 * (or up to the 1,000 km limit when that finds nothing), so the dashboard can say "nearest: 29 km W, Kurmuk" and
 * offer a ring that reaches them.
 */
export async function nearestBeyond(env: Env, ownerId: string, p: Pick<Poi, "lat" | "lng" | "rings">, opts: { days?: number | null } = {}): Promise<PoiIncident[]> {
  const outer = cleanRings(p.rings).slice(-1)[0];
  for (const reach of [500, MAX_RING_KM]) {
    if (reach <= outer) continue;
    const all_ = await poiIncidents(env, ownerId, { lat: p.lat, lng: p.lng, rings: [outer, reach] }, opts);
    const beyond = all_.filter((i) => i.ring === 1).sort((a, b) => a.distance_km - b.distance_km).slice(0, 8);
    if (beyond.length) return beyond;
  }
  return [];
}

/** The kinds, with labels and colours, for the page's legends and charts. */
export const POI_CLASSES = Object.fromEntries(Object.entries(CLASS_INFO).map(([k, v]) => [k, { label: v.label, short: v.short, color: v.color }]));

// ── The analyst's assessment ─────────────────────────────────────────────

/** AfrIntel's draft of the assessment, from the incidents around the point; the analyst edits it before saving. */
export async function draftAnalysis(env: Env, p: Poi, incidents: PoiIncident[], opts: { days: number | null; rings: number[] }): Promise<Omit<PoiAnalysis, "updated_at" | "edited_by">> {
  const { callStructured } = await import("./llm");
  const rings = cleanRings(opts.rings);
  const since = opts.days ? new Date(Date.now() - opts.days * 86_400_000).toISOString().slice(0, 10) : null;
  const prevSince = opts.days ? new Date(Date.now() - 2 * opts.days * 86_400_000).toISOString().slice(0, 10) : null;
  const cur = since ? incidents.filter((i) => (i.date ?? "") >= since) : incidents;
  const prev = since && prevSince ? incidents.filter((i) => (i.date ?? "") < since && (i.date ?? "") >= prevSince) : [];
  const line = (list: PoiIncident[], r: number) => {
    const inR = list.filter((i) => i.ring <= r);
    const kinds = new Map<string, { n: number; d: number }>();
    for (const i of inR) {
      const k = kinds.get(i.cls) ?? { n: 0, d: 0 };
      k.n++;
      k.d += i.deaths;
      kinds.set(i.cls, k);
    }
    return `within ${rings[r]} km: ${inR.length} incidents, ${inR.reduce((a, i) => a + i.deaths, 0)} killed (${[...kinds.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `${CLASS_INFO[k as IncidentClass].label} ${v.n}${v.d ? `/${v.d} killed` : ""}`).join("; ")})`;
  };
  const dirs = new Map<string, number>();
  for (const i of cur) dirs.set(i.direction, (dirs.get(i.direction) ?? 0) + 1);
  const r = await callStructured<Omit<PoiAnalysis, "updated_at" | "edited_by" | "days" | "rings">>(env, {
    role: "analyst",
    feature: "poi analysis",
    system: "You are a senior security risk analyst writing the assessment for a site security dashboard used by humanitarian and commercial organisations. Use only the incidents given. Be specific (distances, directions, kinds, actors, dates), practical and neutral. Never invent incidents.",
    user: `SITE: ${p.name} (${p.category}) at ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}${p.notes ? ` — ${p.notes}` : ""}\nPERIOD: ${opts.days ? `past ${opts.days} days` : "all recorded incidents"}\nRINGS: ${rings.join(", ")} km\n\nTHIS PERIOD\n${rings.map((_, i) => line(cur, i)).join("\n")}\n${opts.days ? `\nPREVIOUS PERIOD OF THE SAME LENGTH\n${rings.map((_, i) => line(prev, i)).join("\n")}\n` : ""}\nDIRECTIONS (incidents): ${[...dirs.entries()].sort((a, b) => b[1] - a[1]).map(([d, n]) => `${d} ${n}`).join(", ")}\n\nINCIDENTS (newest first):\n${cur.slice(0, 160).map((i) => `${i.date ?? "-"} | ${i.distance_km.toFixed(1)} km ${i.direction} | ${CLASS_INFO[i.cls].label} | ${i.place} | killed ${i.deaths}${i.actor ? ` | ${i.actor}` : ""} | ${i.title}: ${i.details.slice(0, 200)}`).join("\n") || "(none)"}\n\nWrite: a one-line headline; the risk level for the site (Extreme, High, Moderate or Low) and the trend against the previous period (Rising, Stable, Falling); a summary of 4-6 sentences (what threatens the site, how close, from which side, by whom, and how it is changing); 3-6 key points; and 3-6 practical recommendations for staff movement and site security.`,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["headline", "risk_level", "trend", "summary", "key_points", "recommendations"],
      properties: {
        headline: { type: "string" },
        risk_level: { type: "string", enum: ["Extreme", "High", "Moderate", "Low"] },
        trend: { type: "string", enum: ["Rising", "Stable", "Falling"] },
        summary: { type: "string" },
        key_points: { type: "array", items: { type: "string" } },
        recommendations: { type: "array", items: { type: "string" } },
      },
    },
    toolName: "write_site_assessment",
    toolDescription: "Write the site's security assessment.",
    maxTokens: 2500,
  });
  if (!r?.data) throw new Error("AfrIntel could not draft the assessment just now. Try again, or write it yourself.");
  return { ...r.data, days: opts.days, rings };
}
