import roadsJson from "../data/africaRoads.json";
import placesJson from "../data/africaPlaces.json";
import type { ConflictPicture } from "./conflictPicture";
import { ROAD_TACTIC, advise, levelOf, weight, type TravelLevel } from "./travelRisk";

/**
 * Travel risk on every major road in Africa and the Middle East, so the map shows each road whole and coloured along
 * its length rather than a few broken town-to-town lines.
 *
 * The network is Natural Earth's 1:10m roads (public domain; scripts/buildAfricaRoads.py), cut at borders. Each road is
 * rated in stretches of up to 25 km: every incident of the past 7 days counts in full within 10 km of a stretch and
 * fades to nothing at 40 km, so risk runs along the road from where things happened; flagged escalations count within
 * 25 km, fading to 60 km. Neighbouring stretches with the same rating are joined back into one line.
 */

type Road = [string, string, [number, number][]]; // country, road number, [lon, lat][]
type Place = [string, string, number, number, number];
const ROADS = roadsJson as unknown as Road[];
const PLACES = placesJson as unknown as Place[];

const STRETCH_KM = 25;
const FULL_KM = 10, FADE_KM = 40;
const ESC_FULL_KM = 25, ESC_FADE_KM = 60;

interface Stretch {
  road: number;
  pts: [number, number][]; // [lon, lat]
  box: [number, number, number, number];
}

const rad = (d: number) => (d * Math.PI) / 180;
const stepKm = (a: [number, number], b: [number, number]) => Math.hypot((b[0] - a[0]) * 111.32 * Math.cos(rad((a[1] + b[1]) / 2)), (b[1] - a[1]) * 110.57);

