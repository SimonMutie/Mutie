import type { Env } from "../bindings";
import placesJson from "../data/africaPlaces.json";
import { roadRoute } from "./routing";
import type { ConflictPicture, PictureEscalation, ActorGroup } from "./conflictPicture";
import { NOT_RISK } from "./conflictPicture";

/**
 * Travel risk for the digest: the key road corridors of the country (or, for the Africa digest, the riskiest across
 * the continent), each on its real road line from OpenStreetMap routing, rated from the incidents the Lens recorded
 * within 10 km of the road over the past 7 days (and the 7 before, for the trend) and from the escalations near it.
 * Each corridor gets a rating, a trend, where along the road the incidents were, the threats on it and advice; each
 * area (state or province) gets a rating too.
 *
 * Road lines are fetched once and kept (road_corridors); a corridor not fetched yet is drawn straight and said to be
 * approximate. Ratings are measurements of recorded incidents, not forecasts, and only as complete as the data.
 */

type Place = [string, string, number, number, number];
const PLACES = placesJson as unknown as Place[];
export type TravelLevel = "Extreme" | "High" | "Moderate" | "Low";
export const TRAVEL_ORDER: TravelLevel[] = ["Extreme", "High", "Moderate", "Low"];

/** Key road corridors, as towns along the way (first and last are the ends). */
export const CORRIDORS: Record<string, string[][]> = {
  SS: [["Juba", "Nimule"], ["Juba", "Yei"], ["Juba", "Bor"], ["Juba", "Torit", "Kapoeta"], ["Juba", "Mundri", "Rumbek"], ["Rumbek", "Wau"], ["Wau", "Aweil"], ["Malakal", "Renk"]],
  SD: [["Port Sudan", "Atbara"], ["Kosti", "El Obeid"], ["El Obeid", "Kadugli"], ["Port Sudan", "Kassala"], ["Kassala", "Al Qadarif"], ["Al Qadarif", "Wad Medani"], ["Kosti", "Wad Medani"], ["Atbara", "Shendi"]],
  ET: [["Addis Ababa", "Nazrēt", "Dire Dawa"], ["Addis Ababa", "Debre Markos", "Bahir Dar"], ["Bahir Dar", "Gondar"], ["Addis Ababa", "Hawassa"], ["Addis Ababa", "Dessie", "Mek'ele"], ["Addis Ababa", "Jimma"], ["Addis Ababa", "Nekemte"]],
  SO: [["Mogadishu", "Afgooye", "Baidoa"], ["Mogadishu", "Jawhar", "Beledweyne"], ["Gaalkacyo", "Garoowe"], ["Garoowe", "Bosaso"], ["Mogadishu", "Marka"], ["Kismayo", "Jilib"]],
  KE: [["Nairobi", "Mombasa"], ["Nairobi", "Nakuru", "Eldoret"], ["Nairobi", "Thika", "Garissa"], ["Isiolo", "Marsabit", "Moyale"], ["Garissa", "Wajir", "Mandera"], ["Kitale", "Lodwar"], ["Malindi", "Lamu"]],
  UG: [["Kampala", "Gulu"], ["Gulu", "Arua"], ["Kampala", "Mbarara"], ["Kampala", "Jinja", "Mbale"], ["Soroti", "Moroto"], ["Mbarara", "Kasese"]],
  NG: [["Abuja", "Kaduna"], ["Kaduna", "Kano"], ["Maiduguri", "Damaturu", "Potiskum"], ["Abuja", "Lokoja"], ["Lagos", "Ibadan"], ["Sokoto", "Gusau"], ["Kano", "Katsina"], ["Jos", "Bauchi"]],
  ML: [["Bamako", "Ségou"], ["Ségou", "Mopti"], ["Mopti", "Gao"], ["Bamako", "Sikasso"], ["Gao", "Ménaka"], ["Bamako", "Kayes"]],
  BF: [["Ouagadougou", "Kaya"], ["Ouagadougou", "Fada N'gourma"], ["Ouagadougou", "Bobo-Dioulasso"], ["Ouagadougou", "Ouahigouya"], ["Kaya", "Dori"]],
  NE: [["Niamey", "Tillabéri"], ["Niamey", "Dosso"], ["Zinder", "Diffa"], ["Maradi", "Zinder"], ["Niamey", "Tahoua"]],
  CD: [["Goma", "Butembo"], ["Butembo", "Beni"], ["Beni", "Bunia"], ["Bukavu", "Uvira"], ["Goma", "Bukavu"]],
  CF: [["Bangui", "Bambari"], ["Bangui", "Bouar"], ["Bambari", "Bria"]],
  TD: [["N'Djamena", "Abéché"], ["N'Djamena", "Moundou"]],
  MZ: [["Pemba", "Mocímboa da Praia"], ["Pemba", "Montepuez"], ["Nampula", "Pemba"]],
  CM: [["Bamenda", "Bafoussam"], ["Maroua", "Kousséri"], ["Buea", "Kumba"]],
  LY: [["Tripoli", "Misratah"], ["Benghazi", "Ajdabiya"]],
  RW: [["Kigali", "Musanze"], ["Kigali", "Butare"]],
  BI: [["Bujumbura", "Gitega"]],
  TZ: [["Dar es Salaam", "Morogoro"], ["Mtwara", "Lindi"]],
  ER: [["Asmara", "Massawa"]],
  DJ: [["Djibouti", "Tadjourah"]],
  EG: [["Cairo", "Ismailia"], ["Cairo", "Alexandria"]],
};

