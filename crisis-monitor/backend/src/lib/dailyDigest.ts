import type { Env } from "../bindings";
import { all, first, run, nowIso } from "../db";
import { newId } from "../ids";
import { parseBooleanQuery } from "../booleanQuery";
import { SOURCE_NAMES } from "../data/sourceNames";
import { callStructured } from "./llm";
import { notify } from "./notifications";
import { readArticle } from "./articleReader";
import { searchFeeds } from "./feedSearch";
import { bingNews, reviewCountryName, searchPlaces } from "./reviewCollector";
import { resolvePlace, type GeocodeBudget } from "./geocoder";
import { digestMap, RISK_FILL, type MapRisk } from "./digestMap";
import { conflictPicture, ACTOR_COLOR, type ConflictPicture } from "./conflictPicture";
import { dashboardSvg, travelSvg } from "./digestDashboard";
import { travelRisk, type TravelRisk } from "./travelRisk";
import { regionalMap, warningMap } from "./briefMaps";

/**
 * Daily country digests: every morning, for each country followed, the previous day's major developments in four
 * sections (security and conflict, politics, humanitarian, and the neighbouring countries' major security and
 * political developments), each a titled summary of at most 150 words with its sources. Only news of that day:
 * items published from 00:00 to 24:00 Nairobi time.
 *
 *   1. GATHER: the platform's own outlet and wire feeds, and Bing News searches for the country by subject and by
 *      its main towns, and for each neighbour; kept only if published on the day.
 *   2. SELECT: the analyst model groups the headlines into developments, sorts them into sections and drops what is
 *      minor, background, opinion or not of the day.
 *   3. READ the leading articles of each development in full.
 *   4. WRITE: a title and a summary of at most 150 words for each, and a short overview.
 *
 * Every section carries developments: what the first searches miss is searched for again by section, and when a
 * section has no major development the most significant ones of that kind are taken. Nothing is recycled: a report
 * used in an earlier digest of the country is never used again, and a development already told is left out unless
 * there is something new in it. Each development is located and rated for risk, for the day's risk map.
 *
 * It is written from 05:00 Nairobi time and goes to the bell of everyone who follows the country at 06:00. An
 * admin can also write one at any time for any country, for yesterday or for today so far.
 */

export const DIGEST_WRITE_FROM_UTC_HOUR = 2; // 05:00 EAT
export const DIGEST_DELIVER_UTC_HOUR = 3; // 06:00 EAT
const EAT_MS = 3 * 3_600_000;
const MAX_WORDS = 150;
const MAX_ATTEMPTS = 3;
const MAX_FOCUS_ITEMS = 160;
const MAX_NEIGHBOUR_ITEMS = 90;
const MAX_READS = 36;

export type DigestSection = "security" | "politics" | "humanitarian" | "neighbours";
export const SECTION_ORDER: DigestSection[] = ["security", "politics", "humanitarian", "neighbours"];
export const SECTION_TITLES: Record<DigestSection, string> = {
  security: "Security & Conflict",
  politics: "Politics & Governance",
  humanitarian: "Humanitarian",
  neighbours: "Neighbouring Countries",
};

/** Borders, for the neighbours section. */
export const NEIGHBOURS: Record<string, string[]> = {
  SS: ["SD", "ET", "KE", "UG", "CD", "CF"],
  SD: ["SS", "EG", "LY", "TD", "CF", "ET", "ER"],
  ET: ["ER", "DJ", "SO", "KE", "SS", "SD"],
  SO: ["ET", "KE", "DJ"],
  KE: ["ET", "SO", "SS", "UG", "TZ"],
  UG: ["SS", "KE", "TZ", "RW", "CD"],
  ER: ["SD", "ET", "DJ"],
  DJ: ["ER", "ET", "SO"],
  CD: ["CF", "SS", "UG", "RW", "BI", "TZ", "ZM", "AO", "CG"],
  CF: ["TD", "SD", "SS", "CD", "CG", "CM"],
  TD: ["LY", "SD", "CF", "CM", "NG", "NE"],
  LY: ["EG", "SD", "TD", "NE", "DZ", "TN"],
  ML: ["DZ", "NE", "BF", "CI", "GN", "SN", "MR"],
  BF: ["ML", "NE", "BJ", "TG", "GH", "CI"],
  NE: ["DZ", "LY", "TD", "NG", "BJ", "BF", "ML"],
  NG: ["BJ", "NE", "TD", "CM"],
  MZ: ["TZ", "MW", "ZM", "ZW", "ZA"],
  RW: ["UG", "TZ", "BI", "CD"],
  BI: ["RW", "TZ", "CD"],
  TZ: ["KE", "UG", "RW", "BI", "CD", "ZM", "MW", "MZ"],
  EG: ["LY", "SD"],
  CM: ["NG", "TD", "CF", "CG", "GA"],
};

const TOPIC_TERMS: Record<Exclude<DigestSection, "neighbours">, string> = {
  security: "fighting OR attack OR killed OR clashes OR ambush OR militia OR army OR soldiers OR gunmen OR raid OR police",
  politics: "president OR government OR minister OR parliament OR election OR opposition OR decree OR court OR talks OR agreement",
  humanitarian: "humanitarian OR displaced OR refugees OR floods OR cholera OR hunger OR famine OR aid OR UN OR WFP OR OCHA",
};
/** Further searches by section, for a section the first searches left empty (and to widen every digest). */
const SECTION_BOOST: Record<Exclude<DigestSection, "neighbours">, string> = {
  security: "police OR arrested OR crime OR security OR gunmen OR shooting OR robbery OR cattle OR raid OR checkpoint OR soldiers",
  politics: "government OR ministry OR governor OR statement OR meeting OR visit OR delegation OR party OR budget OR appointed OR sacked OR envoy",
  humanitarian: "UNHCR OR WFP OR UNICEF OR OCHA OR IOM OR \"Red Cross\" OR MSF OR health OR food OR returnees OR malnutrition OR measles OR flooding OR relief",
};
const NEIGHBOUR_TERMS = "fighting OR attack OR killed OR clashes OR drone OR coup OR protest OR election OR president OR minister OR agreement";

// ── Days ─────────────────────────────────────────────────────────────────

/** The Nairobi calendar day of an instant: "2026-12-05". */
export const eatDay = (t: number) => new Date(t + EAT_MS).toISOString().slice(0, 10);
/** The day a digest written now covers: yesterday, Nairobi time. */
export const digestDayFor = (now: number) => eatDay(now - 86_400_000);
/** Whether a publication time falls on the day, Nairobi time. No time: not counted (only news of the day). */
export function onDay(published: string | null | undefined, day: string): boolean {
  const t = published ? Date.parse(published) : NaN;
  return Number.isFinite(t) && eatDay(t) === day;
}
export const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** A summary cut to at most `max` words, at the end of a sentence where one falls late enough. */
export function capWords(text: string, max = MAX_WORDS): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= max) return words.join(" ");
  const cut = words.slice(0, max).join(" ");
  const end = Math.max(cut.lastIndexOf(". "), cut.endsWith(".") ? cut.length - 1 : -1);
  return end > cut.length * 0.6 ? cut.slice(0, end + 1) : `${cut.replace(/[,;:]$/, "")}…`;
}

// ── Schema ───────────────────────────────────────────────────────────────

let ready = new WeakSet<object>();
export function resetDigestTables(): void {
  ready = new WeakSet();
}
export async function ensureDigestTables(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS daily_digests (
      id TEXT PRIMARY KEY, country_code TEXT NOT NULL, day TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      content TEXT, error TEXT, created_at TEXT NOT NULL, written_at TEXT, delivered_at TEXT, UNIQUE (country_code, day)
    )`
  ).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS digest_countries (country_code TEXT PRIMARY KEY, added_at TEXT NOT NULL)`).run();
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS digest_followers (user_id TEXT NOT NULL, country_code TEXT NOT NULL, following INTEGER NOT NULL, PRIMARY KEY (user_id, country_code))`
  ).run();
  // Every report a digest used, so no later digest of the country uses it again.
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS digest_sources (country_code TEXT NOT NULL, day TEXT NOT NULL, url TEXT NOT NULL, title_key TEXT NOT NULL)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_digest_sources ON digest_sources (country_code, url)`).run();
  // Published links: anyone with the token can open the digest, until the link is revoked.
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS digest_shares (token TEXT PRIMARY KEY, digest_id TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL, revoked_at TEXT)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_digest_shares_digest ON digest_shares (digest_id)`).run();
  // South Sudan is the first country followed.
  await env.DB.prepare("INSERT OR IGNORE INTO digest_countries (country_code, added_at) VALUES ('SS', ?)").bind(nowIso()).run();
  // The Africa digest is written every day from its introduction, once (an admin can turn it off and it stays off).
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS lens_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)`).run();
  const seeded = await env.DB.prepare("INSERT OR IGNORE INTO lens_state (key, value) VALUES ('digest_africa_seeded', '1')").run();
  if (seeded.meta?.changes) await env.DB.prepare("INSERT OR IGNORE INTO digest_countries (country_code, added_at) VALUES (?, ?)").bind(CONTINENT, nowIso()).run();
  ready.add(env.DB);
}

// ── Content ──────────────────────────────────────────────────────────────

export interface DigestSource {
  title: string;
  outlet: string;
  url: string;
  published: string | null;
}
export type Priority = "Critical" | "High" | "Medium" | "Low";
export type Confidence = "High" | "Medium" | "Low" | "Unverified";
export const PRIORITIES: Priority[] = ["Critical", "High", "Medium", "Low"];
export const CONFIDENCES: Confidence[] = ["High", "Medium", "Low", "Unverified"];
export interface DigestEntry {
  section: DigestSection;
  /** The country the development is in (always set in the Africa digest; neighbours' country in a country digest). */
  country: string | null;
  title: string;
  place: string | null;
  summary: string;
  sources: DigestSource[];
  risk?: MapRisk;
  lat?: number | null;
  lon?: number | null;
  /** Editorial priority: severity, scale, spillover and novelty, not how much it was covered. */
  priority?: Priority;
  /** Confidence in the claims: from the number of independent sources and how far they agree. */
  confidence?: Confidence;
  /** Independent outlets reporting it. */
  outlets?: number;
  eventType?: string;
  /** "security", "political" or "humanitarian": what kind of development (for the map: security only). */
  kind?: "security" | "political" | "humanitarian";
  /** A development of something already reported, rather than a new event. */
  isUpdate?: boolean;
  /** Why it matters, one sentence. */
  significance?: string;
  /** Where accounts disagree. */
  conflicting?: string | null;
}
export interface EarlyWarning {
  /** Where, for the early-warning map: the country (ISO), and a point with the reach of the risk. */
  country?: string | null;
  lat?: number | null;
  lon?: number | null;
  scale?: "local" | "subnational" | "national" | "cross-border";
  indicator: string;
  evidence: string;
  geography: string;
  implications: string;
  confidence: Confidence;
  watch: string;
}
export interface Coverage {
  searches: number;
  searchesFailed: number;
  feeds: boolean;
  itemsScanned: number;
  outlets: number;
  languages: string[];
  thinSections: string[];
  unlocated: number;
  conflicting: number;
  notes: string[];
}
export interface DigestContent {
  /** 2: the structure with priorities, confidence, early warning and the conflict dashboard. */
  version?: number;
  /** A country code, or "AFR" for the Africa digest. */
  country: string;
  countryName: string;
  day: string;
  overview: string;
  entries: DigestEntry[];
  itemsScanned: number;
  generatedAt: string;
  executive?: { n: number; significance: string }[];
  outlook?: string;
  earlyWarnings?: EarlyWarning[];
  watch?: string[];
  coverage?: Coverage;
  picture?: ConflictPicture;
  /** Road and area travel risk from the past week's incidents. */
  travel?: TravelRisk;
}

