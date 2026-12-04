import type { Env } from "../bindings";
import { all, first, run, nowIso } from "../db";
import { newId } from "../ids";
import { INCIDENT_DAY_SQL } from "./incidentDaySql";
import { callStructured } from "./llm";
import { roadRoute } from "./routing";
import { getIncidentsInBox } from "../escalationIncidents";
import { effectiveReadScope } from "../routes/incidents";
import { AFRICA_GEO_COUNTRIES } from "./africaGeo";
import { CONFLICT_GAZETTEER } from "./conflictGazetteer";
import placesJson from "../data/africaPlaces.json";
import { buildTaskMap, RISK_LEVELS, type Callout, type MapIncident, type RiskLevel, type RiskSegment, type Severity } from "./taskMap";
import { CLASS_INFO, classify, type IncidentClass } from "./incidentClass";
import { notify } from "./notifications";
import { executeAnalysis } from "./afrIntelAnalysis";

/**
 * AfrIntel tasks: work the analyst asks for in words ("create a route from Nairobi to Mandera and populate incidents
 * within 3 km on each side, annotate the major incidents, give me the map") that AfrIntel carries out and delivers to
 * the bell. Two kinds so far:
 *
 *   route_corridor  a road route between places (with stops), and every incident within a distance of the road
 *   area            every incident within a distance of a place
 *   analysis        a situation analysis of a country over a period (lib/afrIntelAnalysis.ts): developments,
 *                   patterns and scenarios with a map and charts, delivered as a report page
 *   presentation    the same analysis made into a strategic slide deck: the data, risk map, incident map,
 *                   infographics, scenarios, implications and recommendations, which the page previews (animated,
 *                   in the asker's brand colours and logo) and downloads as an animated PowerPoint
 *
 * Incidents come from the asker's own incident database, scoped exactly as their incident list is (never another
 * client's), and from the Lens's own monitoring. Each is measured from the road: distance, side, and how far along
 * the route it lies. The most serious are numbered and described; the whole is drawn as a titled map with north
 * arrow, scale bar and legend (lib/taskMap.ts), and the asker is notified.
 */

export interface TaskPlace {
  name: string;
  country: string | null;
  lat: number | null;
  lng: number | null;
}
export interface TaskSpec {
  kind: "route_corridor" | "area" | "analysis" | "presentation";
  title: string | null;
  /** Presentation: who it is for ("the board", "donor coordination meeting"), if said. */
  audience?: string | null;
  /** Analysis: the countries (ISO alpha-2) and an optional focus ("RSF drone campaign", "El Fasher"). */
  countries?: string[];
  focus?: string | null;
  from: TaskPlace | null;
  to: TaskPlace | null;
  via: TaskPlace[];
  center: TaskPlace | null;
  bufferKm: number;
  radiusKm: number;
  /** Look-back in days; null for every record. */
  days: number | null;
  annotate: number;
}

export interface TaskIncident {
  n: number | null;
  source: "database" | "lens";
  id: string;
  date: string | null;
  lat: number;
  lon: number;
  distanceKm: number;
  chainageKm: number | null;
  side: "left" | "right" | null;
  severity: Severity;
  /** The kind of incident, which gives its colour on the map. */
  cls: IncidentClass;
  place: string;
  type: string;
  description: string;
  deaths: number;
  injured: number;
  abducted: number;
  url: string | null;
}

export interface TaskResult {
  /** "analysis" for a situation report; a map otherwise. */
  kind?: "map" | "analysis" | "presentation";
  title: string;
  subtitle: string;
  summary: string;
  stats: string[];
  routeKm: number | null;
  durationH: number | null;
  provider: string | null;
  incidents: TaskIncident[];
  counts: { total: number; database: number; lens: number; bySeverity: Record<Severity, number>; byKind?: Partial<Record<IncidentClass, number>> };
  /** Overall risk rating and why; the route's risk stretch by stretch. */
  risk?: { level: RiskLevel; rationale: string } | null;
  riskProfile?: RiskSegment[];
}