/** The usual English names of towns the gazetteer spells otherwise. */
const SHOWN: Record<string, string> = { "Nazrēt": "Adama", "Mek'ele": "Mekele", "Al Qadarif": "Gedaref", "Gaalkacyo": "Galkayo", "Garoowe": "Garowe", "Butare": "Huye", "Misratah": "Misrata" };
const shown = (n: string) => SHOWN[n] ?? n;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Towns on key roads that the gazetteer lacks. */
const EXTRA_TOWNS: Place[] = [
  ["Nimule", "SS", 3.596, 32.0636, 0],
  ["Debre Markos", "ET", 10.3333, 37.7167, 0],
  ["Dessie", "ET", 11.1333, 39.6333, 0],
  ["Nekemte", "ET", 9.0833, 36.55, 0],
  ["Mocímboa da Praia", "MZ", -11.3167, 40.35, 0],
];
export function town(name: string, country: string): { name: string; lat: number; lon: number } | null {
  const n = norm(name);
  const extra = EXTRA_TOWNS.find((p) => p[1] === country && norm(p[0]) === n);
  if (extra) return { name: extra[0], lat: extra[2], lon: extra[3] };
  const hit = PLACES.filter((p) => p[1] === country && norm(p[0]) === n).sort((a, b) => b[4] - a[4])[0];
  return hit ? { name: hit[0], lat: hit[2], lon: hit[3] } : null;
}

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;
export function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Nearest point of a line (as [lat, lon] points) to p: distance from the road and distance along it, in km. */
export function alongLine(line: [number, number][], p: { lat: number; lon: number }): { off: number; at: number } {
  let best = { off: Infinity, at: 0 };
  let run = 0;
  const kx = 111.32 * Math.cos(rad(p.lat)), ky = 110.57;
  for (let i = 1; i < line.length; i++) {
    const [aLat, aLon] = line[i - 1], [bLat, bLon] = line[i];
    const ax = (aLon - p.lon) * kx, ay = (aLat - p.lat) * ky, bx = (bLon - p.lon) * kx, by = (bLat - p.lat) * ky;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const off = Math.hypot(ax + t * dx, ay + t * dy);
    const seg = Math.sqrt(len2);
    if (off < best.off) best = { off, at: run + t * seg };
    run += seg;
  }
  return best;
}
/** Keeps a point at least every `stepKm`, so a road line stays light. */
function thin(line: [number, number][], stepKm = 2): [number, number][] {
  const out: [number, number][] = [];
  for (const p of line) {
    const last = out[out.length - 1];
    if (!last || km({ lat: last[0], lon: last[1] }, { lat: p[0], lon: p[1] }) >= stepKm) out.push(p);
  }
  if (line.length && out[out.length - 1] !== line[line.length - 1]) out.push(line[line.length - 1]);
  return out;
}
const lineLength = (line: [number, number][]) => line.reduce((s, p, i) => (i ? s + km({ lat: line[i - 1][0], lon: line[i - 1][1] }, { lat: p[0], lon: p[1] }) : 0), 0);