/** The Africa-wide digest's code. */
export const CONTINENT = "AFR";
export const scopeName = (code: string) => (code === CONTINENT ? "Africa" : nameOfCountry(code));
const regionNames = (() => {
  try {
    const d = new Intl.DisplayNames(["en"], { type: "region" });
    return (c: string) => d.of(c) ?? c;
  } catch {
    return (c: string) => c;
  }
})();
export const nameOfCountry = (code: string | null | undefined) => {
  if (!code) return "";
  const n = reviewCountryName(code);
  return n && n !== code ? n : regionNames(code);
};
/** The operational regions of the Africa digest (configurable here). */
export const REGIONS: { name: string; codes: string[] }[] = [
  { name: "North Africa", codes: ["DZ", "EG", "LY", "MR", "MA", "SD", "TN", "EH"] },
  { name: "West Africa", codes: ["BJ", "BF", "CV", "CI", "GM", "GH", "GN", "GW", "LR", "ML", "NE", "NG", "SN", "SL", "TG"] },
  { name: "Central Africa", codes: ["AO", "CM", "CF", "TD", "CG", "CD", "GQ", "GA", "ST"] },
  { name: "East Africa and the Horn", codes: ["BI", "KM", "DJ", "ER", "ET", "KE", "MG", "MU", "RW", "SC", "SO", "SS", "TZ", "UG"] },
  { name: "Southern Africa", codes: ["BW", "SZ", "LS", "MW", "MZ", "NA", "ZA", "ZM", "ZW"] },
];
export const regionOf = (code: string | null | undefined) => REGIONS.find((r) => r.codes.includes(code ?? ""))?.name ?? "Beyond Africa";
const sectionTitle = (s: DigestSection, scope: string) =>
  scope === CONTINENT && s === "neighbours" ? "International Developments Affecting Africa" : s === "politics" ? "Politics, Governance & Diplomacy" : s === "neighbours" ? "Regional & Neighbouring Countries" : SECTION_TITLES[s];

interface Item {
  title: string;
  snippet: string;
  url: string;
  outlet: string;
  published: string;
  focus: boolean;
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
const outletOf = (url: string) => {
  const h = hostOf(url);
  return SOURCE_NAMES[h] ?? SOURCE_NAMES[h.split(".").slice(-2).join(".")] ?? h;
};
const titleKey = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

export interface GatherStats {
  searches: number;
  searchesFailed: number;
  feeds: boolean;
}

/** Searches for the Africa digest: each region by pillar, the continent's institutions, and the world beyond. */
const AFRICA_REGION_TERMS = {
  security: "attack OR killed OR clashes OR jihadists OR militants OR army OR drone OR rebels OR bandits OR kidnapped",
  politics: "president OR election OR coup OR government OR minister OR parliament OR protest OR sanctions OR talks",
  humanitarian: "displaced OR refugees OR famine OR cholera OR floods OR humanitarian OR aid OR malnutrition",
};
const AFRICA_EXTRA: string[] = [
  `"African Union" OR "Peace and Security Council"`,
  `ECOWAS OR IGAD OR SADC OR "East African Community" OR ECCAS`,
  `Sahel (attack OR junta OR jihadists OR Wagner OR "Africa Corps")`,
  `"Red Sea" (Houthi OR shipping OR navy OR attack)`,
  `"Gulf of Aden" OR "Bab el-Mandeb" OR "Indian Ocean" piracy`,
  `Africa (Russia OR China OR Turkey OR UAE OR "United States") (military OR base OR deal OR arms)`,
  `Mediterranean migrants Libya OR Tunisia`,
  `"UN Security Council" Africa`,
  `Africa (ReliefWeb OR OCHA OR WFP OR UNHCR) emergency`,
];

async function gather(env: Env, code: string, day: string, used: { urls: Set<string>; titles: Set<string> }): Promise<{ items: Item[]; stats: GatherStats }> {
  const continent = code === CONTINENT;
  const name = continent ? "Africa" : reviewCountryName(code);
  const neighbours = continent ? [] : NEIGHBOURS[code] ?? [];
  const places = continent ? [] : searchPlaces(code, 10);
  const items: Item[] = [];
  const stats: GatherStats = { searches: 0, searchesFailed: 0, feeds: false };
  const add = (focus: boolean, title: string, snippet: string, url: string, published: string | null) => {
    if (!/^https?:\/\//i.test(url) || !title || !onDay(published, day)) return;
    // Never recycled: a report an earlier digest of the country used is not used again.
    if (used.urls.has(url) || used.titles.has(titleKey(title))) return;
    items.push({ title: title.trim(), snippet: (snippet ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300), url, outlet: outletOf(url), published: published!, focus });
  };

  // The platform's own outlet and wire feeds (36 hours covers the whole of yesterday from this morning).
  try {
    const queries = continent
      ? REGIONS.flatMap((r) => {
          const names = r.codes.map((c) => `"${reviewCountryName(c)}"`).join(" OR ");
          return Object.entries(AFRICA_REGION_TERMS).map(([k, t]) => {
            const text = `(${names}) AND (${t})`;
            return { id: `${r.name}|${k}`, text, parsed: parseBooleanQuery(text) };
          });
        })
      : [
          (() => {
            const text = [name, ...places].map((p) => `"${p}"`).join(" OR ");
            return { id: "focus", text, parsed: parseBooleanQuery(text) };
          })(),
          ...neighbours.map((n) => {
            const text = `"${reviewCountryName(n)}" AND (${NEIGHBOUR_TERMS})`;
            return { id: n, text, parsed: parseBooleanQuery(text) };
          }),
        ];
    const res = await searchFeeds(env, queries, 36, continent ? 60 : 150);
    stats.feeds = true;
    for (const [id, list] of res) for (const a of list) add(continent || id === "focus", a.title, a.text, a.link, a.published);
  } catch (err) {
    console.error("[digest] feed search failed", err);
  }

  // News search: by subject and place (the country digest also searches each neighbour).
  const searches: { q: string; focus: boolean }[] = continent
    ? [
        // Every country, in groups of up to 8 per search.
        ...REGIONS.flatMap((r) =>
          Array.from({ length: Math.ceil(r.codes.length / 8) }, (_, i) => r.codes.slice(i * 8, i * 8 + 8)).flatMap((group) =>
            Object.values(AFRICA_REGION_TERMS).map((t) => ({ q: `(${group.map((c) => `"${reviewCountryName(c)}"`).join(" OR ")}) (${t})`, focus: true }))
          )
        ),
        ...AFRICA_EXTRA.map((q) => ({ q, focus: !/Red Sea|Gulf of Aden|Mediterranean|Russia/.test(q) })),
      ]
    : [
        { q: `"${name}"`, focus: true },
        ...Object.values(TOPIC_TERMS).map((t) => ({ q: `"${name}" (${t})`, focus: true })),
        { q: places.slice(0, 6).map((p) => `"${p}"`).join(" OR "), focus: true },
        ...Object.values(SECTION_BOOST).map((t) => ({ q: `"${name}" (${t})`, focus: true })),
        { q: `"${places[0] ?? name}" (${SECTION_BOOST.politics})`, focus: true },
        ...neighbours.map((n) => ({ q: `"${reviewCountryName(n)}" (${NEIGHBOUR_TERMS})`, focus: false })),
        ...neighbours.map((n) => ({ q: `"${reviewCountryName(n)}"`, focus: false })),
      ];
  const results = await Promise.all(
    searches.map((s) =>
      bingNews(s.q)
        .then((r) => ({ s, r, ok: true }))
        .catch(() => ({ s, r: [] as Awaited<ReturnType<typeof bingNews>>, ok: false }))
    )
  );
  stats.searches = results.length;
  // A search that fails returns nothing, so the two are counted together.
  stats.searchesFailed = results.filter((r) => !r.ok || !r.r.length).length;
  for (const { s, r } of results) for (const a of r) add(s.focus, a.title, a.summary, a.url, a.published);

  // One per link and per headline; the focus country first, newest first within each.
  items.sort((a, b) => Number(b.focus) - Number(a.focus) || Date.parse(b.published) - Date.parse(a.published));
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const unique: Item[] = [];
  for (const it of items) {
    const k = titleKey(it.title);
    if (seenUrl.has(it.url) || seenTitle.has(k)) continue;
    seenUrl.add(it.url);
    seenTitle.add(k);
    unique.push(it);
  }
  const focusMax = continent ? 240 : MAX_FOCUS_ITEMS;
  return { items: [...unique.filter((i) => i.focus).slice(0, focusMax), ...unique.filter((i) => !i.focus).slice(0, MAX_NEIGHBOUR_ITEMS)], stats };
}

interface Selected {
  developments: { section: DigestSection; country: string; items: number[]; importance: number }[];
}
interface Written {
  overview: string;
  entries: {
    n: number; title: string; place: string; state?: string; country?: string; risk: MapRisk; summary: string;
    priority: Priority; confidence: Confidence; kind: "security" | "political" | "humanitarian"; event_type?: string; is_update?: boolean; significance?: string; conflicting?: string;
  }[];
}

const SELECT_SCHEMA = {
  type: "object",
  properties: {
    developments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          section: { type: "string", enum: SECTION_ORDER },
          country: { type: "string", description: "ISO code of the country the development is in" },
          items: { type: "array", items: { type: "integer" }, description: "numbers of the headlines that report it, the most informative first" },
          importance: { type: "integer", minimum: 1, maximum: 5 },
        },
        required: ["section", "country", "items", "importance"],
      },
    },
  },
  required: ["developments"],
};

const WRITE_SCHEMA = {
  type: "object",
  properties: {
    overview: { type: "string", description: "two or three sentences: the day's most important developments" },
    entries: {
      type: "array",
      items: {
        type: "object",
        properties: {
          n: { type: "integer" },
          title: { type: "string", description: "a clear news title, at most 12 words" },
          place: { type: "string", description: "where, e.g. 'Nasir' or 'Juba'; the capital for a national development" },
          state: { type: "string", description: "the state, province or region it is in, if known" },
          country: { type: "string", description: "ISO code of the country it happened in" },
          risk: { type: "string", enum: ["Extreme", "High", "Moderate", "Low"], description: "the risk it signals for people and operations in the area" },
          priority: { type: "string", enum: PRIORITIES, description: "editorial priority from severity, scale, people affected, spillover and novelty; not from how much it was reported" },
          confidence: { type: "string", enum: CONFIDENCES, description: "High: several independent credible sources agree; Medium: one credible source or limited confirmation; Low: single unclear source or conflicting accounts; Unverified: claims not yet established" },
          kind: { type: "string", enum: ["security", "political", "humanitarian"] },
          event_type: { type: "string", description: "a short event type, e.g. 'Armed clash', 'Drone strike', 'Cabinet reshuffle', 'Cholera outbreak'" },
          is_update: { type: "boolean", description: "true if it develops an event reported before the day rather than a new event" },
          summary: { type: "string", description: `what happened, where, who, figures as reported and attributed; at most ${MAX_WORDS} words; no 'why it matters' here` },
          significance: { type: "string", description: "one sentence: why it matters, for the country and the region" },
          conflicting: { type: "string", description: "where the sources disagree (figures, responsibility, facts), attributed; empty if they agree" },
        },
        required: ["n", "title", "place", "risk", "priority", "confidence", "kind", "event_type", "is_update", "summary", "significance"],
      },
    },
  },
  required: ["overview", "entries"],
};

