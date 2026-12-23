import { triangleIncidents } from "../escalationIncidents";
import { MASTER_CATEGORIES, type MasterCode } from "./incidentTypes";
import type { Env } from "../bindings";
import { provinceAt, type Province } from "./conflictZones";
import { ACTOR_COLOR, NOT_RISK, conflictPicture, type ActorGroup } from "./conflictPicture";
import type { TravelLevel } from "./travelRisk";

/**
 * The risk picture for the Live OSINT front map, the same picture the digests draw, worldwide:
 *
 *   - every state or province with incidents in the past 7 days, shaded by how many, rated for risk and hatched where
 *     the Lens has flagged an escalation;
 *   - the past week's located incidents, by actor group (Non-State Armed Group (NSAG), Security Forces, Criminal, Tribal,
 *     Militia, Other), so each group can be shown or hidden.
 *
 * Both are GeoJSON. Province outlines are simplified for the map; ratings are measurements of recorded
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
  groups: { group: ActorGroup; color: string; count: number }[];
  /** The week's incidents by master category (lib/incidentTypes.ts), for the legend. */
  categories: { code: MasterCode; label: string; count: number }[];
  maxCount: number;
  basis: string;
  fetchedAt: string;
}

/** The incident database's pin shape for an incident (frontend actorTheme.ts), by actor group. */
function pinShape(i: { actor: ActorGroup; actorName?: string; details: string; tactic: string }): string {
  switch (i.actor) {
    case "Non-State Armed Group (NSAG)":
      return "aog"; // one NSAG category: jihadist groups are drawn like every other armed group
    case "Security Forces":
      return "security";
    case "Criminal":
      return "criminal";
    case "Tribal":
      return "intercommunal";
    case "Militia":
      return "militia";
    default:
      return "other";
  }
}

/** An escalation about politics or protest: coded POL or PRO, or, when not coded, a headline about elections,
 *  campaigns, parties, parliament or protests with no word of violence. */
const POLITICAL_RE = /\b(election|electoral|campaign|candidate|rally|rallies|party|parties|parliament|senate|mps?|governor|impeach\w*|by-?election|nomination|primar(y|ies)|opposition|coalition|protest\w*|demonstrat\w*|maandamano)\b/i;
const VIOLENT_RE = /\b(kill\w*|dead|deaths?|shot|shooting|gunm[ae]n|attack\w*|clash\w*|bomb\w*|explosi\w*|ied|raid\w*|abduct\w*|kidnap\w*|massacre|militia|al-?shabaab|bandit\w*)\b/i;
export function isPoliticalEscalation(e: { category?: string | null; headline: string; summary?: string }): boolean {
  if (e.category) return e.category === "POL" || e.category === "PRO";
  return POLITICAL_RE.test(e.headline) && !VIOLENT_RE.test(e.headline);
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
    if (NOT_RISK.has(i.category ?? "")) continue; // accidents do not shade an area
    const p = provinceAt(i.lat, i.lon);
    if (!p) continue;
    const s = slot(p);
    s.count++;
    s.deaths += i.deaths;
    s.score += 1 + Math.min(i.deaths, 20) / 5;
    s.groups.set(i.actor, (s.groups.get(i.actor) ?? 0) + 1);
  }
  for (const e of picture.escalations) {
    // Political events and protests do not hatch or raise an area: the risk map is about violence and security.
    if (isPoliticalEscalation(e)) continue;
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

  // While an escalation is a triangle (its first 36 hours) nothing sits under it: not its own reports, and not the
  // same incident as it reached the review or the database, nor any other pin within 5 km. After that
  // the triangle goes and its pin, of its kind, takes its place.
  const triangles = await triangleIncidents(env, now).catch(() => [] as { id: string; lat: number; lon: number }[]);
  const ids = new Set(triangles.map((t) => t.id));
  const underTriangle = (i: { lat: number; lon: number }) =>
    triangles.some((t) => Math.hypot((t.lat - i.lat) * 110.6, (t.lon - i.lon) * 111.3 * Math.cos((i.lat * Math.PI) / 180)) <= 5);
  // Every pin has one of the nine categories (an incident that fits none is not drawn as an anonymous dot).
  const incidents: Feature[] = picture.incidents.filter((i) => !!i.category && !(i.incidentId && ids.has(i.incidentId)) && !underTriangle(i)).map((i) => ({
    type: "Feature",
    properties: { ref: i.ref ?? null, place: i.place, country: i.country, group: i.actor, category: i.category, shape: pinShape(i), actorName: i.actorName ?? null, color: ACTOR_COLOR[i.actor], tactic: i.tactic, details: i.details.slice(0, 700), deaths: i.deaths, age: i.age ?? 0, day: i.day ?? null, url: i.url ?? null, reviewed: i.reviewed, also: i.alsoUrls ?? null, differs: i.differs ?? null },
    geometry: { type: "Point", coordinates: [i.lon, i.lat] },
  }));

  const counts = new Map<ActorGroup, number>();
  for (const i of picture.incidents) if (!NOT_RISK.has(i.category ?? "")) counts.set(i.actor, (counts.get(i.actor) ?? 0) + 1);
  return {
    day,
    areas: { type: "FeatureCollection", features: areas },
    incidents: { type: "FeatureCollection", features: incidents },
    groups: (Object.keys(ACTOR_COLOR) as ActorGroup[]).map((g) => ({ group: g, color: ACTOR_COLOR[g], count: counts.get(g) ?? 0 })),
    categories: MASTER_CATEGORIES.map((c) => ({ code: c.code, label: c.label, count: picture.incidents.filter((i) => i.category === c.code).length })),
    maxCount,
    basis: "Incidents the Lens recorded in the past 7 days and the escalations it flagged. A state with no recorded incident is not necessarily calm: reporting is incomplete.",
    fetchedAt: new Date(now).toISOString(),
  };
}