export interface AfrTask {
  id: string;
  owner: string;
  request: string;
  spec: TaskSpec;
  status: "queued" | "running" | "done" | "failed";
  error: string | null;
  result: TaskResult | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

// ── What Assist can ask for ──────────────────────────────────────────────

const placeSchema = {
  type: ["object", "null"],
  properties: {
    name: { type: "string" },
    country: { type: ["string", "null"], description: "ISO 3166-1 alpha-2 code." },
    lat: { type: ["number", "null"] },
    lng: { type: ["number", "null"] },
  },
  required: ["name", "country", "lat", "lng"],
};
export const TASK_SCHEMA = {
  type: ["object", "null"],
  description:
    "Fill when the analyst asks AfrIntel to make and deliver a product: a route (road corridor) with the incidents along it, the incidents around a place, as a map; an analysis of a country's conflict or security situation over a period with graphs and maps; or a presentation (PowerPoint, slide deck, slides, briefing deck) on a country's or region's situation. Otherwise null.",
  properties: {
    kind: { type: "string", enum: ["route_corridor", "area", "analysis", "presentation"] },
    countries: { type: "array", items: { type: "string" }, description: "Analysis or presentation: ISO 3166-1 alpha-2 codes of the countries (Sudan = SD; a region such as the Horn of Africa = its countries, at most 8)." },
    focus: { type: ["string", "null"], description: "Analysis or presentation: a focus the analyst named (a region, town, actor or theme), else null." },
    audience: { type: ["string", "null"], description: "Presentation: who it is for, if said (the board, donors, a client's security team), else null." },
    title: { type: ["string", "null"], description: "A clear map title if the analyst gave or implied one, else null." },
    from: placeSchema,
    to: placeSchema,
    via: { type: "array", items: placeSchema, description: "Places the route must pass through, in order." },
    center: placeSchema,
    buffer_km: { type: "number", description: "Distance each side of the road, in km (default 5)." },
    radius_km: { type: "number", description: "Radius around the place for an area task, in km (default 25)." },
    days: { type: ["integer", "null"], description: "Look-back in days if stated (6 months = 183). For a map, 365 if not stated, null only if they ask for all records. For an analysis, 7 (the past week) if not stated. For a presentation, 30 if not stated (at most 365)." },
    annotate: { type: "integer", description: "How many major incidents to annotate on the map with a text box (default 8, at most 12)." },
  },
  required: ["kind", "title", "countries", "focus", "audience", "from", "to", "via", "center", "buffer_km", "radius_km", "days", "annotate"],
};

/** Turns Assist's answer into a task spec, or null when it is not a usable task. */
export function specFrom(raw: unknown): TaskSpec | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || (r.kind !== "route_corridor" && r.kind !== "area" && r.kind !== "analysis" && r.kind !== "presentation")) return null;
  const place = (p: unknown): TaskPlace | null => {
    const o = p as Record<string, unknown> | null;
    if (!o || typeof o.name !== "string" || !o.name.trim()) return null;
    return { name: o.name.trim(), country: typeof o.country === "string" && /^[A-Za-z]{2}$/.test(o.country) ? o.country.toUpperCase() : null, lat: typeof o.lat === "number" ? o.lat : null, lng: typeof o.lng === "number" ? o.lng : null };
  };
  const spec: TaskSpec = {
    kind: r.kind,
    title: typeof r.title === "string" && r.title.trim() ? r.title.trim().slice(0, 120) : null,
    from: place(r.from),
    to: place(r.to),
    via: Array.isArray(r.via) ? (r.via.map(place).filter(Boolean) as TaskPlace[]).slice(0, 8) : [],
    center: place(r.center),
    bufferKm: Math.min(50, Math.max(0.1, Number(r.buffer_km) || 5)),
    radiusKm: Math.min(500, Math.max(0.5, Number(r.radius_km) || 25)),
    days: r.days === null ? null : Math.min(3650, Math.max(1, Math.round(Number(r.days) || 365))),
    annotate: Math.min(12, Math.max(0, Math.round(Number(r.annotate ?? 8)))),
  };
  if (spec.kind === "analysis") {
    spec.countries = (Array.isArray(r.countries) ? r.countries : []).map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)).slice(0, 4);
    spec.focus = typeof r.focus === "string" && r.focus.trim() ? r.focus.trim().slice(0, 80) : null;
    spec.days = r.days == null ? 7 : Math.min(90, Math.max(1, Math.round(Number(r.days) || 7)));
    return spec.countries.length ? spec : null;
  }
  if (spec.kind === "presentation") {
    spec.countries = (Array.isArray(r.countries) ? r.countries : []).map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)).slice(0, 8);
    spec.focus = typeof r.focus === "string" && r.focus.trim() ? r.focus.trim().slice(0, 80) : null;
    spec.audience = typeof r.audience === "string" && r.audience.trim() ? r.audience.trim().slice(0, 80) : null;
    spec.days = r.days == null ? 30 : Math.min(365, Math.max(1, Math.round(Number(r.days) || 30)));
    return spec.countries.length ? spec : null;
  }
  if (spec.kind === "route_corridor" && (!spec.from || !spec.to)) return null;
  if (spec.kind === "area" && !spec.center) return null;
  return spec;
}

// ── Places ───────────────────────────────────────────────────────────────

const GEONAMES = placesJson as unknown as [string, string, number, number, number][];
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Finds a named place: the platform's gazetteer and GeoNames first (the most populous match), then the model's own
 *  coordinates. */
export function locate(p: TaskPlace): { lat: number; lon: number; name: string } {
  const n = norm(p.name.replace(/,.*$/, ""));
  const gaz = CONFLICT_GAZETTEER.find((g) => (!p.country || g.country === p.country) && [g.name, ...(g.aliases ?? [])].some((a) => norm(a) === n));
  if (gaz) return { lat: gaz.lat, lon: gaz.lon, name: p.name };
  const hits = GEONAMES.filter((g) => (!p.country || g[1] === p.country) && norm(g[0]) === n).sort((a, b) => b[4] - a[4]);
  if (hits.length) return { lat: hits[0][2], lon: hits[0][3], name: p.name };
  if (p.lat != null && p.lng != null && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180) return { lat: p.lat, lon: p.lng, name: p.name };
  throw new Error(`Could not find "${p.name}" on the map. Try the full name or add the country.`);
}

// ── Geometry ─────────────────────────────────────────────────────────────