interface Assessed {
  executive: { n: number; significance: string }[];
  outlook: string;
  early_warnings: { indicator: string; evidence: string; geography: string; implications: string; confidence: Confidence; watch: string; country?: string; place?: string; state?: string; scale?: EarlyWarning["scale"] }[];
  watch: string[];
}
const ASSESS_SCHEMA = {
  type: "object",
  properties: {
    executive: {
      type: "array",
      description: "the most significant developments, most significant first",
      items: { type: "object", properties: { n: { type: "integer" }, significance: { type: "string", description: "its strategic significance, one sentence" } }, required: ["n", "significance"] },
    },
    outlook: { type: "string", description: "two or three sentences: the overall security and political outlook, written as an assessment" },
    early_warnings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          indicator: { type: "string", description: "the warning sign, e.g. 'Armed group expanding into a new area'" },
          evidence: { type: "string", description: "the evidence from the material given, with development numbers like (#3) or the measured pattern" },
          geography: { type: "string" },
          implications: { type: "string", description: "what it could lead to, as a possibility, never as a fact" },
          confidence: { type: "string", enum: CONFIDENCES },
          watch: { type: "string", description: "what to monitor next" },
          country: { type: "string", description: "ISO code of the country the risk is centred in" },
          place: { type: "string", description: "the town or area it is centred on, if one; empty for a national risk" },
          state: { type: "string", description: "the state, province or region, if known" },
          scale: { type: "string", enum: ["local", "subnational", "national", "cross-border"], description: "how far the risk reaches" },
        },
        required: ["indicator", "evidence", "geography", "implications", "confidence", "watch", "country", "scale"],
      },
    },
    watch: { type: "array", items: { type: "string" }, description: "3 to 6 developments to watch over the next 24 to 72 hours" },
  },
  required: ["executive", "outlook", "early_warnings", "watch"],
};

