import { isMaritime, overlap, wordSet } from "./duplicateCheck";

/**
 * How alike two incident records are (23 Dec 2026: "a rule to compare incident locations, type of incident, casualty
 * figures (which may differ from source to source) and actors involved, to identify similarities and avoid
 * duplication").
 *
 * Each feature is scored from 0 to 1 and weighed: the date (reports often differ by a day), the distance (pins sit on
 * different villages; an incident placed only to a state may be far from the town; a ship is placed at whichever port
 * each outlet names), the place names (one record's town named in the other's text), the type, the actors (by
 * name, with the usual aliases: ADF and ISCAP, M23 and AFC, the Houthis and Ansar Allah), the toll (outlets differ:
 * 5 and 8 killed are close, 5 and 50 are not, and one toll missing says nothing) and the words. A date more than three
 * days apart or two towns far apart rule a pair out whatever the rest; two different named groups (outlets attribute
 * attacks differently) leave it to the AI.
 */
export interface SimRecord {
  date: string;
  lat: number | null;
  lon: number | null;
  precision?: string | null;
  countryCode?: string | null;
  /** Master category (NSAG, STF, CRM…) and type (NSAG-04…) when known. */
  category?: string | null;
  sub?: string | null;
  /** A free-text type when there is no code ("Explosive attacks"). */
  tactic?: string | null;
  deaths?: number | null;
  actors?: string[] | string | null;
  place?: string | null;
  admin1?: string | null;
  description: string;
}
export interface Similarity {
  score: number;
  /** Whether the rules alone settle it: "same", "different", or null (ask the AI). */
  verdict: "same" | "different" | null;
  parts: { date: number; distance: number; type: number; actors: number; toll: number; words: number; placeNamed: boolean };
  why: string;
}

/** At or above: the same incident by the rules alone. Below the lower bound: not asked about. */
export const SAME_SCORE = 0.8;
export const ASK_SCORE = 0.45;