export interface CorridorRisk {
  key: string;
  country: string;
  name: string;
  towns: { name: string; at: number }[];
  /** [lat, lon] along the road. */
  line: [number, number][];
  lengthKm: number;
  approximate: boolean;
  level: TravelLevel;
  score: number;
  trend: "up" | "down" | "steady";
  week: number;
  lastWeek: number;
  deaths: number;
  threats: string[];
  /** Incidents along the road in the past 7 days: where (km from the start), who, what, how long ago. */
  events: { at: number; actor: ActorGroup; tactic: string; age: number; deaths: number; place: string }[];
  escalations: string[];
  advice: string;
}
export interface AreaRisk {
  place: string;
  country: string;
  level: TravelLevel;
  week: number;
  lastWeek: number;
  threat: string;
}
export interface TravelRisk {
  overall: TravelLevel;
  corridors: CorridorRisk[];
  areas: AreaRisk[];
  basis: string;
}

export const ROAD_TACTIC = /ambush|ied|improvised|roadside|road|highway|convoy|vehicle|bus\b|truck|lorry|checkpoint|robber|carjack|kidnap|abduct|bandit|hijack|mine|blockade|extortion/i;
const HEAVY = /armed clash|clash|attack|airstrike|air strike|drone|shell|assault|raid|massacre/i;
const LIGHT = /protest|demonstrat|riot|unrest|arrest|security operation|patrol/i;
export function weight(tactic: string): number {
  if (ROAD_TACTIC.test(tactic)) return 3;
  if (HEAVY.test(tactic)) return 2;
  if (LIGHT.test(tactic)) return 0.8;
  return 1.4;
}
export function levelOf(score: number): TravelLevel {
  return score >= 14 ? "Extreme" : score >= 6 ? "High" : score >= 2 ? "Moderate" : "Low";
}
export function advise(level: TravelLevel, threats: string[], roadThreat: boolean): string {
  const t = threats.length ? ` Recorded threats: ${threats.slice(0, 3).join(", ").toLowerCase()}.` : "";
  switch (level) {
    case "Extreme":
      return `Avoid. Essential movement only, after a fresh security assessment, with escort and tracked communications.${t}`;
    case "High":
      return `Essential travel only, in daylight, in convoy of at least two vehicles, with a journey plan and check-ins${roadThreat ? "; do not stop between towns" : ""}.${t}`;
    case "Moderate":
      return `Travel in daylight only; check the latest reports before setting off and keep to the main road.${t}`;
    default:
      return "No significant incident recorded on this road in the past two weeks. Normal precautions; avoid night travel.";
  }
}