let built: { stretches: Stretch[]; grid: Map<string, number[]> } | null = null;
function network() {
  if (built) return built;
  const stretches: Stretch[] = [];
  ROADS.forEach(([, , line], road) => {
    let cur: [number, number][] = [line[0]];
    let run = 0;
    for (let i = 1; i < line.length; i++) {
      run += stepKm(line[i - 1], line[i]);
      cur.push(line[i]);
      if (run >= STRETCH_KM && i < line.length - 1) {
        stretches.push(make(road, cur));
        cur = [line[i]];
        run = 0;
      }
    }
    if (cur.length >= 2) stretches.push(make(road, cur));
  });
  const grid = new Map<string, number[]>();
  stretches.forEach((s, i) => {
    for (let x = Math.floor(s.box[0]); x <= Math.floor(s.box[2]); x++)
      for (let y = Math.floor(s.box[1]); y <= Math.floor(s.box[3]); y++) {
        const k = `${x}:${y}`;
        const list = grid.get(k);
        if (list) list.push(i);
        else grid.set(k, [i]);
      }
  });
  return (built = { stretches, grid });
}
function make(road: number, pts: [number, number][]): Stretch {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { road, pts, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}

/** Distance in km from a point to a stretch. */
function offRoad(s: Stretch, lon: number, lat: number): number {
  const kx = 111.32 * Math.cos(rad(lat)), ky = 110.57;
  let best = Infinity;
  for (let i = 1; i < s.pts.length; i++) {
    const ax = (s.pts[i - 1][0] - lon) * kx, ay = (s.pts[i - 1][1] - lat) * ky, bx = (s.pts[i][0] - lon) * kx, by = (s.pts[i][1] - lat) * ky;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** Stretches within `reach` km of a point (by the 1° grid). */
function near(lon: number, lat: number, reach: number): number[] {
  const { grid } = network();
  const deg = reach / 100 + 0.01;
  const seen = new Set<number>();
  for (let x = Math.floor(lon - deg); x <= Math.floor(lon + deg); x++)
    for (let y = Math.floor(lat - deg); y <= Math.floor(lat + deg); y++) for (const i of grid.get(`${x}:${y}`) ?? []) seen.add(i);
  return [...seen];
}

const fade = (d: number, full: number, zero: number) => (d <= full ? 1 : d >= zero ? 0 : (zero - d) / (zero - full));

function nearestTown(lon: number, lat: number, country: string): string | null {
  let best: Place | null = null;
  let bestScore = Infinity;
  for (const p of PLACES) {
    if (p[1] !== country) continue;
    const d = stepKm([lon, lat], [p[3], p[2]]);
    if (d > 80) continue;
    // Prefer larger towns a little farther off over villages right on the line.
    const score = d / Math.log10(Math.max(10, p[4]) + 10);
    if (score < bestScore) {
      best = p;
      bestScore = score;
    }
  }
  return best?.[0] ?? null;
}

export interface RoadFeature {
  type: "Feature";
  properties: { country: string; road: string; level: TravelLevel; score: number; week: number; deaths: number; threats: string; advice: string; between: string | null; escalation: string | null };
  geometry: { type: "LineString"; coordinates: [number, number][] };
}

export function rateRoadNetwork(picture: Pick<ConflictPicture, "incidents" | "escalations">): RoadFeature[] {
  const { stretches } = network();
  const score = new Float64Array(stretches.length);
  const hits: Set<number>[] = [];
  const threats: Map<string, number>[] = [];
  const roadThreat = new Uint8Array(stretches.length);
  const esc: (string | null)[] = [];
  picture.incidents.forEach((i, n) => {
    const w = weight(i.tactic) * (1 + Math.min(i.deaths, 20) / 5) * (i.age != null && i.age <= 2 ? 1.25 : 1);
    for (const k of near(i.lon, i.lat, FADE_KM)) {
      const d = offRoad(stretches[k], i.lon, i.lat);
      const f = fade(d, FULL_KM, FADE_KM);
      if (!f) continue;
      score[k] += w * f;
      if (d <= FULL_KM) {
        (hits[k] ??= new Set()).add(n);
        if (ROAD_TACTIC.test(i.tactic)) roadThreat[k] = 1;
        const m = (threats[k] ??= new Map());
        m.set(i.tactic, (m.get(i.tactic) ?? 0) + 1);
      }
    }
  });
  for (const e of picture.escalations) {
    const w = e.level === "critical" ? 6 : e.level === "elevated" ? 3 : 1;
    for (const k of near(e.lon, e.lat, ESC_FADE_KM)) {
      const f = fade(offRoad(stretches[k], e.lon, e.lat), ESC_FULL_KM, ESC_FADE_KM);
      if (!f) continue;
      score[k] += w * f;
      if (f === 1) esc[k] ??= e.headline;
    }
  }

  // Join neighbouring stretches of one road with the same rating.
  const out: RoadFeature[] = [];
  let open: { road: number; level: TravelLevel; pts: [number, number][]; score: number; hits: Set<number>; threats: Map<string, number>; roadThreat: boolean; esc: string | null } | null = null;
  const close = () => {
    if (!open) return;
    const [country, label] = ROADS[open.road];
    const tops = [...open.threats].sort((a, b) => b[1] - a[1]).map(([t]) => t).filter((t) => t !== "Unspecified");
    let between: string | null = null;
    if (open.level !== "Low") {
      const a = nearestTown(open.pts[0][0], open.pts[0][1], country), b = nearestTown(open.pts[open.pts.length - 1][0], open.pts[open.pts.length - 1][1], country);
      between = a && b && a !== b ? `${a} – ${b}` : a || b ? `near ${a || b}` : null;
    }
    out.push({
      type: "Feature",
      properties: {
        country,
        road: label,
        level: open.level,
        score: Math.round(open.score * 10) / 10,
        week: open.hits.size,
        deaths: [...open.hits].reduce((t, n) => t + picture.incidents[n].deaths, 0),
        threats: tops.slice(0, 4).join(", "),
        advice: open.level === "Low" ? "" : advise(open.level, tops, open.roadThreat),
        between,
        escalation: open.esc,
      },
      geometry: { type: "LineString", coordinates: open.pts },
    });
    open = null;
  };
  stretches.forEach((s, k) => {
    const level = levelOf(score[k]);
    if (open && (open.road !== s.road || open.level !== level)) close();
    if (!open) open = { road: s.road, level, pts: [...s.pts], score: score[k], hits: new Set(hits[k] ?? []), threats: new Map(threats[k] ?? []), roadThreat: !!roadThreat[k], esc: esc[k] ?? null };
    else {
      open.pts.push(...s.pts.slice(1));
      open.score = Math.max(open.score, score[k]);
      for (const n of hits[k] ?? []) open.hits.add(n);
      for (const [t, n] of threats[k] ?? []) open.threats.set(t, (open.threats.get(t) ?? 0) + n);
      open.roadThreat ||= !!roadThreat[k];
      open.esc ??= esc[k] ?? null;
    }
  });
  close();
  return out;
}

/** The whole network, unrated, for the map to draw beneath the ratings: [country, road number, [lon, lat][]] each. */
export function roadNetworkLines(): Road[] {
  return ROADS;
}
