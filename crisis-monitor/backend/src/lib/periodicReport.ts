import { applySectionEdits } from "./editMode";
import { cleanFigs, writeCustomSection, type CustomMode, type CustomSection, type FigLayout } from "./customSections";
import type { Env } from "../bindings";
import { newId } from "../ids";
import { callStructured } from "./llm";
import { longWriteTimeout } from "./aiTimeouts";
import { wordSet, overlap } from "./duplicateCheck";
import { houseStyle, getGuide } from "./houseStyle";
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
  /** Measured: the region's period in one line of statistics. */
  stat?: string;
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
  /** Two or three short points read before the article (the "highlights" box). */
  highlights?: string[];
  paragraphs: string[];
  reflections: string[];
  confidence: Confidence;
  regions: string[];
}
export type DomainLevel = "Severe" | "Significant" | "Moderate" | "Negligible";
export const DOMAINS = ["Political", "Security", "Economic", "Social", "Information"] as const;
export type Trend = "up" | "steady" | "down";
export const THREAT_TYPES = ["Armed conflict", "Intercommunal", "Crime", "Civil unrest"] as const;
const THREAT_OF: Record<string, (typeof THREAT_TYPES)[number]> = { NSAG: "Armed conflict", STF: "Armed conflict", ICV: "Intercommunal", CRM: "Crime", POL: "Civil unrest", PRO: "Civil unrest" };
/** What each alert level means, for the reader (the report's key). */
export const LEVEL_DEFINITIONS: Record<RiskLevel, string> = {
  Critical: "Attacks, armed clashes or serious violent crime are occurring or highly likely; lethal threat to anyone present. Movement only if essential, with full mitigation.",
  High: "Violence is frequent and could well affect anyone in the area; deadly incidents recur. Essential movement with planning, communications and daylight travel.",
  Elevated: "Violent incidents are regular but localised; a threat to those exposed to the wrong place or time. Heightened awareness and journey planning.",
  Moderate: "Incidents occur but are mostly opportunistic or isolated. Normal activity with standard precautions.",
  Low: "Few or no security incidents; violence is unlikely. Normal precautions.",
};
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
  /** The longer view: the last 12 weeks (weekly) or 6 months (monthly), by category, this period last. */
  trend?: { labels: string[]; series: { code: string; label: string; color: string; counts: number[] }[]; deaths: number[] };
  /** The same period a year before, for scale. */
  yoy?: { incidents: number; deaths: number; from: string; to: string } | null;
  /** The headline figures, as large callouts ("46% … of armed-group incidents were in Mandera"). */
  callouts?: { value: string; text: string }[];
  /** Incidents by day of the week, Monday first. */
  weekdays?: number[];
  /** Each region's level for each kind of threat, and its trend. */
  threatMatrix?: { types: string[]; rows: { region: string; cells: { level: RiskLevel; trend: Trend; n: number }[] }[] };
  /** Every security incident of the period, in date order. */
  log?: { day: string; region: string | null; place: string; category: string; tactic: string; deaths: number; details: string; url: string | null }[];
  /** The analyst's order of the movable sections (map, overview, stats, context, regions, neighbours, outlook). */
  sectionOrder?: string[];
  /** Sections the analyst added from a prompt (lib/customSections.ts). */
  customSections?: CustomSection[];
  /** Where each figure sits in its text and how wide it is. */
  figLayout?: FigLayout;
  /** Section headings rewritten by the analyst (kicker, title, lead by section id). */
  headings?: Record<string, { kicker?: string; title?: string; lead?: string }>;
  /** Sections the analyst deleted (left out of the page; restorable while editing). */
  hiddenSections?: string[];
  /** Written: the executive summary, 2 or 3 paragraphs of prose (the second page). */
  executiveSummary?: string[];
  /** Written: the summary's points, each pointing to its section ("overview", "stats", "article:a1", "region:<name>", "neighbours", "outlook"). */
  summary?: { text: string; target: string }[];
  /** Written: the period in brief (politics, governance, economy, humanitarian, international). */
  overview?: string[];
  /** Written: the neighbourhood: the main development next door and its effect on the country. */
  neighbours?: { title: string; paragraphs: string[]; reflections: string[]; countries: string[] } | null;
  /** Written: the threat outlook in five domains. */
  domains?: { domain: string; level: DomainLevel; trend: Trend; note: string }[];
  /** Written: the dates ahead that matter for security, with an alert level. */
  calendar?: { date: string; event: string; note: string; alert: "Low" | "Moderate" | "High" | "Extreme" }[];
  /** The numbered sources the articles cite as [n]. */
  sourceList?: { n: number; title: string; outlet: string; url: string; day: string }[];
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
  // Custom dates ("2026-11-03..2026-11-20"): exactly that span, compared with the span of the same length before it.
  const custom = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(which);
  if (custom) {
    const [f, t] = custom[1] <= custom[2] ? [custom[1], custom[2]] : [custom[2], custom[1]];
    const len = daysBetween(f, t);
    return { from: f, to: t, prevFrom: shift(f, -len), prevTo: shift(f, -1) };
  }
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
const ACRONYMS = /\b(ied|ieds|rpg|rsf|saf|kdf|sna|updf|fardc|nsag|ngo|ngos|un|au|idp|idps|svbied|vbied)\b/gi;
const tacticName = (t: string | null) => cap(clean(t).replace(/^[A-Z]{2,4}-\d{2}-\d{2}\s*[-–:]?\s*/, "")).replace(ACRONYMS, (m) => (m.toLowerCase().endsWith("s") && m.length > 3 ? m.slice(0, -1).toUpperCase() + "s" : m.toUpperCase())) || "Unspecified";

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

/**
 * One incident, one entry (14 Dec 2026). Before anything is counted, mapped or written, reports of the same incident
 * are merged: the same Lens incident or record; or the same kind of event within a day of each other at the same place
 * (or within 15 km) told in mostly the same words, or with the same toll. The fullest account is kept, with the highest
 * toll reported. Borderline pairs are left to the AI (aiDuplicates).
 */
