import type { Env } from "../bindings";
import { newId } from "../ids";
import { callStructured } from "./llm";
import { conflictRows, rowCategory, actorGroup, ACTOR_COLOR, type Row, type PictureEscalation, type ActorGroup } from "./conflictPicture";
import { PROVINCES, provinceAt, type Province } from "./conflictZones";
import { AFRICA_GEO_COUNTRIES } from "./africaGeo";
import { involvesAidWorkers, isAbduction } from "./aidWorkers";
import { eatDay } from "./dailyDigest";
import type { MasterCode } from "./incidentTypes";

/**
 * Weekly and monthly security reports (14 Dec 2026): a country's week or month in four parts:
 *
 *   1. the map of the period's key incidents, each with its full details;
 *   2. the period in statistics, against the period before: tempo, categories, actors, lethality, abductions,
 *      aid workers, where it happened and what changed;
 *   3. strategic context: two or three analytical articles on the period's major themes, each three paragraphs of
 *      descriptive analysis and three analytical reflections (interpretive and predictive), in the style of an
 *      intelligence assessment: bottom line up front, key judgements with estimative language and confidence;
 *   4. the regions at a glance: each region's level, its change, a map and a note, and a risk matrix of the regions
 *      over the past six weeks (weekly) or four months (monthly).
 *
 * Figures come from the Lens incident database, the reviewed and awaiting rows and the conflict monitor
 * (lib/conflictPicture.ts conflictRows), counted once each. The analysis is written by the analyst model from those
 * figures, the key incidents and the period's daily digests; an analyst can edit every written part afterwards.
 * Without the model, the report is still made, with its figures and maps, and the written parts left for the analyst.
 */

export type ReportKind = "week" | "month";
export type RiskLevel = "Critical" | "High" | "Elevated" | "Moderate" | "Low";
export const RISK_LEVELS: RiskLevel[] = ["Critical", "High", "Elevated", "Moderate", "Low"];
export type Confidence = "High" | "Moderate" | "Low";

export const CATEGORY_STYLE: Record<string, { label: string; color: string }> = {
  NSAG: { label: "Non-state armed groups", color: "#dc2626" },
  STF: { label: "State security forces", color: "#166534" },
  ICV: { label: "Intercommunal violence", color: "#eab308" },
  POL: { label: "Political violence & unrest", color: "#9333ea" },
  CRM: { label: "Crime", color: "#2563eb" },
  PRO: { label: "Protests", color: "#db2777" },
  OTHER: { label: "Other security", color: "#9ca3af" },
};
/** Not security incidents: counted apart, never in the risk. */
const NON_SECURITY = new Set(["ACC", "NAT", "HLT"]);
const CONFLICT = new Set(["NSAG", "STF", "ICV", "POL"]);

export interface Totals {
  incidents: number;
  deaths: number;
  fatal: number;
  abductions: number;
  aidWorkers: number;
  conflict: number;
  regions: number;
  /** Accidents, hazards and outbreaks: counted apart. */
  other: number;
}
export interface ReportStats {
  cur: Totals;
  prev: Totals;
  series: { day: string; n: number; deaths: number }[];
  prevSeries: { day: string; n: number; deaths: number }[];
  categories: { code: string; label: string; color: string; cur: number; prev: number; deaths: number }[];
  actors: { name: string; color: string; cur: number; prev: number }[];
  tactics: { name: string; cur: number; prev: number }[];
  regions: { name: string; cur: number; prev: number; deaths: number }[];
  peak: { day: string; n: number } | null;
  newAreas: string[];
  quietAreas: string[];
  /** Share of the period's incidents in its three busiest regions. */
  concentration: number;
  /** Plain statements of what changed, measured. */
  changes: string[];
}
export interface KeyIncident {
  n: number;
  day: string;
  title: string;
  place: string;
  region: string | null;
  lat: number;
  lon: number;
  category: string;
  actor: string;
  deaths: number;
  abduction: boolean;
  aidWorkers: boolean;
  details: string;
  url: string | null;
  risk: "Extreme" | "High" | "Moderate" | "Low";
}
export interface RegionBrief {
  name: string;
  cur: number;
  prev: number;
  deaths: number;
  prevDeaths: number;
  level: RiskLevel;
  prevLevel: RiskLevel;
  categories: { code: string; n: number }[];
  places: string[];
  series: number[];
  incidents: { day: string; title: string; place: string; details: string; deaths: number; category: string; url: string | null; lat: number; lon: number }[];
  /** Written: a headline and a note on the region's period, and its outlook. Editable. */
  headline: string;
  note: string;
  outlook: string;
}
export interface MatrixRow {
  region: string;
  levels: RiskLevel[];
  counts: number[];
}
export interface Article {
  id: string;
  kicker: string;
  title: string;
  paragraphs: string[];
  reflections: string[];
  confidence: Confidence;
  regions: string[];
}
export interface ReportContent {
  version: 1;
  kind: ReportKind;
  country: string;
  countryName: string;
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  title: string;
  bluf: string;
  keyJudgements: { text: string; confidence: Confidence }[];
  overall: RiskLevel;
  prevOverall: RiskLevel;
  stats: ReportStats;
  incidents: KeyIncident[];
  /** Every security incident of the period, for the map's context layer. */
  points: { lat: number; lon: number; category: string; actor: string; place: string; details: string; deaths: number; day: string }[];
  escalations: PictureEscalation[];
  articles: Article[];
  regions: RegionBrief[];
  /** The regions not briefed one by one: their figures only. */
  otherRegions: { name: string; cur: number; prev: number; deaths: number; level: RiskLevel }[];
  matrix: { periods: string[]; rows: MatrixRow[] };
  outlook: string;
  indicators: string[];
  sources: { database: number; awaitingReview: number; monitor: number; digests: number };
  writtenBy: "model" | "figures";
  edited?: { by: string; at: string } | null;
  generatedAt: string;
}

