import { applySectionEdits } from "./editMode";
import { cleanFigs, writeCustomSection, type CustomMode, type CustomSection, type FigLayout } from "./customSections";
import type { Env } from "../bindings";
import { newId } from "../ids";
import { callStructured } from "./llm";
import { longWriteTimeout } from "./aiTimeouts";
import { conflictRows, type Row } from "./conflictPicture";
import { codeReport, collectElectionItems, COUNTY_LIST, ensureElectionWatchTables, findCounty, isCrimeKidnap, KE_WATCH, runArchiveJob } from "./electionWatch";
import { wordSet, overlap } from "./duplicateCheck";
import { houseStyle, getGuide } from "./houseStyle";
import { publishedEntries } from "./electionTimeline";
import countiesJson from "../data/kenyaCounties.json";
import { composeRiskMatrix, withoutIncidents, type PriorMatrix, type RiskMatrix, type RiskPoint } from "./electionRisk";
import { monthReadings, monthStart, refreshRiskPoints, resolvePoints } from "./electionRiskStore";
import { monthsOf } from "./electionRisk";

/**
 * Election analysis (14 Dec 2026): the Lens's election product, first for Kenya's 10 August 2027 General Election.
 *
 * 1. Collection. The incidents of political violence and incitement over the period (two months by default): what
 *    Election Watch collected from the news (coded by rules from headlines, clustered by event), and the Lens's own
 *    incident records for Kenya that are political. Election Watch is topped up first (the feeds, and GDELT's
 *    archive for the period). Reports of the same incident are merged.
 * 2. Curation. The AI reads every candidate and decides whether it is a real incident of political violence,
 *    politically motivated incident of the five kinds the product covers (EL_CATEGORIES, 14 Dec 2026: fighting between
 *    political groups, political protests, political abductions, open calls for violence against groups or communities,
 *    arrests for incitement) in Kenya in the period, and nothing else; and codes its date, county, place, actor,
 *    target and toll. The analyst can remove any incident on the page; the map and every figure are counted again,
 *    and the incidents removed teach the curation what to leave out next time.
 * 3. Statistics and maps from the curated incidents; the electoral timeline; the analyst's own write-ups, kept word
 *    for word, with infographics drawn from their own figures; and the written analysis: the executive summary,
 *    the patterns of violence and incitement, the hotspot counties, the period's other key developments, the
 *    outlook and the indicators. Everything an infographic shows is checked against the text it comes from.
 */

/**
 * The five kinds of politically motivated incident the product covers, and nothing more. One name per kind, used the
 * same way in every chart, legend, card and table (14 Dec 2026): Political clashes, Protests, Abductions, Calls for
 * violence, Incitement & arrests. What each covers is in `def`.
 */
export const EL_CATEGORIES = ["political_violence", "protest_policing", "abduction", "hate_speech", "incitement_arrest"] as const;
export type ElCategory = (typeof EL_CATEGORIES)[number];
export const EL_STYLE: Record<ElCategory, { label: string; short: string; color: string; group: "violence" | "incitement"; def: string }> = {
  political_violence: { label: "Political clashes", short: "Political clashes", color: "#b42318", group: "violence", def: "clashes between rival supporters or political groups; attacks on rallies, meetings, politicians, aspirants, their homes, aides or supporters, or party offices, by hired gangs or by unknown people (teargas lobbed into a rally, a meeting stormed, a convoy stoned); politically motivated killings and assaults" },
  protest_policing: { label: "Protests", short: "Protests", color: "#e2611b", group: "violence", def: "protests and demonstrations over politics or the elections, including how police met them and any violence at them" },
  abduction: { label: "Abductions", short: "Abductions", color: "#7a1f5c", group: "violence", def: "abductions and enforced disappearances of politically connected people (politicians, aspirants, their aides, staff and supporters, activists, critics, journalists, protesters, and foreign dissidents and students taken in Kenya), and any abduction with the marks of enforced disappearance (armed men in plain clothes or resembling police, unmarked vehicles, victims held incommunicado, found far away or released after public pressure) even when no motive is reported; not kidnapping for ransom, of children or of livestock" },
  hate_speech: { label: "Calls for violence", short: "Calls for violence", color: "#6d28d9", group: "incitement", def: "a specific, public call for violence against certain groups or communities because of politics or the elections" },
  incitement_arrest: { label: "Incitement & arrests", short: "Incitement & arrests", color: "#1d4ed8", group: "incitement", def: "police arrests of people accused of incitement or hate speech" },
};
const isCategory = (c: unknown): c is ElCategory => (EL_CATEGORIES as readonly string[]).includes(String(c));
/** Election Watch's own categories, read into the product's: what is out of scope has none. */
function fromWatch(category: string, text: string): ElCategory | null {
  if (category === "hate_speech" || category === "intimidation") return /\b(arrest\w*|detain\w*|charged|nabbed|held|in custody|arraign\w*)\b/i.test(text) ? "incitement_arrest" : "hate_speech";
  return isCategory(category) ? category : null;
}
export const ACTORS = ["Party supporters", "Hired gangs and goons", "Police and security forces", "Politicians", "Online actors", "Unknown assailants", "Other"] as const;
export const TARGETS = ["Rallies and campaign events", "Politicians and aspirants", "Party supporters", "Protesters", "Journalists and activists", "Election officials and offices", "Communities", "The public"] as const;
export const EL_LEVELS = ["Critical", "High", "Elevated", "Moderate", "Low"] as const;
export type ElLevel = (typeof EL_LEVELS)[number];

export interface ElSource {
  outlet: string;
  url: string;
  title: string;
}
export interface ElEvent {
  id: string;
  day: string;
  category: ElCategory;
  title: string;
  summary: string;
  countyCode: string | null;
  county: string | null;
  place: string;
  lat: number | null;
  lon: number | null;
  /** True when the coordinates are the incident's own, false when it is placed only at its county. */
  precise: boolean;
  actor: string;
  target: string;
  deaths: number;
  injured: number;
  severity: 1 | 2 | 3;
  sources: ElSource[];
}
export interface Figure {
  kind: "bars" | "share" | "gap" | "stat";
  title: string;
  unit: string;
  note?: string;
  beforeLabel?: string;
  afterLabel?: string;
  items: { label: string; value: number; before?: number | null }[];
}
export interface ElArticle {
  id: string;
  kicker: string;
  title: string;
  paragraphs: string[];
  reflections: string[];
  figure?: Figure | null;
}
export interface WriteupArticle {
  id: string;
  title: string;
  paragraphs: string[];
  figures: Figure[];
}
export interface WriteupSection {
  id: string;
  heading: string;
  intro: string[];
  articles: WriteupArticle[];
}
export interface Milestone {
  id: string;
  /** Sortable date (the first day when only a month or season is known). */
  date: string;
  end?: string | null;
  /** How the date is shown: "10 February 2027", "Early 2027", "16–23 March 2027". */
  when: string;
  label: string;
  detail: string;
  phase: "Preparation" | "Primaries" | "Nominations" | "Campaign" | "Polling" | "Results and disputes";
  source: string;
  key?: boolean;
}
export interface ElStats {
  events: number;
  deaths: number;
  injured: number;
  counties: number;
  violent: number;
  incitement: number;
  fatal: number;
  byCategory: { code: ElCategory; n: number; deaths: number }[];
  byCounty: { code: string; name: string; n: number; deaths: number; violent: number; incitement: number; top: ElCategory }[];
  weekly: { labels: string[]; from: string[]; series: { code: ElCategory; counts: number[] }[] };
  actors: { label: string; n: number }[];
  targets: { label: string; n: number }[];
  unplaced: number;
}
export interface Hotspot {
  code: string;
  county: string;
  level: ElLevel;
  headline: string;
  note: string;
}
export interface ElectionContent {
  version: 1;
  country: string;
  countryName: string;
  electionDay: string;
  electionName: string;
  from: string;
  to: string;
  title: string;
  generatedAt: string;
  writtenBy: "model" | "figures";
  executiveSummary: string[];
  risk: ElLevel;
  riskNote: string;
  events: ElEvent[];
  stats: ElStats;
  violence: ElArticle[];
  hotspots: Hotspot[];
  developments: ElArticle[];
  writeups: WriteupSection[];
  timeline: Milestone[];
  outlook: string;
  indicators: string[];
  collection: { watchReports: number; lensRecords: number; candidates: number; kept: number; merged: number; curated: boolean; topUp: string };
  /** 2: the section order was set under the layout of 15 December 2026 (older orders are not applied). */
  layout?: number;
  /** The Electoral Risk Observatory (lib/electionRisk.ts); absent in reports written before 15 December 2026. */
  riskMatrix?: RiskMatrix | null;
  sectionOrder?: string[];
  /** Sections the analyst added from a prompt (lib/customSections.ts). */
  customSections?: CustomSection[];
  /** Where each figure sits in its text and how wide it is, as the analyst set it. */
  figLayout?: FigLayout;
  /** Section headings rewritten by the analyst (kicker, title, lead by section id). */
  headings?: Record<string, { kicker?: string; title?: string; lead?: string }>;
  /** Sections the analyst deleted (left out of the page; restorable while editing). */
  hiddenSections?: string[];
  edited?: { by: string; at: string } | null;
}

// ── Kenya: counties and the 2027 calendar ───────────────────────────────

type Ring = [number, number][];
export const KE_COUNTIES: { code: string; name: string; rings: Ring[]; bbox: [number, number, number, number]; c: [number, number] }[] = (countiesJson as unknown as [string, string, Ring[]][]).map(([code, name, rings]) => {
  let [a, b, cc, d] = [Infinity, Infinity, -Infinity, -Infinity];
  // The centre: the area-weighted centroid of the largest ring.
  let best = rings[0], bestA = 0;
  for (const r of rings) {
    let ar = 0;
    for (let i = 0; i < r.length - 1; i++) ar += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
    if (Math.abs(ar) > bestA) [bestA, best] = [Math.abs(ar), r];
    for (const [x, y] of r) [a, b, cc, d] = [Math.min(a, x), Math.min(b, y), Math.max(cc, x), Math.max(d, y)];
  }
  let cx = 0, cy = 0, A = 0;
  for (let i = 0; i < best.length - 1; i++) {
    const k = best[i][0] * best[i + 1][1] - best[i + 1][0] * best[i][1];
    A += k;
    cx += (best[i][0] + best[i + 1][0]) * k;
    cy += (best[i][1] + best[i + 1][1]) * k;
  }
  const c: [number, number] = A ? [cx / (3 * A), cy / (3 * A)] : [(a + cc) / 2, (b + d) / 2];
  return { code, name, rings, bbox: [a, b, cc, d], c };
});
const COUNTY_BY_NAME = new Map(COUNTY_LIST.map(([code, name]) => [name.toLowerCase().replace(/[^a-z]/g, ""), code]));
export const countyCodeOf = (name: string | null | undefined): string | null => {
  if (!name) return null;
  const n = name.toLowerCase().replace(/\bcounty\b/g, "").replace(/[^a-z]/g, "");
  return COUNTY_BY_NAME.get(n) ?? (n === "nairobicity" ? "047" : null);
};
const countyNameOf = (code: string | null) => (code ? COUNTY_LIST.find(([c]) => c === code)?.[1] ?? null : null);

/** Point-in-county, for records with coordinates. */
export function countyAt(lat: number, lon: number): string | null {
  for (const c of KE_COUNTIES) {
    if (lon < c.bbox[0] || lon > c.bbox[2] || lat < c.bbox[1] || lat > c.bbox[3]) continue;
    let inside = false;
    for (const r of c.rings)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i], [xj, yj] = r[j];
        if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
      }
    if (inside) return c.code;
  }
  return null;
}

