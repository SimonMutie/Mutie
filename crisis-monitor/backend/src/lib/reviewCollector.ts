import type { Env } from "../bindings";
import { all, batchRun, first, run, nowIso } from "../db";
import { newId } from "../ids";
import { ensureStagingTable, type StagedRow } from "../incidentStaging";
import { AFRICA_GEO_COUNTRIES, distanceKm, MIDDLE_EAST_CODES } from "./africaGeo";
import { CONFLICT_GAZETTEER } from "./conflictGazetteer";
import placesJson from "../data/africaPlaces.json";
import { readArticle, normalizeForMatch } from "./articleReader";
import { resolvePlace } from "./geocoder";
import { fetchTelegramPostItems } from "./osintFeed";
import { searchFeeds } from "./feedSearch";
import { categorySearches } from "./incidentKeywords";
import { titleIsRelevant } from "./titleGate";
import { parseBooleanQuery } from "../booleanQuery";
import { parseFeed } from "./strategicAnalysis";
import { categoryLabel, categorySector, codeSecurityText, sameIncident, severityOf, type CodedIncident } from "./securityCoder";
import { assessReliability, gradeSource, type IncidentSource } from "./incidentReliability";
import { codeWithAfrilensTaxonomy, taxonomyReference, CODE_FIELDS, COUNT_FIELDS, FILL_FIELDS, FILL_VERSION, TAX_FIELDS, type FillField, type IncidentForTaxonomy } from "./afrilensTaxonomy";
import { codeIncidentRow, operationByCode, sectorName, tacticByCode, ACTOR_BY_CODE } from "./incidentCodebook";
import { triageCandidates } from "./candidateTriage";
import { collectionDay } from "./collectionDay";

/**
 * The daily review's own collector, country by country.
 *
 * The analyst queues countries in the order they want them (Sudan, then Ethiopia, ...) with a look-back window,
 * and a short list of countries is queued by itself every morning. For each country in turn:
 *
 *   1. SEARCH: Bing News and GDELT for the country with six groups of security words (fighting, strikes, police
 *      and protest, kidnapping and militias, humanitarian and infrastructure, intercommunal and terrorism); the
 *      platform's own wire and African-outlet feeds; and the Telegram channels it follows, for posts naming the
 *      country or one of its places. Duplicates and anything already in the review are dropped.
 *   2. READ each candidate in full and CODE it (lib/securityCoder.ts): every incident in it, all spreadsheet columns.
 *   3. LOCATE each incident (gazetteer, geocoder, border-checked estimate).
 *   4. MERGE: an incident already in the review (same country, same or next day, same kind, same place) gains the
 *      new report as a further source rather than a second row; its figures keep the highest stated.
 *   5. CORROBORATE: an incident known only from Telegram is searched for in the news; an article that the AI
 *      confirms reports the same incident is attached as an independent source.
 *   6. GRADE each row's reliability on the Admiralty scale (lib/incidentReliability.ts).
 *   7. CODE IN THE AFRILENS TAXONOMY (lib/afrilensTaxonomy.ts): Sector, Actor, Operation, Tactic, Severity, Target,
 *      Interest Group, Actual Main Victim and Intended Primary Target, in the values Afrilens itself uses.
 *
 * Everything lands in incident_staging as "pending": nothing reaches the incident database until a person approves
 * it and presses Push. Work runs on its own five-minute schedule and, while the analyst has the review open, on the
 * page's own requests, so a country is done in minutes rather than hours. AI reading has its own daily allowance.
 */

export const DEFAULT_DAILY_READS = 1000;
/** Pauses between requests to services that limit their rate (tests set them to zero). */
export const timing = { gdeltGapMs: 5500 };
export const MAX_CANDIDATES_PER_JOB = 300;
const CONCURRENCY = 3;
const MAX_ATTEMPTS = 2;
const STALE_CLAIM_MS = 10 * 60_000;
const DAILY_HOURS = 24;
/** Incidents dated further back than the window by more than this are background, not news. */
const OLD_EVENT_GRACE_DAYS = 2;

const ME_NAMES: Record<string, string> = { SY: "Syria", IQ: "Iraq", IR: "Iran", IL: "Israel", PS: "Palestine", LB: "Lebanon", JO: "Jordan", YE: "Yemen", SA: "Saudi Arabia", OM: "Oman", AE: "United Arab Emirates", KW: "Kuwait", QA: "Qatar", BH: "Bahrain", TR: "Turkey" };
export const reviewCountryName = (code: string) => AFRICA_GEO_COUNTRIES[code]?.name ?? ME_NAMES[code] ?? code;
export const isReviewCountry = (code: string) => !!AFRICA_GEO_COUNTRIES[code] || MIDDLE_EAST_CODES.has(code);

const DEMONYMS: Record<string, string[]> = {
  SD: ["Sudanese", "السودان", "الخرطوم", "دارفور", "كردفان", "الفاشر"], SS: ["South Sudanese", "جنوب السودان"], ET: ["Ethiopian", "ኢትዮጵያ", "አማራ", "ትግራይ", "ኦሮሚያ"],
  SO: ["Somali", "Soomaaliya", "Muqdisho"], KE: ["Kenyan"], UG: ["Ugandan"], NG: ["Nigerian"], ML: ["Malian"], BF: ["Burkinabe", "Burkinabè"], NE: ["Nigerien"], TD: ["Chadian", "تشاد"],
  CD: ["Congolese"], CF: ["Centrafricain"], LY: ["Libyan", "ليبيا"], MZ: ["Mozambican"], CM: ["Cameroonian"], ER: ["Eritrean"], EG: ["Egyptian", "مصر"], TN: ["Tunisian"], DZ: ["Algerian"],
  MA: ["Moroccan"], BI: ["Burundian"], RW: ["Rwandan"], TZ: ["Tanzanian"], YE: ["Yemeni", "اليمن", "الحوثي"], SY: ["Syrian", "سوريا"], IQ: ["Iraqi", "العراق"], LB: ["Lebanese", "لبنان"],
  PS: ["Palestinian", "Gaza", "West Bank", "غزة"], IL: ["Israeli"], IR: ["Iranian"], SA: ["Saudi"], JO: ["Jordanian"], TR: ["Turkish"], GH: ["Ghanaian"], BJ: ["Beninese"], TG: ["Togolese"], SN: ["Senegalese"],
};

const GEONAMES = placesJson as unknown as [string, string, number, number, number][];