// ── Periods ─────────────────────────────────────────────────────────────

const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1;
const monthStart = (day: string) => `${day.slice(0, 7)}-01`;
const monthEnd = (day: string) => shift(`${shift(`${day.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, -1);

/**
 * The period a report covers. "last": the last full week (Monday to Sunday) or calendar month; "current": this week
 * or month so far (to yesterday). An explicit end day picks the week or month that ends on or contains it.
 */
export function reportPeriod(kind: ReportKind, which: "last" | "current" | string, now = Date.now()) {
  const today = eatDay(now);
  const yesterday = shift(today, -1);
  let from: string, to: string;
  if (kind === "week") {
    const anchor = which === "last" || which === "current" ? today : which;
    const dow = (new Date(`${anchor}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday 0
    const monday = shift(anchor, -dow);
    if (which === "last") [from, to] = [shift(monday, -7), shift(monday, -1)];
    else if (which === "current") [from, to] = [monday, yesterday < monday ? monday : yesterday];
    else [from, to] = [monday, shift(monday, 6)];
    return { from, to, prevFrom: shift(from, -7), prevTo: shift(from, -1) };
  }
  if (which === "last") {
    const lastMonth = shift(monthStart(today), -1);
    [from, to] = [monthStart(lastMonth), lastMonth];
  } else if (which === "current") [from, to] = [monthStart(today), yesterday < monthStart(today) ? monthStart(today) : yesterday];
  else [from, to] = [monthStart(which), monthEnd(which)];
  const prevTo = shift(from, -1);
  return { from, to, prevFrom: monthStart(prevTo), prevTo };
}

// ── Measuring ───────────────────────────────────────────────────────────

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const tacticName = (t: string | null) => cap(clean(t).replace(/^[A-Z]{2,4}-\d{2}-\d{2}\s*[-–:]?\s*/, "")) || "Unspecified";

interface Ev {
  row: Row;
  day: string;
  category: string;
  actor: ActorGroup;
  region: string | null;
  place: string;
  deaths: number;
  abduction: boolean;
  aid: boolean;
  security: boolean;
}

/** The country's regions (states, provinces, counties) and the one a row belongs to. */
function regionOf(row: Row, provinces: Province[], code: string): string | null {
  if (row.latitude != null && row.longitude != null) {
    const p = provinceAt(row.latitude, row.longitude);
    if (p && p.country === code) return p.name;
  }
  const named = clean(row.province).toLowerCase();
  if (!named) return null;
  const norm = (x: string) => x.toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "");
  const n = norm(named);
  return provinces.find((p) => norm(p.name) === n)?.name ?? provinces.find((p) => n.includes(norm(p.name)) || norm(p.name).includes(n))?.name ?? null;
}

function toEvents(rows: Row[], code: string): Ev[] {
  const provinces = PROVINCES.filter((p) => p.country === code);
  return rows.map((row) => {
    const category = rowCategory(row) ?? "OTHER";
    const text = `${row.tactic ?? ""} ${row.details ?? ""}`;
    return {
      row,
      day: row.d,
      category,
      actor: actorGroup(row),
      region: regionOf(row, provinces, code),
      place: clean(row.precise_location ?? row.city ?? row.county ?? row.province) || "Unspecified place",
      deaths: Math.max(0, Number(row.deaths) || 0),
      abduction: (Number(row.kidnapped) || 0) > 0 || isAbduction(null, text),
      aid: involvesAidWorkers(text),
      security: !NON_SECURITY.has(category),
    };
  });
}

function totals(evs: Ev[]): Totals {
  const sec = evs.filter((e) => e.security);
  return {
    incidents: sec.length,
    deaths: sec.reduce((s, e) => s + e.deaths, 0),
    fatal: sec.filter((e) => e.deaths > 0).length,
    abductions: sec.filter((e) => e.abduction).length,
    aidWorkers: sec.filter((e) => e.aid).length,
    conflict: sec.filter((e) => CONFLICT.has(e.category)).length,
    regions: new Set(sec.map((e) => e.region).filter(Boolean)).size,
    other: evs.length - sec.length,
  };
}

const WEIGHT: Record<string, number> = { NSAG: 3, STF: 2, ICV: 2.6, POL: 1.6, CRM: 1, PRO: 0.6, OTHER: 0.8 };
/** A region's risk for a span of days: weighted incidents, deaths and abductions per week. */
export function riskOf(evs: Ev[], days: number): RiskLevel {
  const sec = evs.filter((e) => e.security);
  const score = sec.reduce((s, e) => s + (WEIGHT[e.category] ?? 0.8) + Math.min(e.deaths, 30) * 0.7 + (e.abduction ? 3 : 0) + (e.aid ? 3 : 0), 0) * (7 / Math.max(1, days));
  return score >= 40 ? "Critical" : score >= 18 ? "High" : score >= 7 ? "Elevated" : score >= 2 ? "Moderate" : "Low";
}

const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}%`;

export function measure(cur: Ev[], prev: Ev[], from: string, to: string, prevFrom: string): ReportStats {
  const c = totals(cur), p = totals(prev);
  const days = daysBetween(from, to);
  const sec = cur.filter((e) => e.security), psec = prev.filter((e) => e.security);
  const series = Array.from({ length: days }, (_, i) => {
    const day = shift(from, i);
    const of = sec.filter((e) => e.day === day);
    return { day, n: of.length, deaths: of.reduce((s, e) => s + e.deaths, 0) };
  });
  const prevDays = daysBetween(prevFrom, shift(from, -1));
  const prevSeries = Array.from({ length: prevDays }, (_, i) => {
    const day = shift(prevFrom, i);
    const of = psec.filter((e) => e.day === day);
    return { day, n: of.length, deaths: of.reduce((s, e) => s + e.deaths, 0) };
  });
  const count = <K extends string>(list: Ev[], key: (e: Ev) => K) => list.reduce((m, e) => m.set(key(e), (m.get(key(e)) ?? 0) + 1), new Map<K, number>());
  const catCur = count(sec, (e) => (CATEGORY_STYLE[e.category] ? e.category : "OTHER"));
  const catPrev = count(psec, (e) => (CATEGORY_STYLE[e.category] ? e.category : "OTHER"));
  const categories = Object.entries(CATEGORY_STYLE)
    .map(([code, st]) => ({ code, label: st.label, color: st.color, cur: catCur.get(code) ?? 0, prev: catPrev.get(code) ?? 0, deaths: sec.filter((e) => (CATEGORY_STYLE[e.category] ? e.category : "OTHER") === code).reduce((s, e) => s + e.deaths, 0) }))
    .filter((x) => x.cur || x.prev)
    .sort((a, b) => b.cur - a.cur || b.prev - a.prev);
  const actCur = count(sec, (e) => e.actor), actPrev = count(psec, (e) => e.actor);
  const actors = [...new Set([...actCur.keys(), ...actPrev.keys()])]
    .map((name) => ({ name, color: ACTOR_COLOR[name] ?? "#9ca3af", cur: actCur.get(name) ?? 0, prev: actPrev.get(name) ?? 0 }))
    .sort((a, b) => b.cur - a.cur);
  const tCur = count(sec, (e) => tacticName(e.row.tactic)), tPrev = count(psec, (e) => tacticName(e.row.tactic));
  const tactics = [...tCur.keys()].filter((t) => t !== "Unspecified").map((name) => ({ name, cur: tCur.get(name) ?? 0, prev: tPrev.get(name) ?? 0 })).sort((a, b) => b.cur - a.cur).slice(0, 8);
  const rCur = count(sec.filter((e) => e.region), (e) => e.region!), rPrev = count(psec.filter((e) => e.region), (e) => e.region!);
  const regions = [...new Set([...rCur.keys(), ...rPrev.keys()])]
    .map((name) => ({ name, cur: rCur.get(name) ?? 0, prev: rPrev.get(name) ?? 0, deaths: sec.filter((e) => e.region === name).reduce((s, e) => s + e.deaths, 0) }))
    .sort((a, b) => b.cur - a.cur || b.deaths - a.deaths);
  const peak = series.reduce<{ day: string; n: number } | null>((best, d) => (d.n > (best?.n ?? 0) ? { day: d.day, n: d.n } : best), null);
  const newAreas = regions.filter((r) => r.cur > 0 && r.prev === 0).map((r) => r.name);
  const quietAreas = regions.filter((r) => r.cur === 0 && r.prev >= 2).map((r) => r.name);
  const top3 = regions.slice(0, 3).reduce((s, r) => s + r.cur, 0);
  const concentration = c.incidents ? Math.round((top3 / c.incidents) * 100) : 0;

  // What changed, measured (never more than the figures say).
  const changes: string[] = [];
  const perDay = (t: Totals, d: number) => t.incidents / Math.max(1, d);
  const tempo = pct(perDay(c, days), perDay(p, prevDays));
  if (c.incidents || p.incidents) changes.push(`Tempo ${tempo > 10 ? "rose" : tempo < -10 ? "fell" : "held steady"}: ${(c.incidents / days).toFixed(1)} security incidents a day against ${(p.incidents / Math.max(1, prevDays)).toFixed(1)} in the period before (${signed(tempo)}).`);
  if (c.deaths || p.deaths) {
    const lc = c.incidents ? c.deaths / c.incidents : 0, lp = p.incidents ? p.deaths / p.incidents : 0;
    changes.push(`Lethality ${lc > lp * 1.15 ? "rose" : lc < lp * 0.85 ? "fell" : "was steady"}: ${lc.toFixed(2)} reported deaths per incident (${lp.toFixed(2)} before); ${c.fatal} of ${c.incidents} incidents were deadly.`);
  }
  const mover = categories.filter((x) => x.cur + x.prev >= 3).map((x) => ({ ...x, d: x.cur - x.prev })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
  if (mover && mover.d) changes.push(`${mover.label} moved most: ${mover.cur} incidents against ${mover.prev} (${signed(pct(mover.cur, mover.prev))}).`);
  if (c.conflict) changes.push(`Conflict violence (armed groups, security forces, intercommunal and political) made up ${Math.round((c.conflict / Math.max(1, c.incidents)) * 100)}% of incidents (${Math.round((p.conflict / Math.max(1, p.incidents)) * 100)}% before).`);
  if (newAreas.length) changes.push(`New areas of activity: ${newAreas.slice(0, 5).join(", ")}${newAreas.length > 5 ? ` and ${newAreas.length - 5} more` : ""}, with no incident in the period before.`);
  if (quietAreas.length) changes.push(`Quieter: ${quietAreas.slice(0, 4).join(", ")} recorded no incident after ${quietAreas.length === 1 ? "an active" : "active"} previous period.`);
  if (c.abductions || p.abductions) changes.push(`Abductions: ${c.abductions} incidents (${p.abductions} before)${c.aidWorkers ? `; ${c.aidWorkers} involved aid or NGO staff` : ""}.`);
  if (concentration && regions.length > 3) changes.push(`Concentration: ${concentration}% of incidents fell in three regions (${regions.slice(0, 3).map((r) => r.name).join(", ")}).`);
  return { cur: c, prev: p, series, prevSeries, categories, actors, tactics, regions, peak, newAreas, quietAreas, concentration, changes };
}

function keyIncidents(evs: Ev[], max: number): KeyIncident[] {
  const score = (e: Ev) => Math.min(e.deaths, 50) * 3 + (CONFLICT.has(e.category) ? 4 : 0) + (e.abduction ? 7 : 0) + (e.aid ? 9 : 0) + (e.category === "NSAG" ? 2 : 0) + (e.row.reviewed ? 1 : 0);
  return evs
    .filter((e) => e.security && e.row.latitude != null && e.row.longitude != null)
    .sort((a, b) => score(b) - score(a) || b.day.localeCompare(a.day))
    .slice(0, max)
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((e, i) => ({
      n: i + 1,
      day: e.day,
      title: `${tacticName(e.row.tactic)}${e.deaths ? `, ${e.deaths} killed` : ""}${e.abduction && !/abduct|kidnap/i.test(e.row.tactic ?? "") ? ", abduction" : ""} — ${e.place}`,
      place: [e.place, e.region].filter((x, j, a) => x && a.indexOf(x) === j).join(", "),
      region: e.region,
      lat: e.row.latitude!,
      lon: e.row.longitude!,
      category: CATEGORY_STYLE[e.category] ? e.category : "OTHER",
      actor: e.actor,
      deaths: e.deaths,
      abduction: e.abduction,
      aidWorkers: e.aid,
      details: clean(e.row.details) || tacticName(e.row.tactic),
      url: e.row.url ?? null,
      risk: e.deaths >= 10 || e.aid ? "Extreme" : e.deaths >= 3 || e.abduction || e.category === "NSAG" ? "High" : e.deaths > 0 || CONFLICT.has(e.category) ? "Moderate" : "Low",
    }));
}

/** The matrix's periods: six weeks or four months, the report's own last. */
function matrixPeriods(kind: ReportKind, from: string, to: string): { label: string; from: string; to: string }[] {
  const out: { label: string; from: string; to: string }[] = [];
  if (kind === "week") {
    for (let i = 5; i >= 0; i--) {
      const f = shift(from, -7 * i), t = shift(to, -7 * i);
      out.push({ label: new Date(`${f}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }), from: f, to: t });
    }
  } else {
    let f = from, t = to;
    const list: { label: string; from: string; to: string }[] = [];
    for (let i = 0; i < 4; i++) {
      list.unshift({ label: new Date(`${f}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }), from: f, to: t });
      t = shift(f, -1);
      f = monthStart(t);
    }
    out.push(...list);
  }
  return out;
}

// ── Writing ─────────────────────────────────────────────────────────────

const STYLE =
  `Write as a senior all-source intelligence analyst producing a finished assessment for decision-makers, in the tradition of US national intelligence products: ` +
  `bottom line up front; key judgements in estimative language (almost certainly, very likely, likely, roughly even chance, unlikely, very unlikely) with a confidence level (High, Moderate, Low) that reflects the evidence, not the importance; ` +
  `clearly separate what happened (reporting) from what it means (assessment, "we assess"); identify patterns, trends, inflection points, drivers and second-order effects; ` +
  `bring deep local nuance (actors and their alliances and rivalries, clan, ethnic and communal dynamics, seasonal patterns such as transhumance, rains and harvests, local politics, security-force posture, cross-border dynamics) and global exposure (regional powers, international actors, comparable cases) where it genuinely illuminates; ` +
  `sharp, precise, economical British English; no hype, no filler, no clichés, no hedging for its own sake. ` +
  `Ground every factual statement in the figures and incidents given: never invent an incident, a figure, a quote or a name. Background knowledge may frame and interpret, never stand in for evidence. Where evidence is thin, say so and lower the confidence.`;

const ASSESS_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "the report's headline: the period's defining development or dynamic, at most 14 words, no colon-led label" },
    bluf: { type: "string", description: "bottom line up front: 3 or 4 sentences, the most important assessment first" },
    key_judgements: {
      type: "array",
      items: { type: "object", properties: { text: { type: "string", description: "one or two sentences in estimative language" }, confidence: { type: "string", enum: ["High", "Moderate", "Low"] } }, required: ["text", "confidence"] },
      description: "3 to 5 key judgements",
    },
    articles: {
      type: "array",
      description: "2 or 3 strategic context articles on the period's major themes, the most consequential first",
      items: {
        type: "object",
        properties: {
          kicker: { type: "string", description: "2 to 4 word theme label, e.g. 'Jubaland', 'Security forces', 'Cross-border'" },
          title: { type: "string", description: "analytical headline, at most 14 words" },
          paragraphs: { type: "array", items: { type: "string" }, description: "exactly 3 paragraphs of descriptive analysis, each 90 to 150 words: what happened and what it means; patterns, trends and nuances" },
          reflections: { type: "array", items: { type: "string" }, description: "exactly 3 analytical reflections: interpretive and predictive, each one or two sentences, estimative language" },
          confidence: { type: "string", enum: ["High", "Moderate", "Low"] },
          regions: { type: "array", items: { type: "string" }, description: "the regions it concerns, as named in the figures" },
        },
        required: ["kicker", "title", "paragraphs", "reflections", "confidence"],
      },
    },
    outlook: { type: "string", description: "outlook for the next week (weekly) or month (monthly): 4 to 6 sentences, estimative, with the most likely course and the main alternative" },
    indicators: { type: "array", items: { type: "string" }, description: "4 to 6 indicators and warnings to watch, each specific and observable" },
  },
  required: ["title", "bluf", "key_judgements", "articles", "outlook", "indicators"],
};
interface Assessed {
  title: string;
  bluf: string;
  key_judgements: { text: string; confidence: Confidence }[];
  articles: { kicker: string; title: string; paragraphs: string[]; reflections: string[]; confidence: Confidence; regions?: string[] }[];
  outlook: string;
  indicators: string[];
}
const REGION_SCHEMA = {
  type: "object",
  properties: {
    regions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          region: { type: "string", description: "exactly as named in the list" },
          headline: { type: "string", description: "the region's period in at most 10 words" },
          note: { type: "string", description: "3 to 5 sentences: what happened, the pattern behind it, and why the level moved (or held)" },
          outlook: { type: "string", description: "one sentence, estimative" },
        },
        required: ["region", "headline", "note", "outlook"],
      },
    },
  },
  required: ["regions"],
};