const RAD = Math.PI / 180;
export function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const h = Math.sin(((bLat - aLat) * RAD) / 2) ** 2 + Math.cos(aLat * RAD) * Math.cos(bLat * RAD) * Math.sin(((bLon - aLon) * RAD) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface RouteIndex {
  pts: [number, number][]; // [lng, lat]
  cum: number[]; // km along the route at each point
  cells: Map<string, number[]>; // segment start indexes by grid cell
  cell: number;
  lengthKm: number;
}

/** Thins the route to points about 250 m apart and indexes its segments on a grid, for fast measuring. */
export function indexRoute(coords: [number, number][], bufferKm: number): RouteIndex {
  const pts: [number, number][] = [];
  for (const c of coords) if (!pts.length || haversineKm(pts[pts.length - 1][1], pts[pts.length - 1][0], c[1], c[0]) >= 0.25) pts.push(c);
  if (coords.length && pts[pts.length - 1] !== coords[coords.length - 1]) pts.push(coords[coords.length - 1]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversineKm(pts[i - 1][1], pts[i - 1][0], pts[i][1], pts[i][0]));
  const cell = Math.max(0.05, (bufferKm / 111) * 2);
  const cells = new Map<string, number[]>();
  const pad = bufferKm / 111 + 0.01;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const x0 = Math.floor((Math.min(a[0], b[0]) - pad / Math.cos(a[1] * RAD)) / cell), x1 = Math.floor((Math.max(a[0], b[0]) + pad / Math.cos(a[1] * RAD)) / cell);
    const y0 = Math.floor((Math.min(a[1], b[1]) - pad) / cell), y1 = Math.floor((Math.max(a[1], b[1]) + pad) / cell);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = `${x}:${y}`;
      const list = cells.get(key);
      if (list) list.push(i);
      else cells.set(key, [i]);
    }
  }
  return { pts, cum, cells, cell, lengthKm: cum[cum.length - 1] ?? 0 };
}

/** Distance from the road, how far along it, and which side (in the direction of travel). Null if not near. */
export function measure(ix: RouteIndex, lat: number, lon: number): { distanceKm: number; chainageKm: number; side: "left" | "right" } | null {
  const segs = ix.cells.get(`${Math.floor(lon / ix.cell)}:${Math.floor(lat / ix.cell)}`);
  if (!segs) return null;
  let best: { distanceKm: number; chainageKm: number; side: "left" | "right" } | null = null;
  const kx = 111.32 * Math.cos(lat * RAD);
  const ky = 110.57;
  for (const i of segs) {
    const [a, b] = [ix.pts[i], ix.pts[i + 1]];
    const ax = (a[0] - lon) * kx, ay = (a[1] - lat) * ky, bx = (b[0] - lon) * kx, by = (b[1] - lat) * ky;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const qx = ax + t * dx, qy = ay + t * dy;
    const d = Math.hypot(qx, qy);
    if (!best || d < best.distanceKm) {
      // The point is at the origin: positive cross product of segment × (point - start) means it lies to the left.
      const cross = dx * -ay - dy * -ax;
      best = { distanceKm: d, chainageKm: ix.cum[i] + t * (ix.cum[i + 1] - ix.cum[i]), side: cross > 0 ? "left" : "right" };
    }
  }
  return best;
}

// ── Severity ─────────────────────────────────────────────────────────────

export function severityOf(raw: string | null | undefined, deaths: number, abducted = 0): Severity {
  const s = (raw ?? "").toLowerCase();
  if (/crit|extreme|severe|^5$/.test(s)) return "Critical";
  if (/high|major|^4$/.test(s)) return "High";
  if (/med|moder|^3$/.test(s)) return "Medium";
  if (/low|minor|^[12]$/.test(s)) return deaths >= 3 ? "High" : "Low";
  return deaths >= 10 || abducted >= 10 ? "Critical" : deaths >= 3 ? "High" : deaths >= 1 || abducted >= 1 ? "Medium" : "Low";
}
const SEV_RANK: Record<Severity, number> = { Critical: 3, High: 2, Medium: 1, Low: 0 };
const score = (i: TaskIncident) => SEV_RANK[i.severity] * 100 + i.deaths * 5 + i.injured + i.abducted * 4 + (i.source === "lens" ? 3 : 0);

// ── Storage ──────────────────────────────────────────────────────────────