/**
 * The 2027 calendar: the IEBC's Gazette notices and Election Operations Plan as reported, the institutions' own
 * programmes, and the Constitution's deadlines after polling day. Dates the analyst gives in a write-up are the same.
 */
export const KE_2027_TIMELINE: Milestone[] = [
  { id: "gazette", date: "2026-08-20", when: "20 August 2026", label: "Election period gazetted", detail: "IEBC publishes the 2027 election period (Gazette Notice 13497): the full timetable for parties, aspirants and campaigns.", phase: "Preparation", source: "IEBC Gazette Notice 13497" },
  { id: "nps", date: "2026-09-01", end: "2027-12-31", when: "September 2026 – December 2027", label: "Police election security roadmap", detail: "A 16-month National Police Service roadmap: 28 activities in six phases, from hotspot mapping and intelligence-led policing to coordination with the IEBC.", phase: "Preparation", source: "NPS, presented to Parliament" },
  { id: "edr", date: "2026-10-01", end: "2027-05-31", when: "October 2026 – May 2027", label: "Judiciary election-dispute training", detail: "An eight-month programme for more than 400 judges, magistrates and staff on nomination disputes, petitions and electronic evidence.", phase: "Preparation", source: "Kenya Judiciary Academy" },
  { id: "signatories", date: "2026-10-15", when: "15 October 2026", label: "Parties name their signatories", detail: "Parties tell IEBC who may sign nomination documents on their behalf.", phase: "Preparation", source: "IEBC gazette" },
  { id: "rules", date: "2026-11-06", when: "6 November 2026", label: "Nomination rules lodged with IEBC", detail: "All 105 fully registered parties lodged certified nomination rules by the statutory deadline.", phase: "Preparation", source: "IEBC gazette" },
  { id: "review", date: "2026-11-20", when: "20 November 2026", label: "IEBC clears 11 parties, flags 94", detail: "The 14-day compliance review cleared 11 parties and ordered 94, including UDA, ODM, DCP, KANU and Azimio, to fix their rules.", phase: "Preparation", source: "IEBC", key: true },
  { id: "monitors", date: "2027-01-04", when: "January 2027", label: "Party compliance monitors inducted", detail: "The Registrar of Political Parties inducts temporary compliance monitors ahead of the primaries.", phase: "Preparation", source: "ORPP" },
  { id: "audit", date: "2027-01-15", when: "Early 2027", label: "Independent audit of the voter register", detail: "An independent audit of the register, after nearly three million new voters registered by August 2026.", phase: "Preparation", source: "IEBC" },
  { id: "resign", date: "2027-02-10", when: "10 February 2027", label: "Public officers' resignation cutoff", detail: "Appointed officials and civil servants seeking elective office must resign; non-compliance means disqualification from the ballot.", phase: "Preparation", source: "IEBC gazette notices", key: true },
  { id: "lists", date: "2027-03-16", end: "2027-03-23", when: "16–23 March 2027", label: "Party membership lists submitted and certified", detail: "Parties submit membership lists and the names, dates and venues of their primaries; the Registrar certifies the lists.", phase: "Primaries", source: "IEBC gazette / ORPP" },
  { id: "primaries", date: "2027-05-09", when: "9 May 2027", label: "Party primaries end; coalitions settled", detail: "Primaries and intra-party disputes concluded (8 May in one gazette summary); independents submit names and symbols; pre-election coalition agreements deposited.", phase: "Primaries", source: "IEBC gazette", key: true },
  { id: "supporters", date: "2027-05-24", when: "24 May 2027", label: "Presidential supporter lists due", detail: "At least 2,000 registered voters in each of a majority of counties (24 or more).", phase: "Nominations", source: "IEBC gazette" },
  { id: "nominations", date: "2027-05-29", end: "2027-06-11", when: "29 May – 11 June 2027", label: "Candidates filed with IEBC", detail: "Nominated candidates are filed with IEBC, from 29 May; campaigning may start once a candidate is registered.", phase: "Nominations", source: "IEBC gazette", key: true },
  { id: "disputes", date: "2027-06-12", when: "12 June 2027", label: "Last day for nomination disputes", detail: "Disputes must be resolved by 23 June.", phase: "Campaign", source: "IEBC gazette" },
  { id: "close", date: "2027-08-07", when: "7 August 2027", label: "Campaigns close", detail: "Campaigning ends 48 hours before polling opens.", phase: "Campaign", source: "IEBC gazette" },
  { id: "poll", date: "2027-08-10", when: "10 August 2027", label: "General Election", detail: "President, governors, senators, MPs, woman representatives and county assembly members, all on one day.", phase: "Polling", source: "Constitution, Art. 101", key: true },
  { id: "declare", date: "2027-08-17", when: "By 17 August 2027", label: "Presidential result declared", detail: "The IEBC must declare the presidential result within seven days of polling.", phase: "Results and disputes", source: "Constitution, Art. 138(10)" },
  { id: "petition", date: "2027-08-24", when: "Within 7 days of the declaration", label: "Presidential petitions filed", detail: "A petition challenging the presidential election must be filed within seven days of the declaration.", phase: "Results and disputes", source: "Constitution, Art. 140(1)" },
  { id: "court", date: "2027-09-07", when: "Within 14 days of filing", label: "Supreme Court rules", detail: "The Supreme Court must decide within fourteen days; if it annuls the election, a fresh one follows within sixty days.", phase: "Results and disputes", source: "Constitution, Art. 140(2)–(3)" },
  { id: "runoff", date: "2027-09-09", when: "By 9 September 2027 (latest)", label: "Run-off, if needed", detail: "Without more than half the votes and a quarter in 24 counties, the top two meet again within 30 days.", phase: "Results and disputes", source: "Constitution, Art. 138(5)" },
];

/** The phase a date falls in (the spotlight's phases). */
export function phaseOf(day: string): Milestone["phase"] {
  return day < "2027-03-16" ? "Preparation" : day < "2027-05-09" ? "Primaries" : day < "2027-06-11" ? "Nominations" : day < "2027-08-10" ? "Campaign" : day === "2027-08-10" ? "Polling" : "Results and disputes";
}

// ── The analyst's write-ups: kept word for word ─────────────────────────

const words = (t: string) => (t.match(/\S+/g) ?? []).length;
/** A heading: a short line that does not end as a sentence does. */
const isHeading = (line: string) => words(line) <= 22 && !/[.!?;,"”’)]$/.test(line.trim()) && !/^[-•*]/.test(line.trim());

/**
 * Splits the analyst's write-ups into sections and articles without changing a word: blocks are separated by blank
 * lines; a block's first line is its section heading; a heading line inside a block starts an article; every other
 * line is a paragraph of the article it follows (or the section's introduction).
 */
export function parseWriteups(raw: string): WriteupSection[] {
  const blocks = raw.replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
  const out: WriteupSection[] = [];
  for (const b of blocks) {
    const [first, ...rest] = b;
    let sec: WriteupSection;
    if (isHeading(first)) {
      sec = { id: `w${out.length + 1}`, heading: first, intro: [], articles: [] };
      out.push(sec);
    } else {
      // A block without its own heading continues the section before it.
      sec = out[out.length - 1] ?? (out.push({ id: "w1", heading: "Analysis", intro: [], articles: [] }), out[0]);
      rest.unshift(first);
    }
    let art: WriteupArticle | null = null;
    for (const line of rest) {
      if (isHeading(line)) {
        art = { id: `${sec.id}a${sec.articles.length + 1}`, title: line, paragraphs: [], figures: [] };
        sec.articles.push(art);
      } else if (art) art.paragraphs.push(line);
      else sec.intro.push(line);
    }
  }
  return out;
}

/** The numbers a text states, as plain numbers ("KES 20.35 billion" → 20.35; "31%" → 31; "60,000" → 60000). */
export function numbersIn(text: string): Set<number> {
  const out = new Set<number>();
  for (const m of text.matchAll(/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)/g)) out.add(Number(m[1].replace(/,/g, "")));
  return out;
}
/** A figure is kept only if every number it shows is stated in its own text. */
export function figureGrounded(fig: Figure, text: string): boolean {
  const nums = numbersIn(text);
  const ok = (v: number | null | undefined) => v == null || nums.has(v) || nums.has(Math.round(v * 100) / 100);
  return fig.items.length >= 2 || fig.kind === "stat" ? fig.items.length > 0 && fig.items.every((i) => Number.isFinite(i.value) && ok(i.value) && ok(i.before)) : false;
}

const FIGURE_SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["bars", "share", "gap", "stat"], description: "bars: compare values (with 'before' for a change between two dates, e.g. June → November); share: parts of a whole (e.g. 11 cleared, 94 flagged of 105); gap: what is allocated against what is required (items: allocated, then required); stat: two to four headline numbers" },
    title: { type: "string", description: "what it shows, at most 10 words" },
    unit: { type: "string", description: "'%', 'KES bn', 'parties', 'kits'… or ''" },
    note: { type: "string", description: "the source in a few words, e.g. 'TIFA Research, 12 November'" },
    beforeLabel: { type: "string" },
    afterLabel: { type: "string" },
    items: { type: "array", items: { type: "object", properties: { label: { type: "string" }, value: { type: "number" }, before: { type: "number" } }, required: ["label", "value"] } },
  },
  required: ["kind", "title", "unit", "items"],
};

/** Infographics for the write-ups, from their own figures: at most one per article, only where the text has numbers worth drawing. */
async function writeupFigures(env: Env, sections: WriteupSection[]): Promise<void> {
  const arts = sections.flatMap((s) => s.articles).filter((a) => /\d/.test(a.paragraphs.join(" ")));
  if (!arts.length) return;
  const r = await callStructured<{ figures: (Figure & { article: number })[] }>(env, {
    role: "analyst",
    feature: "reports",
    toolName: "draw_writeup_figures",
    toolDescription: "Choose infographics for the write-ups from their own figures",
    maxTokens: 4000,
    schema: { type: "object", properties: { figures: { type: "array", items: { ...FIGURE_SCHEMA, properties: { article: { type: "integer", description: "the article's number" }, ...FIGURE_SCHEMA.properties }, required: ["article", ...FIGURE_SCHEMA.required] } } }, required: ["figures"] },
    system:
      "You are the information designer of an intelligence report. For each numbered article, decide whether its figures deserve an infographic (a poll, a budget gap, a compliance count, a change between two dates, a set of headline numbers) and, if so, specify one. Use ONLY numbers written in that article, exactly as written (a percentage as its number, KES billions as billions); never compute, round or add a number. Skip articles whose numbers would make a weak or misleading chart. Labels short (at most 4 words).",
    user: arts.map((a, i) => `ARTICLE ${i + 1}: ${a.title}\n${a.paragraphs.join("\n")}`).join("\n\n"),
  }).catch(() => null);
  for (const fig of asList<Figure & { article: number }>(r?.data?.figures)) {
    const a = arts[fig.article - 1];
    if (!a || a.figures.length) continue;
    const clean: Figure = { kind: fig.kind, title: String(fig.title ?? "").slice(0, 90), unit: String(fig.unit ?? "").slice(0, 16), note: fig.note ? String(fig.note).slice(0, 120) : undefined, beforeLabel: fig.beforeLabel?.slice(0, 30), afterLabel: fig.afterLabel?.slice(0, 30), items: asList<Figure["items"][number]>(fig.items).slice(0, 10).map((x) => ({ label: String(x.label).slice(0, 40), value: Number(x.value), before: x.before == null ? null : Number(x.before) })) };
    if (figureGrounded(clean, `${a.title}\n${a.paragraphs.join("\n")}`)) a.figures.push(clean);
  }
}

/**
 * A list from the AI, whatever shape it came in: a list; a list sent as text (JSON); an object keyed by name or
 * number (its values); one item on its own. Anything else is no list.
 */
