import type { Env } from "../bindings";
import { callStructured } from "./llm";

/**
 * One incident, one record (13 Dec 2026).
 *
 * Two outlets rarely describe an incident the same way: one says "El Geneina", the other "West Darfur"; one reports
 * the curfew the governor declared, the other the curfew "imposed after clashes". Rules on place and wording miss
 * those, so before a new record is stored the AI compares it with the records already held for the same country and
 * days, and says whether it is one of them. A duplicate then joins that record (its place and type), so the map and
 * every count show the incident once, with every outlet that reported it.
 */
export interface DupCandidate {
  id: string;
  kind: "situation" | "report";
  date: string;
  place: string | null;
  category: string | null;
  description: string;
  lat: number;
  lon: number;
  precision: string;
  type?: string;
  /** What the comparison rules found (lib/incidentSimilarity.ts), shown to the AI. */
  rule?: string;
}

const SYSTEM = `You decide whether a NEW incident record describes the same real-world incident as one of the EXISTING records. Read the details and make sense of them: what happened, to whom, by whom, the aircraft, vehicle, unit or group, the toll, the time of day, the town it is said to be in or near.

A ship, tanker or boat attacked or sunk at sea is often placed by each outlet at a different port or coast nearby (Djibouti, Zeila, Berbera, Aden, Bosaso, Port Sudan), sometimes in different countries: it is the same incident when the vessel, the attack and the day match.

The place a record was pinned to may be wrong: a village near the town, the model's guess, the state capital. Two records pinned to different villages tens of kilometres apart are still the same incident when their details say so (one military helicopter crash near Baidoa reported by two outlets is one incident, wherever each was pinned).

The SAME incident: the same act (the same attack, clash, curfew, arrest, robbery, accident, flood, outbreak report…) by the same actors, in the same place or the same area named at a different level (a town and its province or state, a neighbourhood and its city), on the same date or within two days (reports often differ by a day), even if worded differently, in another language, from another outlet, with different tolls, or one record more detailed than the other.

Sources often DISAGREE on the details of one incident: the toll (5 killed in one, 8 or "over a dozen" in another), who did it (one outlet blames the ADF, another "suspected CODECO militia" or "unidentified gunmen"), the exact village, or the day. Those differences alone do not make two incidents: judge by the act, the place or area, the timing and the target taken together. (The alert will show where the sources disagree.)
Each existing record may come with RULES: how its date, place, type, actors and toll compare with the new record by fixed rules. Use them as evidence, not as the answer.

Never treat two incidents as one only because they involve the same armed group, the same locality or the same conflict.

DIFFERENT incidents: the same kind of event in different places, on clearly different days, by different actors, or a later development that is itself a new incident (a second attack, a new arrest, a curfew extended after a new clash is the same curfew only if nothing new happened).

Answer with the number of the existing record it duplicates, or null if it duplicates none. When unsure, null.
When it is a duplicate, also say where the incident happened according to the details of both records: the town, village or site, and its state or region.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["same_as"],
  properties: {
    same_as: { type: ["integer", "null"], description: "The number of the existing record this is the same incident as, or null." },
    where_place: { type: ["string", "null"], description: "When a duplicate: the town, village or site where it happened, by the records' details." },
    where_admin1: { type: ["string", "null"], description: "Its state, province or region." },
    reason: { type: "string" },
  },
};

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((a.lat - b.lat) * 110.6, (a.lon - b.lon) * 111.3 * Math.cos((a.lat * Math.PI) / 180));
const COARSE = new Set(["region", "admin1", "country", "province", "state"]);

/** The candidates worth asking about: within 150 km of each other (pins can sit on the wrong village; the AI reads
 *  the details and decides), or 400 km when one of the two is located only to a state, region or the country. */
export function plausibleCandidates<T extends DupCandidate>(rec: { lat: number; lon: number; precision: string; description?: string }, cands: T[], maxKm = 400, pointKm = 150): T[] {
  return cands.filter((c) => km(rec, c) <= (isMaritime(rec.description) && isMaritime(c.description) ? MARITIME_KM : limitKm(rec.precision, c.precision, maxKm, pointKm)));
}
/** About a ship or boat at sea: such incidents are placed at different ports and coasts, often across borders. */
const MARITIME_RE = /\b(ship|ships|vessel|vessels|tanker|tankers|cargo ship|merchant ship|freighter|dhow|boat|boats|maritime|at sea|offshore|gulf of aden|red sea|bab[- ]?el[- ]?mandeb|naval|pirat\w*|hijack\w*|ukmto)\b|سفينة|ناقلة|البحر الأحمر|خليج عدن/i;
export const isMaritime = (text: string | null | undefined) => MARITIME_RE.test(text ?? "");
/** Up to this far apart for an incident at sea. */
export const MARITIME_KM = 600;
/** A box around a point, in degrees, as wide as two records of one incident may be placed apart: for finding
 *  candidates across a border. */
export function nearBox(lat: number, lon: number, kmRange = MARITIME_KM): [number, number, number, number] {
  const dLat = kmRange / 110.6;
  const dLon = kmRange / (111.3 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return [lat - dLat, lat + dLat, lon - dLon, lon + dLon];
}
/** How far apart two records may be and still be asked about as one incident. */
const limitKm = (a: string, b: string, maxKm = 400, pointKm = 150) =>
  COARSE.has(a) || COARSE.has(b) ? maxKm : pointKm;

/** The existing record the new one is the same incident as, or null (also when no model answered). */
export async function sameIncident<T extends DupCandidate>(
  env: Env,
  rec: { description: string; date: string; place: string | null; category: string | null },
  cands: T[]
): Promise<T | null> {
  return (await sameIncidentWhere(env, rec, cands))?.match ?? null;
}

/** As sameIncident, with where the incident happened by the two records' details. */
export async function sameIncidentWhere<T extends DupCandidate>(
  env: Env,
  rec: { description: string; date: string; place: string | null; category: string | null },
  cands: T[]
): Promise<{ match: T; place: string | null; admin1: string | null } | null> {
  if (!cands.length) return null;
  const list = cands
    .slice(0, 30)
    .map((c, i) => `${i + 1}. [${c.category ?? "?"}] ${c.date}${c.place ? `, ${c.place}` : ""}: ${c.description.replace(/\s+/g, " ").slice(0, 500)}${c.rule ? `\n   RULES: ${c.rule}` : ""}`)
    .join("\n");
  const user = `NEW RECORD\n[${rec.category ?? "?"}] ${rec.date}${rec.place ? `, ${rec.place}` : ""}: ${rec.description.replace(/\s+/g, " ").slice(0, 700)}\n\nEXISTING RECORDS\n${list}`;
  const res = await callStructured<{ same_as?: number | null; where_place?: string | null; where_admin1?: string | null }>(env, {
    system: SYSTEM,
    user,
    schema: SCHEMA,
    toolName: "match_incident",
    toolDescription: "Say which existing record, if any, is the same incident.",
    maxTokens: 400,
    role: "coder",
    feature: "duplicate check",
  }).catch(() => null);
  const n = res?.data.same_as;
  if (!(typeof n === "number" && n >= 1 && n <= Math.min(cands.length, 30))) return null;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : null);
  return { match: cands[n - 1], place: str(res?.data.where_place), admin1: str(res?.data.where_admin1) };
}

/** One record on the map for the standing duplicate sweep: a non-armed event (its rows) or an armed-conflict incident. */
export interface SweepItem {
  key: string;
  kind: "situation" | "incident";
  countryCode: string;
  date: string;
  lat: number;
  lon: number;
  precision: string;
  category: string | null;
  description: string;
  place: string | null;
  sources: number;
  manual: boolean;
  actors?: string[];
  deaths?: number | null;
  sub?: string | null;
  admin1?: string | null;
}

const STOP = new Set("the a an of in on at to and or for by with from was were is are has have had after near into over about this that their its been be as it they said says reported according des les une dans pour avec sur par".split(" "));
export const wordSet = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 2 && !STOP.has(w))
  );
export function overlap(a: Set<string>, b: Set<string>): number {
  if (a.size < 3 || b.size < 3) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / Math.min(a.size, b.size);
}

/**
 * For each record, the records it could be the same incident as: within three days, two towns within 150 km (400 km
 * when one is placed only to a state, region or country, 600 km for an incident at sea), in the same country or
 * across a border, and the same category, mostly the same words, or within 50 km of each other (reports in
 * different languages share no words). Ranked by shared words, so the likeliest are asked about first.
 */
export function sweepCandidates(items: SweepItem[]): { item: SweepItem; cands: SweepItem[] }[] {
  const words = new Map(items.map((i) => [i.key, wordSet(`${i.place ?? ""} ${i.description}`)]));
  const day = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00Z`);
  const out: { item: SweepItem; cands: SweepItem[]; best: number }[] = [];
  for (const [n, a] of items.entries()) {
    const scored: { c: SweepItem; s: number }[] = [];
    for (const b of items.slice(0, n)) {
      if (Math.abs(day(a.date) - day(b.date)) > 3 * 86_400_000) continue;
      const sea = isMaritime(a.description) && isMaritime(b.description);
      const d = km(a, b);
      if (d > (sea ? MARITIME_KM : limitKm(a.precision, b.precision))) continue;
      // Across a border only when close, or both at sea.
      if (b.countryCode !== a.countryCode && !sea && d > 150) continue;
      const s = overlap(words.get(a.key)!, words.get(b.key)!);
      if (!(a.category && a.category === b.category) && s < 0.35 && d > 50 && !sea) continue;
      scored.push({ c: b, s });
    }
    if (scored.length) {
      scored.sort((x, y) => y.s - x.s);
      out.push({ item: a, cands: scored.slice(0, 12).map((x) => x.c), best: scored[0].s });
    }
  }
  return out.sort((x, y) => y.best - x.best).map(({ item, cands }) => ({ item, cands }));
}