/** Names that mark a text as being about the country: its names, demonym, and its main conflict places and towns. */
export function countryTerms(code: string): string[] {
  const info = AFRICA_GEO_COUNTRIES[code];
  const names = [reviewCountryName(code), ...(info?.aliases ?? []).filter((a) => a.length > 3), ...(DEMONYMS[code] ?? [])];
  const places = CONFLICT_GAZETTEER.filter((p) => p.country === code).flatMap((p) => [p.name, ...(p.aliases ?? [])]);
  const towns = GEONAMES.filter((g) => g[1] === code).sort((a, b) => b[4] - a[4]).slice(0, 40).map((g) => g[0]);
  return [...new Set([...names, ...places, ...towns].map((t) => t.trim()).filter((t) => t.length >= 4))];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function termMatcher(terms: string[]): (text: string) => boolean {
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${terms.map(escapeRe).join("|")})(?![\\p{L}\\p{N}])`, "iu");
  return (t) => re.test(t);
}

/** Broad security vocabulary in the languages the feeds carry. A candidate must touch it. */
export const SECURITY_RE =
  /\b(kill|killed|killing|dead|death|deaths|attack|attacked|clash|clashes|fight|fighting|gunm[ae]n|gunfire|shoot|shooting|shot|drone|air ?strike|shell|shelling|bomb|bombing|explosi|ied|militia|rebel|insurg|terror|jihad|al-?shabaab|abduct|kidnap|hostage|arrest|detain|police|protest|demonstrat|riot|tear ?gas|loot|arson|torch|massacre|raid|ambush|bandit|cattle|rustl|clan|tribal|ethnic|intercommunal|communal|curfew|siege|checkpoint|aid worker|humanitarian|ngo|hospital|school|robber|robbed|theft|thie[fv]|stole|burglar|break-?in|carjack|hijack|lynch|mob justice|mob |gang|smuggl|traffick|seiz|contraband|narcotic|bhang|cannabis|heroin|firearm|gun|suspect|ransom|missing|murder|stab|machete|panga|rape|defile|assault|accident|crash|collision|overturn|fire broke|blaze|razed|inferno|drown|flood|landslide|mudslide|collapse|outbreak|cholera|anthrax|land dispute|feud|revenge|sexual violence|landmine|crackdown|security forces|soldier|troops|army|rsf|fano|offensive|assault|casualt|wounded|injur|displac|evict|tu[ée]s?|attaque|affrontement|enlev|manifestation|frappe|قتل|هجوم|اشتباك|مسيرة|قصف|اعتقال|اختطاف|احتجاج|انفجار|ተገደሉ|ጥቃት|ግጭት|dilay|weerar|qarax)/iu;

/** Security words in the languages a country's own press writes in, for one more search each. */
const LOCAL_GROUPS: Record<string, string[]> = {
  fr: ["tués OR attaque OR affrontements OR enlevés OR manifestation OR explosion"],
  ar: ["قتلى OR هجوم OR اشتباكات OR قصف OR اختطاف OR مسيرة"],
  so: ["dilay OR weerar OR qarax OR dagaal OR afduub"],
  am: ["ተገደሉ OR ጥቃት OR ግጭት"],
  pt: ["mortos OR ataque OR insurgentes OR raptados"],
  sw: ["wameuawa OR shambulio OR mapigano OR wamekamatwa OR maandamano"],
};
const COUNTRY_LANGS: Record<string, string[]> = {
  SD: ["ar"], SS: ["ar"], LY: ["ar"], EG: ["ar"], TN: ["ar", "fr"], DZ: ["ar", "fr"], MA: ["ar", "fr"], MR: ["ar", "fr"], YE: ["ar"], SY: ["ar"], IQ: ["ar"], LB: ["ar"], PS: ["ar"], JO: ["ar"],
  SO: ["so"], DJ: ["fr", "so"], ET: ["am"], KE: ["sw"], TZ: ["sw"], UG: ["sw"],
  ML: ["fr"], BF: ["fr"], NE: ["fr"], TD: ["fr", "ar"], CF: ["fr"], CD: ["fr", "sw"], CG: ["fr"], CM: ["fr"], CI: ["fr"], SN: ["fr"], GN: ["fr"], BJ: ["fr"], TG: ["fr"], BI: ["fr"], RW: ["fr"], GA: ["fr"], MG: ["fr"],
  MZ: ["pt"], AO: ["pt"], GW: ["pt"],
};
/** The country's main towns and hotspots, for searches of their own (the press often names a town, not the country). */
export function searchPlaces(code: string, n = 8): string[] {
  const conflict = CONFLICT_GAZETTEER.filter((p) => p.country === code).map((p) => p.name);
  const towns = GEONAMES.filter((g) => g[1] === code).sort((a, b) => b[4] - a[4]).map((g) => g[0]);
  return [...new Set([...towns.slice(0, 4), ...conflict, ...towns.slice(4)])].filter((t) => /^[\x20-\x7e]+$/.test(t) && t.length >= 4).slice(0, n);
}

const SEARCH_GROUPS = [
  "killed OR attack OR clashes OR fighting OR gunmen",
  "drone OR airstrike OR shelling OR bombing OR explosion",
  "police OR arrested OR shooting OR protest OR riot",
  "kidnapped OR abducted OR hostage OR bandits OR militia",
  '"aid workers" OR humanitarian OR hospital OR school OR looting',
  'intercommunal OR tribal OR "cattle raid" OR terrorist OR curfew',
  "robbery OR robbed OR robbers OR theft OR burglary OR carjacking OR thugs",
  'murdered OR stabbed OR lynched OR "mob justice" OR gang OR "shot dead"',
  "suspects OR seized OR smuggling OR trafficking OR narcotics OR firearms OR crackdown",
  'demonstrators OR teargas OR picketing OR strike OR "land dispute" OR revenge',
  'accident OR crash OR fire OR floods OR landslide OR drowned OR outbreak',
];

// ── Schema ───────────────────────────────────────────────────────────────

let ready = new WeakSet<object>();
export function resetReviewTables(): void {
  ready = new WeakSet();
}
export async function ensureReviewTables(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await ensureStagingTable(env);
  for (const sql of [
    `CREATE TABLE IF NOT EXISTS review_jobs (
      id TEXT PRIMARY KEY, country_code TEXT NOT NULL, country_name TEXT NOT NULL, hours INTEGER NOT NULL, status TEXT NOT NULL,
      origin TEXT NOT NULL DEFAULT 'manual', batch_date TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT,
      candidates INTEGER NOT NULL DEFAULT 0, processed INTEGER NOT NULL DEFAULT 0, incidents INTEGER NOT NULL DEFAULT 0, merged INTEGER NOT NULL DEFAULT 0,
      corroborated INTEGER NOT NULL DEFAULT 0, skipped INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, note TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_review_jobs_status ON review_jobs (status, created_at)`,
    `CREATE TABLE IF NOT EXISTS review_candidates (
      id TEXT PRIMARY KEY, job_id TEXT NOT NULL, url TEXT NOT NULL, title TEXT NOT NULL, snippet TEXT, published TEXT, origin TEXT NOT NULL, domain TEXT NOT NULL,
      channel TEXT, status TEXT NOT NULL DEFAULT 'new', attempts INTEGER NOT NULL DEFAULT 0, reason TEXT, incidents INTEGER NOT NULL DEFAULT 0, claimed_at TEXT, created_at TEXT NOT NULL,
      UNIQUE (job_id, url)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_review_candidates_job ON review_candidates (job_id, status)`,
    `CREATE INDEX IF NOT EXISTS idx_review_candidates_url ON review_candidates (url)`,
    `CREATE TABLE IF NOT EXISTS lens_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  ])
    await env.DB.prepare(sql).run();
  // Headline screening (Dec 2026): read order and same-incident groups. Added to older databases here.
  for (const sql of ["ALTER TABLE review_candidates ADD COLUMN priority INTEGER NOT NULL DEFAULT 0", "ALTER TABLE review_candidates ADD COLUMN grp INTEGER NOT NULL DEFAULT 0"])
    await env.DB.prepare(sql).run().catch(() => undefined);
  ready.add(env.DB);
}

export interface ReviewJob {
  id: string;
  country_code: string;
  country_name: string;
  hours: number;
  status: "queued" | "searching" | "reading" | "done" | "cancelled";
  origin: "manual" | "daily";
  batch_date: string;
  created_by: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  candidates: number;
  processed: number;
  incidents: number;
  merged: number;
  corroborated: number;
  skipped: number;
  failed: number;
  note: string | null;
}

interface Candidate {
  id: string;
  job_id: string;
  url: string;
  title: string;
  snippet: string | null;
  published: string | null;
  origin: "telegram" | "wire" | "africa-wire" | "bing" | "gdelt";
  domain: string;
  channel: string | null;
  attempts: number;
}

// ── Settings and allowance ───────────────────────────────────────────────