let ready = new WeakSet<object>();
async function ensureTable(env: Env) {
  if (ready.has(env.DB)) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS road_corridors (key TEXT PRIMARY KEY, line TEXT NOT NULL, length_km REAL NOT NULL, provider TEXT, fetched_at TEXT NOT NULL)`).run();
  ready.add(env.DB);
}
export function resetTravelTables() {
  ready = new WeakSet();
}

/** The road line of a corridor: kept from before, or fetched now while the budget lasts, else drawn straight. */
async function roadLine(env: Env, key: string, stops: { lat: number; lon: number }[], budget: { remaining: number }, fetcher?: typeof fetch): Promise<{ line: [number, number][]; approximate: boolean }> {
  const kept = await env.DB.prepare("SELECT line FROM road_corridors WHERE key = ?").bind(key).first<{ line: string }>().catch(() => null);
  if (kept) return { line: JSON.parse(kept.line), approximate: false };
  if (budget.remaining > 0) {
    budget.remaining--;
    try {
      const r = await roadRoute(stops.map((s) => [s.lat, s.lon]), "driving", fetcher);
      const line = thin(r.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]));
      await env.DB.prepare("INSERT OR REPLACE INTO road_corridors (key, line, length_km, provider, fetched_at) VALUES (?,?,?,?,?)")
        .bind(key, JSON.stringify(line), r.distanceMeters / 1000, r.provider, new Date().toISOString()).run();
      return { line, approximate: false };
    } catch (err) {
      console.warn(`[travel] no road line for ${key}`, err);
    }
  }
  // Straight between the towns, in 10 km steps, until the road line is fetched.
  const line: [number, number][] = [];
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1], b = stops[i];
    const n = Math.max(2, Math.ceil(km(a, b) / 10));
    for (let j = i === 1 ? 0 : 1; j <= n; j++) line.push([a.lat + ((b.lat - a.lat) * j) / n, a.lon + ((b.lon - a.lon) * j) / n]);
  }
  return { line, approximate: true };
}

/** Travel risk from the picture's past-week incidents (and those of the week before, from `older`). */
export async function travelRisk(
  env: Env,
  scope: string,
  picture: ConflictPicture,
  older: { lat: number; lon: number; tactic: string }[],
  opts: { fetchBudget?: number; fetcher?: typeof fetch } = {}
): Promise<TravelRisk> {
  await ensureTable(env);
  const countries =
    scope === "AFR"
      ? [...new Set(picture.incidents.map((i) => codeOfCountry(i.country)).filter((c): c is string => !!c && !!CORRIDORS[c]))]
      : [scope];
  const budget = { remaining: opts.fetchBudget ?? 10 };
  // Accidents do not make a road or an area riskier (13 Dec 2026).
  const risky = picture.incidents.filter((i) => !NOT_RISK.has(i.category ?? ""));
  const corridors: CorridorRisk[] = [];
  for (const code of countries) {
    for (const names of CORRIDORS[code] ?? autoCorridors(code)) {
      const stops = names.map((n) => town(n, code)).filter((x): x is NonNullable<ReturnType<typeof town>> => !!x);
      if (stops.length < 2) continue;
      const key = `${code}:${stops.map((s) => s.name).join(">")}`;
      const { line, approximate } = await roadLine(env, key, stops, budget, opts.fetcher);
      corridors.push(rateCorridor(key, code, stops, line, approximate, risky, older, picture.escalations));
    }
  }
  corridors.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const shown = scope === "AFR" ? corridors.filter((c) => c.level !== "Low").slice(0, 10) : corridors;

  // Areas: the week's incidents by state or province.
  const byArea = new Map<string, { place: string; country: string; score: number; week: number; tactics: Map<string, number> }>();
  for (const i of risky) {
    const place = i.place.split(", ").pop() || i.place;
    const k = `${place}|${i.country}`;
    const a = byArea.get(k) ?? { place, country: i.country, score: 0, week: 0, tactics: new Map() };
    a.score += weight(i.tactic) * (1 + Math.min(i.deaths, 20) / 5) * (i.age != null && i.age <= 2 ? 1.2 : 1);
    a.week++;
    a.tactics.set(i.tactic, (a.tactics.get(i.tactic) ?? 0) + 1);
    byArea.set(k, a);
  }
  const lastWeekOf = new Map((picture.fortnight?.areas ?? []).map((a) => [`${a.place}|${a.country}`, a.lastWeek]));
  const areas: AreaRisk[] = [...byArea.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((a) => ({
      place: a.place, country: a.country, level: levelOf(a.score * 0.5), week: a.week, lastWeek: lastWeekOf.get(`${a.place}|${a.country}`) ?? 0,
      threat: [...a.tactics].sort((x, y) => y[1] - x[1])[0]?.[0] ?? "",
    }));
  const all = [...shown.map((c) => c.level), ...areas.map((a) => a.level)];
  const overall = TRAVEL_ORDER.find((l) => all.includes(l)) ?? "Low";
  return {
    overall,
    corridors: shown,
    areas,
    basis: `Incidents the Lens recorded within 10 km of each road over the past 7 days (trend against the 7 days before) and the escalations it flagged nearby. A road with no recorded incident is not necessarily safe: reporting is incomplete.`,
  };
}

export function rateCorridor(
  key: string,
  country: string,
  stops: { name: string; lat: number; lon: number }[],
  line: [number, number][],
  approximate: boolean,
  incidents: ConflictPicture["incidents"],
  older: { lat: number; lon: number; tactic: string }[],
  escalations: PictureEscalation[]
): CorridorRisk {
  const length = lineLength(line);
  const events: CorridorRisk["events"] = [];
  let score = 0;
  let deaths = 0;
  const threats = new Map<string, number>();
  let roadThreat = false;
  for (const i of incidents) {
    const { off, at } = alongLine(line, i);
    if (off > 10) continue;
    const w = weight(i.tactic) * (1 + Math.min(i.deaths, 20) / 5) * (i.age != null && i.age <= 2 ? 1.25 : 1);
    score += w;
    deaths += i.deaths;
    if (ROAD_TACTIC.test(i.tactic)) roadThreat = true;
    threats.set(i.tactic, (threats.get(i.tactic) ?? 0) + 1);
    events.push({ at: Math.round(at), actor: i.actor, tactic: i.tactic, age: i.age ?? 0, deaths: i.deaths, place: i.place });
  }
  let lastScore = 0;
  let lastWeek = 0;
  for (const o of older) {
    if (alongLine(line, o).off > 10) continue;
    lastScore += weight(o.tactic);
    lastWeek++;
  }
  const near = escalations.filter((e) => alongLine(line, e).off <= 25);
  for (const e of near) score += e.level === "critical" ? 6 : e.level === "elevated" ? 3 : 1;
  const level = levelOf(score);
  const trend = score > lastScore * 1.3 + 1 ? "up" : score < lastScore * 0.7 - 1 ? "down" : "steady";
  const topThreats = [...threats].sort((a, b) => b[1] - a[1]).map(([t]) => t).filter((t) => t !== "Unspecified");
  return {
    key,
    country,
    name: `${shown(stops[0].name)} – ${shown(stops[stops.length - 1].name)}`,
    towns: stops.map((s) => ({ name: shown(s.name), at: Math.round(alongLine(line, s).at) })),
    line,
    lengthKm: Math.round(length),
    approximate,
    level,
    score: Math.round(score * 10) / 10,
    trend,
    week: events.length,
    lastWeek,
    deaths,
    threats: topThreats.slice(0, 4),
    events: events.sort((a, b) => a.at - b.at),
    escalations: near.map((e) => `${e.level}: ${e.headline}`),
    advice: advise(level, topThreats, roadThreat),
  };
}

/** For a country without listed corridors: its capital (largest town) to its next four largest towns. */
function autoCorridors(code: string): string[][] {
  const towns = PLACES.filter((p) => p[1] === code).sort((a, b) => b[4] - a[4]);
  const cap = towns[0];
  if (!cap) return [];
  return towns
    .slice(1)
    .filter((t) => km({ lat: cap[2], lon: cap[3] }, { lat: t[2], lon: t[3] }) > 60)
    .slice(0, 4)
    .map((t) => [cap[0], t[0]]);
}

import { AFRICA_GEO_COUNTRIES } from "./africaGeo";
function codeOfCountry(name: string): string | null {
  const n = norm(name);
  if (AFRICA_GEO_COUNTRIES[name.toUpperCase()]) return name.toUpperCase();
  for (const [code, info] of Object.entries(AFRICA_GEO_COUNTRIES)) if (norm(info.name) === n || info.aliases.some((a) => norm(a) === n)) return code;
  return null;
}
