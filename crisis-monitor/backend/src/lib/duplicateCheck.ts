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
}

const SYSTEM = `You decide whether a NEW incident record describes the same real-world incident as one of the EXISTING records.

The SAME incident: the same act (the same attack, clash, curfew, arrest, robbery, accident, flood, outbreak report…) by the same actors, in the same place or the same area named at a different level (a town and its province or state, a neighbourhood and its city), on the same date or within two days (reports often differ by a day), even if worded differently, in another language, from another outlet, with different tolls, or one record more detailed than the other.

DIFFERENT incidents: the same kind of event in different places, on clearly different days, by different actors, or a later development that is itself a new incident (a second attack, a new arrest, a curfew extended after a new clash is the same curfew only if nothing new happened).

Answer with the number of the existing record it duplicates, or null if it duplicates none. When unsure, null.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["same_as"],
  properties: {
    same_as: { type: ["integer", "null"], description: "The number of the existing record this is the same incident as, or null." },
    reason: { type: "string" },
  },
};

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((a.lat - b.lat) * 110.6, (a.lon - b.lon) * 111.3 * Math.cos((a.lat * Math.PI) / 180));
const COARSE = new Set(["region", "admin1", "country", "province", "state"]);

/** The candidates worth asking about: two records located to a town or site must be within 40 km of each other (a
 *  battle in Baidoa is never the same incident as one placed in Mogadishu); where one of the two is located only to
 *  a state, region or the country, within 400 km. */
export function plausibleCandidates<T extends DupCandidate>(rec: { lat: number; lon: number; precision: string }, cands: T[], maxKm = 400, pointKm = 40): T[] {
  return cands.filter((c) => km(rec, c) <= (COARSE.has(c.precision) || COARSE.has(rec.precision) ? maxKm : pointKm));
}

/** The existing record the new one is the same incident as, or null (also when no model answered). */
export async function sameIncident<T extends DupCandidate>(
  env: Env,
  rec: { description: string; date: string; place: string | null; category: string | null },
  cands: T[]
): Promise<T | null> {
  if (!cands.length) return null;
  const list = cands
    .slice(0, 30)
    .map((c, i) => `${i + 1}. [${c.category ?? "?"}] ${c.date}${c.place ? `, ${c.place}` : ""}: ${c.description.replace(/\s+/g, " ").slice(0, 500)}`)
    .join("\n");
  const user = `NEW RECORD\n[${rec.category ?? "?"}] ${rec.date}${rec.place ? `, ${rec.place}` : ""}: ${rec.description.replace(/\s+/g, " ").slice(0, 700)}\n\nEXISTING RECORDS\n${list}`;
  const res = await callStructured<{ same_as?: number | null }>(env, {
    system: SYSTEM,
    user,
    schema: SCHEMA,
    toolName: "match_incident",
    toolDescription: "Say which existing record, if any, is the same incident.",
    maxTokens: 300,
    role: "coder",
    feature: "duplicate check",
  }).catch(() => null);
  const n = res?.data.same_as;
  return typeof n === "number" && n >= 1 && n <= Math.min(cands.length, 30) ? cands[n - 1] : null;
}