const day = () => new Date().toISOString().slice(0, 10);
async function getState(env: Env, key: string): Promise<string | null> {
  return (await first<{ value: string }>(env.DB, "SELECT value FROM lens_state WHERE key = ?", [key]))?.value ?? null;
}
async function setState(env: Env, key: string, value: string): Promise<void> {
  await run(env.DB, "INSERT INTO lens_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, value]);
}

export interface ReviewSettings {
  dailyCountries: string[];
  dailyReads: number;
  /** Code every new incident in the Afrilens taxonomy (on unless switched off). */
  useTaxonomy: boolean;
  /** A saved written taxonomy to follow as well as the one learned from Afrilens's incidents. */
  taxonomy: string | null;
}
export async function getReviewSettings(env: Env): Promise<ReviewSettings> {
  await ensureReviewTables(env);
  const raw = await getState(env, "review_settings");
  let s: Partial<ReviewSettings> = {};
  try {
    s = raw ? (JSON.parse(raw) as Partial<ReviewSettings>) : {};
  } catch {
    s = {};
  }
  return {
    dailyCountries: (s.dailyCountries ?? []).filter(isReviewCountry),
    dailyReads: Math.max(0, Math.min(2000, Number(s.dailyReads ?? DEFAULT_DAILY_READS))),
    useTaxonomy: s.useTaxonomy !== false,
    taxonomy: typeof s.taxonomy === "string" && s.taxonomy.trim() ? s.taxonomy.trim() : null,
  };
}
export async function saveReviewSettings(env: Env, s: ReviewSettings): Promise<ReviewSettings> {
  await ensureReviewTables(env);
  const clean: ReviewSettings = {
    dailyCountries: [...new Set(s.dailyCountries.map((c) => c.toUpperCase()).filter(isReviewCountry))].slice(0, 30),
    dailyReads: Math.max(0, Math.min(2000, Math.round(s.dailyReads))),
    useTaxonomy: s.useTaxonomy !== false,
    taxonomy: s.taxonomy?.trim() || null,
  };
  await setState(env, "review_settings", JSON.stringify(clean));
  return clean;
}

export async function readsToday(env: Env): Promise<number> {
  return Number((await getState(env, `review_reads:${day()}`)) ?? 0);
}
/** Counts one AI reading against the review's own daily allowance; false when it is used up. */
export async function takeRead(env: Env, limit: number): Promise<boolean> {
  const key = `review_reads:${day()}`;
  await run(env.DB, "INSERT INTO lens_state (key, value) VALUES (?, '0') ON CONFLICT(key) DO NOTHING", [key]);
  const r = await env.DB.prepare("UPDATE lens_state SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = ? AND CAST(value AS INTEGER) < ? RETURNING value").bind(key, limit).all();
  return (r.results?.length ?? 0) > 0;
}

// ── Jobs ─────────────────────────────────────────────────────────────────

/** Queues countries in the order given. A country already waiting or in progress is not queued twice. */
export async function queueCountries(env: Env, codes: string[], hours: number, userId: string | null, origin: "manual" | "daily" = "manual", batchDate?: string): Promise<ReviewJob[]> {
  await ensureReviewTables(env);
  const out: ReviewJob[] = [];
  const h = Math.max(6, Math.min(24 * 7, Math.round(hours)));
  let t = Date.now();
  for (const raw of codes) {
    const code = raw.toUpperCase();
    if (!isReviewCountry(code)) continue;
    const open = await first(env.DB, "SELECT id FROM review_jobs WHERE country_code = ? AND status IN ('queued','searching','reading')", [code]);
    if (open) continue;
    const id = newId();
    // Each a millisecond apart, so the queue keeps the order the countries were chosen in.
    const created = new Date(t++).toISOString();
    await run(env.DB, "INSERT INTO review_jobs (id, country_code, country_name, hours, status, origin, batch_date, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)", [id, code, reviewCountryName(code), h, "queued", origin, batchDate ?? collectionDay(Date.parse(created)), userId, created]);
    out.push((await first<ReviewJob>(env.DB, "SELECT * FROM review_jobs WHERE id = ?", [id]))!);
  }
  return out;
}

export async function listJobs(env: Env, limit = 40): Promise<ReviewJob[]> {
  await ensureReviewTables(env);
  return all<ReviewJob>(env.DB, "SELECT * FROM review_jobs ORDER BY CASE WHEN status IN ('queued','searching','reading') THEN 0 ELSE 1 END, created_at DESC LIMIT ?", [limit]);
}

export async function cancelJob(env: Env, id: string): Promise<boolean> {
  await ensureReviewTables(env);
  const j = await first<ReviewJob>(env.DB, "SELECT * FROM review_jobs WHERE id = ?", [id]);
  if (!j || j.status === "done" || j.status === "cancelled") return false;
  await run(env.DB, "UPDATE review_jobs SET status = 'cancelled', finished_at = ? WHERE id = ?", [nowIso(), id]);
  await run(env.DB, "UPDATE review_candidates SET status = 'skipped', reason = 'cancelled' WHERE job_id = ? AND status IN ('new','working')", [id]);
  return true;
}

/** Moves a job one step from the queue to the candidates it should read. */
async function nextJob(env: Env): Promise<ReviewJob | null> {
  return first<ReviewJob>(env.DB, "SELECT * FROM review_jobs WHERE status IN ('reading','searching','queued') ORDER BY CASE status WHEN 'reading' THEN 0 WHEN 'searching' THEN 1 ELSE 2 END, created_at LIMIT 1");
}

// ── Search ───────────────────────────────────────────────────────────────

type Found = Omit<Candidate, "id" | "job_id" | "attempts">;
const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
const titleKey = (t: string) => normalizeForMatch(t).slice(0, 90);

async function getText(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; TheLensCrisisMonitor/1.0)", Accept: "application/rss+xml, application/json, text/xml, */*" } });
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}

/** Bing News RSS: real article links (inside its redirect), searchable with OR. */
export async function bingNews(query: string): Promise<{ title: string; url: string; published: string | null; summary: string }[]> {
  const xml = await getText(`https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=en`);
  if (!xml) return [];
  return parseFeed(xml).map((e) => {
    let url = e.url;
    try {
      const u = new URL(e.url);
      if (u.hostname.endsWith("bing.com")) url = u.searchParams.get("url") ?? e.url;
    } catch {
      /* keep the link as it is */
    }
    const t = Date.parse(e.published);
    return { title: e.title, url, published: Number.isFinite(t) ? new Date(t).toISOString() : null, summary: e.summary };
  });
}

async function gdeltSearch(query: string, hours: number): Promise<{ title: string; url: string; published: string | null; domain: string }[]> {
  const body = await getText(`https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(query)}&mode=artlist&format=json&maxrecords=150&sort=datedesc&timespan=${Math.min(hours, 168)}h`);
  if (!body) return [];
  try {
    const j = JSON.parse(body) as { articles?: { url: string; title: string; seendate?: string; domain?: string }[] };
    return (j.articles ?? []).map((a) => {
      const m = a.seendate?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
      return { title: a.title, url: a.url, published: m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null, domain: a.domain ?? hostOf(a.url) };
    });
  } catch {
    return []; // GDELT answers in plain text when it limits requests
  }
}

/** Every candidate for one country and window, deduplicated, newest first, at most MAX_CANDIDATES_PER_JOB. */
export async function findCandidates(env: Env, code: string, hours: number): Promise<{ found: Found[]; note: string }> {
  const name = reviewCountryName(code);
  const terms = countryTerms(code);
  const aboutCountry = termMatcher(terms);
  const cutoff = Date.now() - hours * 3_600_000;
  const recent = (p: string | null) => !p || Date.parse(p) >= cutoff;
  const out: Found[] = [];
  const counts: Record<string, number> = {};
  const add = (f: Found) => {
    if (!/^https?:\/\//i.test(f.url) || !recent(f.published)) return;
    out.push(f);
    counts[f.origin] = (counts[f.origin] ?? 0) + 1;
  };

  // Telegram: posts that name the country or one of its places and touch security.
  try {
    for (const p of await fetchTelegramPostItems(env.DB)) {
      const text = `${p.title} ${p.text}`;
      if (!aboutCountry(text) || !SECURITY_RE.test(text)) continue;
      add({ url: p.link, title: p.title, snippet: p.text, published: p.published, origin: "telegram", domain: `t.me/${p.link.split("/")[3] ?? ""}`, channel: p.channel });
    }
  } catch (err) {
    console.error("[review] telegram search failed", err);
  }

  // Articles the platform's escalation pipeline has already gathered in the window, including the crime, protest and
  // police stories it set aside because no armed group was involved: those are exactly what the review wants.
  try {
    const since = new Date(cutoff).toISOString();
    const linked = await all<{ url: string; title: string | null; domain: string; published_at: string | null; processed_at: string }>(
      env.DB,
      `SELECT DISTINCT a.url, a.title, a.domain, a.published_at, a.processed_at FROM escalation_reports r JOIN escalation_articles a ON a.id = r.article_id
        WHERE r.country_code = ? AND a.processed_at >= ? LIMIT 1000`,
      [code, since]
    );
    const pool = await all<{ url: string; title: string | null; domain: string; published_at: string | null; processed_at: string }>(
      env.DB,
      "SELECT url, title, domain, published_at, processed_at FROM escalation_articles WHERE processed_at >= ? AND title IS NOT NULL ORDER BY processed_at DESC LIMIT 8000",
      [since]
    );
    for (const a of [...linked, ...pool.filter((x) => x.title && aboutCountry(x.title))])
      add({ url: a.url, title: a.title ?? a.url, snippet: null, published: a.published_at ?? a.processed_at, origin: "wire", domain: a.domain || hostOf(a.url), channel: null });
  } catch (err) {
    console.error("[review] escalation article pool unavailable", err);
  }

  // The platform's own wire and African-outlet feeds.
  try {
    const nameTerms = [name, ...(DEMONYMS[code] ?? []).filter((d) => /^[\x20-\x7e]+$/.test(d)), ...searchPlaces(code, 20)].map((t) => `"${t}"`).join(" OR ");
    const text = `(${nameTerms}) AND (killed OR attack OR clashes OR fighting OR gunmen OR drone OR airstrike OR shelling OR police OR arrested OR protest OR riot OR kidnapped OR abducted OR militia OR bandits OR humanitarian OR looting OR explosion OR robbery OR robbed OR murder OR murdered OR stabbed OR lynched OR theft OR burglary OR carjacking OR suspects OR seized OR smuggling OR accident OR crash OR floods OR fire)`;
    const res = await searchFeeds(env, [{ id: "q", text, parsed: parseBooleanQuery(text) }], hours, 120);
    for (const a of res.get("q") ?? []) add({ url: a.link, title: a.title, snippet: a.text, published: a.published, origin: a.origin, domain: a.domain || hostOf(a.link), channel: null });
  } catch (err) {
    console.error("[review] feed search failed", err);
  }

  // News search: Bing News for each group of security words, and GDELT across all of them.
  const queries = [
    // Each kind of incident's search groups (incidentKeywords.ts), then the groups kept from before the library
    // (accidents, fires and floods, which no category covers).
    ...categorySearches(name).map((q) => q.query),
    ...SEARCH_GROUPS.slice(-1).map((g) => `"${name}" (${g})`),
    ...searchPlaces(code).map((p) => `"${p}" (killed OR attack OR police OR arrested OR clashes OR protest OR kidnapped OR robbery OR murdered OR "shot dead" OR accident)`),
    ...(COUNTRY_LANGS[code] ?? []).flatMap((l) => LOCAL_GROUPS[l] ?? []).map((g) => `(${[name, ...(DEMONYMS[code] ?? []).slice(1)].slice(0, 3).map((t) => `"${t}"`).join(" OR ")}) (${g})`),
  ];
  const bing = await Promise.all(queries.map((q) => bingNews(q)));
  for (const list of bing) for (const a of list) if (SECURITY_RE.test(`${a.title} ${a.summary}`) || titleIsRelevant(a.title)) add({ url: a.url, title: a.title, snippet: a.summary, published: a.published, origin: "bing", domain: hostOf(a.url), channel: null });
  // GDELT: the country by name in any outlet, then anything from the country's own outlets (any language).
  const gdeltTerms = "(killed OR attack OR clashes OR drone OR airstrike OR arrested OR protest OR kidnapped OR militia OR bandits OR humanitarian OR robbery OR murder OR shot OR suspects OR accident)";
  const gd1 = await gdeltSearch(`"${name}" ${gdeltTerms}`, hours);
  if (timing.gdeltGapMs) await new Promise((r) => setTimeout(r, timing.gdeltGapMs)); // GDELT allows one request every five seconds
  const gd2 = await gdeltSearch(`sourcecountry:${name.toLowerCase().replace(/[^a-z]/g, "")} ${gdeltTerms}`, hours);
  for (const a of gd1) if (SECURITY_RE.test(a.title)) add({ url: a.url, title: a.title, snippet: null, published: a.published, origin: "gdelt", domain: a.domain, channel: null });
  for (const a of gd2) if (SECURITY_RE.test(a.title) || !/^[\x20-\x7e]+$/.test(a.title)) add({ url: a.url, title: a.title, snippet: null, published: a.published, origin: "gdelt", domain: a.domain, channel: null });

  // One per link and per headline; newest first; Telegram and the platform's feeds win ties with search results.
  const rank: Record<Found["origin"], number> = { telegram: 0, wire: 1, "africa-wire": 1, bing: 2, gdelt: 3 };
  out.sort((a, b) => rank[a.origin] - rank[b.origin] || Date.parse(b.published ?? "") - Date.parse(a.published ?? ""));
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const unique: Found[] = [];
  for (const f of out) {
    const k = titleKey(f.title);
    if (seenUrl.has(f.url) || (k.length > 20 && seenTitle.has(k))) continue;
    seenUrl.add(f.url);
    seenTitle.add(k);
    unique.push(f);
  }
  unique.sort((a, b) => Date.parse(b.published ?? "") - Date.parse(a.published ?? ""));
  const note = Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ") || "no results";
  return { found: unique.slice(0, MAX_CANDIDATES_PER_JOB), note };
}

async function searchJob(env: Env, job: ReviewJob): Promise<void> {
  await run(env.DB, "UPDATE review_jobs SET status = 'searching', started_at = COALESCE(started_at, ?) WHERE id = ?", [nowIso(), job.id]);
  const { found: all0, note } = await findCandidates(env, job.country_code, job.hours);
  // Links already read for an earlier collection in the last fortnight are not read again.
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const found: typeof all0 = [];
  for (const f of all0) if (!(await first(env.DB, "SELECT 1 AS x FROM review_candidates WHERE url = ? AND status = 'done' AND created_at >= ? LIMIT 1", [f.url, since]))) found.push(f);
  // The AI screens the headlines first: what is not an incident in this country is set aside unread, and reports of
  // one incident are grouped so the best is read first (lib/candidateTriage.ts). If the AI cannot answer, all are read.
  const { dailyReads } = await getReviewSettings(env);
  const screened = found.length && (await takeRead(env, dailyReads)) ? await triageCandidates(env, job.country_name, found).catch(() => null) : null;
  let added = 0;
  let setAside = 0;
  let groups = 0;
  const now = nowIso();
  for (const [i, f] of found.entries()) {
    const v = screened?.[i] ?? { keep: true, group: 0, priority: 0 as const };
    if (v.group && v.priority === 0) groups++;
    await run(
      env.DB,
      "INSERT OR IGNORE INTO review_candidates (id, job_id, url, title, snippet, published, origin, domain, channel, status, reason, priority, grp, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [newId(), job.id, f.url, f.title.slice(0, 500), f.snippet?.slice(0, 6000) ?? null, f.published, f.origin, f.domain, f.channel, v.keep ? "new" : "skipped", v.keep ? null : "headline: no incident in this country", v.priority, v.group, now]
    );
    if (v.keep) added++;
    else setAside++;
  }
  const screenNote = screened ? `; screened: ${added} to read${setAside ? `, ${setAside} set aside` : ""}${groups ? `, ${groups} incidents with several reports` : ""}` : "";
  await run(env.DB, "UPDATE review_jobs SET status = ?, candidates = ?, skipped = skipped + ?, note = ?, finished_at = CASE WHEN ? = 0 THEN ? ELSE finished_at END WHERE id = ?", [added ? "reading" : "done", added, setAside, `Found: ${note}${screenNote}`, added, nowIso(), job.id]);
}

// ── Rows ─────────────────────────────────────────────────────────────────

const STATE_FORCES = new Set(["police", "paramilitary_police", "administration_police", "military", "wildlife_rangers", "reservists_auxiliaries"]);
const ARMED_GROUPS = new Set(["non_state_armed_group", "militia"]);
const sumOrNull = (xs: (number | null)[]) => (xs.some((x) => x != null) ? xs.reduce<number>((a, b) => a + (b ?? 0), 0) : null);
const label = (s: string) => s.replace(/_/g, " ");

export type ReviewRow = StagedRow & {
  _sources?: IncidentSource[];
  _categories?: string[];
  _confidence?: "high" | "medium" | "low";
  _corroboration?: "pending" | "checked" | "found";
  _job?: string;
  /** Every collection that found this incident (the first and any that added a source to it). */
  _jobs?: string[];
};

export function toReviewRow(c: CodedIncident, loc: { lat: number; lon: number; precision: string }, sources: IncidentSource[], job: Pick<ReviewJob, "id">): ReviewRow {
  const precise = loc.precision !== "country";
  const row: ReviewRow = {
    date: c.date,
    time: c.time,
    country: reviewCountryName(c.country_iso2),
    province: c.admin1,
    county: c.admin2,
    district: c.admin3,
    city: c.city,
    suburb: c.neighbourhood,
    precise_location: c.precise_location,
    latitude: precise ? Math.round(loc.lat * 1e5) / 1e5 : null,
    longitude: precise ? Math.round(loc.lon * 1e5) / 1e5 : null,
    sector: categorySector(c.category),
    actor: c.perpetrator,
    operation: c.operation,
    tactic: c.tactic,
    severity: severityOf(c),
    details: c.narrative,
    target: c.target,
    interest_group: c.interest_group,
    actual_main_victim: c.main_victim,
    intended_primary_target: c.intended_target,
    civilian_death_child: c.civ_killed_children,
    civilian_death_female: c.civ_killed_women,
    civilian_death_male: c.civ_killed_men,
    civilian_death_unknown: c.civ_killed_unknown,
    civilian_injury_female: c.civ_injured_women,
    civilian_injury_male: c.civ_injured_men,
    civilian_injury_unknown: c.civ_injured_unknown,
    kidnappings_ngo: c.kidnapped_aid_workers,
    category: categoryLabel(c.category),
    sub_category: c.sub_category,
    other_categories: c.other_categories.map(categoryLabel).join("; ") || null,
    perpetrator_type: c.perpetrator_type,
    weapon: c.weapon,
    civilian_injury_child: c.civ_injured_children,
    civilian_death_foreign: c.foreign_killed,
    civilian_injury_foreign: c.foreign_injured,
    foreign_nationality: c.foreign_nationality,
    total_killed: c.total_killed,
    total_injured: c.total_injured,
    security_killed: sumOrNull(c.combatants.filter((g) => STATE_FORCES.has(g.force_type)).map((g) => g.killed)),
    security_injured: sumOrNull(c.combatants.filter((g) => STATE_FORCES.has(g.force_type)).map((g) => g.injured)),
    armed_group_killed: sumOrNull(c.combatants.filter((g) => ARMED_GROUPS.has(g.force_type)).map((g) => g.killed)),
    armed_group_injured: sumOrNull(c.combatants.filter((g) => ARMED_GROUPS.has(g.force_type)).map((g) => g.injured)),
    combatant_detail: c.combatants.map((g) => `${g.force_name} (${label(g.force_type)}): ${g.killed ?? 0} killed, ${g.injured ?? 0} injured`).join("; ") || null,
    arrests: c.arrests,
    kidnappings_civilian: c.kidnapped_civilians,
    kidnappings_official: c.kidnapped_officials,
    kidnappings_security: c.kidnapped_security,
    kidnappings_political: c.kidnapped_political,
    kidnap_nationality: c.kidnap_nationality,
    kidnap_status: c.kidnap_status,
    kidnap_duration_days: c.kidnap_duration_days,
    other_death_diplomatic: c.killed_diplomats,
    other_death_politician: c.killed_politicians,
    other_death_un: c.killed_un,
    displaced: c.displaced,
    infrastructure_affected: c.infrastructure.map(label).join("; ") || null,
    infrastructure_detail: c.infrastructure_detail,
    aid_workers_killed: c.aid_workers_killed,
    aid_workers_injured: c.aid_workers_injured,
    aid_workers_detained: c.aid_workers_detained,
    aid_organisations: c.aid_organisations,
    aid_staff_type: c.aid_staff_type,
    access_constraints: c.access_constraints.map(label).join("; ") || null,
    humanitarian_impact: c.humanitarian_impact,
    source_claims: c.source_claims,
    _sources: sources,
    _categories: [c.category, ...c.other_categories],
    _confidence: c.confidence,
    _corroboration: sources.every((s) => s.kind !== "news") ? "pending" : undefined,
    _job: job.id,
    _jobs: [job.id],
  };
  return finalizeRow(row);
}

/** Recomputes the reliability and source columns from the row's sources. */
export function finalizeRow(row: ReviewRow): ReviewRow {
  const sources = row._sources ?? [];
  const a = assessReliability(sources, row._confidence ?? null, row.source_claims ?? null);
  const kinds = new Set(sources.map((s) => (s.kind === "news" ? "News" : "Telegram")));
  return {
    ...row,
    reliability: a.text,
    reliability_code: a.code,
    source_count: a.independent,
    source_type: [...kinds].sort().join(" + ") || null,
    corroborating_sources: sources.slice(1).map((s) => `${s.name}: ${s.title ?? ""} (${s.url})`).join(" | ") || null,
  };
}

const SEVERITY_ORDER = ["Low", "Medium", "High", "Critical"];

/** Folds a further report of the same incident into an existing row: more sources, the highest stated figures,
 *  blanks filled, the fuller narrative kept. */
export function mergeRows(base: ReviewRow, add: ReviewRow): ReviewRow {
  const out: ReviewRow = { ...base };
  const o = out as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(add)) {
    if (k.startsWith("_") || v == null || v === "") continue;
    const cur = o[k];
    if (typeof v === "number" && (typeof cur === "number" || cur == null)) o[k] = Math.max(Number(cur ?? 0), v);
    else if (k === "details") o[k] = String(v).length > String(cur ?? "").length ? v : cur;
    else if (k === "severity") o[k] = SEVERITY_ORDER.indexOf(String(v)) > SEVERITY_ORDER.indexOf(String(cur ?? "Low")) ? v : cur;
    else if (cur == null || cur === "") o[k] = v;
  }
  const byUrl = new Map((base._sources ?? []).map((s) => [s.url, s]));
  for (const s of add._sources ?? []) if (!byUrl.has(s.url)) byUrl.set(s.url, s);
  out._sources = [...byUrl.values()];
  out._categories = [...new Set([...(base._categories ?? []), ...(add._categories ?? [])])];
  out._jobs = [...new Set([...(base._jobs ?? (base._job ? [base._job] : [])), ...(add._jobs ?? (add._job ? [add._job] : []))])];
  const conf = ["low", "medium", "high"];
  out._confidence = (conf[Math.max(conf.indexOf(base._confidence ?? "low"), conf.indexOf(add._confidence ?? "low"))] ?? "low") as ReviewRow["_confidence"];
  if (out._sources.some((s) => s.kind === "news") && base._corroboration === "pending") out._corroboration = "found";
  // A new report can carry details the row lacks: check and complete it again (lib/incidentVerify.ts).
  delete (out as unknown as Record<string, unknown>)._enriched;
  return finalizeRow(out);
}

const placeKey = (s: string | null | undefined) => (s ? normalizeForMatch(s).replace(/\b(town|city|village|camp|district|county|locality|state|region)\b/g, "").trim() : "");

/** Whether two rows describe the same incident: same day or the next, a shared kind, and the same place. */
export function sameRowIncident(a: ReviewRow, b: ReviewRow): boolean {
  if (!a.date || !b.date || Math.abs(Date.parse(a.date) - Date.parse(b.date)) > 86_400_000) return false;
  if (a.country !== b.country) return false;
  const ca = new Set(a._categories ?? []);
  if (!(b._categories ?? []).some((c) => ca.has(c))) return false;
  const pa = [a.precise_location, a.suburb, a.city].map(placeKey).filter(Boolean);
  const pb = new Set([b.precise_location, b.suburb, b.city].map(placeKey).filter(Boolean));
  if (pa.some((p) => pb.has(p))) return true;
  // Two differently named places are two incidents, however close (7 Dec 2026: never fold different locations).
  if (pa.length && pb.size) return false;
  if (a.latitude != null && a.longitude != null && b.latitude != null && b.longitude != null && !pa.length && !pb.size) return distanceKm(a.latitude, a.longitude, b.latitude, b.longitude) <= 2;
  return false;
}

async function findExisting(env: Env, row: ReviewRow): Promise<{ id: string; row: ReviewRow } | null> {
  if (!row.date) return null;
  const d = Date.parse(row.date);
  const lo = new Date(d - 86_400_000).toISOString().slice(0, 10);
  const hi = new Date(d + 86_400_000).toISOString().slice(0, 10);
  const rows = await all<{ id: string; row_json: string }>(
    env.DB,
    `SELECT id, row_json FROM incident_staging WHERE status IN ('pending','approved') AND created_at >= ?
       AND json_extract(row_json, '$.country') = ? AND json_extract(row_json, '$.date') BETWEEN ? AND ? AND json_extract(row_json, '$.category') IS NOT NULL LIMIT 300`,
    [new Date(Date.now() - 14 * 86_400_000).toISOString(), row.country, lo, hi]
  );
  for (const r of rows) {
    const other = JSON.parse(r.row_json) as ReviewRow;
    if (sameRowIncident(row, other)) return { id: r.id, row: other };
  }
  return null;
}

async function saveRow(env: Env, id: string, row: ReviewRow): Promise<void> {
  await run(env.DB, "UPDATE incident_staging SET row_json = ?, confidence = ? WHERE id = ?", [JSON.stringify(row), row._confidence ?? null, id]);
}

/** Stores a coded incident: merged into a row already in the review, or as a new pending row. */
async function stageRow(env: Env, job: ReviewJob, row: ReviewRow, source: IncidentSource, quote: string, precision: string): Promise<{ id: string; merged: boolean }> {
  const existing = await findExisting(env, row);
  if (existing) {
    await saveRow(env, existing.id, mergeRows(existing.row, row));
    return { id: existing.id, merged: true };
  }
  const id = newId();
  const key = `review|${source.url}|${placeKey(row.city ?? row.province)}|${row.date ?? ""}|${row._categories?.[0] ?? ""}`;
  await run(
    env.DB,
    `INSERT OR IGNORE INTO incident_staging (id, batch_date, dedupe_key, status, row_json, source_url, source_title, source_domain, confidence, geo_precision, quote, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [id, job.batch_date, key, "pending", JSON.stringify(row), source.url, source.title, source.domain, row._confidence ?? null, precision, quote, nowIso()]
  );
  return { id, merged: false };
}

// ── Corroboration ────────────────────────────────────────────────────────

const CATEGORY_WORD: Record<string, string> = {
  drone_strike: "drone", airstrike: "airstrike", shelling: "shelling", armed_clash: "clashes", explosive_ied: "explosion", suicide_attack: "suicide attack", kidnapping: "kidnapped",
  protest_peaceful: "protest", riot: "riot", protest_repression: "protesters", arrest_operation: "arrested", security_force_shooting: "police shooting", homicide: "killed",
  intercommunal_violence: "clashes", cattle_raid: "cattle raid", banditry: "bandits", attack_on_health: "hospital", attack_on_education: "school", attack_on_aid: "aid workers",
  humanitarian_access: "humanitarian access", looting: "looting", arson: "torched", mass_killing: "massacre", terrorist_attack: "attack", political_violence: "attack",
};

/** For an incident known only from Telegram: looks for news reports of it and attaches the first one the AI confirms. */
async function corroborate(env: Env, stagingId: string, row: ReviewRow, limit: number): Promise<boolean> {
  const place = row.city ?? row.suburb ?? row.county ?? row.province;
  if (!place || !row.date) {
    await saveRow(env, stagingId, { ...row, _corroboration: "checked" });
    return false;
  }
  const word = CATEGORY_WORD[row._categories?.[0] ?? ""] ?? "attack";
  const results = await bingNews(`"${place}" ${word} ${row.country ?? ""}`);
  const d = Date.parse(row.date);
  const near = results.filter((r) => {
    if (/t\.me|telegram|facebook|twitter|x\.com/i.test(r.url)) return false;
    const t = r.published ? Date.parse(r.published) : NaN;
    return !Number.isFinite(t) || (t >= d - 86_400_000 && t <= d + 4 * 86_400_000);
  });
  const placeNorm = normalizeForMatch(place);
  let found = false;
  for (const r of near.slice(0, 4)) {
    if (!(await takeRead(env, limit))) break;
    const art = await readArticle(r.url);
    const text = art?.text ?? r.summary;
    if (!text || !normalizeForMatch(text).includes(placeNorm)) continue;
    const verdict = await sameIncident(env, { date: row.date, city: row.city, admin1: row.province, narrative: row.details ?? "", category: (row._categories?.[0] ?? "other") as CodedIncident["category"] }, { title: r.title, text, domain: hostOf(r.url), publishedAt: r.published });
    if (verdict?.verdict !== "same") continue;
    const src: IncidentSource = { url: r.url, domain: hostOf(r.url), title: r.title, kind: "news", name: hostOf(r.url), grade: gradeSource(r.url, "news"), via: "corroboration", published: r.published };
    const merged = finalizeRow({
      ...row,
      _sources: [...(row._sources ?? []), src],
      _corroboration: "found",
      details: verdict.added_detail ? `${row.details ?? ""} ${src.name} also reported the incident: ${verdict.added_detail}`.trim() : row.details,
    });
    await saveRow(env, stagingId, merged);
    found = true;
    break;
  }
  if (!found) await saveRow(env, stagingId, { ...row, _corroboration: "checked" });
  return found;
}

// ── Processing ───────────────────────────────────────────────────────────

async function claim(env: Env, jobId: string, k: number): Promise<Candidate[]> {
  await run(env.DB, "UPDATE review_candidates SET status = 'new' WHERE job_id = ? AND status = 'working' AND claimed_at < ?", [jobId, new Date(Date.now() - STALE_CLAIM_MS).toISOString()]);
  const r = await env.DB.prepare(
    `UPDATE review_candidates SET status = 'working', claimed_at = ?, attempts = attempts + 1
      WHERE id IN (SELECT id FROM review_candidates WHERE job_id = ? AND status = 'new' ORDER BY priority, published DESC LIMIT ?) RETURNING *`
  )
    .bind(nowIso(), jobId, k)
    .all<Candidate>();
  return r.results ?? [];
}

async function finish(env: Env, c: Candidate, status: "done" | "skipped" | "failed" | "new", reason: string | null, incidents = 0): Promise<void> {
  await run(env.DB, "UPDATE review_candidates SET status = ?, reason = ?, incidents = ? WHERE id = ?", [status, reason, incidents, c.id]);
}

type Prepared =
  | { outcome: "skipped" | "failed" | "retry" | "allowance" }
  | { outcome: "coded"; incidents: CodedIncident[]; others: number; source: IncidentSource };

/** Reads and codes one candidate. Safe to run several at once: it writes nothing to the review. */
async function prepareCandidate(env: Env, job: ReviewJob, c: Candidate, limit: number): Promise<Prepared> {
  const social = c.origin === "telegram";
  let text = c.snippet ?? "";
  let basis: "full_text" | "summary" | "social" = social ? "social" : "summary";
  let published = c.published;
  if (!social) {
    const art = await readArticle(c.url);
    if (art && art.text.length >= 350) {
      text = art.text;
      basis = "full_text";
      published = published ?? art.publishedAt;
    }
  }
  if (text.length < (social ? 60 : 200)) {
    await finish(env, c, "skipped", "could not read the page");
    return { outcome: "skipped" };
  }
  if (!(await takeRead(env, limit))) {
    await finish(env, c, "new", null);
    return { outcome: "allowance" };
  }
  const coded = await codeSecurityText(env, { url: c.url, title: c.title, text, publishedAt: published, domain: social ? `Telegram channel ${c.channel ?? c.domain}` : c.domain, basis, focusCountry: job.country_name });
  if (!coded) {
    if (c.attempts >= MAX_ATTEMPTS) {
      await finish(env, c, "failed", "the AI did not answer");
      return { outcome: "failed" };
    }
    await finish(env, c, "new", "AI unavailable; will retry");
    return { outcome: "retry" };
  }
  const oldest = new Date(Date.now() - job.hours * 3_600_000 - OLD_EVENT_GRACE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const incidents = coded.incidents.filter((i) => i.country_iso2 === job.country_code && (!i.date || i.date >= oldest));
  const source: IncidentSource = {
    url: c.url,
    domain: social ? c.domain : c.domain || hostOf(c.url),
    title: c.title,
    kind: social ? "telegram" : "news",
    name: social ? `Telegram: ${c.channel ?? c.domain}` : c.domain || hostOf(c.url),
    grade: gradeSource(c.url, social ? "telegram" : "news"),
    via: "coded",
    published,
  };
  return { outcome: "coded", incidents, others: coded.incidents.length - incidents.length, source };
}

/** What the general coder recorded about an incident, as hints for the taxonomy coding. */
export function factsFor(c: CodedIncident): Record<string, unknown> {
  return {
    category: categoryLabel(c.category),
    other_categories: c.other_categories.map(categoryLabel),
    sub_category: c.sub_category,
    perpetrator: c.perpetrator,
    perpetrator_type: c.perpetrator_type,
    named_operation: c.operation,
    how: c.tactic,
    weapon: c.weapon,
    target: c.target,
    intended_target: c.intended_target,
    main_victim: c.main_victim,
    interest_group: c.interest_group,
    total_killed: c.total_killed,
    total_injured: c.total_injured,
    arrests: c.arrests,
    kidnapped: (c.kidnapped_civilians ?? 0) + (c.kidnapped_aid_workers ?? 0) + (c.kidnapped_officials ?? 0) + (c.kidnapped_security ?? 0) + (c.kidnapped_political ?? 0),
    displaced: c.displaced,
    infrastructure: c.infrastructure,
  };
}

/** The Afrilens taxonomy coding of a candidate's incidents (one AI call for all of them); null when off or unavailable. */
async function afrilensCoding(env: Env, incidents: CodedIncident[]) {
  if (!incidents.length) return null;
  const s = await getReviewSettings(env);
  if (!s.useTaxonomy) return null;
  const reference = await taxonomyReference(env, s.taxonomy).catch(() => null);
  if (!reference) return null;
  const items: IncidentForTaxonomy[] = incidents.map((c) => ({ country: reviewCountryName(c.country_iso2), place: [c.precise_location, c.neighbourhood, c.city, c.admin3, c.admin2, c.admin1].filter(Boolean).join(", ") || null, date: c.date, narrative: c.narrative, facts: factsFor(c) }));
  return codeWithAfrilensTaxonomy(env, reference, items);
}

const isBlank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && !v.trim());

/** Puts the Afrilens coding into a row: the taxonomy columns always (Afrilens's values replace the general coder's),
 *  every other column only where the row is still blank. */
export function applyTaxonomy<T extends object>(row: T, coding: Partial<Record<FillField, string>> | undefined): T {
  if (!coding) return row;
  const next = { ...row } as Record<string, unknown>;
  for (const f of FILL_FIELDS) {
    const v = coding[f];
    if (!v) continue;
    const isTax = (TAX_FIELDS as readonly string[]).includes(f) || (CODE_FIELDS as readonly string[]).includes(f);
    if (!isTax && !isBlank(next[f])) continue;
    next[f] = (COUNT_FIELDS as readonly string[]).includes(f) ? Number(v) : v;
  }
  // Check the codes against the codebook and write Sector / Operation / Tactic in its exact names, so the row the
  // analyst reviews says what will be stored (an invalid code is dropped and worked out from the names instead).
  const codes = codeIncidentRow(next as Parameters<typeof codeIncidentRow>[0]);
  const tac = tacticByCode(codes.tactic_code);
  if (tac) {
    next.sector = sectorName(tac.op.sector);
    next.operation = operationByCode(tac.op.code)?.name ?? next.operation;
    next.tactic = tac.tactic.name;
  }
  for (const [k, v] of Object.entries(codes)) next[k] = v;
  if (codes.actor_code && isBlank(coding.actor)) next.actor = ACTOR_BY_CODE.get(codes.actor_code)?.name ?? next.actor;
  next._taxonomy = "afrilens";
  next._filled = FILL_VERSION;
  return next as T;
}

export const countryCodeOf = (name: unknown): string | null => {
  const n = String(name ?? "").trim().toLowerCase();
  if (!n) return null;
  for (const [code, info] of Object.entries(AFRICA_GEO_COUNTRIES)) if (info.name.toLowerCase() === n || info.aliases.includes(n)) return code;
  for (const [code, nm] of Object.entries(ME_NAMES)) if (nm.toLowerCase() === n) return code;
  return null;
};

/**
 * Fills pending review rows as completely as their narrative allows, a few at a time: the Afrilens taxonomy columns,
 * the location hierarchy, category, perpetrator type, weapon and stated counts; coordinates for a newly named place;
 * and a reliability grade from the source when a row has none (rows staged from the escalation feed). `remaining`
 * says how many more rows are waiting. Pushed, approved and rejected rows are never touched.
 */
export async function fillPendingRows(env: Env, opts: { ids?: string[]; date?: string; overwrite?: boolean; limit?: number } = {}): Promise<{ coded: number; remaining: number; error?: string }> {
  const settings = await getReviewSettings(env);
  const reference = await taxonomyReference(env, settings.taxonomy);
  const where = ["status = 'pending'"];
  const params: unknown[] = [];
  if (opts.ids?.length) { where.push(`id IN (${opts.ids.map(() => "?").join(",")})`); params.push(...opts.ids); }
  if (opts.date) { where.push("batch_date = ?"); params.push(opts.date); }
  // Rows not yet filled by this version, newest first. Given rows are filled whatever their state (overwrite only
  // means something with ids: without them the same rows would be picked again and again).
  if (!opts.ids?.length) { where.push("instr(row_json, ?) = 0"); params.push(`"_filled":${FILL_VERSION}`); }
  const rows = await all<{ id: string; row_json: string; source_title: string | null; source_url: string | null; source_domain: string | null; quote: string | null; confidence: string | null }>(
    env.DB,
    `SELECT id, row_json, source_title, source_url, source_domain, quote, confidence FROM incident_staging WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT 2000`,
    params
  );
  const parse = (s: string) => { try { return JSON.parse(s) as Record<string, unknown>; } catch { return {}; } };
  const limit = Math.max(1, Math.min(opts.limit ?? 8, 10));
  const batch = rows.slice(0, limit).map((r) => ({ ...r, row: parse(r.row_json) }));
  if (!batch.length) return { coded: 0, remaining: 0 };
  const items: IncidentForTaxonomy[] = batch.map((r) => ({
    country: (r.row.country as string) ?? null,
    place: [r.row.precise_location, r.row.suburb, r.row.city, r.row.district, r.row.county, r.row.province].filter((v) => !isBlank(v)).join(", ") || null,
    date: (r.row.date as string) ?? null,
    narrative: [String(r.row.details ?? "").trim() || String(r.source_title ?? ""), r.quote && !String(r.row.details ?? "").includes(r.quote) ? `Source excerpt: ${r.quote}` : ""].filter(Boolean).join("\n"),
    facts: Object.fromEntries(
      ["actor", "tactic", "target", "category", "sub_category", "weapon", "perpetrator_type", "total_killed", "total_injured", "arrests"].map((f) => [f, r.row[f]]).concat([["source", r.source_title ?? r.source_domain ?? null]])
    ),
  }));
  const coding = await codeWithAfrilensTaxonomy(env, reference, items);
  if (!coding) return { coded: 0, remaining: rows.length, error: "The AI did not answer (or today's AI allowance is used up). Try again shortly." };
  const budget = { remaining: 4 };
  const statements: { sql: string; params: unknown[] }[] = [];
  for (const [k, r] of batch.entries()) {
    let next = applyTaxonomy(r.row, coding[k]) as Record<string, unknown>;
    // A place the row had no coordinates for: look it up.
    const code = countryCodeOf(next.country);
    const place = [next.suburb, next.city, next.precise_location, next.district, next.county].find((v) => !isBlank(v)) as string | undefined;
    if (code && place && (next.latitude == null || next.longitude == null)) {
      const loc = await resolvePlace(env, { countryCode: code, place, admin1: (next.province as string) ?? undefined, modelLat: null, modelLon: null }, budget).catch(() => null);
      if (loc && loc.precision !== "country") {
        next.latitude = Math.round(loc.lat * 1e5) / 1e5;
        next.longitude = Math.round(loc.lon * 1e5) / 1e5;
      }
    }
    // No reliability yet (a row from the escalation feed): grade it from its source.
    if (isBlank(next.reliability_code) && r.source_url && /^https?:\/\//.test(r.source_url)) {
      const host = r.source_domain || hostOf(r.source_url);
      const kind = /t\.me\//.test(r.source_url) ? "telegram" : "news";
      const src: IncidentSource = { url: r.source_url, domain: host, title: r.source_title, kind, name: host, grade: gradeSource(r.source_url, kind), via: "coded", published: null };
      const sources = Array.isArray(next._sources) && (next._sources as unknown[]).length ? (next._sources as IncidentSource[]) : [src];
      const conf = r.confidence === "high" || r.confidence === "medium" || r.confidence === "low" ? r.confidence : null;
      next = finalizeRow({ ...(next as unknown as ReviewRow), _sources: sources, _confidence: (next._confidence as ReviewRow["_confidence"]) ?? conf ?? undefined }) as unknown as Record<string, unknown>;
    }
    statements.push({ sql: `UPDATE incident_staging SET row_json = ? WHERE id = ? AND status = 'pending'`, params: [JSON.stringify(next), r.id] });
  }
  if (statements.length) await batchRun(env.DB, statements);
  return { coded: batch.length, remaining: Math.max(0, rows.length - batch.length) };
}

/** Writes a coded candidate's incidents into the review, one candidate at a time so reports of the same incident
 *  read side by side are merged rather than doubled. */
async function stageCandidate(env: Env, job: ReviewJob, c: Candidate, p: Extract<Prepared, { outcome: "coded" }>, limit: number): Promise<{ incidents: number; merged: number; corroborated: number }> {
  const out = { incidents: 0, merged: 0, corroborated: 0 };
  const budget = { remaining: 4 };
  const taxonomy = await afrilensCoding(env, p.incidents);
  for (const [k, inc] of p.incidents.entries()) {
    const loc = await resolvePlace(env, { countryCode: inc.country_iso2, place: inc.city ?? inc.neighbourhood ?? inc.admin3 ?? inc.admin2, admin1: inc.admin1, modelLat: inc.lat, modelLon: inc.lon }, budget);
    const row = applyTaxonomy(toReviewRow(inc, loc, [p.source], job), taxonomy?.[k]);
    const r = await stageRow(env, job, row, p.source, inc.quote, loc.precision);
    if (r.merged) out.merged++;
    else out.incidents++;
    if (row._corroboration === "pending" && !r.merged && (await corroborate(env, r.id, row, limit))) out.corroborated++;
  }
  await finish(env, c, "done", p.incidents.length ? null : p.others ? "no incident in this country or window" : "no incident reported", p.incidents.length);
  return out;
}

/**
 * Works through the queue until `deadline` (ms since epoch) or the daily allowance is used up. Safe to call from
 * the schedule and from the page at the same time: candidates are claimed before they are read.
 */
export async function advanceReview(env: Env, deadline: number, maxCandidates = 60): Promise<{ processed: number; job: string | null; stopped: string | null }> {
  await ensureReviewTables(env);
  const { dailyReads } = await getReviewSettings(env);
  let processed = 0;
  let current: string | null = null;
  while (Date.now() < deadline && processed < maxCandidates) {
    const job = await nextJob(env);
    if (!job) return { processed, job: current, stopped: null };
    current = job.country_name;
    if (job.status === "queued" || job.status === "searching") {
      await searchJob(env, job);
      continue;
    }
    if ((await readsToday(env)) >= dailyReads) return { processed, job: current, stopped: `today's reading allowance (${dailyReads}) is used up; collection resumes after 00:00 UTC` };
    const batch = await claim(env, job.id, CONCURRENCY);
    if (batch.length === 0) {
      const working = await first<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM review_candidates WHERE job_id = ? AND status = 'working'", [job.id]);
      if (Number(working?.n ?? 0) === 0) await run(env.DB, "UPDATE review_jobs SET status = 'done', finished_at = ? WHERE id = ? AND status = 'reading'", [nowIso(), job.id]);
      else return { processed, job: current, stopped: null };
      continue;
    }
    const prepared = await Promise.all(batch.map((c) => prepareCandidate(env, job, c, dailyReads).catch(async (err): Promise<Prepared> => (console.error("[review] candidate failed", err), await finish(env, c, "failed", "error while reading"), { outcome: "failed" }))));
    const results: { outcome: string; incidents: number; merged: number; corroborated: number }[] = [];
    for (let i = 0; i < batch.length; i++) {
      const p = prepared[i];
      if (p.outcome !== "coded") {
        results.push({ outcome: p.outcome, incidents: 0, merged: 0, corroborated: 0 });
        continue;
      }
      try {
        results.push({ outcome: "done", ...(await stageCandidate(env, job, batch[i], p, dailyReads)) });
      } catch (err) {
        console.error("[review] staging failed", err);
        await finish(env, batch[i], "failed", "could not save");
        results.push({ outcome: "failed", incidents: 0, merged: 0, corroborated: 0 });
      }
    }
    const tally = (o: string) => results.filter((r) => r.outcome === o).length;
    await run(
      env.DB,
      `UPDATE review_jobs SET processed = processed + ?, incidents = incidents + ?, merged = merged + ?, corroborated = corroborated + ?, skipped = skipped + ?, failed = failed + ? WHERE id = ?`,
      [tally("done") + tally("skipped") + tally("failed"), results.reduce((a, r) => a + r.incidents, 0), results.reduce((a, r) => a + r.merged, 0), results.reduce((a, r) => a + r.corroborated, 0), tally("skipped"), tally("failed"), job.id]
    );
    processed += batch.length;
    if (results.some((r) => r.outcome === "allowance")) return { processed, job: current, stopped: `today's reading allowance (${dailyReads}) is used up; collection resumes after 00:00 UTC` };
    if (results.every((r) => r.outcome === "retry")) return { processed, job: current, stopped: "the AI is not answering; collection will try again shortly" };
  }
  return { processed, job: current, stopped: null };
}

/** Once a day, after 03:00 UTC, queues the countries chosen for daily collection. */
export async function queueDailyIfDue(env: Env, now = new Date()): Promise<number> {
  if (now.getUTCHours() < 3) return 0;
  await ensureReviewTables(env);
  const key = `review_daily_queued:${now.toISOString().slice(0, 10)}`;
  if (await getState(env, key)) return 0;
  await setState(env, key, "1");
  const { dailyCountries } = await getReviewSettings(env);
  return (await queueCountries(env, dailyCountries, DAILY_HOURS, null, "daily")).length;
}