const CONFS: Confidence[] = ["High", "Moderate", "Low"];
const conf = (c: unknown): Confidence => (CONFS.includes(c as Confidence) ? (c as Confidence) : "Moderate");

/** The period's daily digests for the country: what the news reported, as context for the analysis. */
async function digestContext(env: Env, code: string, from: string, to: string): Promise<{ lines: string[]; count: number }> {
  try {
    const r = await env.DB.prepare("SELECT day, content FROM daily_digests WHERE country_code = ? AND day BETWEEN ? AND ? AND content IS NOT NULL ORDER BY day").bind(code, from, to).all<{ day: string; content: string }>();
    const lines: string[] = [];
    for (const row of r.results ?? []) {
      try {
        const c = JSON.parse(row.content) as { entries?: { section: string; title: string; summary: string }[] };
        for (const e of c.entries ?? []) if (e.section !== "neighbours") lines.push(`${row.day} [${e.section}] ${e.title}: ${clean(e.summary).slice(0, 420)}`);
      } catch {
        /* unreadable */
      }
    }
    return { lines: lines.slice(-90), count: r.results?.length ?? 0 };
  } catch {
    return { lines: [], count: 0 };
  }
}

// ── Storage ─────────────────────────────────────────────────────────────

let ready = new WeakSet<object>();
export function resetReportTables() {
  ready = new WeakSet();
}
export async function ensureReportTables(env: Env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS periodic_reports (
      id TEXT PRIMARY KEY, country_code TEXT NOT NULL, kind TEXT NOT NULL, period_from TEXT NOT NULL, period_to TEXT NOT NULL,
      status TEXT NOT NULL, content TEXT, error TEXT, created_by TEXT, created_at TEXT NOT NULL, written_at TEXT, edited_at TEXT, edited_by TEXT,
      UNIQUE (country_code, kind, period_from, period_to))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS periodic_report_shares (token TEXT PRIMARY KEY, report_id TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL, revoked_at TEXT)`),
  ]);
  ready.add(env.DB);
}
export interface ReportRow {
  id: string;
  country_code: string;
  kind: ReportKind;
  period_from: string;
  period_to: string;
  status: string;
  content: string | null;
  error: string | null;
  created_by: string | null;
  created_at: string;
  written_at: string | null;
  edited_at: string | null;
  edited_by: string | null;
}
export async function listReports(env: Env, limit = 80) {
  await ensureReportTables(env);
  const r = await env.DB.prepare("SELECT id, country_code, kind, period_from, period_to, status, error, written_at, edited_at FROM periodic_reports ORDER BY period_to DESC, written_at DESC LIMIT ?").bind(limit).all();
  return r.results ?? [];
}
export async function getReport(env: Env, id: string): Promise<ReportRow | null> {
  await ensureReportTables(env);
  return (await env.DB.prepare("SELECT * FROM periodic_reports WHERE id = ?").bind(id).first<ReportRow>()) ?? null;
}

/** Writes (or rewrites) a country's weekly or monthly report. An analyst's edits are replaced only by a rewrite. */
export async function writeReport(env: Env, code: string, kind: ReportKind, which: "last" | "current" | string, by: string | null): Promise<ReportRow> {
  await ensureReportTables(env);
  const { from, to, prevFrom, prevTo } = reportPeriod(kind, which);
  const now = new Date().toISOString();
  await env.DB.prepare("INSERT OR IGNORE INTO periodic_reports (id, country_code, kind, period_from, period_to, status, created_by, created_at) VALUES (?,?,?,?,?,'pending',?,?)")
    .bind(newId(), code, kind, from, to, by, now).run();
  try {
    const content = await composeReport(env, code, kind, from, to, prevFrom, prevTo);
    await env.DB.prepare("UPDATE periodic_reports SET status = 'ready', content = ?, error = NULL, written_at = ?, edited_at = NULL, edited_by = NULL WHERE country_code = ? AND kind = ? AND period_from = ? AND period_to = ?")
      .bind(JSON.stringify(content), new Date().toISOString(), code, kind, from, to).run();
  } catch (err) {
    console.error(`[report] ${code} ${kind} ${from}..${to} failed`, err);
    await env.DB.prepare("UPDATE periodic_reports SET status = CASE WHEN content IS NULL THEN 'failed' ELSE status END, error = ? WHERE country_code = ? AND kind = ? AND period_from = ? AND period_to = ?")
      .bind(err instanceof Error ? err.message : String(err), code, kind, from, to).run();
  }
  return (await env.DB.prepare("SELECT * FROM periodic_reports WHERE country_code = ? AND kind = ? AND period_from = ? AND period_to = ?").bind(code, kind, from, to).first<ReportRow>())!;
}

export async function composeReport(env: Env, code: string, kind: ReportKind, from: string, to: string, prevFrom: string, prevTo: string): Promise<ReportContent> {
  const countryName = AFRICA_GEO_COUNTRIES[code]?.name ?? code;
  const periods = matrixPeriods(kind, from, to);
  const loadFrom = [periods[0].from, prevFrom].sort()[0];
  const { rows, escalations, sources } = await conflictRows(env, code, loadFrom, to, from);
  const evs = toEvents(rows, code);
  const inSpan = (a: string, b: string) => evs.filter((e) => e.day >= a && e.day <= b);
  const cur = inSpan(from, to), prev = inSpan(prevFrom, prevTo);
  const days = daysBetween(from, to), prevDays = daysBetween(prevFrom, prevTo);
  const stats = measure(cur, prev, from, to, prevFrom);
  const incidents = keyIncidents(cur, kind === "week" ? 24 : 40);

  // Regions: the busiest briefed one by one; the rest in figures.
  const briefCount = kind === "week" ? 6 : 8;
  const regionNames = stats.regions.map((r) => r.name);
  const briefed = regionNames.filter((n) => stats.regions.find((r) => r.name === n)!.cur > 0).slice(0, briefCount);
  const regionOfEv = (name: string, list: Ev[]) => list.filter((e) => e.region === name);
  const seriesDays = Array.from({ length: days }, (_, i) => shift(from, i));
  const regions: RegionBrief[] = briefed.map((name) => {
    const c = regionOfEv(name, cur).filter((e) => e.security), p = regionOfEv(name, prev).filter((e) => e.security);
    const cats = [...c.reduce((m, e) => m.set(CATEGORY_STYLE[e.category] ? e.category : "OTHER", (m.get(CATEGORY_STYLE[e.category] ? e.category : "OTHER") ?? 0) + 1), new Map<string, number>())]
      .map(([k, n]) => ({ code: k, n }))
      .sort((a, b) => b.n - a.n);
    const places = [...c.reduce((m, e) => m.set(e.place, (m.get(e.place) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).map(([pl]) => pl).slice(0, 4);
    const top = [...c].filter((e) => e.row.latitude != null).sort((a, b) => b.deaths - a.deaths || (b.abduction ? 1 : 0) - (a.abduction ? 1 : 0) || b.day.localeCompare(a.day));
    return {
      name,
      cur: c.length,
      prev: p.length,
      deaths: c.reduce((s, e) => s + e.deaths, 0),
      prevDeaths: p.reduce((s, e) => s + e.deaths, 0),
      level: riskOf(c, days),
      prevLevel: riskOf(p, prevDays),
      categories: cats,
      places,
      series: kind === "week" ? seriesDays.map((d) => c.filter((e) => e.day === d).length) : chunk(seriesDays, 7).map((w) => c.filter((e) => w.includes(e.day)).length),
      incidents: top.slice(0, 40).map((e) => ({
        day: e.day, title: `${tacticName(e.row.tactic)}${e.deaths ? `, ${e.deaths} killed` : ""}`, place: e.place, details: clean(e.row.details) || tacticName(e.row.tactic),
        deaths: e.deaths, category: CATEGORY_STYLE[e.category] ? e.category : "OTHER", url: e.row.url ?? null, lat: e.row.latitude!, lon: e.row.longitude!,
      })),
      headline: "",
      note: "",
      outlook: "",
    };
  });
  const otherRegions = stats.regions
    .filter((r) => !briefed.includes(r.name))
    .map((r) => ({ name: r.name, cur: r.cur, prev: r.prev, deaths: r.deaths, level: riskOf(regionOfEv(r.name, cur), days) }));

  // The risk matrix: the regions with the most activity over the matrix's periods.
  const matrixRegions = [...new Set(evs.filter((e) => e.region && e.security && e.day >= periods[0].from).map((e) => e.region!))]
    .map((name) => ({ name, n: evs.filter((e) => e.region === name && e.security && e.day >= periods[0].from).length }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 12)
    .map((r) => r.name);
  const matrix = {
    periods: periods.map((p) => p.label),
    rows: matrixRegions.map((region) => {
      const per = periods.map((p) => evs.filter((e) => e.region === region && e.security && e.day >= p.from && e.day <= p.to));
      return { region, levels: per.map((list, i) => riskOf(list, daysBetween(periods[i].from, periods[i].to))), counts: per.map((l) => l.length) };
    }),
  };
  // The country's level: its worst region's (a country is as dangerous as its most dangerous area for those there).
  const allLevels = stats.regions.map((r) => riskOf(regionOfEv(r.name, cur), days));
  const allPrev = stats.regions.map((r) => riskOf(regionOfEv(r.name, prev), prevDays));
  const overall = worstOf(allLevels.length ? allLevels : [riskOf(cur, days)]);
  const prevOverall = worstOf(allPrev.length ? allPrev : [riskOf(prev, prevDays)]);

  // The analysis.
  const ctx = await digestContext(env, code, from, to);
  const periodLabel = kind === "week" ? "week" : "month";
  const figures = [
    `${countryName}, ${kind === "week" ? "week" : "month"} ${from} to ${to}; compared with ${prevFrom} to ${prevTo}.`,
    `Security incidents ${stats.cur.incidents} (before ${stats.prev.incidents}); reported deaths ${stats.cur.deaths} (${stats.prev.deaths}); deadly incidents ${stats.cur.fatal}; abductions ${stats.cur.abductions} (${stats.prev.abductions}); incidents involving aid workers ${stats.cur.aidWorkers}; regions affected ${stats.cur.regions} (${stats.prev.regions}).`,
    `By category (now / before / deaths): ${stats.categories.map((x) => `${x.label} ${x.cur}/${x.prev}/${x.deaths}`).join("; ")}.`,
    `By actor (now / before): ${stats.actors.map((a) => `${a.name} ${a.cur}/${a.prev}`).join("; ")}.`,
    `Main methods: ${stats.tactics.map((t) => `${t.name} ${t.cur} (${t.prev})`).join("; ")}.`,
    `Measured changes: ${stats.changes.join(" ")}`,
    `Regions (incidents now/before, deaths, level now/before): ${regions.map((r) => `${r.name} ${r.cur}/${r.prev}, ${r.deaths} dead, ${r.level}/${r.prevLevel}`).join("; ")}${otherRegions.length ? `; others: ${otherRegions.slice(0, 12).map((r) => `${r.name} ${r.cur}/${r.prev}`).join("; ")}` : ""}.`,
  ].join("\n");
  const incidentLines = incidents.map((i) => `#${i.n} ${i.day} | ${CATEGORY_STYLE[i.category]?.label ?? i.category} | ${i.actor} | ${i.place}${i.deaths ? ` | ${i.deaths} killed` : ""}${i.abduction ? " | abduction" : ""}${i.aidWorkers ? " | aid workers" : ""}\n   ${i.details.slice(0, 500)}`).join("\n");
  const escLines = escalations.slice(0, 20).map((e) => `${e.level.toUpperCase()} | ${e.headline} (${e.place}): ${e.summary.slice(0, 400)}`).join("\n");
  const user =
    `FIGURES\n${figures}\n\nKEY INCIDENTS OF THE ${periodLabel.toUpperCase()}\n${incidentLines || "(none recorded)"}\n\nESCALATIONS FLAGGED BY THE LENS\n${escLines || "(none)"}\n\n` +
    `THE ${periodLabel.toUpperCase()}'S DAILY DIGESTS (news reporting)\n${ctx.lines.join("\n") || "(no daily digest written for the period)"}`;
  const [assessed, regionNotes] = await Promise.all([
    callStructured<Assessed>(env, {
      role: "analyst",
      feature: "reports",
      toolName: "write_assessment",
      toolDescription: `Write the ${countryName} ${periodLabel}ly security assessment`,
      maxTokens: 9000,
      schema: ASSESS_SCHEMA,
      system:
        `You write the ${countryName} ${kind === "week" ? "Weekly" : "Monthly"} Security Assessment for Afrilens Consulting, read by security managers, humanitarian leaders, diplomats and investors. ${STYLE} ` +
        `The strategic context articles must each take a major theme of the ${periodLabel} (a conflict dynamic, an actor's shift, a region, a political process, a cross-border effect), not repeat the incident list: three paragraphs of descriptive analysis (what happened and what it means, the patterns, trends and nuances), then three analytical reflections that interpret and anticipate. ` +
        `Cover only ${countryName}; a neighbour matters only through its effect on ${countryName}.`,
      user,
    }).catch(() => null),
    regions.length
      ? callStructured<{ regions: { region: string; headline: string; note: string; outlook: string }[] }>(env, {
          role: "analyst",
          feature: "reports",
          toolName: "write_region_notes",
          toolDescription: "Write a note on each region's period",
          maxTokens: 5000,
          schema: REGION_SCHEMA,
          system: `You write the "regions at a glance" section of the ${countryName} ${periodLabel}ly security assessment. ${STYLE} For each region listed, explain what drove its level and its change, with local nuance.`,
          user:
            `${figures}\n\nREGIONS TO WRITE (exactly these names):\n` +
            regions
              .map((r) => `== ${r.name}: ${r.cur} incidents (${r.prev} before), ${r.deaths} dead (${r.prevDeaths} before), level ${r.level} (${r.prevLevel} before); categories ${r.categories.map((c) => `${CATEGORY_STYLE[c.code]?.label ?? c.code} ${c.n}`).join(", ")}; places ${r.places.join(", ")}\n${r.incidents.slice(0, 8).map((i) => `   ${i.day} ${i.place}: ${i.details.slice(0, 300)}`).join("\n")}`)
              .join("\n"),
        }).catch(() => null)
      : Promise.resolve(null),
  ]);
  const a = assessed?.data;
  for (const r of regions) {
    const w = regionNotes?.data.regions?.find((x) => x.region.toLowerCase() === r.name.toLowerCase());
    if (w) Object.assign(r, { headline: clean(w.headline), note: clean(w.note), outlook: clean(w.outlook) });
  }
  const articles: Article[] = (a?.articles ?? []).slice(0, 3).map((x, i) => ({
    id: `a${i + 1}`,
    kicker: clean(x.kicker),
    title: clean(x.title),
    paragraphs: (x.paragraphs ?? []).map(clean).filter(Boolean).slice(0, 3),
    reflections: (x.reflections ?? []).map(clean).filter(Boolean).slice(0, 3),
    confidence: conf(x.confidence),
    regions: x.regions ?? [],
  }));
  // Two articles at least: the analyst writes what the model could not.
  while (articles.length < 2)
    articles.push({ id: `a${articles.length + 1}`, kicker: "Analyst to write", title: "Strategic context to be written by the analyst", paragraphs: ["", "", ""], reflections: ["", "", ""], confidence: "Moderate", regions: [] });

  return {
    version: 1,
    kind,
    country: code,
    countryName,
    from,
    to,
    prevFrom,
    prevTo,
    title: clean(a?.title) || `${countryName}: the ${periodLabel} in security`,
    bluf: clean(a?.bluf) || stats.changes.slice(0, 3).join(" "),
    keyJudgements: (a?.key_judgements ?? []).map((k) => ({ text: clean(k.text), confidence: conf(k.confidence) })).filter((k) => k.text).slice(0, 5),
    overall,
    prevOverall,
    stats,
    incidents,
    points: cur
      .filter((e) => e.security && e.row.latitude != null && e.row.longitude != null)
      .slice(0, 1500)
      .map((e) => ({ lat: e.row.latitude!, lon: e.row.longitude!, category: CATEGORY_STYLE[e.category] ? e.category : "OTHER", actor: e.actor, place: e.place, details: clean(e.row.details).slice(0, 600), deaths: e.deaths, day: e.day })),
    escalations: escalations.filter((e) => e.level === "critical" || e.level === "elevated").slice(0, 20),
    articles,
    regions,
    otherRegions,
    matrix,
    outlook: clean(a?.outlook),
    indicators: (a?.indicators ?? []).map(clean).filter(Boolean).slice(0, 6),
    sources: { database: sources.database, awaitingReview: sources.awaitingReview, monitor: sources.monitor, digests: ctx.count },
    writtenBy: a ? "model" : "figures",
    edited: null,
    generatedAt: new Date().toISOString(),
  };
}