/** The languages the day's reports came in, from their script and common words. */
export function languagesOf(texts: string[]): string[] {
  const found = new Set<string>(["English"]);
  for (const t of texts) {
    if (/[\u0600-\u06FF]/.test(t)) found.add("Arabic");
    else if (/[\u1200-\u137F]/.test(t)) found.add("Amharic / Tigrinya");
    else if (/\b(les|des|une|dans|selon|après|contre)\b/i.test(t)) found.add("French");
    else if (/\b(dos|das|uma|não|segundo|após|contra o)\b/i.test(t)) found.add("Portuguese");
    else if (/\b(wa|kwa|katika|na serikali|watu|polisi wa)\b/i.test(t)) found.add("Swahili");
    else if (/\b(iyo|ee|waxaa|dowladda|ciidamada)\b/i.test(t)) found.add("Somali");
    else if (/\b(da|na|ta|wanda|gwamnati)\b/.test(t) && /\b(gwamnati|'yan|sojoji)\b/i.test(t)) found.add("Hausa");
  }
  return [...found];
}

const fmtTime = (iso: string) => new Date(Date.parse(iso) + EAT_MS).toISOString().slice(11, 16);

type Dev = Selected["developments"][number];

async function select(env: Env, system: string, user: string): Promise<Dev[] | null> {
  const r = await callStructured<Selected>(env, {
    role: "analyst",
    feature: "digests",
    toolName: "select_developments",
    toolDescription: "Group the day's headlines into distinct developments and sort them into digest sections",
    maxTokens: 3000,
    system,
    user,
    schema: SELECT_SCHEMA,
  });
  return r ? r.data.developments ?? [] : null;
}

/** Reading order: section by section; within a section by region and country (Africa digest) or the neighbours by country. */
export function displayOrder(entries: DigestEntry[], scope: string): DigestEntry[] {
  const pri = (e: DigestEntry) => PRIORITIES.indexOf(e.priority ?? "Medium");
  return SECTION_ORDER.flatMap((sec) => {
    const list = entries.filter((e) => e.section === sec);
    if (scope === CONTINENT && sec !== "neighbours") {
      const regionIdx = (e: DigestEntry) => {
        const i = REGIONS.findIndex((r) => r.codes.includes(e.country ?? ""));
        return i < 0 ? REGIONS.length : i;
      };
      return [...list].sort((x, y) => regionIdx(x) - regionIdx(y) || nameOfCountry(x.country).localeCompare(nameOfCountry(y.country)) || pri(x) - pri(y));
    }
    if (sec === "neighbours") {
      const firstAt = new Map<string, number>();
      list.forEach((e, i) => firstAt.has(e.country ?? "") || firstAt.set(e.country ?? "", i));
      return [...list].sort((x, y) => firstAt.get(x.country ?? "")! - firstAt.get(y.country ?? "")! || pri(x) - pri(y));
    }
    return [...list].sort((x, y) => pri(x) - pri(y));
  });
}

/**
 * Where a development goes in a country digest (14 Dec 2026, strict): the country's own developments stay in their
 * section; one placed in a neighbour goes to the neighbours' section; one filed under neighbours but placed in the
 * country itself, or placed in any other country, is left out.
 */
export function placeDevelopment<D extends { section: DigestSection; country?: string | null }>(d: D, code: string): D[] {
  const c = (d.country ?? "").toUpperCase();
  const neighbours = NEIGHBOURS[code] ?? [];
  if (d.section === "neighbours") {
    if (c && c === code) return []; // filed as a neighbour but in the country itself: its section is unknown, so it is left out
    return c && neighbours.includes(c) ? [{ ...d, country: c }] : [];
  }
  if (!c || c === code) return [{ ...d, country: code }];
  return neighbours.includes(c) ? [{ ...d, section: "neighbours" as DigestSection, country: c }] : [];
}

async function compose(env: Env, code: string, day: string, items: Item[], earlier: string[], stats: GatherStats): Promise<DigestContent> {
  const continent = code === CONTINENT;
  const name = scopeName(code);
  const neighbourNames = (NEIGHBOURS[code] ?? []).map((n) => `${reviewCountryName(n)} (${n})`).join(", ");
  const list = items.map((it, i) => `[${i + 1}] ${fmtTime(it.published)} EAT | ${it.outlet} | ${it.title}${it.snippet ? ` | ${it.snippet}` : ""}`).join("\n");
  const sections = continent
    ? `"security" (armed conflict, terrorism, armed groups, unrest, organised crime, maritime and strategic security, anywhere in Africa); ` +
      `"politics" (government, elections, coups, governance, courts, diplomacy, the AU and regional bodies, peace processes, sanctions, in Africa); ` +
      `"humanitarian" (displacement, food security, nutrition, health and outbreaks, access, protection, disasters, funding, in Africa); ` +
      `"neighbours" (developments OUTSIDE Africa with demonstrable implications for African security, politics, humanitarian conditions, migration, trade, food or energy: the Middle East, the Red Sea and Gulf, Europe, the Indian Ocean and the Mediterranean, the major powers)`
    : `"security" (fighting, attacks, killings, armed groups, security forces, crime of note, inside ${name}); ` +
      `"politics" (government, leaders, parties, appointments, elections, peace process, diplomacy, courts, inside ${name}); ` +
      `"humanitarian" (displacement, refugees, food, health, disease, floods, aid and access, inside ${name}); ` +
      `"neighbours" (the main security, conflict or political developments in ${neighbourNames}). ` +
      `STRICT RULE: the first three sections take ONLY developments that happened in ${name}, or whose main actors or victims are ${name}'s own government, forces or citizens; set their country to ${code}. ` +
      `A development in another country about that country's own affairs (its politics, its fighting, its crashes, its troops, its relations with a third country) is NOT a ${name} development, ` +
      `whatever outlet reports it and even if ${name} is mentioned in passing: put it in "neighbours" with that country's code if it is one of ${neighbourNames}, otherwise leave it out`;
  const told = earlier.length
    ? `\n\nAlready reported in earlier digests (do NOT repeat these; use a headline about the same story only if it reports a new event or new facts):\n${earlier.map((t) => `- ${t}`).join("\n")}`
    : "";
  const user = `Headlines published on ${day} (Nairobi time):\n${list}${told}`;
  const aim = continent
    ? "aim for 6 to 12 in each of the first three and 3 to 6 for the international section, covering as many countries and regions as the headlines allow"
    : "aim for 3 to 6 in each of the first three and 4 to 8 for neighbours";
  const title = continent ? "Africa Daily Security, Political and Humanitarian Intelligence Digest" : `${name} Daily Digest`;

  const first = await select(
    env,
    `You edit the ${title} for a security and conflict analysis firm. The digest covers ONLY what happened or was reported on ${longDay(day)}. ` +
      `Group the numbered headlines into distinct developments (several headlines often report one development; keep every headline that reports it, as each may add facts). Sections: ${sections}. ` +
      `EVERY section must carry developments: ${aim}; when a section has no major development, take the most significant developments of that kind that the headlines report. ` +
      `Do not rate importance by how many outlets covered it: a significant development reported once can matter more than a widely covered minor one. ` +
      `Leave out: anything that happened before that day and is only recalled; opinion and features without news; sport, business and entertainment; developments already reported in earlier digests. Use only the headlines given.`,
    user
  );
  if (!first) throw new Error("the analyst model did not answer");
  let picked = first.filter((d) => SECTION_ORDER.includes(d.section) && d.items?.some((n) => items[n - 1]));

  // A section still empty: ask for it alone, taking whatever of that kind the day's headlines report.
  for (const sec of SECTION_ORDER) {
    if (picked.some((d) => d.section === sec)) continue;
    const more = await select(
      env,
      `You edit the ${title} for ${longDay(day)}. Find developments for ONE section only: "${sec}" — ${sections.split("; ").find((x) => x.startsWith(`"${sec}"`))}. ` +
        `Take the 2 to 4 most significant developments of that kind the headlines report, even if they are smaller or procedural (a statement, a meeting, an agency update, an arrest). ` +
        `Set section to "${sec}" for each. Use only the headlines given; leave out developments already reported in earlier digests.`,
      user
    );
    picked = picked.concat((more ?? []).filter((d) => d.items?.some((n) => items[n - 1])).map((d) => ({ ...d, section: sec })));
  }
  // The strict rule, enforced (14 Dec 2026): in a country digest only the country's own developments go in its
  // sections; a neighbour's go in the neighbours' section; anyone else's are left out.
  if (!continent) picked = picked.flatMap((d) => placeDevelopment(d, code));

  // One headline belongs to one development.
  const taken = new Set<number>();
  picked = picked
    .sort((a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section) || b.importance - a.importance)
    .map((d) => ({ ...d, items: d.items.filter((n) => items[n - 1] && !taken.has(n) && (taken.add(n), true)) }))
    .filter((d) => d.items.length > 0);

  // Read the leading articles of each development.
  const reads = new Map<number, string>();
  const toRead = [...new Set(picked.flatMap((d) => d.items.slice(0, 2)))].slice(0, MAX_READS);
  for (let i = 0; i < toRead.length; i += 6) {
    await Promise.all(
      toRead.slice(i, i + 6).map(async (n) => {
        const a = await readArticle(items[n - 1].url).catch(() => null);
        if (a?.text) reads.set(n, a.text.replace(/\s+/g, " ").slice(0, 2400));
      })
    );
  }

  const blocks = picked.map((d, i) => {
    const body = d.items
      .slice(0, 4)
      .map((n) => {
        const it = items[n - 1];
        return `- ${it.outlet}, ${fmtTime(it.published)} EAT: ${it.title}${it.snippet ? `. ${it.snippet}` : ""}${reads.has(n) ? `\n  Article: ${reads.get(n)}` : ""}`;
      })
      .join("\n");
    const outlets = new Set(d.items.map((n) => items[n - 1].outlet)).size;
    return `#${i + 1} [${d.section}, ${nameOfCountry(d.country) || name}; ${outlets} independent outlet${outlets === 1 ? "" : "s"}]\n${body}`;
  });

  const written = picked.length
    ? await callStructured<Written>(env, {
        role: "analyst",
        feature: "digests",
        toolName: "write_digest",
        toolDescription: "Write the digest's titles, summaries, places, ratings and overview",
        maxTokens: continent ? 14000 : 9000,
        system:
          `You write the ${title} for ${longDay(day)}. For each numbered development write a clear news title (at most 12 words, no colon-led labels) and a factual summary of at most ${MAX_WORDS} words: ` +
          `what happened, where, who was involved and who was affected, figures as reported (attributed: "according to ..."), and whether it is ongoing. Put why it matters in "significance", not in the summary. ` +
          `Give the place (town or area; the capital for a national development), its state or region and the country's ISO code. ` +
          `Rate the risk it signals for people and operations there: Extreme (mass-casualty violence, major offensive, coup), High (deadly attacks, armed clashes, serious unrest), Moderate (tension, isolated violence, significant disruption), Low (political or humanitarian developments without violence). ` +
          `Rate the editorial priority: Critical (major escalation, coup or attempt, major terrorist attack, collapse of a peace deal, large cross-border displacement, major humanitarian emergency), High (significant national or regional implications), Medium (important, to monitor), Low (routine, background). ` +
          `Rate confidence in the claims, not in the outlet: an official statement is a primary source for what was said, not proof that its claims are true; a single source cannot be High; conflicting accounts lower confidence; never invent corroboration. ` +
          `Note where sources disagree in "conflicting". Mark is_update when it develops an event reported before the day. ` +
          `Use only the material given; never add facts, dates or numbers that are not in it; say "reportedly" where sources are unconfirmed; keep allegations attributed. Plain, neutral British English. ` +
          `Then a two- or three-sentence overview of the day's most important developments` +
          (continent ? "." : ` in ${name} itself; never lead with or summarise the neighbours' developments, which have their own section.`),
        user: blocks.join("\n\n"),
        schema: WRITE_SCHEMA,
      })
    : null;

  // Locate each development for the map: the gazetteer first, then the geocoder for a few.
  const budget: GeocodeBudget = { remaining: continent ? 16 : 8 };
  let entries: DigestEntry[] = [];
  for (const [i, d] of picked.entries()) {
    const w = written?.data.entries.find((e) => e.n === i + 1);
    if (!w?.title || !w.summary) continue;
    // The writer reads the articles: if it places a development in another country, the strict rule applies again.
    if (!continent) {
      const placed = placeDevelopment({ ...d, country: (w.country || d.country || "").toUpperCase() || d.country }, code);
      if (!placed.length) continue;
      d.section = placed[0].section;
      d.country = placed[0].country;
    }
    const country = (continent ? (w.country || d.country) : d.section === "neighbours" ? d.country : code)?.toUpperCase() || null;
    let lat: number | null = null;
    let lon: number | null = null;
    try {
      if (country) {
        const loc = await resolvePlace(env, { countryCode: country, place: w.place?.trim() || null, admin1: w.state?.trim() || null, modelLat: null, modelLon: null }, budget);
        if (loc.precision !== "country") [lat, lon] = [loc.lat, loc.lon];
      }
    } catch {
      /* unlocated: listed, not pinned */
    }
    const outlets = new Set(d.items.map((n) => items[n - 1].outlet)).size;
    let confidence: Confidence = CONFIDENCES.includes(w.confidence) ? w.confidence : "Medium";
    // A single outlet never makes High confidence.
    if (outlets <= 1 && confidence === "High") confidence = "Medium";
    entries.push({
      section: d.section,
      country: continent || d.section === "neighbours" ? country : null,
      title: w.title.trim().replace(/\.$/, ""),
      place: [w.place?.trim(), w.state?.trim()].filter((x, j, a) => x && a.indexOf(x) === j).join(", ") || null,
      summary: capWords(w.summary),
      sources: d.items.slice(0, 6).map((n) => items[n - 1]).map((s) => ({ title: s.title, outlet: s.outlet, url: s.url, published: s.published })),
      risk: ["Extreme", "High", "Moderate", "Low"].includes(w.risk) ? w.risk : "Moderate",
      lat,
      lon,
      priority: PRIORITIES.includes(w.priority) ? w.priority : "Medium",
      confidence,
      outlets,
      eventType: w.event_type?.trim() || undefined,
      kind: w.kind === "political" || w.kind === "humanitarian" ? w.kind : d.section === "security" ? "security" : w.kind === "security" ? "security" : d.section === "politics" ? "political" : d.section === "humanitarian" ? "humanitarian" : "security",
      isUpdate: !!w.is_update,
      significance: w.significance?.trim() || undefined,
      conflicting: w.conflicting?.trim() || null,
    });
  }
  entries = displayOrder(entries, code);

  // The conflict picture of the day from the Lens's own monitoring.
  let picture: ConflictPicture | undefined;
  try {
    picture = await conflictPicture(env, code, day);
  } catch (err) {
    console.error("[digest] conflict picture failed", err);
  }
  let travel: TravelRisk | undefined;
  if (picture) {
    try {
      travel = await travelRisk(env, code, picture, picture.lastWeekPoints ?? []);
    } catch (err) {
      console.error("[digest] travel risk failed", err);
    }
  }

  // Assessment: executive summary, outlook, early warnings and what to watch, from the developments and the
  // measured patterns only.
  let assessed: Assessed | null = null;
  // A country digest's key judgements, outlook, early warnings and watch list are about the country alone: the
  // neighbours' developments are numbered out of them (they appear only in their own section).
  const assessable = (e: DigestEntry) => continent || e.section !== "neighbours";
  if (entries.some(assessable)) {
    const numbered = entries
      .map((e, i) => (assessable(e) ? `#${i + 1} [${e.section}; ${nameOfCountry(e.country ?? code) || name}; ${e.priority} priority; ${e.confidence} confidence${e.isUpdate ? "; update" : ""}] ${e.title} — ${e.place ?? ""}. ${e.summary}${e.significance ? ` Significance: ${e.significance}` : ""}` : ""))
      .filter(Boolean)
      .join("\n\n");
    const measured = picture
      ? `\n\nMeasured by the Lens's conflict monitoring (incident database and escalation monitor):\n` +
        `- On the day: ${picture.today.incidents} incidents, ${picture.today.deaths} civilian deaths, in ${picture.today.places} areas; 7-day daily average ${picture.avg7.incidents} incidents and ${picture.avg7.deaths} deaths.\n` +
        picture.spotlights.map((sp) => `- ${sp.title}: ${sp.detail}`).join("\n") +
        (picture.escalations.length ? `\n- Escalations flagged: ${picture.escalations.slice(0, 8).map((e) => `${e.level} — ${e.headline} (${e.place}, ${e.country})`).join("; ")}` : "")
      : "";
    const roadsNote = travel?.corridors.filter((r) => r.level !== "Low").length
      ? `\n\nRoads rated by the incidents recorded near them over the past 7 days:\n${travel.corridors.filter((r) => r.level !== "Low").map((r) => `- ${r.name}: ${r.level} (${r.week} incidents this week, ${r.lastWeek} the week before; ${r.threats.join(", ") || "no tactic recorded"})`).join("\n")}`
      : "";
    const r = await callStructured<Assessed>(env, {
      role: "analyst",
      feature: "digests",
      toolName: "assess_digest",
      toolDescription: "Write the executive summary, outlook, early warnings and watch list",
      maxTokens: 5000,
      system:
        `You are the senior analyst of the ${title} for ${longDay(day)}. From the numbered developments and the measured patterns only: ` +
        `pick the ${continent ? "6 to 10" : "3 to 6"} most significant developments for the executive summary, each with one sentence of strategic significance; ` +
        `write a two- or three-sentence outlook as an assessment; list early warnings — escalation indicators, possible spread, emerging humanitarian emergencies, political instability, border or diplomatic deterioration — ` +
        `each with its evidence from the material (cite development numbers like (#3) or the measured pattern), the geography, the possible implications, a confidence and what to monitor next; ` +
        `and 3 to 6 developments to watch over the next 24 to 72 hours. ` +
        `Never present a forecast or possibility as an established fact; use "could", "may", "risks". Do not invent events, figures or sources. If the evidence for a warning is thin, give it Low confidence or leave it out. ` +
        `A lack of reporting is not evidence that nothing happened. Plain, neutral British English.` +
        (continent ? "" : ` Everything you write is about ${name} only: no development, warning or watch item about another country's own affairs.`),
      user: numbered + measured + roadsNote,
      schema: ASSESS_SCHEMA,
    }).catch((err) => {
      console.error("[digest] assessment failed", err);
      return null;
    });
    assessed = r?.data ?? null;
  }

  // Early warnings, placed for their map.
  const earlyWarnings: EarlyWarning[] = [];
  for (const w of (assessed?.early_warnings ?? []).filter((x) => x.indicator && x.evidence)) {
    // In a country digest, an early warning centred in another country is left out.
    if (!continent && w.country && w.country.toUpperCase() !== code) continue;
    const country = (w.country || (continent ? "" : code)).toUpperCase() || null;
    let lat: number | null = null;
    let lon: number | null = null;
    if (country) {
      try {
        const loc = await resolvePlace(env, { countryCode: country, place: w.place?.trim() || null, admin1: w.state?.trim() || null, modelLat: null, modelLon: null }, budget);
        [lat, lon] = [loc.lat, loc.lon];
      } catch {
        /* listed, not mapped */
      }
    }
    earlyWarnings.push({
      indicator: w.indicator, evidence: w.evidence, geography: w.geography, implications: w.implications, watch: w.watch,
      confidence: CONFIDENCES.includes(w.confidence) ? w.confidence : "Low",
      country, lat, lon, scale: ["local", "subnational", "national", "cross-border"].includes(w.scale ?? "") ? w.scale : "subnational",
    });
  }

  const coverage: Coverage = {
    searches: stats.searches,
    searchesFailed: stats.searchesFailed,
    feeds: stats.feeds,
    itemsScanned: items.length,
    outlets: new Set(items.map((i) => i.outlet)).size,
    languages: languagesOf(items.map((i) => `${i.title} ${i.snippet}`)),
    thinSections: SECTION_ORDER.filter((sec) => entries.filter((e) => e.section === sec).length < 2).map((sec) => sectionTitle(sec, code)),
    unlocated: entries.filter((e) => e.kind === "security" && e.lat == null).length,
    conflicting: entries.filter((e) => e.conflicting).length,
    notes: [
      ...(stats.feeds ? [] : ["The platform's own outlet and wire feeds could not be searched; the digest relies on news searches."]),
      ...(picture && !picture.today.incidents ? ["The Lens incident database has no incident for the day yet: the dashboard may be incomplete until the day's incidents are reviewed and entered."] : []),
      ...(continent
        ? (() => {
            const seen = new Set(entries.map((e) => e.country));
            const silent = REGIONS.flatMap((r) => r.codes).filter((c) => !seen.has(c));
            return silent.length ? [`No development reported in the digest for ${silent.length} of ${REGIONS.flatMap((r) => r.codes).length} countries; this does not mean nothing happened there.`] : [];
          })()
        : []),
    ],
  };

  return {
    version: 2,
    country: code,
    countryName: name,
    day,
    overview: written?.data.overview?.trim() ?? "",
    entries,
    itemsScanned: items.length,
    generatedAt: nowIso(),
    executive: (assessed?.executive ?? []).filter((x) => entries[x.n - 1] && (continent || entries[x.n - 1].section !== "neighbours")).slice(0, continent ? 10 : 6),
    outlook: assessed?.outlook?.trim() || undefined,
    earlyWarnings,
    watch: (assessed?.watch ?? []).filter(Boolean).slice(0, 8),
    coverage,
    picture: picture ? { ...picture, lastWeekPoints: undefined } : undefined,
    travel,
  };
}

// ── Writing and delivering ───────────────────────────────────────────────

export interface DigestRow {
  id: string;
  country_code: string;
  day: string;
  status: "pending" | "ready" | "delivered" | "failed";
  attempts: number;
  content: string | null;
  error: string | null;
  created_at: string;
  written_at: string | null;
  delivered_at: string | null;
}

/** Writes (or rewrites) one country's digest for one day. */
export async function writeDigest(env: Env, code: string, day: string): Promise<DigestRow> {
  await ensureDigestTables(env);
  await run(env.DB, "INSERT OR IGNORE INTO daily_digests (id, country_code, day, status, created_at) VALUES (?,?,?,'pending',?)", [newId(), code, day, nowIso()]);
  await run(env.DB, "UPDATE daily_digests SET attempts = attempts + 1 WHERE country_code = ? AND day = ?", [code, day]);
  try {
    // What earlier digests of the country (other days) used and told: never recycled.
    const usedRows = await all<{ url: string; title_key: string }>(env.DB, "SELECT url, title_key FROM digest_sources WHERE country_code = ? AND day != ?", [code, day]);
    const used = { urls: new Set(usedRows.map((r) => r.url)), titles: new Set(usedRows.map((r) => r.title_key)) };
    const earlierRows = await all<{ content: string }>(env.DB, "SELECT content FROM daily_digests WHERE country_code = ? AND day < ? AND content IS NOT NULL ORDER BY day DESC LIMIT 4", [code, day]);
    const earlier = earlierRows.flatMap((r) => (JSON.parse(r.content) as DigestContent).entries.map((e) => e.title)).slice(0, 80);
    const { items, stats } = await gather(env, code, day, used);
    const content = await compose(env, code, day, items, earlier, stats);
    await run(env.DB, "UPDATE daily_digests SET status = CASE WHEN status = 'delivered' THEN 'delivered' ELSE 'ready' END, content = ?, error = NULL, written_at = ? WHERE country_code = ? AND day = ?", [
      JSON.stringify(content), nowIso(), code, day,
    ]);
    await run(env.DB, "DELETE FROM digest_sources WHERE country_code = ? AND day = ?", [code, day]);
    for (const e of content.entries)
      for (const src of e.sources) await run(env.DB, "INSERT INTO digest_sources (country_code, day, url, title_key) VALUES (?,?,?,?)", [code, day, src.url, titleKey(src.title)]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[digest] ${code} ${day} failed`, err);
    await run(env.DB, "UPDATE daily_digests SET status = CASE WHEN attempts >= ? THEN 'failed' ELSE status END, error = ? WHERE country_code = ? AND day = ? AND status != 'delivered'", [MAX_ATTEMPTS, msg, code, day]);
  }
  return (await first<DigestRow>(env.DB, "SELECT * FROM daily_digests WHERE country_code = ? AND day = ?", [code, day]))!;
}

/** Who gets a country's digest: those who follow it, and every admin who has not turned it off. */
export async function digestRecipients(env: Env, code: string): Promise<string[]> {
  const rows = await all<{ id: string }>(
    env.DB,
    `SELECT u.id FROM users u LEFT JOIN digest_followers f ON f.user_id = u.id AND f.country_code = ?
      WHERE COALESCE(u.disabled, 0) = 0 AND COALESCE(f.following, CASE WHEN u.role = 'admin' THEN 1 ELSE 0 END) = 1`,
    [code]
  );
  return rows.map((r) => r.id);
}

/** Sends a digest to the bell: to everyone who follows the country (marking it delivered), or to one person. */
export async function deliverDigest(env: Env, row: DigestRow, onlyTo?: string): Promise<number> {
  const content = row.content ? (JSON.parse(row.content) as DigestContent) : null;
  if (!content) return 0;
  // The opening of the overview, not counts: the digest itself says what matters.
  const lead = content.overview.split(/(?<=\.)\s+/)[0] ?? "";
  const body = lead ? lead.slice(0, 220) : `The digest for ${longDay(row.day)} is ready.`;
  const users = onlyTo ? [onlyTo] : await digestRecipients(env, row.country_code);
  const partial = row.day === eatDay(Date.now());
  for (const u of users) await notify(env, u, { kind: "daily_digest", title: `${content.country === CONTINENT ? "Africa Daily Intelligence Digest" : `${content.countryName} Daily Digest`}${partial ? " (today so far)" : ""}`, body, linkKind: "daily_digest", linkId: row.id });
  if (!onlyTo) await run(env.DB, "UPDATE daily_digests SET status = 'delivered', delivered_at = ? WHERE id = ?", [nowIso(), row.id]);
  return users.length;
}

/** Cron: from 05:00 Nairobi time write yesterday's digests; from 06:00 deliver those that are ready. One country a tick. */
export async function runDigestsIfDue(env: Env, now = Date.now()): Promise<void> {
  const hour = new Date(now).getUTCHours();
  if (hour < DIGEST_WRITE_FROM_UTC_HOUR || hour > 12) return;
  await ensureDigestTables(env);
  const day = digestDayFor(now);
  const countries = (await all<{ country_code: string }>(env.DB, "SELECT country_code FROM digest_countries ORDER BY added_at")).map((r) => r.country_code);
  for (const code of countries) {
    let row = await first<DigestRow>(env.DB, "SELECT * FROM daily_digests WHERE country_code = ? AND day = ?", [code, day]);
    // Written during the day itself (an admin's "today so far"): written again now the day is over.
    const partial = !!row && row.status === "ready" && !!row.written_at && eatDay(Date.parse(row.written_at)) <= row.day;
    if (partial) await run(env.DB, "UPDATE daily_digests SET status = 'pending', attempts = 0 WHERE id = ?", [row!.id]);
    if (!row || partial || (row.status === "pending" && row.attempts < MAX_ATTEMPTS)) {
      row = await writeDigest(env, code, day);
      // One digest written per tick keeps each tick short.
      if (row.status !== "ready" || hour < DIGEST_DELIVER_UTC_HOUR) return;
    }
    if (row.status === "ready" && hour >= DIGEST_DELIVER_UTC_HOUR) {
      const n = await deliverDigest(env, row);
      console.log(`[digest] ${code} ${day} delivered to ${n}`);
    }
  }
}

export async function listDigests(env: Env, limit = 60): Promise<Omit<DigestRow, "content">[]> {
  await ensureDigestTables(env);
  return all(env.DB, "SELECT id, country_code, day, status, attempts, error, created_at, written_at, delivered_at FROM daily_digests ORDER BY day DESC, country_code LIMIT ?", [limit]);
}
export async function getDigest(env: Env, id: string): Promise<DigestRow | null> {
  await ensureDigestTables(env);
  return first<DigestRow>(env.DB, "SELECT * FROM daily_digests WHERE id = ?", [id]);
}
export async function digestCountries(env: Env): Promise<string[]> {
  await ensureDigestTables(env);
  return (await all<{ country_code: string }>(env.DB, "SELECT country_code FROM digest_countries ORDER BY added_at")).map((r) => r.country_code);
}
export async function setDigestCountry(env: Env, code: string, on: boolean): Promise<void> {
  await ensureDigestTables(env);
  if (on) await run(env.DB, "INSERT OR IGNORE INTO digest_countries (country_code, added_at) VALUES (?, ?)", [code, nowIso()]);
  else await run(env.DB, "DELETE FROM digest_countries WHERE country_code = ?", [code]);
}
export async function setFollowing(env: Env, userId: string, code: string, following: boolean): Promise<void> {
  await ensureDigestTables(env);
  await run(env.DB, "INSERT INTO digest_followers (user_id, country_code, following) VALUES (?,?,?) ON CONFLICT (user_id, country_code) DO UPDATE SET following = excluded.following", [userId, code, following ? 1 : 0]);
}
export async function isFollowing(env: Env, userId: string, code: string): Promise<boolean> {
  return (await digestRecipients(env, code)).includes(userId);
}

// ── The page ─────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const SECTION_COLOR: Record<DigestSection, string> = { security: "#9f1d1d", politics: "#1d3f73", humanitarian: "#0b6b5d", neighbours: "#6b4e12" };
const SECTION_KICKER: Record<DigestSection, string> = { security: "Pillar one", politics: "Pillar two", humanitarian: "Pillar three", neighbours: "Pillar four" };
const PRI_COLOR: Record<Priority, string> = { Critical: "#b42318", High: "#d4541a", Medium: "#b7860b", Low: "#4b7a3a" };
const LEVEL_COLOR: Record<string, string> = { Extreme: "#b42318", High: "#e2611b", Moderate: "#d99a0b", Low: "#3f8f5f" };
const SEV_COLOR = { high: "#b42318", medium: "#d4541a", info: "#55606d" } as const;
const SPOT_ICON: Record<string, string> = {
  surge: "▲", lethality: "✚", "new-area": "◎", spread: "⤢", persistent: "≡", "actor-shift": "⇄", tactic: "✦", escalation: "!", quiet: "…", "week-up": "▲", "week-down": "▼", "rising-area": "◉",
};
const LEVELS = ["Low", "Moderate", "High", "Extreme"] as const;

/** The overall threat level of the day: the highest of the developments' priority, the travel risk and the measured patterns. */
export function threatLevel(c: DigestContent): (typeof LEVELS)[number] {
  const fromPri: Record<Priority, number> = { Critical: 3, High: 2, Medium: 1, Low: 0 };
  let n = 0;
  for (const e of c.entries) if (e.section !== "neighbours" || c.country === CONTINENT) n = Math.max(n, fromPri[e.priority ?? "Low"]);
  if (c.travel) n = Math.max(n, LEVELS.indexOf(c.travel.overall as (typeof LEVELS)[number]));
  if (c.picture?.spotlights.some((s) => s.severity === "high")) n = Math.max(n, 2);
  return LEVELS[n];
}

/** Everything the page and the interactive PDF draw: the order, the numbers, the map, the dashboard and the roads. */
export function digestLayout(c: DigestContent) {
  const ordered = c.version ? c.entries : displayOrder(c.entries, c.country);
  const numOf = new Map(ordered.map((e, i) => [e, i + 1]));
  // The country's own security developments only: the neighbours' are on the regional map (14 Dec 2026).
  const security = ordered.filter((e) => (e.kind ? e.kind === "security" : e.section === "security") && e.lat != null && e.lon != null && (c.country === CONTINENT || e.section !== "neighbours"));
  const dayLabel = longDay(c.day).replace(/^\w+, /, "");
  const map = digestMap({
    scope: c.country,
    scopeName: c.countryName,
    dayLabel: `week to ${dayLabel}`,
    pins: security.map((e) => ({
      n: numOf.get(e)!, title: e.title, place: e.place?.split(",")[0] ?? null, lat: e.lat!, lon: e.lon!, risk: e.risk ?? "Moderate",
      priority: e.priority, confidence: e.confidence, summary: e.summary, url: e.sources[0]?.url ?? null, countryName: e.country ? nameOfCountry(e.country) : null,
    })),
    incidents: (c.picture?.incidents ?? []).map((i) => ({ ...i, color: ACTOR_COLOR[i.actor] })),
    escalations: c.picture?.escalations ?? [],
    roads: (c.travel?.corridors ?? []).map((r) => ({ name: r.name, level: r.level, line: r.line, approximate: r.approximate, trend: r.trend, week: r.week, advice: r.advice, threats: r.threats })),
  });
  const dashboard = c.picture ? dashboardSvg(c.picture) : null;
  const roads = c.travel ? travelSvg(c.travel) : null;
  const regional = regionalMap({
    scope: c.country,
    scopeName: c.countryName,
    dayLabel,
    neighbours: NEIGHBOURS[c.country] ?? [],
    pins: ordered
      .filter((e) => e.section === "neighbours" && e.country)
      .map((e) => ({
        n: numOf.get(e)!, title: e.title, country: e.country!, place: e.place?.split(",")[0] ?? null, lat: e.lat ?? null, lon: e.lon ?? null,
        risk: e.risk ?? "Moderate", kind: e.kind ?? "security", summary: e.summary, url: e.sources[0]?.url ?? null, priority: e.priority,
      })),
  });
  const warnings = warningMap({
    scope: c.country,
    scopeName: c.countryName,
    dayLabel,
    zones: (c.earlyWarnings ?? []).map((w, i) => ({ ...w, n: i + 1, scale: w.scale ?? "subnational", country: w.country ?? null, lat: w.lat ?? null, lon: w.lon ?? null })),
    context: (c.picture?.incidents ?? []).map((i) => ({ lat: i.lat, lon: i.lon })),
  });
  return { ordered, numOf, map, dashboard, roads, regional, warnings, threat: threatLevel(c) };
}

const CONTOURS = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='600' height='600' viewBox='0 0 600 600'><g fill='none' stroke='#c9a227' stroke-opacity='0.13' stroke-width='1'>${Array.from({ length: 14 }, (_, i) => `<path d='M-20 ${60 + i * 38} C 120 ${20 + i * 40}, 220 ${110 + i * 36}, 340 ${70 + i * 39} S 540 ${30 + i * 41}, 640 ${80 + i * 37}'/>`).join("")}</g></svg>`
)}")`;

/** The digest as one self-contained page: read in the app, printed or saved. */
export function digestHtml(c: DigestContent): string {
  const { ordered, numOf, map, dashboard, roads, regional, warnings, threat } = digestLayout(c);
  const continent = c.country === CONTINENT;
  const where = (e: DigestEntry) => [e.place, e.country ? nameOfCountry(e.country) : null].filter((x, i, a) => x && a.indexOf(x) === i).join(", ");
  const dayShort = longDay(c.day).replace(/^\w+, /, "");
  const issued = new Date(Date.parse(`${c.day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

  const entry = (e: DigestEntry) => {
    const n = numOf.get(e)!;
    const pc = PRI_COLOR[e.priority ?? "Medium"];
    const meta = [e.eventType, where(e)].filter(Boolean).map((x) => esc(x!)).join(" <i>·</i> ");
    const srcs = e.sources
      .map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.outlet)}${s.published ? `<span>${fmtTime(s.published)}</span>` : ""}</a>`)
      .join("");
    return `<article class="ent" id="d${n}"><div class="rail"><div class="no">${String(n).padStart(2, "0")}</div>${e.priority ? `<div class="pri" style="--p:${pc}">${esc(e.priority)}</div>` : ""}${
      e.confidence ? `<div class="conf"><b>${esc(e.confidence)}</b> confidence</div>` : ""
    }${e.isUpdate ? `<div class="upd">Update</div>` : ""}</div><div class="txt"><div class="emeta">${meta}${e.risk ? `<span class="rk" style="--r:${LEVEL_COLOR[e.risk === "Extreme" ? "Extreme" : e.risk]}">${esc(e.risk)} risk</span>` : ""}</div><h3>${esc(e.title)}</h3><p>${esc(e.summary)}</p>${
      e.significance ? `<p class="why"><span>Why it matters</span>${esc(e.significance)}</p>` : ""
    }${e.conflicting ? `<p class="clash"><span>Conflicting accounts</span>${esc(e.conflicting)}</p>` : ""}<div class="src"><b>Sources${e.outlets ? ` · ${e.outlets} independent` : ""}</b>${srcs}</div></div></article>`;
  };
  let no = 1;
  const opener = (kicker: string, title: string, color: string, note = "") => `<div class="opener" style="--c:${color}"><span class="sno">${String(++no).padStart(2, "0")}</span><div><span class="kick">${esc(kicker)}</span><h2>${title}</h2>${note ? `<p class="onote">${note}</p>` : ""}</div></div>`;
  const pillar = (s: DigestSection) => {
    const list = ordered.filter((e) => e.section === s);
    if (!list.length) return "";
    let inner = "";
    let region = "";
    let country = "";
    for (const e of list) {
      if (continent && s !== "neighbours") {
        const r = regionOf(e.country);
        if (r !== region) {
          inner += `<h4 class="grp">${esc(r)}</h4>`;
          region = r;
          country = "";
        }
        if (e.country !== country) {
          inner += `<h5 class="sub">${esc(nameOfCountry(e.country))}</h5>`;
          country = e.country ?? "";
        }
      } else if (s === "neighbours" && (e.country ?? "") !== country) {
        inner += `<h4 class="grp">${esc(nameOfCountry(e.country) || "Other")}</h4>`;
        country = e.country ?? "";
      }
      inner += entry(e);
    }
    const plate = s === "neighbours" && regional ? `<div class="plate">${regional.svg}</div>` : "";
    return `<section class="sec" style="--c:${SECTION_COLOR[s]}">${opener(SECTION_KICKER[s], esc(sectionTitle(s, c.country)), SECTION_COLOR[s])}${plate}${inner}</section>`;
  };

  // Cover.
  const gauge = LEVELS.map((l) => `<span class="${l === threat ? "on" : ""}" style="--g:${LEVEL_COLOR[l]}">${l}</span>`).join("");
  const cover = `<header class="cover"><div class="topbar"><span>AFRILENS INTELLIGENCE</span><span>THE LENS · DAILY BRIEF</span><span>${esc(dayShort.toUpperCase())}</span></div>
<div class="cvgrid"><div><div class="ckick">${continent ? "Continental · 54 countries" : esc(regionOf(c.country))} · Security · Politics · Humanitarian</div><h1>${continent ? "Africa" : esc(c.countryName)}<em>Daily Intelligence Brief</em></h1>${
    c.overview ? `<p class="dek">${esc(c.overview)}</p>` : ""
  }</div>
<aside class="panel"><div class="plabel">Threat outlook</div><div class="gauge">${gauge}</div>${
    c.travel ? `<div class="prow"><span>Travel risk</span><b style="color:${LEVEL_COLOR[c.travel.overall]}">${esc(c.travel.overall)}</b></div>` : ""
  }<div class="prow"><span>Reporting period</span><b>${esc(dayShort)}<br><small>00:00–23:59 Nairobi (21:00–20:59 UTC)</small></b></div><div class="prow"><span>Trends</span><b>Past 14 days</b></div>${
    c.coverage ? `<div class="prow"><span>Languages</span><b>${esc(c.coverage.languages.join(", "))}</b></div>` : ""
  }<div class="prow"><span>Issued</span><b>${esc(longDay(issued).replace(/^\w+, /, ""))}, 06:00 EAT</b></div></aside></div></header>`;

  // 01 Key judgements.
  const judgements = c.executive?.length
    ? `<ol class="kj">${c.executive
        .map((x) => {
          const e = ordered[x.n - 1];
          if (!e) return "";
          return `<li><a href="#d${x.n}"><span class="kpri" style="--p:${PRI_COLOR[e.priority ?? "Medium"]}">${esc(e.priority ?? "Medium")}</span><b>${esc(e.title)}</b></a><p>${esc(x.significance)}</p><em>${esc(nameOfCountry(e.country ?? c.country))}${e.confidence ? ` · ${esc(e.confidence)} confidence` : ""}</em></li>`;
        })
        .join("")}</ol>`
    : c.overview
      ? `<p class="lead">${esc(c.overview)}</p>`
      : "";
  const topPatterns = (c.picture?.spotlights ?? []).filter((s) => s.severity !== "info").slice(0, 3);
  const side = `<aside class="side">${c.outlook ? `<div class="outlook"><span>Assessment · outlook</span><p>${esc(c.outlook)}</p></div>` : ""}${
    topPatterns.length ? `<div class="mini"><span>Key patterns, past two weeks</span>${topPatterns.map((p) => `<p><b>${esc(p.title)}.</b> ${esc(p.detail)}</p>`).join("")}</div>` : ""
  }</aside>`;
  const hasSide = !!c.outlook || topPatterns.length > 0;
  const s1 = `<section class="sec intro" style="--c:#0d1b2a"><div class="opener" style="--c:#0d1b2a"><span class="sno">01</span><div><span class="kick">Executive intelligence summary</span><h2>Key judgements</h2></div></div>${
    hasSide ? `<div class="twocol"><div>${judgements}</div>${side}</div>` : judgements
  }</section>`;

  // The map.
  const mapSec = map
    ? `<section class="mapsec"><div class="mframe">${map.svg}</div><p class="mapnote"><b>Conflict and security, past 7 days.</b> Hover any marker or road for details; click a numbered development to open its source. Areas shaded by incidents recorded by the Lens over the week, hatched where it flagged an escalation; older incidents fainter.</p></section>`
    : "";

  // 02 The fortnight in conflict.
  const pic = c.picture;
  const spots = pic?.spotlights.length
    ? `<div class="spots">${pic.spotlights
        .slice(0, 8)
        .map((sp) => `<div class="spot" style="--s:${SEV_COLOR[sp.severity]}"><div class="si">${SPOT_ICON[sp.kind] ?? "•"}</div><div><b>${esc(sp.title)}</b><p>${esc(sp.detail)}</p></div></div>`)
        .join("")}</div><p class="basis">Measured patterns, not forecasts. Basis: ${esc([...new Set(pic.spotlights.map((x) => x.basis))].join("; "))}.</p>`
    : "";
  const escList = pic?.escalations.length
    ? `<h4 class="grp">Escalations flagged by the Lens this week</h4><div class="escs">${pic.escalations
        .slice(0, 10)
        .map((e) => `<div class="esc"><span class="lvl l${esc(e.level)}">${esc(e.level)}</span><div><b>${esc(e.headline)}</b><em>${esc([e.place, e.country].filter(Boolean).join(", "))}</em>${e.summary ? `<p>${esc(e.summary)}</p>` : ""}</div></div>`)
        .join("")}</div>`
    : "";
  const fortnight = pic
    ? `<section class="sec" style="--c:#0d1b2a">${opener("From the Lens conflict monitoring", "The fortnight in conflict", "#0d1b2a", "Trends over the past 14 days from the Lens incident database and escalation monitor, this week against the week before.")}${spots}${
        dashboard ? `<div class="dash">${dashboard}</div>` : ""
      }${!dashboard && !spots ? `<p class="none">No conflict incident was recorded for ${esc(c.countryName)} in the past 14 days by the Lens incident database, its conflict monitor or GDELT. This does not mean none happened.</p>` : ""}${escList}${
        pic.sources ? `<p class="basis">Sources for the period: incident database ${pic.sources.database}${pic.sources.awaitingReview ? ` (+${pic.sources.awaitingReview} awaiting review)` : ""} · Lens conflict monitor ${pic.sources.monitor}${pic.sources.gdelt ? ` · GDELT top-up ${pic.sources.gdelt}` : ""}.</p>` : ""
      }</section>`
    : "";

  // 03 Travel risk.
  const tr = c.travel;
  const travel = tr
    ? `<section class="sec" style="--c:#7a3b0c">${opener("Movement and road security", `Travel risk <span class="lvlbig" style="--l:${LEVEL_COLOR[tr.overall]}">${esc(tr.overall)}</span>`, "#7a3b0c", esc(tr.basis))}${roads ? `<div class="roads">${roads}</div>` : ""}${
        tr.corridors.some((r) => r.level !== "Low")
          ? `<table class="tt"><thead><tr><th style="width:24%">Road</th><th style="width:14%">Risk</th><th style="width:12%">This week</th><th>Advice</th></tr></thead><tbody>${tr.corridors
              .filter((r) => r.level !== "Low")
              .map(
                (r) =>
                  `<tr><td><b>${esc(r.name)}</b><small>${r.lengthKm} km${r.approximate ? " · approximate line" : ""}</small></td><td><span class="chip" style="--l:${LEVEL_COLOR[r.level]}">${esc(r.level)}</span><small class="t${r.trend}">${r.trend === "up" ? "▲ rising" : r.trend === "down" ? "▼ easing" : "■ steady"}</small></td><td class="n">${r.week}<small>${r.lastWeek} the week before</small></td><td>${esc(r.advice)}${
                    r.escalations.length ? `<small>Nearby: ${esc(r.escalations.slice(0, 2).join("; "))}</small>` : ""
                  }</td></tr>`
              )
              .join("")}</tbody></table>`
          : ""
      }${(() => {
        const quiet = tr.corridors.filter((r) => r.level === "Low");
        return quiet.length ? `<p class="quiet"><b>No incident recorded near these roads in the past two weeks:</b> ${quiet.map((r) => esc(r.name)).join(" · ")}. Normal precautions; avoid night travel.</p>` : "";
      })()}${
        tr.areas.length
          ? `<h4 class="grp">Areas, past 7 days</h4><div class="areas">${tr.areas
              .map((a) => `<div class="area" style="--l:${LEVEL_COLOR[a.level]}"><span class="chip" style="--l:${LEVEL_COLOR[a.level]}">${esc(a.level)}</span><b>${esc(a.place)}</b><small>${esc(a.country)} · ${a.week} incident${a.week === 1 ? "" : "s"} (${a.lastWeek} the week before)${a.threat ? ` · mainly ${esc(a.threat.toLowerCase())}` : ""}</small></div>`)
              .join("")}</div>`
          : ""
      }</section>`
    : "";

  const pillars = SECTION_ORDER.map(pillar).join("");
  const ew = c.earlyWarnings?.length
    ? `<section class="sec" style="--c:#7c2d12">${opener("Assessment, not confirmed events", "Early warning &amp; emerging risks", "#7c2d12")}${warnings ? `<div class="plate">${warnings.svg}</div>` : ""}<div class="ewgrid">${c.earlyWarnings
        .map(
          (w, i) => `<div class="ew"><div class="ewh"><b><i>${i + 1}</i>${esc(w.indicator)}</b><span>${esc(w.confidence)} confidence</span></div><dl><dt>Evidence</dt><dd>${esc(w.evidence)}</dd><dt>Where</dt><dd>${esc(w.geography)}</dd><dt>Could mean</dt><dd>${esc(w.implications)}</dd><dt>Watch next</dt><dd>${esc(w.watch)}</dd></dl></div>`
        )
        .join("")}</div></section>`
    : "";
  const watch = c.watch?.length
    ? `<section class="sec" style="--c:#334155">${opener("Next 24 to 72 hours", "Developments to watch", "#334155")}<ol class="watch">${c.watch.map((w) => `<li>${esc(w)}</li>`).join("")}</ol></section>`
    : "";
  const cv = c.coverage;
  const coverage = cv
    ? `<section class="sec" style="--c:#55606d">${opener("Collection and coverage gaps", "What we saw, and what we could not", "#55606d")}<div class="cov">
<div><span>Reports read</span><b>${cv.itemsScanned} reports, ${cv.outlets} outlets</b></div>
<div><span>Searches</span><b>${cv.searchesFailed ? `${cv.searchesFailed} of ${cv.searches} empty` : `All ${cv.searches} answered`}</b><small>${cv.feeds ? "Platform feeds read" : "Platform feeds unavailable"}</small></div>
<div><span>Languages found</span><b>${esc(cv.languages.join(", "))}</b></div>
<div><span>Conflicting accounts</span><b>${cv.conflicting ? `${cv.conflicting}, marked in the text` : "None found"}</b></div></div>
<ul class="covl">${cv.thinSections.length ? `<li>Thin coverage: ${esc(cv.thinSections.join(", "))}.</li>` : ""}${cv.unlocated ? `<li>${cv.unlocated} security development${cv.unlocated === 1 ? "" : "s"} could not be placed precisely on the map.</li>` : ""}${cv.notes.map((n) => `<li>${esc(n)}</li>`).join("")}<li><b>A lack of reporting is never confirmation that nothing happened.</b></li></ul></section>`
    : "";

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${continent ? "Africa" : esc(c.countryName)} Daily Intelligence Brief — ${esc(longDay(c.day))}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400&display=swap" rel="stylesheet">
<style>
:root{--ink:#0d1b2a;--ink2:#26313d;--mute:#64707d;--rule:#e4dfd3;--paper:#fbfaf6;--gold:#b8902b;--gold2:#d4af37;--serif:'Source Serif 4','Source Serif Pro',Georgia,'Times New Roman',serif;--sans:Inter,'Segoe UI',system-ui,-apple-system,Arial,sans-serif}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#e8e5dd;font-family:var(--sans);color:var(--ink);line-height:1.55;-webkit-font-smoothing:antialiased}
.page{max-width:1080px;margin:0 auto;background:var(--paper);box-shadow:0 10px 40px rgba(13,27,42,.12)}
a{color:inherit}
.cover{background:#0b1726 ${CONTOURS};background-size:600px;color:#fff;padding:0 56px 44px;position:relative;border-bottom:6px solid var(--gold2)}
.topbar{display:flex;justify-content:space-between;gap:16px;padding:18px 0 16px;border-bottom:1px solid rgba(212,175,55,.35);font-size:10.5px;letter-spacing:.24em;font-weight:700;color:var(--gold2)}
.cvgrid{display:grid;grid-template-columns:1fr 290px;gap:44px;padding-top:40px;align-items:start}
.ckick{font-size:11.5px;letter-spacing:.16em;text-transform:uppercase;color:#9fb2c8;font-weight:600}
.cover h1{font-family:var(--serif);font-weight:700;font-size:58px;line-height:1.02;margin:14px 0 18px;letter-spacing:-.015em}
.cover h1 em{display:block;font-weight:400;font-size:30px;color:#e9d9a6;margin-top:8px;letter-spacing:0}
.dek{font-family:var(--serif);font-size:18.5px;line-height:1.55;color:#dbe3ec;margin:0;max-width:600px}
.panel{background:rgba(255,255,255,.05);border:1px solid rgba(212,175,55,.35);border-radius:3px;padding:18px 18px 8px;backdrop-filter:blur(2px)}
.plabel{font-size:10px;letter-spacing:.22em;font-weight:800;color:var(--gold2);text-transform:uppercase}
.gauge{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin:10px 0 16px}
.gauge span{font-size:9.5px;text-align:center;padding:24px 0 6px;letter-spacing:.06em;text-transform:uppercase;color:#8ea0b6;border-top:5px solid color-mix(in srgb,var(--g) 30%,transparent);font-weight:600}
.gauge span.on{color:#fff;border-top:5px solid var(--g);background:linear-gradient(to bottom,color-mix(in srgb,var(--g) 40%,transparent),transparent);font-weight:800}
.prow{display:flex;justify-content:space-between;gap:12px;border-top:1px solid rgba(255,255,255,.1);padding:9px 0;font-size:12px}
.prow span{color:#8ea0b6}.prow b{text-align:right;font-weight:600}.prow small{color:#8ea0b6;font-weight:400;font-size:10.5px}
.sec{padding:46px 56px 18px;border-bottom:1px solid var(--rule)}
.opener{display:grid;grid-template-columns:auto 1fr;gap:20px;align-items:start;margin-bottom:26px;padding-bottom:16px;border-bottom:2px solid var(--c)}
.sno{font-family:var(--serif);font-size:52px;line-height:.9;color:var(--gold);font-weight:400}
.kick{font-size:10.5px;letter-spacing:.22em;text-transform:uppercase;font-weight:800;color:var(--c)}
.opener h2{font-family:var(--serif);font-size:32px;line-height:1.1;margin:4px 0 0;font-weight:700;color:var(--ink);display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.onote{margin:8px 0 0;font-size:13px;color:var(--mute);max-width:760px}
.twocol{display:grid;grid-template-columns:1fr 330px;gap:40px}
.kj{list-style:none;counter-reset:k;margin:0;padding:0}
.kj li{counter-increment:k;position:relative;padding:0 0 20px 48px;margin-bottom:20px;border-bottom:1px solid var(--rule)}
.kj li:before{content:counter(k);position:absolute;left:0;top:-4px;font-family:var(--serif);font-size:34px;color:var(--gold);line-height:1}
.kj a{text-decoration:none;display:block}.kj b{font-family:var(--serif);font-size:21px;line-height:1.25;font-weight:600;display:block;margin-top:6px}
.kj p{margin:8px 0 6px;font-size:15px;color:var(--ink2)}.kj em{font-style:normal;font-size:11.5px;color:var(--mute);letter-spacing:.04em}
.kpri,.pri{display:inline-block;font-size:9.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#fff;background:var(--p);padding:3px 8px;border-radius:2px}
.lead{font-family:var(--serif);font-size:19px}
.side .outlook{background:#0d1b2a;color:#fff;padding:20px 22px;border-radius:2px;border-top:4px solid var(--gold2)}
.side .outlook span,.side .mini span{font-size:10px;letter-spacing:.2em;text-transform:uppercase;font-weight:800;color:var(--gold2)}
.side .outlook p{font-family:var(--serif);font-size:17px;line-height:1.5;margin:10px 0 0}
.side .mini{margin-top:18px;border-left:3px solid var(--gold);padding:4px 0 4px 16px}.side .mini span{color:var(--gold)}.side .mini p{font-size:13.5px;margin:10px 0 0;color:var(--ink2)}
.mapsec{background:#0b1726;padding:34px 56px 30px}.mframe{border-radius:3px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.45)}
.mapnote{color:#9fb2c8;font-size:12.5px;margin:14px 0 0}.mapnote b{color:#fff}
.spots{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-bottom:10px}
.spot{display:flex;gap:14px;background:#fff;border:1px solid var(--rule);border-top:3px solid var(--s);padding:16px 18px;border-radius:2px;page-break-inside:avoid}
.spot .si{flex:0 0 34px;height:34px;border-radius:50%;border:2px solid var(--s);color:var(--s);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px}
.spot b{font-family:var(--serif);font-size:17px;font-weight:600;line-height:1.25}.spot p{margin:6px 0 0;font-size:13.5px;color:var(--ink2)}
.basis{font-size:11.5px;color:var(--mute);margin:6px 0 22px}
.dash,.roads{border:1px solid var(--rule);border-radius:2px;overflow:hidden;margin:8px 0 24px;background:#fff}
.grp{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:var(--mute);margin:30px 0 14px;font-weight:800;display:flex;align-items:center;gap:12px}
.grp:after{content:"";flex:1;height:1px;background:var(--rule)}
.sub{font-family:var(--serif);font-size:18px;color:var(--c);margin:20px 0 10px;font-weight:600}
.escs{display:grid;gap:10px;margin-bottom:20px}.esc{display:flex;gap:14px;background:#fff;border:1px solid var(--rule);padding:12px 16px;border-radius:2px}
.esc b{font-family:var(--serif);font-size:16px}.esc em{display:block;font-style:normal;font-size:12px;color:var(--mute)}.esc p{margin:6px 0 0;font-size:13.5px;color:var(--ink2)}
.lvl{flex:0 0 auto;height:fit-content;font-size:9.5px;font-weight:800;text-transform:uppercase;letter-spacing:.1em;padding:4px 9px;color:#fff;background:#b7860b;border-radius:2px}.lcritical{background:#b42318}.lelevated{background:#e2611b}
.lvlbig{font-family:var(--sans);font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;background:var(--l);color:#fff;padding:6px 14px;border-radius:30px}
.tt{width:100%;border-collapse:collapse;font-size:13.5px;margin:4px 0 10px;background:#fff}
.tt th{text-align:left;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:var(--mute);border-bottom:2px solid var(--ink);padding:9px 12px}
.tt td{border-bottom:1px solid var(--rule);padding:12px;vertical-align:top}.tt td b{font-family:var(--serif);font-size:16px}.tt small{display:block;color:var(--mute);font-size:11.5px;margin-top:3px}
.tt td.n{font-family:var(--serif);font-size:22px;font-weight:600}.tt td.n small{font-family:var(--sans);font-weight:400}.quiet{font-size:13.5px;color:var(--ink2);background:#eef3ee;border-left:3px solid #3f8f5f;padding:10px 14px;margin:6px 0 18px}.tup{color:#b42318!important;font-weight:700}.tdown{color:#2e7d4f!important;font-weight:700}
.chip{display:inline-block;background:var(--l);color:#fff;font-size:10px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;padding:4px 10px;border-radius:30px}
.areas{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:24px}.area{background:#fff;border:1px solid var(--rule);border-left:4px solid var(--l);padding:12px 14px;border-radius:2px}
.area b{font-family:var(--serif);font-size:16px;margin-left:8px}.area small{display:block;color:var(--mute);font-size:12px;margin-top:5px}
.ent{display:grid;grid-template-columns:96px 1fr;gap:26px;padding:24px 0;border-top:1px solid var(--rule);page-break-inside:avoid;scroll-margin-top:16px}
.ent:first-of-type{border-top:0}
.rail .no{font-family:var(--serif);font-size:40px;line-height:1;color:var(--c);font-weight:400;margin-bottom:10px}
.rail .pri{margin-bottom:7px}.rail .conf{font-size:11px;color:var(--mute);line-height:1.3}.rail .conf b{color:var(--ink);display:block;font-size:12px}
.rail .upd{margin-top:7px;font-size:9.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#8a6d00;border:1px solid #e3cf8c;display:inline-block;padding:2px 7px;border-radius:2px}
.emeta{font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--mute);font-weight:700;display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}.emeta i{font-style:normal;color:var(--rule)}
.rk{color:var(--r);border:1px solid color-mix(in srgb,var(--r) 45%,transparent);padding:1px 8px;border-radius:30px;font-size:9.5px}
.ent h3{font-family:var(--serif);font-size:24px;line-height:1.2;margin:8px 0 10px;font-weight:600;letter-spacing:-.005em}
.ent p{margin:0 0 12px;font-size:15.5px;color:var(--ink2)}
.why{font-family:var(--serif);font-style:italic;font-size:16px!important;border-left:3px solid var(--gold);padding:2px 0 2px 16px;color:var(--ink)!important}
.why span,.clash span{display:block;font-family:var(--sans);font-style:normal;font-size:10px;letter-spacing:.18em;text-transform:uppercase;font-weight:800;color:var(--gold);margin-bottom:3px}
.clash{background:#fdf3e7;border-left:3px solid #d4541a;padding:10px 14px;font-size:14px!important}.clash span{color:#b8460f}
.src{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px}.src b{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--mute);margin-right:4px}
.src a{text-decoration:none;border:1px solid var(--rule);background:#fff;padding:3px 10px;border-radius:30px;color:#1d3f73;font-weight:600}.src a:hover{border-color:#1d3f73}.src a span{color:var(--mute);font-weight:400;margin-left:6px}
.plate{border-radius:3px;overflow:hidden;box-shadow:0 14px 40px rgba(11,22,38,.28);margin:0 0 28px}
.ewgrid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px}.ewgrid .ew{margin:0}.ewh b i{font-style:normal;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;background:#7c2d12;color:#fff;font-family:var(--sans);font-size:12px;margin-right:10px;vertical-align:2px}
.ew{background:#fff;border:1px solid #eed9c9;border-left:4px solid #7c2d12;padding:18px 22px;margin-bottom:14px;page-break-inside:avoid}
.ewh{display:flex;justify-content:space-between;gap:14px;align-items:baseline}.ewh b{font-family:var(--serif);font-size:19px;font-weight:600}.ewh span{font-size:10px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:#7c2d12;white-space:nowrap}
.ew dl{display:grid;grid-template-columns:96px 1fr;gap:8px 16px;margin:14px 0 0;font-size:14.5px}.ew dt{font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#7c2d12;font-weight:800;padding-top:4px}.ew dd{margin:0;color:var(--ink2)}
.watch{margin:0;padding:0;list-style:none;counter-reset:w}.watch li{counter-increment:w;padding:12px 0 12px 46px;position:relative;border-bottom:1px solid var(--rule);font-size:15.5px}
.watch li:before{content:counter(w);position:absolute;left:0;top:8px;width:28px;height:28px;border-radius:50%;border:2px solid var(--ink);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px}
.cov{display:grid;grid-template-columns:repeat(4,1fr);gap:0;border:1px solid var(--rule);background:#fff;margin-bottom:16px}.cov div{padding:16px 18px;border-right:1px solid var(--rule)}.cov div:last-child{border-right:0}
.cov span{font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:var(--mute);font-weight:800}.cov b{display:block;font-family:var(--serif);font-size:17px;font-weight:600;margin:6px 0 2px}.cov small{font-size:12px;color:var(--mute)}
.covl{font-size:14px;color:var(--ink2);padding-left:20px}.covl li{margin-bottom:6px}
.refs{font-size:13px;padding-left:22px;columns:2;column-gap:40px}.refs li{margin-bottom:12px;break-inside:avoid}.refs a{font-weight:600;text-decoration:none}.refs a.ext{display:block;font-weight:400;color:#1d3f73;font-size:12px;margin-top:2px}
footer{background:#0b1726;color:#9fb2c8;padding:28px 56px 34px;font-size:12px;line-height:1.6}footer b{color:var(--gold2);letter-spacing:.2em;font-size:10.5px}
.spots>.spot:last-child:nth-child(odd),.areas>.area:last-child:nth-child(odd),.ewgrid>.ew:last-child:nth-child(odd){grid-column:1/-1}
@keyframes rise{from{opacity:0;transform:translateY(24px)}}@keyframes glow{50%{box-shadow:0 0 18px color-mix(in srgb,var(--g) 70%,transparent)}}
.gauge span.on{animation:glow 2.6s ease-in-out infinite}
@supports (animation-timeline: view()){.ent,.spot,.ew,.area,.esc,.kj li,.tt tr,.watch li,.plate,.dash,.roads,.mframe{animation:rise linear both;animation-timeline:view();animation-range:entry 0% cover 18%}}
@media print,(prefers-reduced-motion:reduce){.ent,.spot,.ew,.area,.esc,.kj li,.tt tr,.watch li,.plate,.dash,.roads,.mframe,.gauge span.on{animation:none!important}}
@media print{body{background:#fff}.page{box-shadow:none;max-width:none}.cover,.mapsec,footer,.pri,.kpri,.chip,.lvl,.lvlbig,.side .outlook,.gauge span{-webkit-print-color-adjust:exact;print-color-adjust:exact}.mapsec,.dash,.roads{page-break-inside:avoid}}
@media(max-width:820px){.cover,.sec,.mapsec,footer{padding-left:22px;padding-right:22px}.cvgrid,.twocol{grid-template-columns:1fr}.cover h1{font-size:40px}.spots,.areas,.ewgrid{grid-template-columns:1fr}.ent{grid-template-columns:1fr;gap:8px}.rail{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.rail .no{font-size:28px;margin:0}.cov{grid-template-columns:repeat(2,1fr)}.refs{columns:1}.ew dl{grid-template-columns:1fr}}
</style></head><body><div class="page">
${cover}
${s1}
${mapSec}
${fortnight}
${travel}
${pillars}${ew}${watch}${coverage}
<footer><b>METHOD</b><br>Covers news published on ${esc(longDay(c.day))} (00:00–24:00 Nairobi time), read from ${c.itemsScanned} reports in the outlets, wires and news searches the platform monitors, and the Lens's own conflict monitoring over the past 14 days. Summaries and assessments are machine-written from those reports; check the sources before acting on them. Priority reflects significance, not media attention; confidence describes the claims, not the outlets. Travel ratings measure recorded incidents and are not forecasts. Afrilens · The Lens.</footer>
</div></body></html>`;
}
const clipText = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** For tests: publish a link to a digest directly. */
export async function shareDigestForTest(env: Env, digestId: string, by: string): Promise<string> {
  await ensureDigestTables(env);
  const token = `t${Math.random().toString(36).slice(2, 12)}`;
  await env.DB.prepare("INSERT INTO digest_shares (token, digest_id, created_by, created_at) VALUES (?,?,?,?)").bind(token, digestId, by, new Date().toISOString()).run();
  return token;
}
