import type { Env } from "../bindings";
import { provinceAt, type Province } from "./conflictZones";
import { ACTOR_COLOR, conflictPicture, type ActorGroup } from "./conflictPicture";
import { travelRisk, type TravelLevel } from "./travelRisk";

/**
 * The risk picture for the Live OSINT front map, the same picture the digests draw, Africa-wide:
 *
 *   - every state or province with incidents in the past 7 days, shaded by how many, rated for risk and hatched where
 *     the Lens has flagged an escalation;
 *   - the past week's located incidents, by actor group (AOG / Terrorism, Security Forces, Criminal, Tribal,
 *     Militia, Other), so each group can be shown or hidden;
 *   - the key roads rated by travel risk from the incidents near them.
 *
 * All three are GeoJSON. Province outlines are simplified for the map; ratings are measurements of recorded
 * incidents, not forecasts, and only as complete as the data.
 */

type Ring = [number, number][];
interface Feature { type: "Feature"; properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }
interface FC { type: "FeatureCollection"; features: Feature[] }
export type RiskLevel = TravelLevel;

/** Outlines with fewer points: rounded to ~100 m and thinned to steps of ~2 km. */
function simplify(ring: Ring): Ring {
  const out: Ring = [];
  for (const [x, y] of ring) {
    const p: [number, number] = [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
    const last = out[out.length - 1];
    if (last && Math.abs(last[0] - p[0]) < 0.02 && Math.abs(last[1] - p[1]) < 0.02) continue;
    out.push(p);
  }
  if (out.length >= 3 && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push(out[0]);
  return out.length >= 4 ? out : ring;
}

export function levelForArea(score: number): RiskLevel {
  return score >= 14 ? "Extreme" : score >= 6 ? "High" : score >= 2 ? "Moderate" : "Low";
}

export interface RiskPicture {
  day: string;
  areas: FC;
  incidents: FC;
  roads: FC;
  groups: { group: ActorGroup; color: string; count: number }[];
  maxCount: number;
  basis: string;
  fetchedAt: string;
}

const eatDay = (t = Date.now()) => new Date(t + 3 * 3_600_000).toISOString().slice(0, 10);

export async function buildRiskPicture(env: Env, now = Date.now()): Promise<RiskPicture> {
  const day = eatDay(now);
  const picture = await conflictPicture(env, "AFR", day);

  // Areas: the week's incidents and the flagged escalations, by state or province.
  const byProv = new Map<Province, { count: number; deaths: number; score: number; escalated: boolean; escalation: string | null; groups: Map<ActorGroup, number> }>();
  const slot = (p: Province) => {
    let s = byProv.get(p);
    if (!s) byProv.set(p, (s = { count: 0, deaths: 0, score: 0, escalated: false, escalation: null, groups: new Map() }));
    return s;
  };
  for (const i of picture.incidents) {
    const p = provinceAt(i.lat, i.lon);
    if (!p) continue;
    const s = slot(p);
    s.count++;
    s.deaths += i.deaths;
    s.score += 1 + Math.min(i.deaths, 20) / 5;
    s.groups.set(i.actor, (s.groups.get(i.actor) ?? 0) + 1);
  }
  for (const e of picture.escalations) {
    const p = provinceAt(e.lat, e.lon);
    if (!p) continue;
    const s = slot(p);
    s.escalated = true;
    s.escalation ??= e.headline;
    s.score += e.level === "critical" ? 8 : 4;
  }
  const maxCount = Math.max(1, ...[...byProv.values()].map((s) => s.count));
  const areas: Feature[] = [...byProv].map(([p, s]) => ({
    type: "Feature",
    properties: {
      name: p.name,
      country: p.country,
      count: s.count,
      deaths: s.deaths,
      level: levelForArea(s.score * 0.5),
      escalated: s.escalated,
      escalation: s.escalation,
      share: s.count / maxCount,
      groups: [...s.groups].sort((a, b) => b[1] - a[1]).map(([g, n]) => `${g} ${n}`).join(" · "),
    },
    geometry: { type: "MultiPolygon", coordinates: p.rings.map((r) => [simplify(r)]) },
  }));

  const incidents: Feature[] = picture.incidents.map((i) => ({
    type: "Feature",
    properties: { place: i.place, country: i.country, group: i.actor, color: ACTOR_COLOR[i.actor], tactic: i.tactic, details: i.details.slice(0, 280), deaths: i.deaths, age: i.age ?? 0, reviewed: i.reviewed },
    geometry: { type: "Point", coordinates: [i.lon, i.lat] },
  }));

  let roads: Feature[] = [];
  try {
    const travel = await travelRisk(env, "AFR", picture, picture.lastWeekPoints ?? [], { fetchBudget: 2 });
    roads = travel.corridors.map((c) => ({
      type: "Feature",
      properties: { name: c.name, level: c.level, week: c.week, trend: c.trend, advice: c.advice, threats: c.threats.join(", "), approximate: c.approximate },
      geometry: { type: "LineString", coordinates: c.line.map(([lat, lon]) => [lon, lat]) },
    }));
  } catch (err) {
    console.error("[risk-picture] travel risk failed", err);
  }

  const counts = new Map<ActorGroup, number>();
  for (const i of picture.incidents) counts.set(i.actor, (counts.get(i.actor) ?? 0) + 1);
  return {
    day,
    areas: { type: "FeatureCollection", features: areas },
    incidents: { type: "FeatureCollection", features: incidents },
    roads: { type: "FeatureCollection", features: roads },
    groups: (Object.keys(ACTOR_COLOR) as ActorGroup[]).map((g) => ({ group: g, color: ACTOR_COLOR[g], count: counts.get(g) ?? 0 })),
    maxCount,
    basis: "Incidents the Lens recorded in the past 7 days and the escalations it flagged. A state with no recorded incident is not necessarily calm: reporting is incomplete.",
    fetchedAt: new Date(now).toISOString(),
  };
}