const chunk = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const worstOf = (levels: RiskLevel[]) => RISK_LEVELS.find((l) => levels.includes(l)) ?? "Low";

// ── Analyst editing ─────────────────────────────────────────────────────

/** The written parts an analyst may change; figures, maps and incidents stay as measured. */
export interface ReportEdits {
  title?: string;
  bluf?: string;
  keyJudgements?: { text: string; confidence: Confidence }[];
  articles?: { id: string; kicker: string; title: string; paragraphs: string[]; reflections: string[]; confidence: Confidence }[];
  regions?: { name: string; headline: string; note: string; outlook: string; level?: RiskLevel }[];
  outlook?: string;
  indicators?: string[];
  overall?: RiskLevel;
}
export function applyEdits(c: ReportContent, e: ReportEdits, by: string): ReportContent {
  const out: ReportContent = { ...c };
  const t = (s: unknown, max = 6000) => (typeof s === "string" ? s.trim().slice(0, max) : "");
  if (e.title !== undefined) out.title = t(e.title, 200) || c.title;
  if (e.bluf !== undefined) out.bluf = t(e.bluf);
  if (e.outlook !== undefined) out.outlook = t(e.outlook);
  if (e.overall && RISK_LEVELS.includes(e.overall)) out.overall = e.overall;
  if (e.keyJudgements) out.keyJudgements = e.keyJudgements.map((k) => ({ text: t(k.text, 1200), confidence: conf(k.confidence) })).filter((k) => k.text).slice(0, 8);
  if (e.indicators) out.indicators = e.indicators.map((x) => t(x, 600)).filter(Boolean).slice(0, 10);
  if (e.articles)
    out.articles = e.articles
      .map((x, i) => ({
        id: x.id || `a${i + 1}`,
        kicker: t(x.kicker, 60),
        title: t(x.title, 200),
        paragraphs: (x.paragraphs ?? []).map((p) => t(p)).slice(0, 6),
        reflections: (x.reflections ?? []).map((p) => t(p, 1200)).slice(0, 6),
        confidence: conf(x.confidence),
        regions: c.articles.find((o) => o.id === x.id)?.regions ?? [],
      }))
      .filter((x) => x.title || x.paragraphs.some(Boolean));
  if (e.regions)
    out.regions = c.regions.map((r) => {
      const w = e.regions!.find((x) => x.name === r.name);
      return w ? { ...r, headline: t(w.headline, 200), note: t(w.note), outlook: t(w.outlook, 1200), level: w.level && RISK_LEVELS.includes(w.level) ? w.level : r.level } : r;
    });
  out.edited = { by, at: new Date().toISOString() };
  return out;
}