export function asList<T = unknown>(x: unknown): T[] {
  if (Array.isArray(x)) return x as T[];
  if (typeof x === "string") {
    const t = x.trim();
    if (/^[[{]/.test(t)) {
      try {
        return asList<T>(JSON.parse(t));
      } catch {
        /* not JSON */
      }
    }
    return t ? ([t] as unknown as T[]) : [];
  }
  if (x && typeof x === "object") {
    const vals = Object.values(x as Record<string, unknown>);
    // One item given as an object ({county, note}) rather than a keyed set of items.
    if (vals.length && vals.every((v) => typeof v !== "object" || v === null)) return [x as T];
    return vals.flatMap((v, i) => (v && typeof v === "object" && !Array.isArray(v) ? [{ county: Object.keys(x as object)[i], ...(v as object) } as T] : asList<T>(v)));
  }
  return [];
}
const texts = (x: unknown) => asList(x).filter((v): v is string => typeof v === "string");

// ── Collection and curation ──────────────────────────────────────────────

interface Candidate {
  day: string;
  category: ElCategory;
  title: string;
  text: string;
  countyCode: string | null;
  place: string;
  lat: number | null;
  lon: number | null;
  deaths: number;
  sources: ElSource[];
  from: "watch" | "lens";
  /** What identifies the reports behind it (Election Watch clusters, Lens records), so each is decided once. */
  keys: string[];
}
const outletOf = (url: string, domain?: string | null) => (domain || (() => { try { return new URL(url).hostname; } catch { return ""; } })()).replace(/^www\./, "");
const dayDiff = (a: string, b: string) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;

/** Election Watch's reports in the period, one candidate per event (cluster). */
async function watchCandidates(env: Env, from: string, to: string): Promise<{ list: Candidate[]; reports: number }> {
  await ensureElectionWatchTables(env, KE_WATCH);
  const rows =
    (
      await env.DB.prepare(`SELECT * FROM ${KE_WATCH.t.items} WHERE published_at >= ? AND published_at < ? AND status != 'rejected' AND category != 'coverage' ORDER BY published_at`)
        .bind(`${from}T00:00:00Z`, `${shift(to, 1)}T00:00:00Z`)
        .all<{ id: string; url: string; title: string; summary: string | null; domain: string | null; published_at: string; category: string; county_code: string | null; fatalities: number | null; cluster_id: string }>()
    ).results ?? [];
  const byCluster = new Map<string, typeof rows>();
  for (const r of rows) byCluster.set(r.cluster_id, [...(byCluster.get(r.cluster_id) ?? []), r]);
  const list: Candidate[] = [];
  for (const g of byCluster.values()) {
    const lead = [...g].sort((a, b) => (b.summary?.length ?? 0) - (a.summary?.length ?? 0))[0];
    const cat = fromWatch(lead.category, g.map((x) => x.title).join(" "));
    if (!cat) continue;
    const county = g.map((x) => x.county_code).find(Boolean) ?? null;
    list.push({
      day: g.map((x) => x.published_at.slice(0, 10)).sort()[0],
      category: cat,
      title: lead.title,
      text: g.map((x) => `${x.title}. ${x.summary ?? ""}`).join(" | ").slice(0, 900),
      countyCode: county,
      place: countyNameOf(county) ?? "",
      lat: null,
      lon: null,
      deaths: Math.max(0, ...g.map((x) => x.fatalities ?? 0)),
      sources: g.slice(0, 6).map((x) => ({ outlet: outletOf(x.url, x.domain), url: x.url, title: x.title })),
      from: "watch",
      keys: [`w:${lead.cluster_id}`],
    });
  }
  return { list, reports: rows.length };
}

/**
 * The Lens's own incident records in Kenya that may be political, cast wide (the AI decides): coded by the election
 * rules; Political in the master taxonomy; any abduction, disappearance or seizure of people that is not ordinary
 * kidnapping (ransom, children, livestock), whoever the victim ("raided the MP's home and took five people", "an
 * armed group abducted a student"); and violence at or against rallies, parties, aspirants or supporters.
 */
const ABDUCTISH = /\b(abduct\w*|kidnap\w*|disappear\w*|bundled|seized|whisked|picked up|taken away|took (?:away )?(?:\w+ ){0,2}(?:people|men|youths|aides|staff|members|supporters)|went missing|missing since)\b/i;
const POLITICAL_SETTING = /\b(rall(?:y|ies)|campaign\w*|aspirants?|MPs?|MCAs?|senators?|governors?|part(?:y|ies)|supporters|jubilee|odm|uda|dcp|wiper|kanu|azimio|linda mwananchi|united opposition|politicians?|political|opposition|presidential|ruto|gachagua|sifuna|kalonzo|matiang\W?i)\b/;
const VIOLENT_ACT = /\b(attack\w*|tear ?gas\w*|canisters?|clash\w*|goons|ston(?:ed|ing)|injur\w*|shot|killed|disrupt\w*|chaos|torch\w*|petrol bomb|assault\w*|beat(?:en|ing)|machetes?|hurl\w*|lobb\w*|raid\w*)\b/i;
export function lensCandidates(rows: Row[]): Candidate[] {
  const out: Candidate[] = [];
  for (const r of rows) {
    const text = `${r.tactic ?? ""}. ${r.details ?? ""}`.trim();
    const coded = codeReport(r.details ?? r.tactic ?? "", r.tactic ?? "", "");
    let cat = coded ? fromWatch(coded.category, text) : null;
    if (!cat && r.category === "POL") cat = "political_violence";
    if (!cat && ((Number(r.kidnapped) || 0) > 0 || ABDUCTISH.test(text)) && !isCrimeKidnap(text)) cat = "abduction";
    if (!cat && POLITICAL_SETTING.test(text) && VIOLENT_ACT.test(text)) cat = "political_violence";
    if (!cat) continue;
    const county = (r.latitude != null && r.longitude != null ? countyAt(r.latitude, r.longitude) : null) ?? countyCodeOf(r.county) ?? countyCodeOf(r.province) ?? findCounty(r.details ?? "", r.precise_location ?? r.city ?? "");
    out.push({
      day: r.d.slice(0, 10),
      category: cat,
      title: (r.tactic ?? "").slice(0, 120) || (r.details ?? "").slice(0, 120),
      text: text.slice(0, 900),
      countyCode: county,
      place: (r.precise_location ?? r.city ?? r.county ?? "").trim(),
      lat: r.latitude,
      lon: r.longitude,
      deaths: Math.max(0, Number(r.deaths) || 0),
      sources: r.url ? [{ outlet: outletOf(r.url), url: r.url, title: (r.tactic ?? r.details ?? "").slice(0, 120) }] : [],
      from: "lens",
      keys: [`l:${r.ref ?? r.url ?? `${r.d.slice(0, 10)}:${(r.details ?? r.tactic ?? "").slice(0, 80)}`}`],
    });
  }
  return out;
}

/** Reports of the same incident, merged: same county (or unknown), within two days, mostly the same words. */
export function mergeCandidates<T extends { day: string; countyCode: string | null; title: string; text: string; sources: ElSource[]; deaths: number; lat: number | null; lon: number | null; category: string; keys?: string[] }>(list: T[], threshold = 0.42): T[] {
  const out: T[] = [];
  const ws = new Map<T, Set<string>>();
  const w = (x: T) => ws.get(x) ?? (ws.set(x, wordSet(`${x.title} ${x.text}`)), ws.get(x)!);
  for (const c of [...list].sort((a, b) => a.day.localeCompare(b.day))) {
    const same = out.find((o) => dayDiff(o.day, c.day) <= 2 && (o.countyCode === c.countyCode || !o.countyCode || !c.countyCode) && overlap(w(o), w(c)) >= (o.category === c.category ? threshold : threshold + 0.2));
    if (!same) {
      out.push({ ...c });
      continue;
    }
    same.sources = [...same.sources, ...c.sources.filter((s) => !same.sources.some((x) => x.url === s.url))].slice(0, 8);
    same.deaths = Math.max(same.deaths, c.deaths);
    if (same.keys || c.keys) same.keys = [...new Set([...(same.keys ?? []), ...(c.keys ?? [])])];
    same.countyCode = same.countyCode ?? c.countyCode;
    if (same.lat == null && c.lat != null) [same.lat, same.lon] = [c.lat, c.lon];
    if (c.text.length > same.text.length) same.text = c.text;
  }
  return out;
}

const CURATE_SCHEMA = {
  type: "object",
  properties: {
    incidents: {
      type: "array",
      items: {
        type: "object",
        properties: {
          n: { type: "integer", description: "the candidate's number" },
          keep: { type: "boolean" },
          duplicate_of: { type: "integer", description: "the number of an earlier candidate in this list describing the same incident, else 0" },
          category: { type: "string", enum: [...EL_CATEGORIES], description: "the kind; only meaningful when keep is true" },
          day: { type: "string", description: "YYYY-MM-DD the incident happened (the report's date when the text does not say)" },
          county: { type: "string", description: "one of Kenya's 47 counties, exactly, or '' if not stated" },
          place: { type: "string", description: "the town, estate, village or venue, or ''" },
          actor: { type: "string", enum: [...ACTORS] },
          target: { type: "string", enum: [...TARGETS] },
          deaths: { type: "integer" },
          injured: { type: "integer" },
          severity: { type: "integer", description: "1 low (a threat, a slur, a scuffle), 2 serious (injuries, arson, an attacked rally, a crackdown), 3 grave (deaths, abductions, mass violence)" },
          title: { type: "string", description: "a clear news title, at most 12 words, no colon-led label" },
          summary: { type: "string", description: "what happened, to whom, by whom, where; at most 45 words; facts as reported, attributed where contested" },
        },
        required: ["n", "keep", "category", "day", "county", "actor", "target", "deaths", "injured", "severity", "title", "summary"],
      },
    },
  },
  required: ["incidents"],
};

/** The AI reads each candidate and keeps the real incidents, coded. Candidates it does not answer for are kept as the rules coded them. */
/** A candidate as the rules coded it: shown only when the AI could not read it. */
const asFallback = (c: Candidate): ElEvent => ({
    id: newId(),
    day: c.day,
    category: c.category,
    title: c.title.slice(0, 140),
    summary: c.text.replace(/\s+\|\s+/g, " ").slice(0, 300),
    countyCode: c.countyCode,
    county: countyNameOf(c.countyCode),
    place: c.place || countyNameOf(c.countyCode) || "",
    lat: c.lat,
    lon: c.lon,
    precise: c.lat != null,
    actor: "Unknown assailants",
    target: "The public",
    deaths: c.deaths,
    injured: 0,
    severity: c.deaths > 0 ? 3 : EL_STYLE[c.category].group === "violence" ? 2 : 1,
    sources: c.sources,
  });

/**
 * The AI's decision on each candidate: an incident (coded) or none (out of scope, or a duplicate, whose reports then
 * join the incident it repeats). Candidates in a batch the AI did not answer are left undecided, to be read again.
 */
async function curate(env: Env, cands: Candidate[], from: string, to: string, opts: { rejected?: string[] } = {}): Promise<{ decided: { cand: Candidate; event: ElEvent | null }[]; undecided: Candidate[] }> {
  const decided: { cand: Candidate; event: ElEvent | null }[] = [];
  const undecided: Candidate[] = [];
  for (let i = 0; i < cands.length; i += 30) {
    const batch = cands.slice(i, i + 30);
    const r = await callStructured<{ incidents: { n: number; keep: boolean; duplicate_of?: number; category: string; day: string; county: string; place?: string; actor: string; target: string; deaths: number; injured: number; severity: number; title: string; summary: string }[] }>(env, {
      role: "analyst",
      feature: "reports",
      toolName: "curate_election_incidents",
      toolDescription: "Keep and code the incidents of political violence and incitement",
      maxTokens: 9000,
      timeoutMs: longWriteTimeout(9000),
      schema: CURATE_SCHEMA,
      system:
        `You curate the incident dataset of an election-monitoring report on Kenya's 2027 General Election, for ${from} to ${to}. Keep a candidate ONLY if it is a real, politically motivated INCIDENT in Kenya in that period of one of these five kinds, and nothing more:\n` +
        EL_CATEGORIES.map((k) => `- ${k}: ${EL_STYLE[k].label}: ${EL_STYLE[k].def}.`).join("\n") +
        `\nWhen in doubt about an abduction or an attack on a rally, meeting, politician or their people, keep it: the analyst reviews every incident. ` +
        `\nReject everything else, however political: threats or intimidation with no violence and no call for violence; disinformation; attacks on election offices or staff not by political groups; administrative, legal and court matters; polls, declarations, coalition talks; opinion and analysis; protests over prices, wages, services or other non-political grievances; ordinary crime without a political motive; anything outside Kenya; and duplicates (mark duplicate_of the earlier candidate). ` +
        (opts.rejected?.length ? `\nThe analyst removed these from earlier reports as out of scope; reject incidents like them:\n${opts.rejected.slice(0, 30).map((x) => `- ${x}`).join("\n")}\n` : "") +
        `Code what the report says; never invent a toll, a place or an actor; county must be one of Kenya's 47 counties or ''. Plain British English.`,
      user: batch.map((c, k) => `#${k + 1} [${c.day}] (${EL_STYLE[c.category].label}; ${countyNameOf(c.countyCode) ?? "county not coded"}${c.place ? `; ${c.place}` : ""}${c.deaths ? `; ${c.deaths} dead` : ""}) ${c.title}\n   ${c.text.slice(0, 600)}`).join("\n"),
    }).catch(() => null);
    const got = asList<NonNullable<NonNullable<typeof r>["data"]>["incidents"][number]>(r?.data?.incidents);
    if (!got?.length) {
      undecided.push(...batch);
      continue;
    }
    const seen = new Set<number>();
    for (const x of got) {
      const c = batch[x.n - 1];
      if (!c || seen.has(x.n)) continue;
      seen.add(x.n);
      if (!x.keep || (x.duplicate_of && x.duplicate_of !== x.n && batch[x.duplicate_of - 1])) {
        // A duplicate's sources and reports join the incident it repeats.
        const dup = x.duplicate_of && x.duplicate_of !== x.n ? batch[x.duplicate_of - 1] : null;
        if (x.keep && dup) {
          dup.sources.push(...c.sources.filter((s) => !dup.sources.some((d) => d.url === s.url)));
          dup.keys.push(...c.keys);
        } else decided.push({ cand: c, event: null });
        continue;
      }
      const code = countyCodeOf(x.county) ?? c.countyCode;
      const day = /^\d{4}-\d{2}-\d{2}$/.test(x.day) && x.day >= from && x.day <= to ? x.day : c.day;
      decided.push({ cand: c, event: {
        ...asFallback(c),
        day,
        category: isCategory(x.category) ? x.category : c.category,
        title: String(x.title || c.title).slice(0, 140),
        summary: String(x.summary || c.text).slice(0, 400),
        countyCode: code,
        county: countyNameOf(code),
        place: String(x.place || c.place || countyNameOf(code) || "").slice(0, 80),
        actor: (ACTORS as readonly string[]).includes(x.actor) ? x.actor : "Unknown assailants",
        target: (TARGETS as readonly string[]).includes(x.target) ? x.target : "The public",
        deaths: Math.max(0, Math.min(500, Math.round(Number(x.deaths) || 0))),
        injured: Math.max(0, Math.min(2000, Math.round(Number(x.injured) || 0))),
        severity: ([1, 2, 3].includes(x.severity) ? x.severity : 2) as 1 | 2 | 3,
      } });
    }
    // Candidates the AI did not mention (an answer cut short): read again next time.
    batch.forEach((c, k) => !seen.has(k + 1) && undecided.push(c));
  }
  return { decided, undecided };
}

// ── The incident store: curated once, kept current ──────────────────────

const storeReady = new WeakSet<object>();
export async function ensureIncidentStore(env: Env): Promise<void> {
  if (storeReady.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS election_incidents (id TEXT PRIMARY KEY, day TEXT NOT NULL, category TEXT NOT NULL, county_code TEXT, data TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'kept', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS election_incidents_day ON election_incidents (status, day)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS election_incident_keys (key TEXT PRIMARY KEY, incident_id TEXT NOT NULL, decided_at TEXT NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS election_store_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS election_live_shares (token TEXT PRIMARY KEY, days INTEGER NOT NULL, created_by TEXT, created_at TEXT NOT NULL, revoked_at TEXT)"),
  ]);
  storeReady.add(env.DB);
}

/**
 * The store starts from the incidents of the reports already written (their curation and the analyst's corrections),
 * once; incidents the analyst removed from a report stay out. Read-ins after that join them rather than repeat them.
 */
export async function seedStoreFromReports(env: Env): Promise<number> {
  await ensureIncidentStore(env);
  const done = await env.DB.prepare("SELECT value FROM election_store_state WHERE key = 'seeded'").first<{ value: string }>();
  if (done) return 0;
  await env.DB.prepare("INSERT OR REPLACE INTO election_store_state (key, value) VALUES ('seeded', ?)").bind(new Date().toISOString()).run();
  await ensureElectionReportTables(env);
  const rows = (await env.DB.prepare("SELECT content FROM election_reports WHERE status = 'ready' AND content IS NOT NULL ORDER BY created_at DESC LIMIT 20").all<{ content: string }>()).results ?? [];
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const stmts: D1PreparedStatement[] = [];
  for (const r of rows) {
    const c = normaliseElection(JSON.parse(r.content) as ElectionContent);
    for (const e of c.events) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      stmts.push(env.DB.prepare("INSERT OR IGNORE INTO election_incidents (id, day, category, county_code, data, status, created_at, updated_at) VALUES (?,?,?,?,?,'kept',?,?)").bind(e.id, e.day, e.category, e.countyCode, JSON.stringify(e), now, now));
    }
  }
  for (let i = 0; i < stmts.length; i += 80) await env.DB.batch(stmts.slice(i, i + 80));
  return stmts.length;
}

/** When the store was last brought up to date, and noting a new run. */
export async function lastRefresh(env: Env): Promise<string | null> {
  await ensureIncidentStore(env);
  return (await env.DB.prepare("SELECT value FROM election_store_state WHERE key = 'refreshed'").first<{ value: string }>())?.value ?? null;
}
async function markRefreshed(env: Env) {
  await env.DB.prepare("INSERT OR REPLACE INTO election_store_state (key, value) VALUES ('refreshed', ?)").bind(new Date().toISOString()).run();
}

/** Notes written beside the headline figures of the live dashboard, by figure ("deaths"). */
export const KPI_NOTE_KEYS = ["incidents", "deaths", "injured", "counties", "incitement"] as const;
const KPI_NOTE_DEFAULTS: Record<string, string> = { deaths: "…from ethnically motivated violence with alleged political connotations in Isiolo" };
export async function kpiNotes(env: Env): Promise<Record<string, string>> {
  await ensureIncidentStore(env);
  const rows = (await env.DB.prepare("SELECT key, value FROM election_store_state WHERE key LIKE 'note.%'").all<{ key: string; value: string }>()).results ?? [];
  const out: Record<string, string> = { ...KPI_NOTE_DEFAULTS };
  for (const r of rows) out[r.key.slice(5)] = r.value;
  return out;
}
export async function setKpiNote(env: Env, key: string, value: string): Promise<boolean> {
  if (!(KPI_NOTE_KEYS as readonly string[]).includes(key)) return false;
  await ensureIncidentStore(env);
  await env.DB.prepare("INSERT OR REPLACE INTO election_store_state (key, value) VALUES (?, ?)").bind(`note.${key}`, value.replace(/\s+/g, " ").trim().slice(0, 300)).run();
  return true;
}

/** The kept incidents in a period, oldest first. */
export async function storedIncidents(env: Env, from: string, to: string): Promise<ElEvent[]> {
  await ensureIncidentStore(env);
  const rows = (await env.DB.prepare("SELECT data FROM election_incidents WHERE status = 'kept' AND day >= ? AND day <= ? ORDER BY day").bind(from, to).all<{ data: string }>()).results ?? [];
  return rows.map((r) => JSON.parse(r.data) as ElEvent).filter((e) => isCategory(e.category));
}

/**
 * One field of an incident as the analyst corrected it: its title, narrative, place, county (the map moves it to the
 * county), kind, toll. Anything else, or a value that does not fit, is ignored. Returns the incident changed, or null.
 */
export function editIncidentField(e: ElEvent, field: string, raw: string): ElEvent | null {
  const v = String(raw ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  if (field === "title" && v) return v === e.title ? null : { ...e, title: v.slice(0, 160) };
  if (field === "summary" && v) return v === e.summary ? null : { ...e, summary: v.slice(0, 800) };
  if (field === "place") return v === e.place ? null : { ...e, place: v.slice(0, 80) };
  if (field === "county") {
    const code = countyCodeOf(v);
    if (!code || code === e.countyCode) return null;
    return { ...e, countyCode: code, county: countyNameOf(code), lat: null, lon: null, precise: false };
  }
  if (field === "category") return isCategory(v) && v !== e.category ? { ...e, category: v } : null;
  if (field === "deaths" || field === "injured") {
    const n = Number(v.replace(/[^\d]/g, ""));
    if (!Number.isFinite(n) || n === e[field]) return null;
    return { ...e, [field]: Math.min(5000, n), severity: field === "deaths" && n > 0 ? 3 : e.severity };
  }
  if (field === "day" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v === e.day ? null : { ...e, day: v };
  if (field === "actor") return (ACTORS as readonly string[]).includes(v) && v !== e.actor ? { ...e, actor: v } : null;
  if (field === "target") return (TARGETS as readonly string[]).includes(v) && v !== e.target ? { ...e, target: v } : null;
  return null;
}
export const INCIDENT_FIELDS = ["title", "summary", "place", "county", "category", "deaths", "injured", "day", "actor", "target"];

/** Incidents corrected by the analyst, written back to the store (the spotlight and later reports show them). */
export async function updateStoredIncidents(env: Env, events: ElEvent[]): Promise<void> {
  if (!events.length) return;
  await ensureIncidentStore(env);
  const now = new Date().toISOString();
  await env.DB.batch(events.map((e) => env.DB.prepare("UPDATE election_incidents SET data = ?, day = ?, category = ?, county_code = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(e), e.day, e.category, e.countyCode, now, e.id)));
}

/** An incident the analyst adds by hand (one the collection missed): kept in the store as any other. */
export async function addIncident(env: Env, x: { day: string; category: string; county: string; place?: string; title: string; summary: string; deaths?: number; injured?: number; actor?: string; target?: string; sourceUrl?: string }): Promise<ElEvent> {
  await ensureIncidentStore(env);
  if (!isCategory(x.category)) throw new Error("The kind must be one of the five");
  const code = countyCodeOf(x.county);
  const url = x.sourceUrl?.trim();
  const e: ElEvent = {
    id: newId(),
    day: x.day,
    category: x.category,
    title: x.title.trim().slice(0, 160),
    summary: x.summary.trim().slice(0, 800),
    countyCode: code,
    county: countyNameOf(code),
    place: (x.place?.trim() || countyNameOf(code) || "").slice(0, 80),
    lat: null,
    lon: null,
    precise: false,
    actor: (ACTORS as readonly string[]).includes(x.actor ?? "") ? x.actor! : "Unknown assailants",
    target: (TARGETS as readonly string[]).includes(x.target ?? "") ? x.target! : "The public",
    deaths: Math.max(0, Math.round(x.deaths ?? 0)),
    injured: Math.max(0, Math.round(x.injured ?? 0)),
    severity: (x.deaths ?? 0) > 0 ? 3 : EL_STYLE[x.category].group === "violence" ? 2 : 1,
    sources: url ? [{ outlet: outletOf(url), url, title: x.title.trim().slice(0, 160) }] : [],
  };
  const now = new Date().toISOString();
  await env.DB.prepare("INSERT INTO election_incidents (id, day, category, county_code, data, status, created_at, updated_at) VALUES (?,?,?,?,?,'kept',?,?)").bind(e.id, e.day, e.category, e.countyCode, JSON.stringify(e), now, now).run();
  if (url) await env.DB.prepare("INSERT OR IGNORE INTO election_incident_keys (key, incident_id, decided_at) VALUES (?,?,?)").bind(`m:${url}`, e.id, now).run();
  return e;
}

/** Adds an incident to a report already written: its map and figures counted again. */
export function withIncident(c: ElectionContent, e: ElEvent): ElectionContent {
  const out = normaliseElection(c);
  if (e.day < out.from || e.day > out.to) return out;
  return recount({ ...out, events: [...out.events, e].sort((a, b) => a.day.localeCompare(b.day)) });
}

/**
 * The analyst's changes to incidents carried into every written report that holds them (14 Dec 2026), so the
 * spotlight and the reports never disagree: an incident corrected is corrected, one removed is removed, one added
 * joins each report whose period includes it; each report's map, figures and hotspots are counted again.
 */
export async function syncReports(env: Env, ch: { edited?: ElEvent[]; removed?: string[]; added?: ElEvent[] }, skipId?: string): Promise<number> {
  const edited = new Map((ch.edited ?? []).map((e) => [e.id, e]));
  const removed = new Set(ch.removed ?? []);
  const added = ch.added ?? [];
  if (!edited.size && !removed.size && !added.length) return 0;
  await ensureElectionReportTables(env);
  const rows = (await env.DB.prepare("SELECT id, content FROM election_reports WHERE status = 'ready' AND content IS NOT NULL ORDER BY created_at DESC LIMIT 30").all<{ id: string; content: string }>()).results ?? [];
  let n = 0;
  for (const r of rows) {
    if (r.id === skipId) continue;
    const c = normaliseElection(JSON.parse(r.content) as ElectionContent);
    let changed = false;
    let events = c.events.map((e) => {
      const x = edited.get(e.id);
      if (x && JSON.stringify(x) !== JSON.stringify(e)) changed = true;
      return x ?? e;
    });
    const before = events.length;
    events = events.filter((e) => !removed.has(e.id));
    if (events.length !== before) changed = true;
    for (const a of added) {
      if (a.day >= c.from && a.day <= c.to && !events.some((e) => e.id === a.id)) {
        events.push(a);
        changed = true;
      }
    }
    if (!changed) continue;
    const next = recount({ ...c, events: events.filter((e) => e.day >= c.from && e.day <= c.to).sort((a, b) => a.day.localeCompare(b.day)) });
    await env.DB.prepare("UPDATE election_reports SET content = ?, edited_at = ? WHERE id = ?").bind(JSON.stringify(next), new Date().toISOString(), r.id).run();
    n++;
  }
  return n;
}

/** Incidents the analyst removed: gone from every report and the spotlight, and never read in again. */
export async function removeIncidents(env: Env, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await ensureIncidentStore(env);
  const now = new Date().toISOString();
  await env.DB.batch(ids.map((id) => env.DB.prepare("UPDATE election_incidents SET status = 'removed', updated_at = ? WHERE id = ?").bind(now, id)));
}

export interface RefreshResult {
  watchReports: number;
  lensRecords: number;
  candidates: number;
  read: number;
  added: number;
  joined: number;
  undecided: Candidate[];
}

/**
 * Brings the store up to date for a period: every candidate not yet decided is read by the AI (newest first, at most
 * `max` per run); an incident it keeps is stored, or joins the stored incident it repeats; what it rejects is
 * remembered so it is not read again. Run every hour by the schedule, and before each report.
 */
export async function refreshElectionIncidents(env: Env, opts: { from: string; to: string; max?: number }): Promise<RefreshResult> {
  await ensureIncidentStore(env);
  await seedStoreFromReports(env).catch(() => 0);
  await markRefreshed(env);
  // The rules widened (14 Dec 2026: abductions with the marks of enforced disappearance, attacks on rallies by
  // unknown people): what the AI turned down before is read again, once, under the new rules.
  const RULES = "rules-2026-12-14b";
  if (!(await env.DB.prepare("SELECT value FROM election_store_state WHERE key = ?").bind(RULES).first())) {
    await env.DB.prepare("INSERT OR REPLACE INTO election_store_state (key, value) VALUES (?, ?)").bind(RULES, new Date().toISOString()).run();
    await env.DB.prepare("DELETE FROM election_incident_keys WHERE incident_id = ''").run();
  }
  const { from, to } = opts;
  const watch = await watchCandidates(env, from, to).catch(() => ({ list: [] as Candidate[], reports: 0 }));
  const { rows } = await conflictRows(env, "KE", from, to, from).catch(() => ({ rows: [] as Row[] }));
  const lens = lensCandidates(rows);
  const cands = mergeCandidates([...lens, ...watch.list]);
  // What is already decided.
  const allKeys = [...new Set(cands.flatMap((c) => c.keys))];
  const known = new Map<string, string>();
  for (let i = 0; i < allKeys.length; i += 90) {
    const part = allKeys.slice(i, i + 90);
    const r = (await env.DB.prepare(`SELECT key, incident_id FROM election_incident_keys WHERE key IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ key: string; incident_id: string }>()).results ?? [];
    for (const k of r) known.set(k.key, k.incident_id);
  }
  const now = new Date().toISOString();
  const link = (keys: string[], id: string) => keys.filter((k) => !known.has(k)).map((k) => (known.set(k, id), env.DB.prepare("INSERT OR IGNORE INTO election_incident_keys (key, incident_id, decided_at) VALUES (?,?,?)").bind(k, id, now)));
  // A candidate partly decided: its new reports join the same decision.
  const late = cands.filter((c) => c.keys.some((k) => known.has(k)) && c.keys.some((k) => !known.has(k)));
  const lateStmts = late.flatMap((c) => link(c.keys, known.get(c.keys.find((k) => known.has(k))!)!));
  if (lateStmts.length) await env.DB.batch(lateStmts);
  const rank = (c: Candidate) => (c.category === "abduction" ? 0 : c.category === "political_violence" ? 1 : 2);
  const fresh = cands.filter((c) => !c.keys.some((k) => known.has(k))).sort((a, b) => rank(a) - rank(b) || b.day.localeCompare(a.day)).slice(0, opts.max ?? 80);
  const result: RefreshResult = { watchReports: watch.reports, lensRecords: lens.length, candidates: cands.length, read: 0, added: 0, joined: 0, undecided: [] };
  if (!fresh.length) return result;
  const prefs = (await getGuide(env).catch(() => null))?.prefs;
  const { decided, undecided } = await curate(env, fresh, from, to, { rejected: prefs?.electionRejected });
  result.undecided = undecided;
  result.read = decided.length;
  // Kept incidents are compared with those stored around the same days, so one incident stays one.
  const stored = new Map((await storedIncidents(env, from > "0" ? shift(from, -3) : from, shift(to, 3))).map((e) => [e.id, e]));
  const stmts: D1PreparedStatement[] = [];
  for (const { cand, event } of decided) {
    if (!event) {
      stmts.push(...link(cand.keys, ""));
      continue;
    }
    const ew = wordSet(`${event.title} ${event.summary}`);
    const same = [...stored.values()].find((e) => dayDiff(e.day, event.day) <= 2 && e.category === event.category && (e.countyCode === event.countyCode || !e.countyCode || !event.countyCode) && overlap(wordSet(`${e.title} ${e.summary}`), ew) >= 0.42);
    if (same) {
      same.sources = [...same.sources, ...event.sources.filter((s) => !same.sources.some((x) => x.url === s.url))].slice(0, 8);
      same.deaths = Math.max(same.deaths, event.deaths);
      same.injured = Math.max(same.injured, event.injured);
      stmts.push(env.DB.prepare("UPDATE election_incidents SET data = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(same), now, same.id), ...link(cand.keys, same.id));
      result.joined++;
      continue;
    }
    stored.set(event.id, event);
    stmts.push(env.DB.prepare("INSERT INTO election_incidents (id, day, category, county_code, data, status, created_at, updated_at) VALUES (?,?,?,?,?,'kept',?,?)").bind(event.id, event.day, event.category, event.countyCode, JSON.stringify(event), now, now), ...link(cand.keys, event.id));
    result.added++;
  }
  for (let i = 0; i < stmts.length; i += 80) await env.DB.batch(stmts.slice(i, i + 80));
  return result;
}

// ── Statistics ───────────────────────────────────────────────────────────

const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function measure(events: ElEvent[], from: string, to: string): ElStats {
  const byCat = EL_CATEGORIES.map((code) => ({ code, n: events.filter((e) => e.category === code).length, deaths: events.filter((e) => e.category === code).reduce((a, e) => a + e.deaths, 0) })).filter((x) => x.n);
  const counties = new Map<string, ElEvent[]>();
  for (const e of events) if (e.countyCode) counties.set(e.countyCode, [...(counties.get(e.countyCode) ?? []), e]);
  const byCounty = [...counties.entries()]
    .map(([code, es]) => {
      const cats = EL_CATEGORIES.map((c) => ({ c, n: es.filter((e) => e.category === c).length })).sort((a, b) => b.n - a.n);
      return { code, name: countyNameOf(code) ?? code, n: es.length, deaths: es.reduce((a, e) => a + e.deaths, 0), violent: es.filter((e) => EL_STYLE[e.category].group === "violence").length, incitement: es.filter((e) => EL_STYLE[e.category].group === "incitement").length, top: cats[0].c };
    })
    .sort((a, b) => b.n - a.n || b.deaths - a.deaths);
  // Weeks (Monday to Sunday) from the period's first Monday.
  const start = (() => {
    const d = new Date(`${from}T12:00:00Z`);
    return shift(from, -((d.getUTCDay() + 6) % 7));
  })();
  const wf: string[] = [];
  for (let d = start; d <= to; d = shift(d, 7)) wf.push(d);
  const labels = wf.map((d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }));
  const series = EL_CATEGORIES.map((code) => ({ code, counts: wf.map((d) => events.filter((e) => e.category === code && e.day >= d && e.day < shift(d, 7)).length) })).filter((s) => s.counts.some(Boolean));
  const tally = (key: (e: ElEvent) => string) => {
    const m = new Map<string, number>();
    for (const e of events) m.set(key(e), (m.get(key(e)) ?? 0) + 1);
    return [...m.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  };
  return {
    events: events.length,
    deaths: events.reduce((a, e) => a + e.deaths, 0),
    injured: events.reduce((a, e) => a + e.injured, 0),
    counties: counties.size,
    violent: events.filter((e) => EL_STYLE[e.category].group === "violence").length,
    incitement: events.filter((e) => EL_STYLE[e.category].group === "incitement").length,
    fatal: events.filter((e) => e.deaths > 0).length,
    byCategory: byCat,
    byCounty,
    weekly: { labels, from: wf, series },
    actors: tally((e) => e.actor),
    targets: tally((e) => e.target),
    unplaced: events.filter((e) => !e.countyCode).length,
  };
}

/** A county's level from its incidents in the period: weighted by kind, toll and severity, per month. */
export function countyLevel(es: ElEvent[], days: number): ElLevel {
  const score = es.reduce((a, e) => a + (EL_STYLE[e.category].group === "violence" ? 2 : 1) * e.severity + Math.min(e.deaths, 20) * 1.5 + Math.min(e.injured, 40) * 0.2, 0) * (30 / Math.max(1, days));
  return score >= 40 ? "Critical" : score >= 20 ? "High" : score >= 9 ? "Elevated" : score >= 3 ? "Moderate" : "Low";
}

// ── Writing ──────────────────────────────────────────────────────────────

const STYLE =
  `Write as a senior political-risk and intelligence analyst on Kenya: bottom line up front; separate what happened (reporting) from what it means (assessment); estimative language (almost certainly, very likely, likely, roughly even chance, unlikely) where you judge; ` +
  `deep local nuance (party and coalition dynamics, ethnic and regional blocs, county politics, policing culture, youth mobilisation, the Gen Z protest legacy, past election cycles, the 2007–08 and 2017 precedents where they genuinely illuminate) and sharp, economical British English. ` +
  `Ground every fact in the material given: never invent an incident, a figure, a quote or a name; background knowledge may frame, never stand in for evidence.`;

const ARTICLE = {
  type: "object",
  properties: {
    kicker: { type: "string", description: "2 to 4 words" },
    title: { type: "string", description: "at most 12 words" },
    paragraphs: { type: "array", items: { type: "string" }, description: "3 paragraphs of 80 to 130 words: what happened and what it means" },
    reflections: { type: "array", items: { type: "string" }, description: "3 analytical reflections that interpret and anticipate, one or two sentences each" },
  },
  required: ["kicker", "title", "paragraphs", "reflections"],
};
const WRITE_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "the report's headline: the period's defining electoral dynamic, at most 14 words" },
    executive_summary: { type: "array", items: { type: "string" }, description: "3 paragraphs of 110 to 170 words, prose, bottom line up front: the political violence and incitement picture (figures that matter), the electoral process and the political contest, and what lies ahead. No lists, no numbering, no confidence labels" },
    risk: { type: "string", enum: [...EL_LEVELS], description: "the overall risk of election-related violence over the next three months" },
    risk_note: { type: "string", description: "one sentence: why that level" },
    violence: { type: "array", items: ARTICLE, description: "2 or 3 articles on the patterns of political violence and incitement in the period: who, where, how, why, and the trends (e.g. hired gangs and rallies; policing of protest; online incitement and its offline effects)" },
    hotspots: { type: "array", items: { type: "object", properties: { county: { type: "string" }, headline: { type: "string", description: "at most 10 words" }, note: { type: "string", description: "60 to 110 words: what happened there, the local political drivers, what to expect" } }, required: ["county", "headline", "note"] }, description: "a note for each hotspot county given, exactly those names" },
    developments: {
      type: "array",
      description: "2 to 4 analytical articles on the period's other key electoral developments in the KEY DEVELOPMENTS material (party realignments, coalition talks, candidacies, the IEBC and the courts, polls, legislation), not repeating the analyst's write-ups but building on them; each may carry one infographic of numbers stated in the material",
      items: { ...ARTICLE, properties: { ...ARTICLE.properties, figure: FIGURE_SCHEMA } },
    },
    outlook: { type: "string", description: "the outlook for the next two to three months: 120 to 180 words" },
    indicators: { type: "array", items: { type: "string" }, description: "5 to 7 indicators of escalation to watch, each one sentence" },
  },
  required: ["title", "executive_summary", "risk", "risk_note", "violence", "hotspots", "developments", "outlook", "indicators"],
};

interface Written {
  title: string;
  executive_summary: string[];
  risk: string;
  risk_note: string;
  violence: { kicker: string; title: string; paragraphs: string[]; reflections: string[] }[];
  hotspots: { county: string; headline: string; note: string }[];
  developments: { kicker: string; title: string; paragraphs: string[]; reflections: string[]; figure?: Figure }[];
  outlook: string;
  indicators: string[];
}

/** Election Watch's coverage of the period (polls, declarations, the IEBC, the courts): the key developments to analyse. */
async function developmentsMaterial(env: Env, from: string, to: string): Promise<string[]> {
  const rows =
    (
      await env.DB.prepare(`SELECT title, summary, domain, published_at FROM ${KE_WATCH.t.items} WHERE category = 'coverage' AND status != 'rejected' AND published_at >= ? AND published_at < ? ORDER BY published_at DESC LIMIT 400`)
        .bind(`${from}T00:00:00Z`, `${shift(to, 1)}T00:00:00Z`)
        .all<{ title: string; summary: string | null; domain: string | null; published_at: string }>()
        .catch(() => ({ results: [] }))
    ).results ?? [];
  const leads =
    (
      await env.DB.prepare(`SELECT kind, title, domain, published_at FROM ${KE_WATCH.t.leads} WHERE published_at >= ? AND published_at < ? ORDER BY published_at DESC LIMIT 120`)
        .bind(`${from}T00:00:00Z`, `${shift(to, 1)}T00:00:00Z`)
        .all<{ kind: string; title: string; domain: string | null; published_at: string }>()
        .catch(() => ({ results: [] }))
    ).results ?? [];
  // One line per story; near-identical headlines once.
  const seen: Set<string>[] = [];
  const out: string[] = [];
  for (const r of [...leads.map((l) => ({ title: `[${l.kind}] ${l.title}`, summary: "", domain: l.domain, published_at: l.published_at })), ...rows]) {
    const w = wordSet(r.title);
    if (seen.some((s) => overlap(s, w) > 0.6)) continue;
    seen.push(w);
    out.push(`${r.published_at.slice(0, 10)} ${r.title}${r.summary ? ` — ${r.summary.slice(0, 200)}` : ""}${r.domain ? ` (${r.domain})` : ""}`);
    if (out.length >= 160) break;
  }
  return out;
}

export async function composeElection(env: Env, opts: { country?: string; from: string; to: string; writeups?: string; topUp?: boolean }): Promise<ElectionContent> {
  const { from, to } = opts;
  const days = dayDiff(from, to) + 1;
  // 1. Top up the collection: the feeds now, GDELT's archive over the period (best effort, bounded in time).
  let topUp = "not run";
  if (opts.topUp !== false) {
    const t0 = Date.now();
    const bounded = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
    const fresh = await bounded(collectElectionItems(env, 72).catch(() => null), 25_000);
    const months = Math.max(1, Math.ceil(days / 30));
    const arch = await bounded(runArchiveJob(env, KE_WATCH, { months, maxSlices: Math.ceil(days / 14) + 1, paceMs: 1500 }).catch(() => null), 45_000);
    topUp = `feeds ${fresh ? `${fresh.inserted} new of ${fresh.scanned}` : "not reached"}; archive ${arch ? `${arch.status}, ${arch.inserted} new` : "not reached"} (${Math.round((Date.now() - t0) / 1000)} s)`;
  }
  // 2. The incident store brought up to date for the period (the AI reads what it has not decided), then read.
  const refresh = await refreshElectionIncidents(env, { from, to, max: 240 });
  // What the AI could not read this time is shown as the rules coded it, and read again on the next run.
  const events = [...(await storedIncidents(env, from, to)), ...refresh.undecided.map(asFallback)].sort((a, b) => a.day.localeCompare(b.day));
  const curated = refresh.undecided.length === 0;
  const stats = measure(events, from, to);

  // 3. The write-ups, word for word, with their infographics.
  const writeups = parseWriteups(opts.writeups ?? "");
  await writeupFigures(env, writeups).catch(() => undefined);

  // 4. Hotspots: the counties with the most weight.
  const hot = stats.byCounty
    .map((c) => ({ ...c, level: countyLevel(events.filter((e) => e.countyCode === c.code), days) }))
    .sort((a, b) => EL_LEVELS.indexOf(a.level) - EL_LEVELS.indexOf(b.level) || b.n - a.n)
    .slice(0, 6);

  // 5. The written analysis.
  const material = await developmentsMaterial(env, from, to);
  // The calendar, with the events from the news that an analyst approved (lib/electionTimeline.ts).
  const approved = await publishedEntries(env, "KE").catch(() => []);
  const timeline: Milestone[] = [
    ...KE_2027_TIMELINE.map((m) => ({ ...m })),
    ...approved
      .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date) && !KE_2027_TIMELINE.some((m) => m.date === x.date && wordSet(m.label).size && overlap(wordSet(m.label), wordSet(x.title)) > 0.5))
      .map((x): Milestone => ({ id: `n-${x.id}`, date: x.date, when: new Date(`${x.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), label: x.title.slice(0, 90), detail: x.detail ?? x.title, phase: phaseOf(x.date), source: x.sourceDomain ?? "News report, reviewed" })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const today = new Date().toISOString().slice(0, 10);
  const next = timeline.filter((m) => m.date >= today).slice(0, 5);
  const wuText = writeups.map((s) => `== ${s.heading}\n${s.intro.join("\n")}\n${s.articles.map((a) => `-- ${a.title}\n${a.paragraphs.join("\n")}`).join("\n")}`).join("\n\n");
  const figures =
    `PERIOD ${from} to ${to} (${days} days); polling day 10 August 2027 (${Math.round(dayDiff(today, "2027-08-10"))} days away).\n` +
    `INCIDENTS OF POLITICAL VIOLENCE AND INCITEMENT (curated): ${stats.events}; deaths ${stats.deaths}; injured ${stats.injured}; deadly incidents ${stats.fatal}; counties affected ${stats.counties}; violent ${stats.violent}; calls for violence and arrests for incitement ${stats.incitement}.\n` +
    `BY KIND: ${stats.byCategory.map((x) => `${EL_STYLE[x.code].label} ${x.n}${x.deaths ? ` (${x.deaths} dead)` : ""}`).join("; ")}\n` +
    `BY COUNTY: ${stats.byCounty.slice(0, 15).map((x) => `${x.name} ${x.n}${x.deaths ? ` (${x.deaths} dead)` : ""}`).join("; ")}\n` +
    `BY WEEK (from ${stats.weekly.labels[0] ?? from}): ${stats.weekly.labels.map((l, i) => `${l}: ${stats.weekly.series.reduce((a, s) => a + s.counts[i], 0)}`).join(", ")}\n` +
    `ACTORS: ${stats.actors.map((x) => `${x.label} ${x.n}`).join("; ")}\nTARGETS: ${stats.targets.map((x) => `${x.label} ${x.n}`).join("; ")}`;
  const user =
    `${figures}\n\nTHE INCIDENTS\n${events.map((e) => `${e.day} · ${e.county ?? "county not stated"}${e.place && e.place !== e.county ? `, ${e.place}` : ""} · ${EL_STYLE[e.category].label} · ${e.actor} → ${e.target}${e.deaths ? ` · ${e.deaths} dead` : ""}${e.injured ? ` · ${e.injured} injured` : ""} · ${e.title}: ${e.summary}`).join("\n") || "(none recorded)"}\n\n` +
    `HOTSPOT COUNTIES (write a note for each, exactly these names): ${hot.map((h) => `${h.name} (${h.n} incidents, ${h.deaths} dead, level ${h.level})`).join("; ") || "(none)"}\n\n` +
    `NEXT MILESTONES\n${next.map((m) => `${m.when}: ${m.label}`).join("\n")}\n\n` +
    `KEY DEVELOPMENTS (the period's election coverage, newest first)\n${material.join("\n") || "(none collected)"}\n\n` +
    `THE ANALYST'S OWN WRITE-UPS (published in the report as written; agree with them, build on them, do not repeat them)\n${wuText || "(none)"}`;
  const [house, guide, prior] = await Promise.all([houseStyle(env, "election"), getGuide(env).catch(() => null), priorRiskMatrix(env, from).catch(() => null)]);
  // The risk observatory is written alongside the analysis, from the same material.
  const riskJob = observatoryPoints(env, from, to, events)
    .then((points) => composeRiskMatrix(env, { from, to, points, writeups: wuText, house, prior, style: STYLE }))
    .catch((err) => {
    console.error("[election-report] risk matrix failed", err);
    return null;
  });
  const w = (
    await callStructured<Written>(env, {
      role: "analyst",
      feature: "reports",
      toolName: "write_election_analysis",
      toolDescription: "Write the election analysis",
      maxTokens: 14000,
      timeoutMs: longWriteTimeout(14000),
      schema: WRITE_SCHEMA,
      system: `You write Afrilens Consulting's Election Analysis on Kenya's 10 August 2027 General Election, for security managers, diplomats, investors and humanitarian leaders. ${STYLE}${house}`,
      user,
    }).catch(() => null)
  )?.data;

  const riskMatrix = await riskJob;
  const clean = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
  const article = (a: { kicker: string; title: string; paragraphs: string[]; reflections: string[]; figure?: Figure }, i: number, pre: string, groundText: string): ElArticle => {
    let figure: Figure | null = null;
    const items = asList<Figure["items"][number]>(a.figure?.items);
    if (a.figure && items.length) {
      const fig: Figure = { kind: a.figure.kind, title: clean(a.figure.title).slice(0, 90), unit: clean(a.figure.unit).slice(0, 16), note: a.figure.note ? clean(a.figure.note).slice(0, 120) : undefined, beforeLabel: a.figure.beforeLabel, afterLabel: a.figure.afterLabel, items: items.slice(0, 10).map((x) => ({ label: clean(x.label).slice(0, 40), value: Number(x.value), before: x.before == null ? null : Number(x.before) })) };
      if (figureGrounded(fig, groundText)) figure = fig;
    }
    return { id: `${pre}${i + 1}`, kicker: clean(a.kicker).slice(0, 60), title: clean(a.title).slice(0, 200), paragraphs: texts(a.paragraphs).map(clean).filter(Boolean).slice(0, 5), reflections: texts(a.reflections).map(clean).filter(Boolean).slice(0, 5), figure };
  };
  const ground = `${material.join("\n")}\n${wuText}\n${figures}`;
  const hotspots: Hotspot[] = hot.map((h) => {
    const n = asList<Written["hotspots"][number]>(w?.hotspots).find((x) => x && countyCodeOf(String(x.county ?? "")) === h.code);
    return { code: h.code, county: h.name, level: h.level, headline: clean(n?.headline).slice(0, 160), note: clean(n?.note) };
  });
  const level = (EL_LEVELS as readonly string[]).includes(w?.risk ?? "") ? (w!.risk as ElLevel) : stats.violent >= 25 || stats.deaths >= 10 ? "High" : stats.events ? "Elevated" : "Moderate";
  const content: ElectionContent = {
    version: 1,
    country: "KE",
    countryName: "Kenya",
    electionDay: "2027-08-10",
    electionName: "2027 General Election",
    from,
    to,
    title: clean(w?.title) || "Kenya's road to 2027: violence, incitement and the electoral calendar",
    generatedAt: new Date().toISOString(),
    writtenBy: w ? "model" : "figures",
    executiveSummary: texts(w?.executive_summary).map(clean).filter(Boolean).slice(0, 4),
    risk: level,
    riskNote: clean(w?.risk_note),
    events,
    stats,
    violence: asList<Written["violence"][number]>(w?.violence).filter((a) => a && typeof a === "object").slice(0, 3).map((a, i) => article(a, i, "v", figures)),
    hotspots,
    developments: asList<Written["developments"][number]>(w?.developments).filter((a) => a && typeof a === "object").slice(0, 4).map((a, i) => article(a, i, "d", ground)),
    writeups,
    timeline,
    outlook: clean(w?.outlook),
    indicators: texts(w?.indicators).map(clean).filter(Boolean).slice(0, 8),
    collection: { watchReports: refresh.watchReports, lensRecords: refresh.lensRecords, candidates: refresh.candidates, kept: events.length, merged: 0, curated, topUp },
    riskMatrix,
    sectionOrder: guide?.prefs.electionOrder2,
    layout: guide?.prefs.electionOrder2 ? 2 : undefined,
    hiddenSections: guide?.prefs.electionHidden,
    headings: guide?.prefs.electionHeadings,
    edited: null,
  };
  // The sections the analyst added from prompts to the last report are written again for this period.
  const learned = guide?.prefs.electionCustom ?? [];
  if (learned.length) {
    const material = await electionMaterial(env, content).catch(() => "");
    const secs: CustomSection[] = [];
    for (const l of learned.slice(0, 6)) {
      const cs = await writeCustomSection(env, { prompt: l.prompt, mode: (["analysis", "infographic", "both"].includes(l.mode) ? l.mode : "analysis") as CustomMode, material, house, style: STYLE, product: "Kenya 2027 election analysis" }).catch(() => null);
      if (cs) secs.push(cs);
    }
    content.customSections = secs;
  }
  return content;
}

/**
 * The quadrant's points for a report: its own incidents, the incidents of the months before (back to three calendar
 * months), and the developments read from the open sources; the store is first brought up to date for the span.
 */
export async function observatoryPoints(env: Env, from: string, to: string, events: ElEvent[]): Promise<RiskPoint[]> {
  const start = monthStart(to, 2) < from ? monthStart(to, 2) : from;
  await refreshRiskPoints(env, { from: start, to, max: 60 }).catch((err) => console.error("[election-risk] refresh failed", err));
  const earlier = start < from ? await storedIncidents(env, start, shift(from, -1)) : [];
  return resolvePoints(env, start, to, [...earlier, ...events]);
}

/** Everything a prompted section can draw on: the report itself and the period's coverage. */
export async function electionMaterial(env: Env, c: ElectionContent): Promise<string> {
  const coverage = await developmentsMaterial(env, c.from, c.to).catch(() => [] as string[]);
  const lines = [
    `KENYA 2027 GENERAL ELECTION ANALYSIS, ${c.from} to ${c.to}. Polling day ${c.electionDay}.`,
    `HEADLINE: ${c.title}`,
    `EXECUTIVE SUMMARY\n${c.executiveSummary.join("\n")}`,
    `INCIDENTS OF POLITICAL VIOLENCE AND INCITEMENT (${c.events.length}; ${c.stats.deaths} dead, ${c.stats.injured} injured)\n${c.events.map((e) => `${e.day} · ${e.county ?? "county not stated"} · ${EL_STYLE[e.category]?.label ?? e.category} · ${e.actor} → ${e.target}${e.deaths ? ` · ${e.deaths} dead` : ""}${e.injured ? ` · ${e.injured} injured` : ""} · ${e.title}: ${e.summary}`).join("\n")}`,
    `HOTSPOT COUNTIES: ${c.hotspots.map((x) => `${x.county} (${x.level}): ${x.headline}`).join("; ")}`,
    `KEY DEVELOPMENTS (analysis)\n${c.developments.map((a) => `${a.title}: ${a.paragraphs.join(" ")}`).join("\n")}`,
    `VIOLENCE ANALYSIS\n${c.violence.map((a) => `${a.title}: ${a.paragraphs.join(" ")}`).join("\n")}`,
    `THE ANALYST'S WRITE-UPS\n${c.writeups.map((w) => `== ${w.heading}\n${w.intro.join("\n")}\n${w.articles.map((a) => `-- ${a.title}\n${a.paragraphs.join("\n")}`).join("\n")}`).join("\n")}`,
    `ELECTORAL CALENDAR\n${c.timeline.map((m) => `${m.when}: ${m.label} (${m.phase}) ${m.detail}`).join("\n")}`,
    c.riskMatrix ? `RISK REGISTER\n${c.riskMatrix.register.map((r) => `${r.risk}: L${r.likelihood} x I${r.impact}, ${r.trajectory}: ${r.note}`).join("\n")}` : "",
    `OUTLOOK: ${c.outlook}`,
    `THE PERIOD'S ELECTION COVERAGE\n${coverage.join("\n")}`,
  ];
  return lines.filter(Boolean).join("\n\n");
}

/** Adds a section written from the analyst's prompt (before the outlook; it can be moved like any other). */
export async function addCustomSection(env: Env, c: ElectionContent, prompt: string, mode: CustomMode): Promise<ElectionContent> {
  const [material, house] = await Promise.all([electionMaterial(env, c), houseStyle(env, "election")]);
  const cs = await writeCustomSection(env, { prompt, mode, material, house, style: STYLE, product: "Kenya 2027 election analysis" });
  return { ...c, customSections: [...(c.customSections ?? []), cs] };
}

/** Rewrites the prompted sections at these positions from their (possibly edited) prompts. */
export async function rewriteCustomSections(env: Env, c: ElectionContent, idx: number[]): Promise<ElectionContent> {
  if (!idx.length || !c.customSections?.length) return c;
  const [material, house] = await Promise.all([electionMaterial(env, c), houseStyle(env, "election")]);
  const next = [...c.customSections];
  for (const i of idx) {
    const cs = next[i];
    if (!cs?.prompt.trim()) continue;
    next[i] = await writeCustomSection(env, { prompt: cs.prompt, mode: cs.mode, material, house, style: STYLE, product: "Kenya 2027 election analysis", id: cs.id }).catch(() => cs);
  }
  return { ...c, customSections: next };
}

/** The structure of an edited report, kept for the next one: its prompted sections, hidden sections and headings. */
export function learnedStructure(c: ElectionContent) {
  const standard = (k: string) => EL_SECTIONS.includes(k);
  const hidden = new Set(c.hiddenSections ?? []);
  return {
    electionCustom: (c.customSections ?? []).filter((cs) => !hidden.has(cs.id) && cs.prompt.trim()).map((cs) => ({ prompt: cs.prompt, mode: cs.mode })),
    electionHidden: [...hidden].filter(standard),
    electionHeadings: Object.fromEntries(Object.entries(c.headings ?? {}).filter(([k]) => standard(k))),
  };
}

/** A report with its risk quadrant drawn from the store as it stands, and each month's reading. */
export async function withLiveRisk(env: Env, c: ElectionContent, opts: { pending?: boolean } = {}): Promise<ElectionContent> {
  if (!c.riskMatrix) return c;
  const start = monthStart(c.to, 2) < c.from ? monthStart(c.to, 2) : c.from;
  const earlier = start < c.from ? await storedIncidents(env, start, shift(c.from, -1)) : [];
  // Published: the incidents and the approved statements and developments; while editing, those awaiting approval too.
  const points = await resolvePoints(env, start, c.to, [...earlier, ...normaliseElection(c).events], { pending: opts.pending });
  const months = (await monthReadings(env, monthsOf(points))).filter((m) => m.paragraphs.length || m.headline);
  return { ...c, riskMatrix: { ...c.riskMatrix, points, months } };
}

/** The risk observatory of the latest report written before this period ends, for its earlier months and scores. */
async function priorRiskMatrix(env: Env, before: string): Promise<PriorMatrix | null> {
  await ensureElectionReportTables(env);
  const rows = (await env.DB.prepare("SELECT content, written_at FROM election_reports WHERE country_code = 'KE' AND status = 'ready' AND content LIKE '%\"riskMatrix\":{%' ORDER BY written_at DESC LIMIT 3").all<{ content: string; written_at: string }>()).results ?? [];
  for (const r of rows) {
    try {
      const c = JSON.parse(r.content) as ElectionContent;
      if (c.riskMatrix?.points && c.from <= before) return { at: r.written_at, matrix: c.riskMatrix };
    } catch {
      /* skip */
    }
  }
  return null;
}

/** Adds the risk observatory to a report written before it existed, from the report's own incidents and the period's coverage. */
export async function addRiskMatrix(env: Env, c: ElectionContent, writeups: string): Promise<ElectionContent> {
  const [material, house, prior] = await Promise.all([developmentsMaterial(env, c.from, c.to), houseStyle(env, "election"), priorRiskMatrix(env, c.from).catch(() => null)]);
  const wuText = parseWriteups(writeups).map((s) => `== ${s.heading}\n${s.intro.join("\n")}\n${s.articles.map((a) => `-- ${a.title}\n${a.paragraphs.join("\n")}`).join("\n")}`).join("\n\n");
  void material;
  const points = await observatoryPoints(env, c.from, c.to, c.events);
  const riskMatrix = await composeRiskMatrix(env, { from: c.from, to: c.to, points, writeups: wuText, house, prior, style: STYLE });
  return { ...c, riskMatrix };
}

// ── Storage ──────────────────────────────────────────────────────────────

export interface ElectionRow {
  id: string;
  country_code: string;
  period_from: string;
  period_to: string;
  status: "pending" | "ready" | "failed";
  content: string | null;
  writeups: string | null;
  error: string | null;
  created_by: string | null;
  created_at: string;
  written_at: string | null;
  edited_at: string | null;
}

const ready = new WeakSet<object>();
export async function ensureElectionReportTables(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS election_reports (id TEXT PRIMARY KEY, country_code TEXT NOT NULL, period_from TEXT NOT NULL, period_to TEXT NOT NULL, status TEXT NOT NULL, content TEXT, writeups TEXT, error TEXT, created_by TEXT, created_at TEXT NOT NULL, written_at TEXT, edited_at TEXT, edited_by TEXT)"
    ),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS election_reports_country ON election_reports (country_code, created_at)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS election_report_shares (token TEXT PRIMARY KEY, report_id TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL, revoked_at TEXT)"),
  ]);
  ready.add(env.DB);
}

export async function listElectionReports(env: Env) {
  await ensureElectionReportTables(env);
  return (await env.DB.prepare("SELECT id, country_code, period_from, period_to, status, error, created_at, written_at, edited_at FROM election_reports ORDER BY created_at DESC LIMIT 60").all()).results ?? [];
}
export async function getElectionReport(env: Env, id: string): Promise<ElectionRow | null> {
  await ensureElectionReportTables(env);
  return env.DB.prepare("SELECT * FROM election_reports WHERE id = ?").bind(id).first<ElectionRow>();
}
/** The write-ups the analyst gave last time, to start from. */
export async function lastWriteups(env: Env, country = "KE"): Promise<string> {
  await ensureElectionReportTables(env);
  return (await env.DB.prepare("SELECT writeups FROM election_reports WHERE country_code = ? AND writeups IS NOT NULL AND writeups != '' ORDER BY created_at DESC LIMIT 1").bind(country).first<{ writeups: string }>())?.writeups ?? "";
}

export async function writeElectionReport(env: Env, opts: { days: number; writeups: string; by: string | null; topUp?: boolean; from?: string; to?: string }): Promise<ElectionRow> {
  await ensureElectionReportTables(env);
  // Custom dates when given; otherwise the last N days to today.
  const today = new Date().toISOString().slice(0, 10);
  const to = opts.to && opts.to <= today ? opts.to : today;
  const from = opts.from && opts.from <= to ? opts.from : shift(to, -(opts.days - 1));
  const id = newId();
  await env.DB.prepare("INSERT INTO election_reports (id, country_code, period_from, period_to, status, writeups, created_by, created_at) VALUES (?,?,?,?,'pending',?,?,?)").bind(id, "KE", from, to, opts.writeups, opts.by, new Date().toISOString()).run();
  try {
    const content = await composeElection(env, { from, to, writeups: opts.writeups, topUp: opts.topUp });
    await env.DB.prepare("UPDATE election_reports SET status = 'ready', content = ?, written_at = ? WHERE id = ?").bind(JSON.stringify(content), new Date().toISOString(), id).run();
  } catch (err) {
    console.error("[election-report] failed", err);
    await env.DB.prepare("UPDATE election_reports SET status = 'failed', error = ? WHERE id = ?").bind(err instanceof Error ? err.message : String(err), id).run();
  }
  return (await getElectionReport(env, id))!;
}

// ── Editing on the page ──────────────────────────────────────────────────

export const EL_SECTIONS = ["timeline", "violence", "risk", "hotspots", "writeups", "developments", "outlook"];

/**
 * What the analyst typed, changed and moved on the page: a text at a path is set only where the content already
 * holds a text (or a list of texts); emptied paragraphs and bullets go.
 */
export function applyElectionEdits(c: ElectionContent, e: { paths?: Record<string, string>; cycles?: Record<string, string>; order?: { sec?: string[]; art?: string[] }; removed?: string[]; dropped?: string[]; hidden?: string[]; figs?: Record<string, { place: string; width: number }> }, by: string): ElectionContent {
  let out = structuredClone(normaliseElection(c)) as ElectionContent;
  // Incidents the analyst removed: gone from the map, the figures, the hotspots and the log.
  if (e.removed?.length) {
    const gone = new Set(e.removed);
    out.events = out.events.filter((x) => !gone.has(x.id));
    if (out.riskMatrix) out.riskMatrix = withoutIncidents(out.riskMatrix, e.removed);
    out = recount(out);
  }
  const isText = new Set(["title", "executiveSummary", "riskNote", "outlook", "indicators", "violence", "developments", "hotspots", "writeups", "timeline", "riskMatrix", "customSections"]);
  // Incidents corrected on the page: events.<id>.<field>.
  let touched = false;
  for (const [path, raw] of [...Object.entries(e.paths ?? {}), ...Object.entries(e.cycles ?? {})]) {
    const k = path.split(".");
    const i = k[0] === "events" ? out.events.findIndex((x) => x.id === k[1]) : -1;
    if (i < 0) continue;
    const next = editIncidentField(out.events[i], k[2], raw);
    if (next) {
      out.events[i] = next;
      touched = true;
    }
  }
  if (touched) out = recount({ ...out, events: [...out.events].sort((a, b) => a.day.localeCompare(b.day)) });
  for (const [path, raw] of Object.entries(e.paths ?? {})) {
    const k = path.split(".");
    if (!isText.has(k[0])) continue;
    let node: unknown = out;
    for (let i = 0; i < k.length - 1; i++) node = (node as Record<string, unknown> | undefined)?.[k[i]];
    const last = k[k.length - 1];
    if (!node || typeof node !== "object") continue;
    const v = String(raw).replace(/ /g, " ").trim().slice(0, 8000);
    if (Array.isArray(node)) {
      const j = Number(last);
      if (!Number.isInteger(j) || j < 0 || j > node.length) continue;
      if (j < node.length && typeof node[j] !== "string") continue;
      if (j === node.length && node.length && typeof node[0] !== "string") continue;
      node[j] = v;
    } else if (typeof (node as Record<string, unknown>)[last] === "string") (node as Record<string, unknown>)[last] = last === "title" && !v ? (node as Record<string, string>)[last] : v;
  }
  for (const [path, v] of Object.entries(e.cycles ?? {})) {
    if (path.startsWith("events.") || !(EL_LEVELS as readonly string[]).includes(v)) continue;
    const k = path.split(".");
    if (k[0] === "risk") out.risk = v as ElLevel;
    else if (k[0] === "hotspots" && out.hotspots[Number(k[1])]) out.hotspots[Number(k[1])].level = v as ElLevel;
  }
  const keep = (a: string[]) => a.filter((x) => x.trim());
  out.executiveSummary = keep(out.executiveSummary);
  if (out.riskMatrix) [out.riskMatrix.intro, out.riskMatrix.takeaway] = [keep(out.riskMatrix.intro), keep(out.riskMatrix.takeaway)];
  out.indicators = keep(out.indicators);
  for (const a of [...out.violence, ...out.developments]) [a.paragraphs, a.reflections] = [keep(a.paragraphs), keep(a.reflections)];
  for (const s of out.writeups) {
    s.intro = keep(s.intro);
    for (const a of s.articles) a.paragraphs = keep(a.paragraphs);
  }
  // Section headings rewritten and sections deleted on the page.
  out = applySectionEdits(out, e, (id) => EL_SECTIONS.includes(id) || id === "hotspots" || /^w\d+$/.test(id) || out.writeups.some((w) => w.id === id) || (out.customSections ?? []).some((cs) => cs.id === id));
  // A prompted section's kind (analysis, infographic, both); rewriting it from its prompt is the route's (it needs the AI).
  for (const [path, v] of Object.entries(e.cycles ?? {})) {
    const m = /^customSections\.(\d+)\.mode$/.exec(path);
    const cs = m ? out.customSections?.[Number(m[1])] : undefined;
    if (cs && ["analysis", "infographic", "both"].includes(v)) cs.mode = v as CustomSection["mode"];
  }
  if (out.customSections) for (const cs of out.customSections) cs.paragraphs = cs.paragraphs.filter((p) => p.trim());
  // Where each figure sits and how wide it is.
  if (e.figs) out.figLayout = { ...(out.figLayout ?? {}), ...cleanFigs(e.figs) };
  // Articles the analyst deleted on the page.
  if (e.dropped?.length) {
    const gone = new Set(e.dropped);
    out.violence = out.violence.filter((a) => !gone.has(a.id));
    out.developments = out.developments.filter((a) => !gone.has(a.id));
    for (const w of out.writeups) w.articles = w.articles.filter((a) => !gone.has(a.id));
  }
  const o = e.order ?? {};
  if (o.sec?.length) {
    out.sectionOrder = o.sec.filter((k) => EL_SECTIONS.includes(k) || /^w\d+$/.test(k));
    out.layout = 2;
  }
  if (o.art?.length) {
    const pos = new Map(o.art.map((id, i) => [id, i]));
    const sort = <T extends { id: string }>(a: T[]) => [...a].sort((x, y) => (pos.get(x.id) ?? 999) - (pos.get(y.id) ?? 999));
    out.violence = sort(out.violence);
    out.developments = sort(out.developments);
    for (const s of out.writeups) s.articles = sort(s.articles);
  }
  out.edited = { by, at: new Date().toISOString() };
  return out;
}

/** The figures and hotspots counted again from the incidents as they stand. */
function recount(c: ElectionContent): ElectionContent {
  const stats = measure(c.events, c.from, c.to);
  return { ...c, stats, hotspots: c.hotspots.filter((h) => c.events.some((e) => e.countyCode === h.code)) };
}
/**
 * A report as the product now defines it: only the five kinds of incident (a report written before 14 December 2026
 * also counted threats, disinformation and attacks on election offices), with its figures counted from them.
 */
export function normaliseElection(c: ElectionContent): ElectionContent {
  const events = c.events.filter((e) => isCategory(e.category));
  if (events.length === c.events.length && c.stats.byCategory.every((x) => isCategory(x.code))) return c;
  return recount({ ...c, events });
}

/** The written parts by where they sit, for the house style to learn from. */
export function electionTexts(c: ElectionContent): Record<string, string> {
  const out: Record<string, string> = { title: c.title, outlook: c.outlook, "risk note": c.riskNote };
  c.executiveSummary.forEach((p, i) => (out[`executive summary ${i + 1}`] = p));
  for (const a of [...c.violence, ...c.developments]) {
    out[`${a.id} title`] = a.title;
    a.paragraphs.forEach((p, i) => (out[`${a.id} paragraph ${i + 1}`] = p));
    a.reflections.forEach((p, i) => (out[`${a.id} reflection ${i + 1}`] = p));
  }
  c.hotspots.forEach((h) => (out[`hotspot ${h.county}`] = h.note));
  c.indicators.forEach((x, i) => (out[`indicator ${i + 1}`] = x));
  c.riskMatrix?.intro.forEach((p, i) => (out[`risk quadrant introduction ${i + 1}`] = p));
  c.riskMatrix?.takeaway.forEach((p, i) => (out[`strategic takeaway ${i + 1}`] = p));
  return out;
}