export function mergeDuplicates<E extends Pick<Ev, "row" | "day" | "category" | "place" | "deaths" | "abduction" | "aid" | "region">>(evs: E[], extra: [number, number][] = []): E[] {
  const parent = evs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (a: number, b: number) => {
    const x = find(a), y = find(b);
    if (x !== y) parent[y] = x;
  };
  const words = evs.map((e) => wordSet(`${e.row.tactic ?? ""} ${e.row.details ?? ""}`));
  const day = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00Z`);
  const place = (e: E) => e.place.toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "");
  const byKey = new Map<string, number>();
  evs.forEach((e, i) => {
    for (const k of [e.row.incidentId ? `i:${e.row.incidentId}` : null, e.row.ref ? `r:${e.row.ref}` : null]) {
      if (!k) continue;
      const j = byKey.get(k);
      if (j === undefined) byKey.set(k, i);
      else join(j, i);
    }
  });
  for (let i = 0; i < evs.length; i++)
    for (let j = 0; j < i; j++) {
      const a = evs[i], b = evs[j];
      if (a.category !== b.category || Math.abs(day(a.day) - day(b.day)) > 86_400_000) continue;
      const near =
        (place(a) && place(a) !== "unspecifiedplace" && place(a) === place(b)) ||
        (a.row.latitude != null && b.row.latitude != null && kmBetween(a.row.latitude, a.row.longitude!, b.row.latitude, b.row.longitude!) <= 15 && a.region === b.region);
      if (!near) continue;
      if (overlap(words[i], words[j]) >= 0.45 || (a.deaths > 0 && a.deaths === b.deaths)) join(j, i);
    }
  for (const [a, b] of extra) if (evs[a] && evs[b]) join(a, b);
  const groups = new Map<number, E[]>();
  evs.forEach((e, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), e]));
  return [...groups.values()].map((g) => {
    if (g.length === 1) return g[0];
    const best = [...g].sort((x, y) => (y.row.details?.length ?? 0) - (x.row.details?.length ?? 0))[0];
    const first = g.map((e) => e.day).sort()[0];
    return { ...best, day: first, deaths: Math.max(...g.map((e) => e.deaths)), abduction: g.some((e) => e.abduction), aid: g.some((e) => e.aid), row: { ...best.row, d: first, deaths: Math.max(...g.map((e) => e.deaths)), reviewed: Math.max(...g.map((e) => Number(e.row.reviewed) || 0)) } };
  });
}
const kmBetween = (la1: number, lo1: number, la2: number, lo2: number) => {
  const r = Math.PI / 180, dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/** Pairs of the period's entries that the rules could not settle, put to the AI: is each the same incident? */
async function aiDuplicates(env: Env, evs: Ev[], from: string, to: string): Promise<[number, number][]> {
  const day = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00Z`);
  const words = evs.map((e) => wordSet(`${e.place} ${e.row.tactic ?? ""} ${e.row.details ?? ""}`));
  const pairs: { a: number; b: number; s: number }[] = [];
  for (let i = 0; i < evs.length; i++) {
    if (evs[i].day < from || evs[i].day > to) continue;
    for (let j = 0; j < i; j++) {
      const a = evs[i], b = evs[j];
      if (Math.abs(day(a.day) - day(b.day)) > 2 * 86_400_000) continue;
      const geo = a.row.latitude != null && b.row.latitude != null ? kmBetween(a.row.latitude, a.row.longitude!, b.row.latitude, b.row.longitude!) <= 120 : a.region != null && a.region === b.region;
      if (!geo) continue;
      const s = overlap(words[i], words[j]);
      if (a.category !== b.category && s < 0.3) continue;
      if (s < 0.15 && !(a.deaths > 0 && a.deaths === b.deaths)) continue;
      pairs.push({ a: i, b: j, s });
    }
  }
  if (!pairs.length) return [];
  const ask = pairs.sort((x, y) => y.s - x.s).slice(0, 40);
  const line = (e: Ev) => `${e.day} · ${e.place}${e.region ? `, ${e.region}` : ""} · ${e.category} · ${e.deaths} dead · ${(e.row.details ?? e.row.tactic ?? "").slice(0, 260)}`;
  const r = await callStructured<{ same: number[] }>(env, {
    role: "coder",
    feature: "reports",
    toolName: "same_incidents",
    toolDescription: "Say which pairs report the same incident",
    maxTokens: 800,
    schema: { type: "object", properties: { same: { type: "array", items: { type: "integer" }, description: "the numbers of the pairs that are the same real-world incident" } }, required: ["same"] },
    system:
      "For each numbered pair of incident reports, decide whether both describe the SAME real-world incident: the same act by the same actors in the same place or area (a town and its county or region count as the same place), within two days, even if worded differently, from different outlets or with different tolls. Two attacks, clashes or protests on different days, in different places or by different actors are different incidents, even in the same conflict. When unsure, they are different.",
    user: ask.map((p, k) => `PAIR ${k + 1}\n A: ${line(evs[p.a])}\n B: ${line(evs[p.b])}`).join("\n\n"),
  }).catch(() => null);
  return (r?.data?.same ?? []).map((n: number) => ask[n - 1]).filter(Boolean).map((p) => [p.b, p.a] as [number, number]);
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
    const len = Math.max(1, daysBetween(from, to));
    for (let i = 5; i >= 0; i--) {
      const f = shift(from, -len * i), t = shift(to, -len * i);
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

/** The longer view's periods: the 12 weeks or 6 months to the report's end, the report's own last. */
function trendPeriods(kind: ReportKind, from: string, to: string): { label: string; from: string; to: string }[] {
  if (kind === "week") {
    const len = Math.max(1, daysBetween(from, to));
    return Array.from({ length: 12 }, (_, k) => {
      const i = 11 - k;
      const f = shift(from, -len * i), t = shift(to, -len * i);
      return { label: new Date(`${f}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }), from: f, to: t };
    });
  }
  const out: { label: string; from: string; to: string }[] = [];
  let f = from, t = to;
  for (let i = 0; i < 6; i++) {
    out.unshift({ label: new Date(`${f}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }), from: f, to: t });
    t = shift(f, -1);
    f = monthStart(t);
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
    executive_summary: {
      type: "array",
      items: { type: "string" },
      description:
        "the executive summary, the report's one summary of the period (there is no separate 'in brief' section): 3 paragraphs of 110 to 170 words, flowing prose, bottom line up front: the security picture first (the key developments, the patterns and trends behind them and what they mean), then the political, governance, economic, humanitarian and international developments as they bear on security and operations, woven in rather than listed. It folds in the key judgements in estimative language (almost certainly, very likely, likely, roughly even chance, unlikely) WITHOUT numbering, bullet points or confidence labels ('high confidence' etc.); quote the figures that matter",
    },
    key_judgements: {
      type: "array",
      items: { type: "object", properties: { text: { type: "string", description: "one or two sentences in estimative language" }, confidence: { type: "string", enum: ["High", "Moderate", "Low"] } }, required: ["text", "confidence"] },
      description: "3 to 5 key judgements",
    },
    summary: {
      type: "array",
      description: "the executive summary: 5 to 8 points, each 1 or 2 sentences, in the order of the report, each pointing to the section that develops it",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          target: { type: "string", description: "'stats', 'article:1' (2, 3: the article's number), 'region:<exact region name>', 'neighbours' or 'outlook'" },
        },
        required: ["text", "target"],
      },
    },
    articles: {
      type: "array",
      description: "2 or 3 strategic context articles on the period's major themes, the most consequential first",
      items: {
        type: "object",
        properties: {
          kicker: { type: "string", description: "2 to 4 word theme label, e.g. 'Jubaland', 'Security forces', 'Cross-border'" },
          title: { type: "string", description: "analytical headline, at most 14 words" },
          highlights: { type: "array", items: { type: "string" }, description: "2 or 3 one-line points of fact the article rests on, read before it" },
          paragraphs: { type: "array", items: { type: "string" }, description: "exactly 3 paragraphs of descriptive analysis, each 90 to 150 words: what happened and what it means; patterns, trends and nuances. Cite the numbered SOURCES as [n] after the facts they support" },
          reflections: { type: "array", items: { type: "string" }, description: "exactly 3 analytical reflections: interpretive and predictive, each one or two sentences, estimative language" },
          confidence: { type: "string", enum: ["High", "Moderate", "Low"] },
          regions: { type: "array", items: { type: "string" }, description: "the regions it concerns, as named in the figures" },
        },
        required: ["kicker", "title", "paragraphs", "reflections", "confidence"],
      },
    },
    neighbours: {
      type: "object",
      description: "the neighbourhood: the single most consequential development in a neighbouring country in the period and what it means for this country (spill-over, refugees, cross-border armed groups, trade, diplomacy). Omit the fields' content (empty strings) if the period's reporting has nothing material",
      properties: {
        title: { type: "string" },
        paragraphs: { type: "array", items: { type: "string" }, description: "2 paragraphs of 70 to 120 words" },
        reflections: { type: "array", items: { type: "string" }, description: "2 analytical reflections on the effect on this country, estimative" },
        countries: { type: "array", items: { type: "string" }, description: "ISO codes of the neighbours concerned" },
      },
      required: ["title", "paragraphs", "reflections"],
    },
    domains: {
      type: "array",
      description: "the threat outlook in exactly five domains: Political, Security, Economic, Social, Information; each with its current threat level, its direction and one sentence on why",
      items: {
        type: "object",
        properties: {
          domain: { type: "string", enum: ["Political", "Security", "Economic", "Social", "Information"] },
          level: { type: "string", enum: ["Severe", "Significant", "Moderate", "Negligible"] },
          trend: { type: "string", enum: ["up", "steady", "down"], description: "up: the threat is rising" },
          note: { type: "string" },
        },
        required: ["domain", "level", "trend", "note"],
      },
    },
    calendar: {
      type: "array",
      description: "0 to 6 dated events in the coming week (weekly) or month (monthly) that matter for security: scheduled political events, elections, court rulings, protests called, anniversaries of major attacks, public holidays. ONLY events you are confident are scheduled or recur on that date; never invent one",
      items: {
        type: "object",
        properties: { date: { type: "string", description: "e.g. '2 April' or '12–14 December'" }, event: { type: "string" }, note: { type: "string", description: "why it matters for security" }, alert: { type: "string", enum: ["Low", "Moderate", "High", "Extreme"] } },
        required: ["date", "event", "note", "alert"],
      },
    },
    outlook: { type: "string", description: "outlook for the next week (weekly) or month (monthly): 4 to 6 sentences, estimative, with the most likely course and the main alternative" },
    indicators: { type: "array", items: { type: "string" }, description: "4 to 6 indicators and warnings to watch, each specific and observable" },
  },
  required: ["title", "executive_summary", "bluf", "key_judgements", "articles", "domains", "outlook", "indicators"],
};
interface Assessed {
  title: string;
  executive_summary?: string[];
  bluf: string;
  key_judgements: { text: string; confidence: Confidence }[];
  summary?: { text: string; target: string }[];
  overview?: string[];
  articles: { kicker: string; title: string; highlights?: string[]; paragraphs: string[]; reflections: string[]; confidence: Confidence; regions?: string[] }[];
  neighbours?: { title: string; paragraphs: string[]; reflections: string[]; countries?: string[] };
  domains?: { domain: string; level: DomainLevel; trend: Trend; note: string }[];
  calendar?: { date: string; event: string; note: string; alert: "Low" | "Moderate" | "High" | "Extreme" }[];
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

/** The period's daily digests for the country: what the news reported, as context for the analysis, with each
 *  development's first source numbered for citation, and the neighbours' developments apart. */
async function digestContext(env: Env, code: string, from: string, to: string) {
  const lines: string[] = [];
  const neighbours: string[] = [];
  const sources: { title: string; outlet: string; url: string; day: string }[] = [];
  let count = 0;
  try {
    const r = await env.DB.prepare("SELECT day, content FROM daily_digests WHERE country_code = ? AND day BETWEEN ? AND ? AND content IS NOT NULL ORDER BY day").bind(code, from, to).all<{ day: string; content: string }>();
    count = r.results?.length ?? 0;
    for (const row of r.results ?? []) {
      try {
        const c = JSON.parse(row.content) as { entries?: { section: string; title: string; summary: string; country?: string | null; sources?: { title: string; outlet: string; url: string }[] }[] };
        for (const e of c.entries ?? []) {
          const src = e.sources?.[0];
          let tag = "";
          if (src?.url && sources.length < 80) {
            sources.push({ title: clean(src.title), outlet: src.outlet, url: src.url, day: row.day });
            tag = ` [${sources.length}]`;
          }
          const line = `${row.day} [${e.section}${e.country && e.section === "neighbours" ? ` ${e.country}` : ""}] ${e.title}: ${clean(e.summary).slice(0, 420)}${tag}`;
          (e.section === "neighbours" ? neighbours : lines).push(line);
        }
      } catch {
        /* unreadable */
      }
    }
  } catch {
    /* no digests table */
  }
  return { lines: lines.slice(-90), neighbours: neighbours.slice(-30), sources, count };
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
  const trendSpans = trendPeriods(kind, from, to);
  const loadFrom = [periods[0].from, prevFrom, trendSpans[0].from].sort()[0];
  const { rows, escalations, sources } = await conflictRows(env, code, loadFrom, to, from);
  // One incident, one entry, before anything is counted or written.
  const raw = mergeDuplicates(toEvents(rows, code));
  const evs = mergeDuplicates(raw, await aiDuplicates(env, raw, prevFrom < from ? prevFrom : from, to).catch(() => []));
  const inSpan = (a: string, b: string) => evs.filter((e) => e.day >= a && e.day <= b);
  const cur = inSpan(from, to), prev = inSpan(prevFrom, prevTo);
  const days = daysBetween(from, to), prevDays = daysBetween(prevFrom, prevTo);
  const stats = measure(cur, prev, from, to, prevFrom);
  const incidents = keyIncidents(cur, kind === "week" ? 24 : 40);
  const secOf = (list: Ev[]) => list.filter((e) => e.security);
  const catKey = (e: Ev) => (CATEGORY_STYLE[e.category] ? e.category : "OTHER");

  // The longer view: 12 weeks or 6 months by category.
  const trend = {
    labels: trendSpans.map((t) => t.label),
    series: Object.entries(CATEGORY_STYLE)
      .map(([c, st]) => ({ code: c, label: st.label, color: st.color, counts: trendSpans.map((t) => secOf(inSpan(t.from, t.to)).filter((e) => catKey(e) === c).length) }))
      .filter((x) => x.counts.some(Boolean)),
    deaths: trendSpans.map((t) => secOf(inSpan(t.from, t.to)).reduce((a, e) => a + e.deaths, 0)),
  };
  // The same period a year before.
  let yoy: ReportContent["yoy"] = null;
  try {
    const yFrom = shift(from, kind === "week" ? -364 : -365), yTo = shift(to, kind === "week" ? -364 : -365);
    const y = await conflictRows(env, code, yFrom, yTo, yTo);
    const t = totals(toEvents(y.rows, code));
    yoy = { incidents: t.incidents, deaths: t.deaths, from: yFrom, to: yTo };
  } catch {
    yoy = null;
  }
  // Days of the week.
  const weekdays = [0, 1, 2, 3, 4, 5, 6].map((k) => secOf(cur).filter((e) => (new Date(`${e.day}T12:00:00Z`).getUTCDay() + 6) % 7 === k).length);
  // The headline figures.
  const callouts: { value: string; text: string }[] = [];
  const sc = secOf(cur);
  if (sc.length) {
    const top = stats.categories[0];
    if (top) callouts.push({ value: `${Math.round((top.cur / sc.length) * 100)}%`, text: `of security incidents were ${top.label.toLowerCase()}` });
    if (top) {
      const inTop = sc.filter((e) => catKey(e) === top.code && e.region);
      const byRegion = [...inTop.reduce((m, e) => m.set(e.region!, (m.get(e.region!) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])[0];
      if (byRegion && inTop.length >= 3) callouts.push({ value: `${Math.round((byRegion[1] / inTop.length) * 100)}%`, text: `of ${top.label.toLowerCase()} incidents occurred in ${byRegion[0]}` });
    }
    if (stats.cur.fatal) callouts.push({ value: `${Math.round((stats.cur.fatal / sc.length) * 100)}%`, text: `of incidents were deadly: ${stats.cur.deaths} people reported killed` });
    const wk = weekdays.indexOf(Math.max(...weekdays));
    const DAY = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
    if (kind === "month" && sc.length >= 10) callouts.push({ value: `${Math.round((weekdays[wk] / sc.length) * 100)}%`, text: `of incidents fell on ${DAY[wk]}` });
    if (yoy && (yoy.incidents || yoy.deaths)) callouts.push({ value: `${stats.cur.incidents >= yoy.incidents ? "+" : "−"}${Math.abs(pct(stats.cur.incidents, yoy.incidents))}%`, text: `incidents against the same ${kind} a year ago (${yoy.incidents})` });
    if (stats.cur.abductions) callouts.push({ value: String(stats.cur.abductions), text: `abduction${stats.cur.abductions === 1 ? "" : "s"}${stats.cur.aidWorkers ? `; ${stats.cur.aidWorkers} incident${stats.cur.aidWorkers === 1 ? "" : "s"} involved aid workers` : ""}` });
  }
  // Every security incident, in date order.
  const log = [...sc]
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(0, kind === "week" ? 200 : 400)
    .map((e) => ({ day: e.day, region: e.region, place: e.place, category: catKey(e), tactic: tacticName(e.row.tactic), deaths: e.deaths, details: clean(e.row.details) || tacticName(e.row.tactic), url: e.row.url ?? null }));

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
    const d = pct(c.length, p.length);
    const topPlace = places[0] ? c.filter((e) => e.place === places[0]).length : 0;
    const stat = [
      !p.length && c.length
        ? `New activity: ${c.length} incident${c.length === 1 ? "" : "s"}, none the ${kind} before.`
        : p.length || c.length
        ? `${c.length === p.length ? "No change in" : `A ${Math.abs(d)}% ${c.length > p.length ? "increase" : "decrease"} in`} activity against the ${kind} before (${c.length} incident${c.length === 1 ? "" : "s"}, ${p.length} before).`
        : "",
      topPlace >= 2 && c.length >= 3 ? `${Math.round((topPlace / c.length) * 100)}% of incidents were in ${places[0]}.` : "",
      cats[0] && c.length >= 3 ? `${CATEGORY_STYLE[cats[0].code]?.label ?? "Other"} accounted for ${Math.round((cats[0].n / c.length) * 100)}% of incidents.` : "",
    ].filter(Boolean).join(" ");
    return {
      name,
      stat,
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
  // Each region's level for each kind of threat, this period against the one before.
  const typeRisk = (list: Ev[], type: string, d: number) => riskOf(list.filter((e) => e.security && THREAT_OF[e.category] === type), d);
  const threatMatrix = {
    types: [...THREAT_TYPES],
    rows: matrixRegions.map((region) => ({
      region,
      cells: THREAT_TYPES.map((type) => {
        const nowL = typeRisk(regionOfEv(region, cur), type, days), beforeL = typeRisk(regionOfEv(region, prev), type, prevDays);
        return {
          level: nowL,
          trend: (RISK_LEVELS.indexOf(nowL) < RISK_LEVELS.indexOf(beforeL) ? "up" : RISK_LEVELS.indexOf(nowL) > RISK_LEVELS.indexOf(beforeL) ? "down" : "steady") as Trend,
          n: regionOfEv(region, cur).filter((e) => e.security && THREAT_OF[e.category] === type).length,
        };
      }),
    })),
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
    `THE ${periodLabel.toUpperCase()}'S DAILY DIGESTS (news reporting; [n] is the number of its source in SOURCES)\n${ctx.lines.join("\n") || "(no daily digest written for the period)"}\n\n` +
    `THE NEIGHBOURS (for the neighbourhood section only)\n${ctx.neighbours.join("\n") || "(none reported)"}\n\n` +
    `SOURCES (cite as [n])\n${ctx.sources.map((x, i) => `[${i + 1}] ${x.outlet}, ${x.day}: ${x.title}`).join("\n") || "(none)"}\n\n` +
    `REGIONS (exact names, for summary targets): ${regions.map((r) => r.name).join("; ")}`;
  // What the analyst has taught the platform: the house style, and the order they put a report's sections in.
  const [house, guide] = await Promise.all([houseStyle(env, "analysis"), getGuide(env).catch(() => null)]);
  const [assessed, regionNotes] = await Promise.all([
    callStructured<Assessed>(env, {
      role: "analyst",
      feature: "reports",
      toolName: "write_assessment",
      toolDescription: `Write the ${countryName} ${periodLabel}ly security assessment`,
      maxTokens: 14000,
      timeoutMs: longWriteTimeout(14000),
      schema: ASSESS_SCHEMA,
      system:
        `You write the ${countryName} ${kind === "week" ? "Weekly" : "Monthly"} Security Assessment for Afrilens Consulting, read by security managers, humanitarian leaders, diplomats and investors. ${STYLE} ` +
        `The executive summary is the report's second page and what leaders read if they read nothing else: prose, bottom line up front, on the patterns, trends and key developments; no lists, no numbering, no confidence labels. ` +
        `The strategic context articles must each take a major theme of the ${periodLabel} (a conflict dynamic, an actor's shift, a region, a political process, a cross-border effect), not repeat the incident list: three paragraphs of descriptive analysis (what happened and what it means, the patterns, trends and nuances), then three analytical reflections that interpret and anticipate. ` +
        `Cover only ${countryName}; a neighbour matters only through its effect on ${countryName}.` +
        house,
      user,
    }).catch(() => null),
    regions.length
      ? callStructured<{ regions: { region: string; headline: string; note: string; outlook: string }[] }>(env, {
          role: "analyst",
          feature: "reports",
          toolName: "write_region_notes",
          toolDescription: "Write a note on each region's period",
          maxTokens: 5000,
          timeoutMs: longWriteTimeout(5000),
          schema: REGION_SCHEMA,
          system: `You write the "regions at a glance" section of the ${countryName} ${periodLabel}ly security assessment. ${STYLE} For each region listed, explain what drove its level and its change, with local nuance.${house}`,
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
    highlights: (x.highlights ?? []).map(clean).filter(Boolean).slice(0, 3),
    paragraphs: (x.paragraphs ?? []).map(clean).filter(Boolean).slice(0, 3),
    reflections: (x.reflections ?? []).map(clean).filter(Boolean).slice(0, 3),
    confidence: conf(x.confidence),
    regions: x.regions ?? [],
  }));
  // Two articles at least: the analyst writes what the model could not.
  while (articles.length < 2)
    articles.push({ id: `a${articles.length + 1}`, kicker: "Analyst to write", title: "Strategic context to be written by the analyst", paragraphs: ["", "", ""], reflections: ["", "", ""], confidence: "Moderate", regions: [] });

  const content: ReportContent = {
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
    executiveSummary: (a?.executive_summary ?? []).map(clean).filter(Boolean).slice(0, 4),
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
    trend,
    yoy,
    callouts: callouts.slice(0, 4),
    weekdays,
    threatMatrix,
    log,
    summary: (a?.summary ?? []).map((x) => ({ text: clean(x.text), target: clean(x.target) })).filter((x) => x.text).slice(0, 9),
    overview: [],
    sectionOrder: guide?.prefs.sectionOrder,
    neighbours: a?.neighbours?.title && a.neighbours.paragraphs?.some(Boolean)
      ? { title: clean(a.neighbours.title), paragraphs: a.neighbours.paragraphs.map(clean).filter(Boolean).slice(0, 3), reflections: (a.neighbours.reflections ?? []).map(clean).filter(Boolean).slice(0, 3), countries: a.neighbours.countries ?? [] }
      : null,
    domains: DOMAINS.map((dn) => {
      const x = a?.domains?.find((y) => y.domain === dn);
      return { domain: dn, level: (["Severe", "Significant", "Moderate", "Negligible"].includes(x?.level ?? "") ? x!.level : "Moderate") as DomainLevel, trend: (["up", "steady", "down"].includes(x?.trend ?? "") ? x!.trend : "steady") as Trend, note: clean(x?.note) };
    }),
    calendar: (a?.calendar ?? []).filter((x) => x.date && x.event).slice(0, 6).map((x) => ({ date: clean(x.date), event: clean(x.event), note: clean(x.note), alert: (["Low", "Moderate", "High", "Extreme"].includes(x.alert) ? x.alert : "Moderate") as "Low" | "Moderate" | "High" | "Extreme" })),
    sourceList: ctx.sources.map((x, i) => ({ n: i + 1, ...x })),
    sources: { database: sources.database, awaitingReview: sources.awaitingReview, monitor: sources.monitor, digests: ctx.count },
    writtenBy: a ? "model" : "figures",
    edited: null,
    generatedAt: new Date().toISOString(),
  };
  // The structure learned from the last edited report: hidden sections, rewritten headings, prompted sections
  // written again for this period.
  content.hiddenSections = guide?.prefs.reportHidden;
  content.headings = guide?.prefs.reportHeadings;
  const learned = guide?.prefs.reportCustom ?? [];
  if (learned.length) {
    const material = reportMaterial(content);
    const secs: CustomSection[] = [];
    for (const l of learned.slice(0, 6)) {
      const cs = await writeCustomSection(env, { prompt: l.prompt, mode: (["analysis", "infographic", "both"].includes(l.mode) ? l.mode : "analysis") as CustomMode, material, house, style: STYLE, product: product(content) }).catch(() => null);
      if (cs) secs.push(cs);
    }
    content.customSections = secs;
  }
  return content;
}

const chunk = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const worstOf = (levels: RiskLevel[]) => RISK_LEVELS.find((l) => levels.includes(l)) ?? "Low";

// ── Analyst editing ─────────────────────────────────────────────────────

/** The written parts an analyst may change; figures, maps and incidents stay as measured. */
export interface ReportEdits {
  title?: string;
  bluf?: string;
  keyJudgements?: { text: string; confidence: Confidence }[];
  articles?: { id: string; kicker: string; title: string; highlights?: string[]; paragraphs: string[]; reflections: string[]; confidence: Confidence }[];
  regions?: { name: string; headline: string; note: string; outlook: string; level?: RiskLevel }[];
  outlook?: string;
  indicators?: string[];
  overall?: RiskLevel;
  summary?: { text: string; target: string }[];
  executiveSummary?: string[];
  sectionOrder?: string[];
  regionOrder?: string[];
  overview?: string[];
  neighbours?: { title: string; paragraphs: string[]; reflections: string[] } | null;
  domains?: { domain: string; level: DomainLevel; trend: Trend; note: string }[];
  calendar?: { date: string; event: string; note: string; alert: "Low" | "Moderate" | "High" | "Extreme" }[];
  highlights?: Record<string, string[]>;
  /** Typed on the page itself: path → text (e.g. "articles.0.paragraphs.2"). */
  paths?: Record<string, string>;
  /** Chips changed on the page itself: path → value (e.g. "regions.3.level"). */
  cycles?: Record<string, string>;
  /** The page's order after moving: sec → section keys, art → article ids, reg → region names. */
  order?: { sec?: string[]; art?: string[]; reg?: string[] };
  /** Articles the analyst deleted on the page, by id. */
  dropped?: string[];
  /** Sections deleted on the page, by key (the full list at the time of saving). */
  hidden?: string[];
  /** Figure places and widths, by figure id. */
  figs?: Record<string, { place: string; width: number }>;
}

const SECTION_KEYS = ["map", "overview", "stats", "context", "regions", "neighbours", "outlook"];

/**
 * Applies what the analyst typed and changed on the page itself. Paths name the place in the report's content;
 * anything else is ignored. A paragraph or bullet emptied on the page is removed; region notes come back as paragraphs.
 */
function applyPageEdits(c: ReportContent, e: ReportEdits): ReportContent {
  const out: ReportContent = structuredClone(c);
  const t = (s: unknown, max = 6000) => (typeof s === "string" ? s.replace(/\s+\n/g, "\n").trim().slice(0, max) : "");
  const list = (arr: string[] | undefined, j: number, v: string, max: number) => {
    const a = [...(arr ?? [])];
    while (a.length <= j) a.push("");
    a[j] = t(v, max);
    return a;
  };
  const notes = new Map<number, string[]>();
  for (const [path, raw] of Object.entries(e.paths ?? {})) {
    const k = path.split(".");
    const i = Number(k[1]), j = Number(k[3]);
    if (k[0] === "title") out.title = t(raw, 200) || c.title;
    else if (k[0] === "outlook") out.outlook = t(raw);
    else if (k[0] === "executiveSummary") out.executiveSummary = list(out.executiveSummary, i, raw, 6000);
    else if (k[0] === "overview") out.overview = list(out.overview, i, raw, 6000);
    else if (k[0] === "indicators") out.indicators = list(out.indicators, i, raw, 600);
    else if (k[0] === "articles" && out.articles[i]) {
      const a = out.articles[i];
      if (k[2] === "kicker") a.kicker = t(raw, 60);
      else if (k[2] === "title") a.title = t(raw, 200) || a.title;
      else if (k[2] === "paragraphs") a.paragraphs = list(a.paragraphs, j, raw, 6000);
      else if (k[2] === "reflections") a.reflections = list(a.reflections, j, raw, 1200);
      else if (k[2] === "highlights") a.highlights = list(a.highlights, j, raw, 400);
    } else if (k[0] === "regions" && out.regions[i]) {
      const r = out.regions[i];
      if (k[2] === "headline") r.headline = t(raw, 200);
      else if (k[2] === "outlook") r.outlook = t(raw, 1200);
      else if (k[2] === "notep") notes.set(i, list(notes.get(i), j, raw, 6000));
    } else if (k[0] === "neighbours" && out.neighbours) {
      const n = out.neighbours;
      if (k[1] === "title") n.title = t(raw, 200) || n.title;
      else if (k[1] === "paragraphs") n.paragraphs = list(n.paragraphs, Number(k[2]), raw, 6000);
      else if (k[1] === "reflections") n.reflections = list(n.reflections, Number(k[2]), raw, 1200);
    } else if (k[0] === "domains" && out.domains?.[i] && k[2] === "note") out.domains[i].note = t(raw, 800);
    else if (k[0] === "calendar" && out.calendar?.[i] && ["date", "event", "note"].includes(k[2])) (out.calendar[i] as Record<string, string>)[k[2]] = t(raw, k[2] === "note" ? 600 : 200);
  }
  for (const [i, ps] of notes) out.regions[i].note = ps.filter(Boolean).join("\n\n");
  for (const [path, v] of Object.entries(e.cycles ?? {})) {
    const k = path.split(".");
    const i = Number(k[1]);
    if (k[0] === "overall" && RISK_LEVELS.includes(v as RiskLevel)) out.overall = v as RiskLevel;
    else if (k[0] === "regions" && out.regions[i] && RISK_LEVELS.includes(v as RiskLevel)) out.regions[i].level = v as RiskLevel;
    else if (k[0] === "articles" && out.articles[i] && ["High", "Moderate", "Low"].includes(v)) out.articles[i].confidence = v as Confidence;
    else if (k[0] === "domains" && out.domains?.[i] && k[2] === "level" && ["Severe", "Significant", "Moderate", "Negligible"].includes(v)) out.domains[i].level = v as DomainLevel;
    else if (k[0] === "domains" && out.domains?.[i] && k[2] === "trend" && ["up", "steady", "down"].includes(v)) out.domains[i].trend = v as Trend;
    else if (k[0] === "calendar" && out.calendar?.[i] && ["Low", "Moderate", "High", "Extreme"].includes(v)) out.calendar[i].alert = v as "Low" | "Moderate" | "High" | "Extreme";
  }
  // Emptied paragraphs and bullets go.
  const keep = (a?: string[]) => (a ?? []).filter(Boolean);
  out.executiveSummary = keep(out.executiveSummary);
  out.overview = keep(out.overview);
  out.indicators = keep(out.indicators);
  out.articles = out.articles.map((a) => ({ ...a, paragraphs: keep(a.paragraphs), reflections: keep(a.reflections), highlights: keep(a.highlights) }));
  if (out.neighbours) out.neighbours = { ...out.neighbours, paragraphs: keep(out.neighbours.paragraphs), reflections: keep(out.neighbours.reflections) };
  // Order, as left on the page.
  const o = e.order ?? {};
  const byOrder = <T,>(items: T[], key: (x: T) => string, order?: string[]) => {
    if (!order?.length) return items;
    const pos = new Map(order.map((n, i) => [n, i]));
    return [...items].sort((a, b) => (pos.get(key(a)) ?? 999) - (pos.get(key(b)) ?? 999));
  };
  if (o.sec?.length) out.sectionOrder = o.sec.filter((k) => SECTION_KEYS.includes(k));
  Object.assign(out, applySectionEdits(out, e, (id) => SECTION_KEYS.includes(id) || (out.customSections ?? []).some((cs) => cs.id === id)));
  // Prompted sections: their text and prompt (paths), their kind (cycle); figure places and widths.
  if (out.customSections) {
    out.customSections = out.customSections.map((cs) => ({ ...cs, paragraphs: [...cs.paragraphs] }));
    for (const [path, raw] of Object.entries(e.paths ?? {})) {
      const m = /^customSections\.(\d+)\.(prompt|paragraphs)(?:\.(\d+))?$/.exec(path);
      const cs = m ? out.customSections[Number(m[1])] : undefined;
      if (!cs) continue;
      if (m![2] === "prompt") cs.prompt = String(raw).trim().slice(0, 4000);
      else cs.paragraphs[Number(m![3])] = String(raw).trim().slice(0, 6000);
    }
    for (const [path, v] of Object.entries(e.cycles ?? {})) {
      const m = /^customSections\.(\d+)\.mode$/.exec(path);
      const cs = m ? out.customSections[Number(m[1])] : undefined;
      if (cs && ["analysis", "infographic", "both"].includes(v)) cs.mode = v as CustomMode;
    }
    for (const cs of out.customSections) cs.paragraphs = cs.paragraphs.filter((p) => p && p.trim());
  }
  if (e.figs) out.figLayout = { ...(out.figLayout ?? {}), ...cleanFigs(e.figs) };
  if (e.dropped?.length) out.articles = out.articles.filter((a) => !e.dropped!.includes(a.id));
  out.articles = byOrder(out.articles, (a) => a.id, o.art);
  out.regions = byOrder(out.regions, (r) => r.name, o.reg);
  return out;
}

export function applyEdits(c: ReportContent, e: ReportEdits, by: string): ReportContent {
  const out: ReportContent = e.paths || e.cycles || e.order || e.dropped || e.hidden || e.figs ? applyPageEdits(c, e) : { ...c };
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
        highlights: ((x as { highlights?: string[] }).highlights ?? c.articles.find((o) => o.id === x.id)?.highlights ?? []).map((h) => t(h, 400)).filter(Boolean).slice(0, 5),
      }))
      .filter((x) => x.title || x.paragraphs.some(Boolean));
  if (e.regions)
    out.regions = c.regions.map((r) => {
      const w = e.regions!.find((x) => x.name === r.name);
      return w ? { ...r, headline: t(w.headline, 200), note: t(w.note), outlook: t(w.outlook, 1200), level: w.level && RISK_LEVELS.includes(w.level) ? w.level : r.level } : r;
    });
  if (e.summary) out.summary = e.summary.map((x) => ({ text: t(x.text, 1200), target: t(x.target, 120) })).filter((x) => x.text).slice(0, 12);
  if (e.overview) out.overview = e.overview.map((x) => t(x)).filter(Boolean).slice(0, 8);
  if (e.sectionOrder) out.sectionOrder = e.sectionOrder.filter((k) => SECTION_KEYS.includes(k));
  if (e.regionOrder) {
    const pos = new Map(e.regionOrder.map((n, i) => [n, i]));
    out.regions = [...out.regions].sort((a, b) => (pos.get(a.name) ?? 99) - (pos.get(b.name) ?? 99));
  }
  if (e.executiveSummary) out.executiveSummary = e.executiveSummary.map((x) => t(x)).filter(Boolean).slice(0, 5);
  if (e.neighbours !== undefined) out.neighbours = e.neighbours && e.neighbours.title ? { title: t(e.neighbours.title, 200), paragraphs: e.neighbours.paragraphs.map((x) => t(x)).filter(Boolean), reflections: e.neighbours.reflections.map((x) => t(x, 1200)).filter(Boolean), countries: c.neighbours?.countries ?? [] } : null;
  if (e.domains) out.domains = e.domains.map((d) => ({ domain: t(d.domain, 40), level: (["Severe", "Significant", "Moderate", "Negligible"].includes(d.level) ? d.level : "Moderate") as DomainLevel, trend: (["up", "steady", "down"].includes(d.trend) ? d.trend : "steady") as Trend, note: t(d.note, 800) }));
  if (e.calendar) out.calendar = e.calendar.map((x) => ({ date: t(x.date, 60), event: t(x.event, 200), note: t(x.note, 600), alert: (["Low", "Moderate", "High", "Extreme"].includes(x.alert) ? x.alert : "Moderate") as "Low" | "Moderate" | "High" | "Extreme" })).filter((x) => x.event).slice(0, 12);
  if (e.highlights) out.articles = out.articles.map((a) => (e.highlights![a.id] ? { ...a, highlights: e.highlights![a.id].map((x) => t(x, 400)).filter(Boolean).slice(0, 5) } : a));
  out.edited = { by, at: new Date().toISOString() };
  return out;
}

/** The report's written parts, by where they sit: what the house style learns from when the analyst rewrites them. */
export function textsOf(c: ReportContent): Record<string, string> {
  const out: Record<string, string> = { title: c.title, outlook: c.outlook };
  (c.executiveSummary ?? []).forEach((p, i) => (out[`executive summary ${i + 1}`] = p));
  c.articles.forEach((a) => {
    out[`article ${a.id} title`] = a.title;
    a.paragraphs.forEach((p, i) => (out[`article ${a.id} paragraph ${i + 1}`] = p));
    a.reflections.forEach((p, i) => (out[`article ${a.id} reflection ${i + 1}`] = p));
  });
  c.regions.forEach((r) => {
    out[`region ${r.name} note`] = r.note;
    out[`region ${r.name} outlook`] = r.outlook;
  });
  if (c.neighbours) c.neighbours.paragraphs.forEach((p, i) => (out[`neighbourhood paragraph ${i + 1}`] = p));
  (c.domains ?? []).forEach((d) => (out[`${d.domain} outlook`] = d.note));
  c.indicators.forEach((x, i) => (out[`indicator ${i + 1}`] = x));
  return out;
}

// ── Sections from the analyst's prompt ──────────────────────────────────

/** Everything a prompted section can draw on: the report's own analysis, figures and incidents. */
export function reportMaterial(c: ReportContent): string {
  const st = c.stats as unknown as Record<string, unknown>;
  return [
    `${c.countryName} ${c.kind === "week" ? "weekly" : "monthly"} security assessment, ${c.from} to ${c.to}. Overall risk: ${c.overall}.`,
    `HEADLINE: ${c.title}`,
    `SUMMARY\n${(c.executiveSummary ?? []).join("\n")}`,
    `KEY JUDGEMENTS\n${(c.keyJudgements ?? []).map((k) => `${k.text} (${k.confidence})`).join("\n")}`,
    `ANALYSIS\n${c.articles.map((a) => `${a.title}: ${a.paragraphs.join(" ")}`).join("\n")}`,
    `REGIONS\n${c.regions.map((r) => `${r.name} (${r.level}): ${r.headline}. ${r.note}`).join("\n")}`,
    `FIGURES\n${JSON.stringify(st).slice(0, 8000)}`,
    `INCIDENTS\n${c.incidents.map((i) => JSON.stringify(i).slice(0, 400)).join("\n")}`,
    `OUTLOOK: ${c.outlook}`,
  ].join("\n\n");
}

const product = (c: ReportContent) => `${c.countryName} ${c.kind === "week" ? "Weekly" : "Monthly"} Security Assessment`;

export async function addReportSection(env: Env, c: ReportContent, prompt: string, mode: CustomMode): Promise<ReportContent> {
  const house = await houseStyle(env, "analysis");
  const cs = await writeCustomSection(env, { prompt, mode, material: reportMaterial(c), house, style: STYLE, product: product(c) });
  return { ...c, customSections: [...(c.customSections ?? []), cs] };
}

export async function rewriteReportSections(env: Env, c: ReportContent, idx: number[]): Promise<ReportContent> {
  if (!idx.length || !c.customSections?.length) return c;
  const house = await houseStyle(env, "analysis");
  const next = [...c.customSections];
  for (const i of idx) {
    const cs = next[i];
    if (!cs?.prompt.trim()) continue;
    next[i] = await writeCustomSection(env, { prompt: cs.prompt, mode: cs.mode, material: reportMaterial(c), house, style: STYLE, product: product(c), id: cs.id }).catch(() => cs);
  }
  return { ...c, customSections: next };
}

/** The structure of an edited report, for the next one. */
export function learnedReportStructure(c: ReportContent) {
  const hidden = new Set(c.hiddenSections ?? []);
  return {
    reportCustom: (c.customSections ?? []).filter((cs) => !hidden.has(cs.id) && cs.prompt.trim()).map((cs) => ({ prompt: cs.prompt, mode: cs.mode })),
    reportHidden: [...hidden].filter((k) => SECTION_KEYS.includes(k)),
    reportHeadings: Object.fromEntries(Object.entries(c.headings ?? {}).filter(([k]) => SECTION_KEYS.includes(k))),
  };
}