const ALIASES: [string, RegExp][] = [
  ["adf", /\b(?:adf|allied democratic forces|iscap|is[- ]?cap|islamic state(?:'s)? central africa)/],
  ["codeco", /\b(?:codeco|urdpc|cooperative for the development of congo)/],
  ["m23", /\b(?:m23|afc|alliance fleuve congo|march 23)/],
  ["wazalendo", /\bwazalendo\b/],
  ["fardc", /\b(?:fardc|congolese (?:army|armed forces|soldiers)|drc army)/],
  ["rsf", /\b(?:rsf|rapid support forces?|janjaweed)/],
  ["saf", /\b(?:saf|sudanese (?:armed forces|army)|sudan army)/],
  ["shabaab", /\b(?:al[- ]?shabaab|shabaab|al[- ]?shabab)/],
  ["iswap", /\b(?:iswap|islamic state west africa)/],
  ["boko", /\b(?:boko haram|jas\b|jama'?atu ahlis)/],
  ["jnim", /\b(?:jnim|gsim|jama'?at nusrat)/],
  ["isgs", /\b(?:isgs|is[- ]?sahel|islamic state (?:in the )?(?:greater )?sahel)/],
  ["houthi", /\b(?:houthis?|ansar ?allah|ansarullah)/],
  ["fano", /\bfano\b/],
  ["tplf", /\b(?:tplf|tdf|tigray defen[cs]e forces)/],
  ["isis", /\b(?:isis|isil|daesh|islamic state)\b/],
  ["hamas", /\bhamas\b/],
  ["hezbollah", /\bhez?bollah\b/],
  ["idf", /\b(?:idf|israeli (?:army|forces|military|air force|defen[cs]e forces))/],
  ["police", /\bpolice\b/],
  ["military", /\b(?:army|military|soldiers|troops|armed forces|defen[cs]e forces)\b/],
  ["bandits", /\bbandits?\b/],
];
const UNKNOWN = /^(?:(?:unknown|unidentified|suspected|alleged|armed|masked)\s*)*(?:gunmen|assailants|attackers|men|persons|individuals|militants|perpetrators|group)?$|^(?:none|not named|n\/a)$/;

/** The actors a record names, reduced to one key per group. Unnamed attackers give nothing. */
export function actorKeys(actors: string[] | string | null | undefined, description = ""): Set<string> {
  const list = (Array.isArray(actors) ? actors : (actors ?? "").split(/[,;/]| and /)).map((a) => a.toLowerCase().trim()).filter((a) => a && !UNKNOWN.test(a));
  const keys = new Set<string>();
  for (const a of list) {
    const hit = ALIASES.find(([, re]) => re.test(a));
    keys.add(hit ? hit[0] : a.replace(/\b(?:the|forces?|group|fighters|militia|militiamen|members?|suspected|alleged)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim());
  }
  // A record whose actor list is empty still names groups in its text.
  if (!keys.size) for (const [k, re] of ALIASES.slice(0, 19)) if (re.test(description.toLowerCase())) keys.add(k);
  keys.delete("");
  return keys;
}

const km = (a: SimRecord, b: SimRecord) =>
  Math.hypot((a.lat! - b.lat!) * 110.6, (a.lon! - b.lon!) * 111.3 * Math.cos((a.lat! * Math.PI) / 180));
const COARSE = new Set(["region", "admin1", "country", "province", "state"]);
const day = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00Z`);
const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
/** A place's own name (the first part of "Largu, Djugu, Ituri"), long enough to look for in the other's text. */
const placeWords = (r: SimRecord) =>
  [r.place]
    .filter((p) => p && norm(p) !== norm(r.admin1))
    .flatMap((p) => norm(p).split(/[,(]/).slice(0, 1))
    .map((p) => p.replace(/\b(?:near|outside|in|at|off|the|village|town|city|territory|province|state|region|district|county)\b/g, "").trim())
    .filter((p) => p.length >= 4);

export function similarity(a: SimRecord, b: SimRecord): Similarity {
  const dd = Math.abs(day(a.date) - day(b.date)) / 86_400_000;
  const parts = { date: 0, distance: 0, type: 0, actors: 0.5, toll: 0.5, words: 0, placeNamed: false };
  const out = (verdict: Similarity["verdict"], score: number, why: string): Similarity => ({ score: Math.round(score * 100) / 100, verdict, parts, why });
  if (!Number.isFinite(dd) || dd > 3) return out("different", 0, "more than three days apart");
  parts.date = dd < 0.5 ? 1 : dd <= 1 ? 0.85 : dd <= 2 ? 0.55 : 0.25;

  // Place: distance, with room for how precisely each was placed, and one record's place named in the other.
  const textA = norm(`${a.place ?? ""} ${a.admin1 ?? ""} ${a.description}`), textB = norm(`${b.place ?? ""} ${b.admin1 ?? ""} ${b.description}`);
  parts.placeNamed = placeWords(a).some((p) => textB.includes(p)) || placeWords(b).some((p) => textA.includes(p));
  const sea = isMaritime(a.description) && isMaritime(b.description);
  if (a.lat != null && a.lon != null && b.lat != null && b.lon != null) {
    const d = km(a, b);
    const coarse = COARSE.has(a.precision ?? "") || COARSE.has(b.precision ?? "");
    const reach = sea ? 600 : coarse ? 400 : 150;
    if (d > reach && !parts.placeNamed) return out("different", 0, `${Math.round(d)} km apart`);
    parts.distance = d <= 10 ? 1 : d <= 30 ? 0.85 : d <= 60 ? 0.65 : d <= 150 ? 0.4 : 0.25;
    if (sea && d <= 600) parts.distance = Math.max(parts.distance, 0.7);
    if (coarse && d <= 150) parts.distance = Math.max(parts.distance, 0.6);
  }
  if (parts.placeNamed) parts.distance = Math.max(parts.distance, 0.85);

  // Type.
  const subA = a.sub ?? null, subB = b.sub ?? null;
  if (subA && subB) parts.type = subA === subB ? 1 : a.category && a.category === b.category ? 0.6 : armed(a.category) && armed(b.category) ? 0.4 : 0;
  else if (a.category && b.category) parts.type = a.category === b.category ? 0.75 : armed(a.category) && armed(b.category) ? 0.4 : 0;
  else if (a.tactic && b.tactic) parts.type = norm(a.tactic) === norm(b.tactic) ? 0.9 : 0.4;
  else parts.type = 0.5;

  // Actors: the same group (by any of its names) or none named on one side.
  const ka = actorKeys(a.actors, a.description), kb = actorKeys(b.actors, b.description);
  const generic = new Set(["police", "military", "bandits"]);
  const named = (s: Set<string>) => [...s].filter((k) => !generic.has(k));
  const na = named(ka), nb = named(kb);
  if (ka.size && kb.size) {
    const shared = [...ka].filter((k) => kb.has(k));
    if (shared.some((k) => !generic.has(k))) parts.actors = 1;
    else if (shared.length) parts.actors = 0.7;
    else if (na.length && nb.length) parts.actors = 0.1;
    else parts.actors = 0.45;
  }

  // Toll: outlets differ; close figures agree, far ones do not, a missing figure says nothing.
  const da = a.deaths ?? null, db = b.deaths ?? null;
  if (da != null && db != null && (da > 0 || db > 0)) {
    const lo = Math.min(da, db), hi = Math.max(da, db);
    parts.toll = hi - lo <= 2 || lo / hi >= 0.5 ? 1 : lo / hi >= 0.25 ? 0.6 : lo === 0 ? 0.4 : 0.2;
  }
  parts.words = Math.min(1, overlap(wordSet(textA), wordSet(textB)) * 1.6);

  const score = parts.date * 0.2 + parts.distance * 0.25 + parts.type * 0.2 + parts.actors * 0.15 + parts.toll * 0.1 + parts.words * 0.1;
  const why = `date ${parts.date}, place ${parts.distance}${parts.placeNamed ? " (place named in both)" : ""}, type ${parts.type}, actors ${parts.actors}, toll ${parts.toll}, words ${Math.round(parts.words * 100) / 100}`;
  // Outlets do attribute one attack to different groups: two named groups with nothing in common never settle it by
  // the rules, either way; the AI reads both when the rest agrees.
  if (na.length && nb.length && parts.actors <= 0.1) return out(score >= ASK_SCORE - 0.1 ? null : "different", score, `${why}; the reports name different actors (${na.join(", ")} / ${nb.join(", ")})`);
  if (parts.type === 0) return out(score >= SAME_SCORE ? null : "different", score, `${why}; different kinds of event`);
  // Two or three days apart is never settled by the rules alone: a second attack on the same place is common.
  return out(score >= SAME_SCORE && parts.date >= 0.85 ? "same" : score < ASK_SCORE ? "different" : null, score, why);
}

const armed = (c: string | null | undefined) => c === "NSAG" || c === "STF" || c === "ICV";