let ready = new WeakSet<object>();
export function resetTaskTable(): void {
  ready = new WeakSet();
}
async function ensure(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS afrintel_tasks (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, request TEXT NOT NULL, spec TEXT NOT NULL, status TEXT NOT NULL, error TEXT,
      result TEXT, svg TEXT, created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT
    )`
  ).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_afrintel_tasks_owner ON afrintel_tasks (owner, created_at)`).run();
  // A map as edited in the viewer (text, moved callouts, notes, arrows); the original stays in svg.
  await env.DB.prepare(`ALTER TABLE afrintel_tasks ADD COLUMN svg_edited TEXT`).run().catch(() => undefined);
  // A map published by link: anyone with the link sees it, as last edited, until the owner stops sharing it.
  await env.DB.prepare(`ALTER TABLE afrintel_tasks ADD COLUMN share_token TEXT`).run().catch(() => undefined);
  await env.DB.prepare(`ALTER TABLE afrintel_tasks ADD COLUMN shared_at TEXT`).run().catch(() => undefined);
  await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_afrintel_tasks_share ON afrintel_tasks (share_token)`).run().catch(() => undefined);
  ready.add(env.DB);
}

type TaskRow = { id: string; owner: string; request: string; spec: string; status: AfrTask["status"]; error: string | null; result: string | null; created_at: string; started_at: string | null; finished_at: string | null };
const toTask = (r: TaskRow): AfrTask => ({ ...r, spec: JSON.parse(r.spec) as TaskSpec, result: r.result ? (JSON.parse(r.result) as TaskResult) : null });

export async function createTask(env: Env, owner: string, request: string, spec: TaskSpec): Promise<AfrTask> {
  await ensure(env);
  const id = newId();
  await run(env.DB, "INSERT INTO afrintel_tasks (id, owner, request, spec, status, created_at) VALUES (?,?,?,?,?,?)", [id, owner, request.slice(0, 1000), JSON.stringify(spec), "queued", nowIso()]);
  return (await getTask(env, id, owner))!;
}
export async function getTask(env: Env, id: string, owner: string): Promise<AfrTask | null> {
  await ensure(env);
  const r = await first<TaskRow>(env.DB, "SELECT id, owner, request, spec, status, error, result, created_at, started_at, finished_at FROM afrintel_tasks WHERE id = ?", [id]);
  return r && r.owner === owner ? toTask(r) : null;
}
export async function getTaskSvg(env: Env, id: string, owner: string, original = true): Promise<string | null> {
  await ensure(env);
  const r = await first<{ owner: string; svg: string | null; svg_edited: string | null }>(env.DB, "SELECT owner, svg, svg_edited FROM afrintel_tasks WHERE id = ?", [id]);
  if (!r || r.owner !== owner) return null;
  return original ? r.svg : r.svg_edited ?? r.svg;
}
/** A share token: 18 random bytes, URL-safe. */
function shareToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The map's public link token, made the first time; null when the task is not the owner's finished map. */
export async function shareTaskMap(env: Env, id: string, owner: string): Promise<{ token: string; sharedAt: string } | null> {
  await ensure(env);
  const r = await first<{ owner: string; svg: string | null; share_token: string | null; shared_at: string | null }>(env.DB, "SELECT owner, svg, share_token, shared_at FROM afrintel_tasks WHERE id = ?", [id]);
  if (!r || r.owner !== owner || !r.svg?.trimStart().startsWith("<svg")) return null;
  if (r.share_token) return { token: r.share_token, sharedAt: r.shared_at ?? nowIso() };
  const token = shareToken();
  const sharedAt = nowIso();
  await run(env.DB, "UPDATE afrintel_tasks SET share_token = ?, shared_at = ? WHERE id = ?", [token, sharedAt, id]);
  return { token, sharedAt };
}
/** The map's link, if it has one. */
export async function taskShare(env: Env, id: string, owner: string): Promise<{ token: string | null; sharedAt: string | null } | null> {
  await ensure(env);
  const r = await first<{ owner: string; share_token: string | null; shared_at: string | null }>(env.DB, "SELECT owner, share_token, shared_at FROM afrintel_tasks WHERE id = ?", [id]);
  return r && r.owner === owner ? { token: r.share_token, sharedAt: r.shared_at } : null;
}
/** Stops sharing: the link stops working; sharing again makes a new link. */
export async function unshareTaskMap(env: Env, id: string, owner: string): Promise<boolean> {
  await ensure(env);
  const r = await first<{ owner: string }>(env.DB, "SELECT owner FROM afrintel_tasks WHERE id = ?", [id]);
  if (!r || r.owner !== owner) return false;
  await run(env.DB, "UPDATE afrintel_tasks SET share_token = NULL, shared_at = NULL WHERE id = ?", [id]);
  return true;
}
/** A shared map, for its public link: the title and the map as last edited. */
export async function sharedTaskMap(env: Env, token: string): Promise<{ title: string; subtitle: string; svg: string; sharedAt: string } | null> {
  await ensure(env);
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(token)) return null;
  const r = await first<{ result: string | null; svg: string | null; svg_edited: string | null; shared_at: string | null }>(env.DB, "SELECT result, svg, svg_edited, shared_at FROM afrintel_tasks WHERE share_token = ?", [token]);
  const svg = r?.svg_edited ?? r?.svg;
  if (!r || !svg?.trimStart().startsWith("<svg")) return null;
  const result = r.result ? (JSON.parse(r.result) as { title?: string; subtitle?: string }) : {};
  return { title: result.title ?? "Map", subtitle: result.subtitle ?? "", svg, sharedAt: r.shared_at ?? "" };
}

/** Saves the map as edited, or with null goes back to the original. False when the task is not the owner's map. */
export async function saveTaskSvgEdit(env: Env, id: string, owner: string, svg: string | null): Promise<boolean> {
  await ensure(env);
  const r = await first<{ owner: string; svg: string | null }>(env.DB, "SELECT owner, svg FROM afrintel_tasks WHERE id = ?", [id]);
  if (!r || r.owner !== owner || !r.svg?.trimStart().startsWith("<svg")) return false;
  await run(env.DB, "UPDATE afrintel_tasks SET svg_edited = ? WHERE id = ?", [svg, id]);
  return true;
}
export async function listTasks(env: Env, owner: string): Promise<Omit<AfrTask, "result">[]> {
  await ensure(env);
  const rows = await all<TaskRow>(env.DB, "SELECT id, owner, request, spec, status, error, NULL AS result, created_at, started_at, finished_at FROM afrintel_tasks WHERE owner = ? ORDER BY created_at DESC LIMIT 30", [owner]);
  return rows.map(toTask);
}
export async function deleteTask(env: Env, id: string, owner: string): Promise<void> {
  await ensure(env);
  await run(env.DB, "DELETE FROM afrintel_tasks WHERE id = ? AND owner = ?", [id, owner]);
}

// ── Running ──────────────────────────────────────────────────────────────

const fmtDate = (d: Date) => d.toLocaleString("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " EAT";
const countryName = (code: string | null | undefined) => (code ? AFRICA_GEO_COUNTRIES[code]?.name ?? code : "");
const sumN = (...xs: (number | null | undefined)[]) => xs.reduce<number>((a, x) => a + (Number(x) || 0), 0);

interface DbIncident {
  id: string; occurred_date: string | null; latitude: number; longitude: number; country: string | null; province: string | null; county: string | null; city: string | null;
  suburb: string | null; precise_location: string | null; sector: string | null; tactic: string | null; actor: string | null; severity: string | null; details: string | null;
  civilian_death_child: number | null; civilian_death_female: number | null; civilian_death_male: number | null; civilian_death_unknown: number | null;
  civilian_injury_female: number | null; civilian_injury_male: number | null; civilian_injury_unknown: number | null; kidnappings_ngo: number | null;
}

/** Runs a queued task from start to finish and notifies its owner. Claims it first, so it is never run twice. */
export async function runTask(env: Env, id: string): Promise<AfrTask | null> {
  await ensure(env);
  const claimed = await env.DB.prepare("UPDATE afrintel_tasks SET status = 'running', started_at = ? WHERE id = ? AND status = 'queued' RETURNING id").bind(nowIso(), id).all();
  const row = await first<TaskRow>(env.DB, "SELECT id, owner, request, spec, status, error, result, created_at, started_at, finished_at FROM afrintel_tasks WHERE id = ?", [id]);
  if (!row) return null;
  if (!claimed.results?.length) return toTask(row);
  const task = toTask(row);
  try {
    const { result, svg } =
      task.spec.kind === "analysis" ? await executeAnalysis(env, task) : task.spec.kind === "presentation" ? await executeAnalysis(env, task, "deck") : await execute(env, task);
    await run(env.DB, "UPDATE afrintel_tasks SET status = 'done', result = ?, svg = ?, finished_at = ? WHERE id = ?", [JSON.stringify(result), svg, nowIso(), id]);
    await notify(env, task.owner, {
      kind: "afrintel_task",
      title: result.title,
      body:
        result.kind === "analysis"
          ? `${result.subtitle}. Open to read the analysis, with its map, charts and scenarios.`
          : result.kind === "presentation"
          ? `${result.subtitle}. Open to preview the slides, set your brand colours and logo, and download the animated PowerPoint.`
          : `${result.counts.total} incident${result.counts.total === 1 ? "" : "s"} mapped${result.routeKm ? ` along ${Math.round(result.routeKm).toLocaleString()} km of road` : ""}${result.risk ? `; overall risk ${result.risk.level.toLowerCase()}` : ""}. Open to see and download the map.`,
      linkKind: "afrintel_task",
      linkId: id,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await run(env.DB, "UPDATE afrintel_tasks SET status = 'failed', error = ?, finished_at = ? WHERE id = ?", [msg.slice(0, 500), nowIso(), id]);
    await notify(env, task.owner, { kind: "afrintel_task", title: "AfrIntel could not finish a task", body: `"${task.request.slice(0, 120)}": ${msg}`, linkKind: "afrintel_task", linkId: id });
  }
  return getTask(env, id, task.owner);
}

/** The schedule's safety net: runs a task whose page was closed before it started. */
export async function runWaitingTasks(env: Env): Promise<number> {
  await ensure(env);
  await run(env.DB, "UPDATE afrintel_tasks SET status = 'queued' WHERE status = 'running' AND started_at < ?", [new Date(Date.now() - 15 * 60_000).toISOString()]);
  const waiting = await all<{ id: string }>(env.DB, "SELECT id FROM afrintel_tasks WHERE status = 'queued' AND created_at < ? ORDER BY created_at LIMIT 2", [new Date(Date.now() - 90_000).toISOString()]);
  for (const w of waiting) await runTask(env, w.id);
  return waiting.length;
}

async function execute(env: Env, task: AfrTask): Promise<{ result: TaskResult; svg: string }> {
  const spec = task.spec;
  const now = new Date();
  const since = spec.days ? new Date(now.getTime() - spec.days * 86_400_000).toISOString().slice(0, 10) : null;

  // 1. Where: the route, or the circle.
  let route: [number, number][] | null = null;
  let routeKm: number | null = null;
  let durationH: number | null = null;
  let provider: string | null = null;
  let ix: RouteIndex | null = null;
  const endpoints: { lat: number; lon: number; label: string; tag: string }[] = [];
  let circle: { lat: number; lon: number; km: number } | null = null;
  const reach = spec.kind === "route_corridor" ? spec.bufferKm : spec.radiusKm;
  const countries = new Set<string>();
  if (spec.kind === "route_corridor") {
    const stops = [spec.from!, ...spec.via, spec.to!];
    const located = stops.map(locate);
    stops.forEach((s) => s.country && countries.add(s.country));
    const r = await roadRoute(located.map((l) => [l.lat, l.lon] as [number, number]), "driving");
    route = r.coordinates;
    routeKm = r.distanceMeters / 1000;
    durationH = r.durationSeconds / 3600;
    provider = r.provider;
    ix = indexRoute(route, spec.bufferKm);
    endpoints.push({ lat: located[0].lat, lon: located[0].lon, label: located[0].name, tag: "A" }, { lat: located[located.length - 1].lat, lon: located[located.length - 1].lon, label: located[located.length - 1].name, tag: "B" });
  } else {
    const c = locate(spec.center!);
    if (spec.center!.country) countries.add(spec.center!.country);
    circle = { lat: c.lat, lon: c.lon, km: spec.radiusKm };
    endpoints.push({ lat: c.lat, lon: c.lon, label: c.name, tag: "●" });
  }

  // 2. The box to search.
  const lats = route ? route.map((p) => p[1]) : [circle!.lat];
  const lons = route ? route.map((p) => p[0]) : [circle!.lon];
  const padLat = reach / 110 + 0.02;
  const padLon = reach / (111 * Math.cos(((Math.min(...lats) + Math.max(...lats)) / 2) * RAD)) + 0.02;
  const box = { minLat: Math.min(...lats) - padLat, maxLat: Math.max(...lats) + padLat, minLon: Math.min(...lons) - padLon, maxLon: Math.max(...lons) + padLon };
  const where = (lat: number, lon: number) => {
    if (ix) return measure(ix, lat, lon);
    const d = haversineKm(circle!.lat, circle!.lon, lat, lon);
    return { distanceKm: d, chainageKm: null as number | null, side: null as "left" | "right" | null };
  };

  // 3. The asker's incidents, scoped as their incident list is, and the Lens's monitoring.
  const user = await first<{ role: string }>(env.DB, "SELECT role FROM users WHERE id = ?", [task.owner]);
  const scope = await effectiveReadScope(env.DB, user?.role ?? "client", task.owner);
  const conds = ["latitude BETWEEN ? AND ?", "longitude BETWEEN ? AND ?"];
  const params: unknown[] = [box.minLat, box.maxLat, box.minLon, box.maxLon];
  if (since) {
    conds.push(`${INCIDENT_DAY_SQL} >= ?`);
    params.push(since);
  }
  if (scope) {
    conds.push(`owner_id IN (${scope.map(() => "?").join(",")})`);
    params.push(...scope);
  }
  let dbRows: DbIncident[] = [];
  try {
    dbRows = await all<DbIncident>(
      env.DB,
      `SELECT id, occurred_date, latitude, longitude, country, province, county, city, suburb, precise_location, sector, tactic, actor, severity, details,
              civilian_death_child, civilian_death_female, civilian_death_male, civilian_death_unknown, civilian_injury_female, civilian_injury_male, civilian_injury_unknown, kidnappings_ngo
         FROM incidents WHERE ${conds.join(" AND ")} LIMIT 20000`,
      params
    );
  } catch (err) {
    console.error("[afrintel task] incident database unavailable", err);
  }
  const found: TaskIncident[] = [];
  for (const r of dbRows) {
    if (r.latitude == null || r.longitude == null) continue;
    const m = where(r.latitude, r.longitude);
    if (!m || m.distanceKm > reach) continue;
    const deaths = sumN(r.civilian_death_child, r.civilian_death_female, r.civilian_death_male, r.civilian_death_unknown);
    const abducted = Number(r.kidnappings_ngo) || 0;
    found.push({
      n: null, source: "database", id: r.id, date: r.occurred_date, lat: r.latitude, lon: r.longitude, ...m,
      severity: severityOf(r.severity, deaths, abducted),
      cls: classify({ ids: [r.tactic, r.sector], text: [r.tactic, r.sector, r.details] }),
      place: [r.precise_location, r.suburb, r.city, r.county, r.province].filter(Boolean).slice(0, 2).join(", ") || countryName(r.country),
      type: [r.tactic, r.sector].filter(Boolean).join(" · ") || "Incident",
      description: (r.details ?? "").replace(/\s+/g, " ").trim().slice(0, 600),
      deaths, injured: sumN(r.civilian_injury_female, r.civilian_injury_male, r.civilian_injury_unknown), abducted, url: null,
    });
    if (r.country) countries.add(r.country);
  }
  const lens = await getIncidentsInBox(env, box, { history: true, since, limit: 2000 }).catch(() => []);
  for (const i of lens) {
    const m = where(i.lat, i.lon);
    if (!m || m.distanceKm > reach) continue;
    // The same event already in the asker's database is kept once, from their database.
    if (found.some((f) => f.source === "database" && f.date && i.lastEventDate && Math.abs(Date.parse(f.date) - Date.parse(i.lastEventDate)) <= 86_400_000 && haversineKm(f.lat, f.lon, i.lat, i.lon) <= 3)) continue;
    const deaths = i.fatalitiesMax ?? 0;
    found.push({
      n: null, source: "lens", id: i.id, date: i.lastEventDate ?? i.firstEventDate, lat: i.lat, lon: i.lon, ...m,
      severity: i.level === "critical" ? "Critical" : i.level === "elevated" ? "High" : "Medium",
      cls: i.terrorism ? "terrorism" : classify({ ids: i.indicators.map((x) => x.id), text: [i.headline, i.summary] }),
      place: i.locationLabel ? `${i.locationLabel}, ${i.countryName}` : i.countryName,
      type: i.terrorism ? "Terrorism" : "Conflict escalation",
      description: [i.headline, i.summary].filter(Boolean).join(". ").replace(/\s+/g, " ").slice(0, 600),
      deaths, injured: 0, abducted: 0, url: i.sources[0]?.url ?? null,
    });
    countries.add(i.countryCode);
  }
  found.sort((a, b) => (a.chainageKm ?? a.distanceKm) - (b.chainageKm ?? b.distanceKm));

  // 4. The major incidents, numbered along the route.
  const major = [...found].sort((a, b) => score(b) - score(a)).slice(0, spec.annotate);
  major.sort((a, b) => (a.chainageKm ?? a.distanceKm) - (b.chainageKm ?? b.distanceKm));
  major.forEach((m, i) => (m.n = i + 1));

  // 5. Towns along the way, spread out.
  const towns: { lat: number; lon: number; name: string }[] = [];
  const spacing = Math.max(15, (routeKm ?? spec.radiusKm * 2) / 12);
  const candidates = GEONAMES.filter((g) => g[2] >= box.minLat && g[2] <= box.maxLat && g[3] >= box.minLon && g[3] <= box.maxLon).sort((a, b) => b[4] - a[4]);
  for (const g of candidates) {
    if (towns.length >= 16) break;
    const m = where(g[2], g[3]);
    if (!m || m.distanceKm > Math.max(15, reach * 3)) continue;
    if ([...towns, ...endpoints].some((t) => haversineKm(t.lat, t.lon, g[2], g[3]) < spacing)) continue;
    towns.push({ lat: g[2], lon: g[3], name: g[0] });
  }

  // 6. Statistics.
  const bySeverity: Record<Severity, number> = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  const byKind: Partial<Record<IncidentClass, number>> = {};
  for (const f of found) {
    bySeverity[f.severity]++;
    byKind[f.cls] = (byKind[f.cls] ?? 0) + 1;
  }
  const deaths = found.reduce((a, f) => a + f.deaths, 0);
  const abducted = found.reduce((a, f) => a + f.abducted, 0);
  const dbCount = found.filter((f) => f.source === "database").length;
  const placeName = (p: TaskPlace | null) => p?.name ?? "";
  const period = spec.days ? `${spec.days === 365 ? "past 12 months" : `past ${spec.days} days`} (since ${new Date(since!).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })})` : "all recorded incidents";
  const stats: string[] = [];
  if (routeKm) stats.push(`Route: ${Math.round(routeKm).toLocaleString()} km by road, about ${Math.round(durationH ?? 0)} h driving.`);
  stats.push(`${found.length} incident${found.length === 1 ? "" : "s"} within ${spec.kind === "route_corridor" ? `${spec.bufferKm} km of the road` : `${spec.radiusKm} km of ${placeName(spec.center)}`} — ${dbCount} from your database, ${found.length - dbCount} from the Lens's monitoring.`);
  const kinds = Object.entries(byKind).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${CLASS_INFO[k as IncidentClass].label.toLowerCase()} ${n}`);
  if (kinds.length) stats.push(`Most common: ${kinds.join(", ")}.`);
  stats.push(`Severity: Critical ${bySeverity.Critical} · High ${bySeverity.High} · Medium ${bySeverity.Medium} · Low ${bySeverity.Low}.`);
  if (deaths || abducted) stats.push(`Recorded: ${deaths} killed${abducted ? `, ${abducted} abducted` : ""}.`);

  // 7. Risk: stretch by stretch along a route, from how many incidents, how serious and how recent.
  const riskProfile = ix && routeKm ? riskAlong(found, routeKm, now) : [];
  const fallbackRisk = riskProfile.length ? overallFromProfile(riskProfile) : levelFor(found.reduce((a, f) => a + weight(f, now), 0) / Math.max(1, (Math.PI * spec.radiusKm ** 2) / 2500));
  if (riskProfile.length) {
    const worst = riskProfile.filter((s) => s.level === "Extreme" || s.level === "High");
    if (worst.length) {
      const named = (km: number) => {
        const near = [...towns, ...endpoints.map((e) => ({ ...e, name: e.label }))].map((t) => ({ t, m: measure(ix!, t.lat, t.lon) })).filter((x) => x.m).sort((a, b) => Math.abs(a.m!.chainageKm - km) - Math.abs(b.m!.chainageKm - km))[0];
        return near ? ` (around ${near.t.name})` : "";
      };
      const top = [...worst].sort((a, b) => b.count - a.count)[0];
      stats.push(`Highest-risk stretch: km ${Math.round(top.fromKm)}–${Math.round(top.toKm)}${named((top.fromKm + top.toKm) / 2)}, ${top.count} incidents.`);
    }
  }

  // 8. Callout text for the major incidents, the risk rating and an assessment, written by the analyst model.
  const title =
    spec.title ??
    (spec.kind === "route_corridor"
      ? `Security incidents within ${spec.bufferKm} km of the ${placeName(spec.from)}–${placeName(spec.to)} road`
      : `Security incidents within ${spec.radiusKm} km of ${placeName(spec.center)}`);
  const ai = major.length || found.length ? await describe(env, title, period, stats, major, found, riskProfile, fallbackRisk).catch(() => null) : null;
  const shortDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "Date unknown");
  const toll = (m: TaskIncident) => [m.deaths && `${m.deaths} killed`, m.injured && `${m.injured} injured`, m.abducted && `${m.abducted} abducted`].filter(Boolean).join(" · ");
  const callouts: Callout[] = major.map((m) => {
    const a = ai?.callouts.find((l) => l.n === m.n);
    return { n: m.n!, lat: m.lat, lon: m.lon, cls: m.cls, severity: m.severity, date: shortDate(m.date), place: a?.place || m.place, text: a?.text || m.description.slice(0, 170) || m.type, toll: toll(m) };
  });
  const risk = { level: ai && RISK_LEVELS.includes(ai.risk_level) ? ai.risk_level : fallbackRisk, rationale: ai?.risk_rationale ?? "" };
  const summary = ai?.assessment ?? (found.length ? "" : `No incidents were recorded within ${reach} km in the period.`);

  const names = [...countries].map(countryName).filter(Boolean);
  const subtitle = `${[...new Set(names)].join(" / ")}${names.length ? " · " : ""}${period} · ${found.length} incidents${routeKm ? ` · ${Math.round(routeKm).toLocaleString()} km route` : ""}`;
  const footer = `Sources: your incident database (${dbCount}) and the Lens's monitoring of open sources (${found.length - dbCount}). Road route: ${provider ?? "—"}, © OpenStreetMap contributors. Distances measured from the road centreline; incidents located only to a country are left out. Colour shows the kind of incident and size its severity (as recorded, or from the toll). Route risk weighs each stretch's incidents by severity and how recent they are. Produced by AfrIntel on ${fmtDate(now)} at the request: "${task.request.slice(0, 160)}".`;

  const result: TaskResult = {
    title, subtitle, summary, stats, routeKm, durationH, provider,
    incidents: found.slice(0, 3000),
    counts: { total: found.length, database: dbCount, lens: found.length - dbCount, bySeverity, byKind },
    risk, riskProfile,
  };
  const svg = buildTaskMap({
    title, subtitle, route, bufferKm: spec.bufferKm, circle, endpoints, towns,
    incidents: found.map((f): MapIncident => ({ lat: f.lat, lon: f.lon, severity: f.severity, source: f.source, cls: f.cls })),
    callouts, riskProfile, risk, routeKm, summary, stats, footer,
  });
  return { result, svg };
}

// ── Risk ─────────────────────────────────────────────────────────────────

const SEV_WEIGHT: Record<Severity, number> = { Critical: 6, High: 3, Medium: 1.5, Low: 0.7 };
/** An incident's weight: how serious, discounted by age. */
export function weight(i: Pick<TaskIncident, "severity" | "date">, now: Date): number {
  const age = i.date ? (now.getTime() - Date.parse(i.date)) / 86_400_000 : 400;
  return SEV_WEIGHT[i.severity] * (age <= 30 ? 1 : age <= 90 ? 0.7 : age <= 365 ? 0.45 : 0.25);
}
/** Weight per 25 km of road (or per comparable area) to a level. */
export function levelFor(per25: number): RiskLevel {
  return per25 >= 8 ? "Extreme" : per25 >= 3 ? "High" : per25 >= 0.8 ? "Moderate" : "Low";
}
/** The route cut into stretches of about 25 km (8 to 40 of them), each rated. */
export function riskAlong(found: TaskIncident[], routeKm: number, now: Date): RiskSegment[] {
  const n = Math.min(40, Math.max(8, Math.round(routeKm / 25)));
  const len = routeKm / n;
  const segs: RiskSegment[] = Array.from({ length: n }, (_, i) => ({ fromKm: i * len, toKm: (i + 1) * len, level: "Low" as RiskLevel, count: 0 }));
  const w = new Array(n).fill(0);
  for (const f of found) {
    if (f.chainageKm == null) continue;
    const k = Math.min(n - 1, Math.max(0, Math.floor(f.chainageKm / len)));
    segs[k].count++;
    w[k] += weight(f, now);
  }
  // A stretch's rating also feels its neighbours a little, so one quiet stretch between two bad ones is not "low".
  segs.forEach((s, k) => (s.level = levelFor(((w[k] + 0.35 * ((w[k - 1] ?? 0) + (w[k + 1] ?? 0))) * 25) / len)));
  return segs;
}
/** The route's overall level: the worst level that covers at least a sixth of it, or Extreme anywhere on 10%. */
export function overallFromProfile(p: RiskSegment[]): RiskLevel {
  const share = (lv: RiskLevel[]) => p.filter((s) => lv.includes(s.level)).length / p.length;
  if (share(["Extreme"]) >= 0.1) return "Extreme";
  if (share(["Extreme", "High"]) >= 1 / 6) return "High";
  if (share(["Extreme", "High", "Moderate"]) >= 1 / 6) return "Moderate";
  return p.some((s) => s.level !== "Low") ? "Moderate" : "Low";
}

async function describe(
  env: Env, title: string, period: string, stats: string[], major: TaskIncident[], all: TaskIncident[], profile: RiskSegment[], computed: RiskLevel
): Promise<{ callouts: { n: number; place: string; text: string }[]; risk_level: RiskLevel; risk_rationale: string; assessment: string } | null> {
  const r = await callStructured<{ callouts: { n: number; place: string; text: string }[]; risk_level: RiskLevel; risk_rationale: string; assessment: string }>(env, {
    role: "analyst",
    feature: "afrintel task",
    system: "You are a senior security analyst writing the annotations, risk rating and assessment for a route or area security map for humanitarian and commercial travel planning. Use only the incidents given. Neutral, precise, attributed, no invention.",
    user: `MAP: ${title}\nPERIOD: ${period}\n${stats.join("\n")}\n${profile.length ? `\nRISK BY STRETCH (computed from incident count, severity and recency): ${profile.map((s) => `km ${Math.round(s.fromKm)}-${Math.round(s.toKm)}: ${s.level} (${s.count})`).join("; ")}\nCOMPUTED OVERALL: ${computed}\n` : `\nCOMPUTED OVERALL RISK: ${computed}\n`}\nMAJOR INCIDENTS (annotated on the map):\n${major.map((m) => `${m.n}. ${m.date ?? "date unknown"} | ${m.place} | km ${m.chainageKm?.toFixed(0) ?? "-"} ${m.side ?? ""} | ${m.severity} | ${CLASS_INFO[m.cls].label} | ${m.type} | killed ${m.deaths}, injured ${m.injured}, abducted ${m.abducted} | ${m.description}`).join("\n")}\n\nALL INCIDENTS (date | km along route | place | kind | severity):\n${all.slice(0, 250).map((m) => `${m.date ?? "-"} | ${m.chainageKm?.toFixed(0) ?? "-"} | ${m.place} | ${CLASS_INFO[m.cls].label} | ${m.severity}`).join("\n")}\n\nFor each numbered incident write a callout: "place", the precise place in at most 40 characters (town, district), and "text", what happened in at most 150 characters (who did what to whom, how), without the date or the toll, which the map shows. Then give the overall risk level for movement (Extreme, High, Moderate or Low; keep the computed level unless the incidents clearly justify another) and a rationale of at most 2 sentences. Then an assessment of 4-6 sentences: where the risk concentrates (by km and town), the main threats by kind and who is behind them, any trend over the period, and what it means for movement on this road or in this area.`,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["callouts", "risk_level", "risk_rationale", "assessment"],
      properties: {
        callouts: { type: "array", items: { type: "object", additionalProperties: false, required: ["n", "place", "text"], properties: { n: { type: "integer" }, place: { type: "string" }, text: { type: "string" } } } },
        risk_level: { type: "string", enum: RISK_LEVELS },
        risk_rationale: { type: "string" },
        assessment: { type: "string" },
      },
    },
    toolName: "annotate_map",
    toolDescription: "Write the map's callouts, risk rating and assessment.",
    maxTokens: 3000,
  });
  return r?.data ?? null;
}
