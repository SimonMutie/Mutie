import { asTaxonomyCode, classifyText, priorityFor, type Priority, type TaxonomyCode } from "./lib/incidentTaxonomy";
import { xSourceName } from "./data/xAccountLeans";
import { involvesAidWorkers, isAbduction } from "./lib/aidWorkers";
import { aiCheckPlacement } from "./lib/recordCheck";
import { aiReviewRecord } from "./lib/recordReview";
import { aiPlaceRecord, isShipAtSea, placingProblem } from "./lib/aiPlacement";
import { similarity, type Similarity } from "./lib/incidentSimilarity";
import { followUp, missingDetails, type FollowFound } from "./lib/followUp";
import { isMaritime, nearBox, plausibleCandidates, sameIncident, sameIncidentWhere, sweepCandidates, type DupCandidate, type SweepItem } from "./lib/duplicateCheck";
import { isReactionOnly, reviewIncidents, type ReviewCandidate } from "./lib/incidentReview";
import { MASTER_BY_CODE, asMasterCode, enforceCategoryRules, guessSubcategory, legacyOf, masterOf, masterOfSub, SUBCATEGORY_CODES, subcategoryLabel, type MasterCode } from "./lib/incidentTypes";
import { all, first, run, nowIso } from "./db";
import { isTerrorism } from "./lib/terrorism";
import { gateText, titleIsRelevant } from "./lib/titleGate";
import { anthropicKey, getClaudeUsage, loadAiSettings, type ClaudeUsage } from "./lib/aiSettings";
import { newId } from "./ids";
import type { Env } from "./bindings";
import { toGdeltTimestamp } from "./connectors/gdeltBulk";
import { SITUATION_BY_ID, groupSituationRows, type SituationEvent, type SituationRow } from "./lib/situationEvents";
import { hashId, fetchWireArticleItems, fetchTelegramPostItems, TELEGRAM_OUTLET } from "./lib/osintFeed";
import { candidatePriority, isCandidateText } from "./lib/escalationKeywords";
import { normalizeForMatch, readArticle } from "./lib/articleReader";
import { codeArticle, verifyCoding, verifySituations, type VerifiedSituation, synthesizeIncident, fallbackSynthesis, headlineSynthesis, type ArticleForCoding, type VerifiedIndicator, type VerifiedReport, type IncidentSynthesis, type SynthesisSource } from "./lib/escalationCoder";
import { resolvePlace, type GeocodeBudget } from "./lib/geocoder";
import { aiLocate, pointMismatch, reconcileCountry } from "./lib/locationAudit";
import { flushLessonUses, lessonsForArticle, taughtPlace, taughtSourceRating } from "./lib/training";
import { isFreshEvent } from "./lib/freshness";
import { defaultAdvice } from "./lib/incidentAdvice";
import { restrictedCountries, restrictionFor, type RestrictionReport } from "./lib/commsRestrictions";
import { GLOBAL_CODES } from "./lib/globalCoverage";
import { countryAt, countryName, distanceKm, knownPlaceWithin, isInOrNearCountry, locateText, lookupKnownPlace, looseKey, mentionsAfrica, namedLocations, normalizeName, resolveCountryCode, type GeoPrecision } from "./lib/africaGeo";
import { ACTIVE_WINDOW_HOURS, RESTRICTED_WINDOW_HOURS, decideLevel, INDICATOR_BY_ID, MASS_CASUALTY_THRESHOLD, NOTABLE_FATALITY_THRESHOLD, SEVERE_WINDOW_HOURS, type Confidence, type EscalationLevel, type IndicatorId, type Trajectory } from "./lib/escalationCodebook";
import { CODER_BUDGET_SHARE, describeProvider, getLastModelError } from "./lib/llm";
import { getAiUsage, type AiUsage } from "./lib/aiBudget";
import { proposeElectionEntries } from "./lib/electionTimeline";
import { codeHeadline, headlineText, isMajorUnlocated, HEADLINE_CODER, HEADLINE_TEXT_BASIS } from "./lib/headlineCoder";
import { placeFromEvidence } from "./lib/eventPlace";
import { datelinePlaces } from "./lib/dateline";
import { provinceAt } from "./lib/conflictZones";
import { CONFLICT_GAZETTEER } from "./lib/conflictGazetteer";
import placesJson from "./data/africaPlaces.json";
import type { EscalationCandidate } from "./durableObjects/africaWireActor";

/**
 * The escalation pipeline. Replaces the old country-level scorer
 * (countryEscalation.ts), which counted GDELT event codes per country,
 * matched countries by substring, placed markers from GDELT's own
 * coordinates and summarised from headlines.
 *
 * Each 5-minute tick:
 *
 *   1. COLLECT candidate articles from three places — the Africa Wire crawl,
 *      the wire-service feeds, and the URLs behind GDELT's conflict-coded
 *      events located in Africa. A loose keyword filter only decides what is
 *      worth reading; GDELT's codes and coordinates are used for nothing else.
 *   1b. FIRST PASS on headlines (lib/headlineCoder.ts): every candidate that
 *      came with a headline is read by fixed rules, at no cost, and coded at
 *      low confidence when it states an armed event at a named place. This
 *      is what lets a marker appear within minutes of two outlets reporting
 *      the same thing, however little of the AI allowance is left.
 *   2. READ each new candidate in full (lib/articleReader.ts) — those the
 *      first pass coded come first, and the full reading replaces it.
 *   3. CODE it against the written codebook (lib/escalationCoder.ts): is this
 *      a real, dated event; where exactly; who; which indicators, each with a
 *      verbatim quote. The coding is then verified against the article text.
 *   4. LOCATE each event from the place the article names, inside the country
 *      the article says it is in (lib/geocoder.ts, lib/africaGeo.ts).
 *   5. GROUP reports into incidents by place, and set each incident's level
 *      with the fixed rules in lib/escalationCodebook.ts.
 *   6. ASSESS each flagged incident: one analyst call writes the summary and
 *      assessment from that incident's own coded reports, with citations.
 *   7. ALERT once per incident (and again only if it rises to Critical), and
 *      close the alert when the incident ages out.
 *
 * Every decision is stored: escalation_articles records why each article was
 * coded or rejected, escalation_reports holds each event with its quotes and
 * how its location was resolved, and escalation_incidents holds the criteria
 * met. The audit and status endpoints in routes/liveLayers.ts read these.
 */

// Read everything that passes the headline gate, as soon as it is seen (7 Dec 2026: "no limit, nothing delayed").
// The pipeline runs every minute; these are what one run can read before the next one starts.
const DEFAULT_ARTICLES_PER_TICK = 30;
const CLAUDE_ARTICLES_PER_TICK = 60;
/** On the free Workers AI allowance. What reserving one article's reading
 *  takes (worst case: a full-length article and a full-length answer), and
 *  what one typically ends up costing — used to pace reading over the day. */
const NEURONS_TO_READ_ONE_ARTICLE = 650;
const TYPICAL_NEURONS_PER_ARTICLE = 300;
/** Reading is spread across the day rather than spent in the first minutes
 *  after the allowance resets: at any moment the coder may have used at
 *  most the share of its budget that matches how much of the UTC day has
 *  gone by, plus this head start. Otherwise a day's ~30 readings would all
 *  go on whatever was in the feeds at 00:00 UTC and nothing published
 *  later that day would be read until the next one. */
const PACING_HEAD_START_MINUTES = 90;

/** How many articles this tick may read on the free allowance.
 *  `reached` is true once the day's reading budget is spent. */
export function freeAllowancePacing(ai: Pick<AiUsage, "used" | "budget">, now = new Date()): { articles: number; reached: boolean } {
  const coderBudget = ai.budget * CODER_BUDGET_SHARE;
  if (ai.used + NEURONS_TO_READ_ONE_ARTICLE > coderBudget) return { articles: 0, reached: true };
  const minutesIntoDay = now.getUTCHours() * 60 + now.getUTCMinutes();
  const allowedByNow = coderBudget * Math.min(1, (minutesIntoDay + PACING_HEAD_START_MINUTES) / 1440);
  return { articles: Math.max(0, Math.floor((allowedByNow - ai.used) / TYPICAL_NEURONS_PER_ARTICLE)), reached: false };
}
/** How many articles this tick may read on Claude: whatever is left of today's call limit (less a share kept for
 *  assessments and summaries). Not spread over the day: what comes in is read at once, so nothing waits. */
export function claudePacing(u: Pick<ClaudeUsage, "calls" | "limit">, _now = new Date()): { articles: number; reached: boolean } {
  const coderLimit = u.limit * CODER_BUDGET_SHARE;
  if (u.calls + 1 > coderLimit) return { articles: 0, reached: true };
  return { articles: Math.max(0, Math.floor(coderLimit - u.calls)), reached: false };
}
const CODING_CONCURRENCY = 6;
const SYNTHESES_PER_TICK = 15;
const GEOCODER_CALLS_PER_TICK = 15;
/** AI readings of where an incident happened, per tick (lib/locationAudit.ts): for reports that cannot otherwise be
 *  placed, or whose point and words disagree. */
const AI_LOCATE_PER_TICK = 25;
let aiLocateBudget = AI_LOCATE_PER_TICK;

const PRECISION_SCORE: Record<string, number> = { place: 3, approximate: 2, region: 1, country: 0 };

/**
 * Where a report or event happened, checked (lib/locationAudit.ts): its country set by the places it names, then the
 * gazetteers and geocoder, then, when the point still disagrees with its words or is only a country centre while a
 * place is named, the AI reads the text again for where (and when) it happened.
 */
async function placeChecked(
  env: Env,
  q: { countryCode: string; place: string | null; admin1: string | null; modelLat: number | null; modelLon: number | null },
  text: string,
  meta: { title: string | null; publishedAt: string | null } | null,
  budget: GeocodeBudget
): Promise<{ q: typeof q; loc: Awaited<ReturnType<typeof resolvePlace>>; notes: string[]; aiDate: string | null; aiUsed: boolean }> {
  const notes: string[] = [];
  // A place analysts taught (Training) comes before every gazetteer: a corrected place stays corrected.
  for (const name of [q.place, q.admin1]) {
    const t = await taughtPlace(env, name, q.countryCode).catch(() => null);
    if (t) {
      const country = t.country ?? q.countryCode;
      notes.push(`Placed at ${t.label} as taught by an analyst.`);
      return {
        q: { ...q, countryCode: country, place: name === q.place ? t.label : q.place, admin1: t.admin1 ?? q.admin1, modelLat: t.lat, modelLon: t.lon },
        loc: { lat: t.lat, lon: t.lon, precision: "place", label: t.label, method: "curated" },
        notes,
        aiDate: null,
        aiUsed: false,
      };
    }
  }
  const rc = reconcileCountry(q, text);
  let cur = rc.changed ? { ...q, countryCode: rc.countryCode, modelLat: null, modelLon: null } : q;
  if (rc.changed && rc.why) notes.push(`Filed under ${countryName(rc.countryCode)}: ${rc.why}.`);
  let loc = await resolvePlace(env, cur, budget);
  const atSea = isMaritime(text.slice(0, 4000));
  let bad = pointMismatch({ countryCode: cur.countryCode, lat: loc.lat, lon: loc.lon, place: cur.place, admin1: cur.admin1, method: loc.method, precision: loc.precision, atSea });
  const unplaced = (loc.precision === "country" && !!(cur.place || cur.admin1)) || (loc.precision === "region" && !!cur.place);
  let aiDate: string | null = null;
  let aiUsed = false;
  if ((bad || unplaced) && meta && aiLocateBudget > 0 && text.trim().length >= 40) {
    aiLocateBudget--;
    aiUsed = true;
    const ai = await aiLocate(env, { title: meta.title, text, publishedAt: meta.publishedAt, hintCountry: cur.countryCode }).catch(() => null);
    if (ai && (ai.place || ai.admin1)) {
      const q2 = { countryCode: ai.countryCode, place: ai.place ?? (ai.countryCode === cur.countryCode ? cur.place : null), admin1: ai.admin1, modelLat: ai.lat, modelLon: ai.lon };
      const loc2 = await resolvePlace(env, q2, budget);
      const bad2 = pointMismatch({ countryCode: q2.countryCode, lat: loc2.lat, lon: loc2.lon, place: q2.place, admin1: q2.admin1, method: loc2.method, precision: loc2.precision, atSea });
      if (!bad2 && (bad || PRECISION_SCORE[loc2.precision] > PRECISION_SCORE[loc.precision])) {
        notes.push(`Located by a second AI reading: ${[q2.place, q2.admin1, countryName(q2.countryCode)].filter(Boolean).join(", ")}${bad ? ` (the first placing was wrong: ${bad})` : ""}.`);
        cur = q2;
        loc = loc2;
        bad = null;
      }
      aiDate = ai.eventDate;
    }
  }
  if (bad) notes.push(`Location uncertain: ${bad}.`);
  return { q: cur, loc, notes, aiDate, aiUsed };
}
/**
 * placeChecked, then the AI's placing (lib/aiPlacement.ts), always: it reads the record and the article with what the
 * map's boundaries say about the point (country, province, land or sea) and says where this incident happened;
 * its answer must agree on country, province and coordinates, and a ship hit at sea must be at sea. A place an
 * analyst taught is not second-guessed.
 */
async function confirmedPlace(
  env: Env,
  description: string,
  q: { countryCode: string; place: string | null; admin1: string | null; modelLat: number | null; modelLon: number | null },
  text: string,
  meta: { title: string | null; publishedAt: string | null } | null,
  budget: GeocodeBudget
): Promise<Awaited<ReturnType<typeof placeChecked>>> {
  const checked = await placeChecked(env, q, text, meta, budget);
  if (!meta || checked.loc.method === "curated" || text.trim().length < 60 || !description.trim()) return checked;
  return aiPlaced(env, checked, description, text, meta, budget);
}

/** A placing put through the AI placer: replaced when the AI's (checked) placing differs, marked when still uncertain. */
async function aiPlaced(
  env: Env,
  checked: Awaited<ReturnType<typeof placeChecked>>,
  description: string,
  text: string,
  meta: { title: string | null; publishedAt: string | null },
  budget: GeocodeBudget
): Promise<Awaited<ReturnType<typeof placeChecked>>> {
  const r = await aiPlaceRecord(env, {
    description, title: meta.title, text, publishedAt: meta.publishedAt, budget,
    record: { countryCode: checked.q.countryCode, province: checked.q.admin1, place: checked.q.place, lat: checked.loc.lat, lon: checked.loc.lon },
  }).catch(() => null);
  if (!r) return checked;
  const notes = checked.notes.filter((n) => !n.startsWith("Location uncertain"));
  if (r.changed) {
    const a = r.at;
    return {
      ...checked,
      q: { countryCode: a.countryCode, place: a.place, admin1: a.province, modelLat: a.lat, modelLon: a.lon },
      loc: { lat: a.lat, lon: a.lon, precision: a.precision, label: a.place ?? a.province ?? countryName(a.countryCode), method: "model-estimate" },
      notes: [...notes, `Placed by the AI, checked against the country and province boundaries: ${r.reason}`.slice(0, 300)],
      aiUsed: true,
    };
  }
  if (r.uncertain) return { ...checked, notes: [...notes, `Location uncertain: ${r.reason}.`], aiUsed: true };
  return { ...checked, notes, aiUsed: true };
}

/** Nothing published longer ago than the active window can be about an
 *  event inside it, so older items are not collected, read or coded. */
// 13 Dec 2026: no age limit on collection ("collect, no window is allowed"). Outlets in CAR and the Sahel often publish
// a day or more after the event; every article is read whatever its age. (The active window still decides which
// incidents are live escalations — triangles and alerts — not what is collected.)
const CANDIDATE_MAX_AGE_HOURS = Number.POSITIVE_INFINITY;
const GDELT_CANDIDATE_WINDOW_HOURS = 48;
const MAX_ATTEMPTS = 3;
/** The most first-pass (headline) reports stored in one tick. */
const HEADLINE_REPORTS_PER_TICK = 200;
/** Marks an analyst text written with 5W+H headlines and local context (21 Dec 2026). */
const SYNTHESIS_STYLE = ":v3";
/** Stored as an incident's synthesis_model when its text was assembled from
 *  headlines alone, with no model involved. */
const HEADLINE_SYNTHESIS = "headline-summary";
/** Place-level reports within this distance of an incident's anchor join it. */
export const CLUSTER_RADIUS_KM = 50;
const LOCK_TTL_MS = 4 * 60_000;

// ── Schema ───────────────────────────────────────────────────────────────

let tablesReady = new WeakSet<object>();
/** Test hook: a new in-memory database needs its tables made again. */
export function resetEscalationTableCheck(): void {
  tablesReady = new WeakSet<object>();
}
async function ensureTables(env: Env): Promise<void> {
  if (tablesReady.has(env.DB)) return;
  const stmts = [
    `CREATE TABLE IF NOT EXISTS escalation_articles (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      domain TEXT NOT NULL,
      title TEXT,
      origin TEXT NOT NULL,
      published_at TEXT,
      text_basis TEXT,
      status TEXT NOT NULL,
      rejection_reason TEXT,
      rejection_note TEXT,
      report_count INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 1,
      model TEXT,
      processed_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_escalation_articles_processed ON escalation_articles (processed_at)`,
    `CREATE TABLE IF NOT EXISTS escalation_reports (
      id TEXT PRIMARY KEY,
      article_id TEXT NOT NULL,
      incident_id TEXT,
      country_code TEXT NOT NULL,
      country_name TEXT NOT NULL,
      place TEXT,
      admin1 TEXT,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      geo_precision TEXT NOT NULL,
      geo_method TEXT NOT NULL,
      geo_label TEXT,
      event_date TEXT NOT NULL,
      date_basis TEXT NOT NULL,
      actors TEXT NOT NULL DEFAULT '[]',
      indicators TEXT NOT NULL DEFAULT '[]',
      fatalities INTEGER,
      trajectory TEXT NOT NULL,
      trajectory_reason TEXT,
      what_happened TEXT NOT NULL,
      significance TEXT,
      confidence TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '[]',
      excerpt TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_escalation_reports_incident ON escalation_reports (incident_id)`,
    `CREATE INDEX IF NOT EXISTS idx_escalation_reports_event_date ON escalation_reports (event_date)`,
    `CREATE TABLE IF NOT EXISTS escalation_incidents (
      id TEXT PRIMARY KEY,
      country_code TEXT NOT NULL,
      country_name TEXT NOT NULL,
      region_key TEXT NOT NULL DEFAULT '',
      location_label TEXT,
      admin1 TEXT,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      geo_precision TEXT NOT NULL,
      level TEXT NOT NULL,
      status TEXT NOT NULL,
      headline TEXT,
      summary TEXT,
      assessment TEXT,
      outlook TEXT,
      caveats TEXT,
      detail TEXT NOT NULL DEFAULT '{}',
      content_hash TEXT,
      state_hash TEXT,
      synthesis_model TEXT,
      alerted_level TEXT,
      alert_id TEXT,
      first_event_date TEXT,
      last_event_date TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_escalation_incidents_status ON escalation_incidents (status, level)`,
    `CREATE TABLE IF NOT EXISTS escalation_pipeline_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  ];
  for (const sql of stmts) await env.DB.prepare(sql).run();
  // Where an admin has moved an incident by hand (relocateIncident). Added to tables made before this existed;
  // the statement fails harmlessly when the column is already there.
  // Taxonomy categories (lib/incidentTaxonomy.ts), added December 2026: each report's primary and secondary codes.
  // master_category and incident_type (its subcategory), added 12 December 2026: the master taxonomy (lib/incidentTypes.ts).
  // followup_n / followup_at (13 Dec 2026): how often a thin report has been searched for again (lib/followUp.ts).
  for (const col of ["taxonomy TEXT", "taxonomy_secondary TEXT", "incident_type TEXT", "master_category TEXT", "followup_n INTEGER", "followup_at TEXT"]) {
    try {
      await env.DB.prepare(`ALTER TABLE escalation_reports ADD COLUMN ${col}`).run();
    } catch {
      // already there
    }
  }
  for (const col of ["manual_lat REAL", "manual_lon REAL", "manual_label TEXT", "manual_admin1 TEXT", "manual_by TEXT", "manual_at TEXT", "keep_until TEXT", "advice TEXT"]) {
    try {
      await env.DB.prepare(`ALTER TABLE escalation_incidents ADD COLUMN ${col}`).run();
    } catch {
      // already there
    }
  }
  tablesReady.add(env.DB);
}

async function getState(env: Env, key: string): Promise<string | null> {
  return (await first<{ value: string }>(env.DB, "SELECT value FROM escalation_pipeline_state WHERE key = ?", [key]))?.value ?? null;
}
async function setState(env: Env, key: string, value: string): Promise<void> {
  await run(env.DB, "INSERT INTO escalation_pipeline_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, value]);
}

// ── Candidates ───────────────────────────────────────────────────────────

export interface Candidate {
  id: string;
  url: string;
  domain: string;
  origin: "africa-wire" | "wire-feed" | "gdelt" | "telegram" | "x";
  title: string | null;
  /** Feed summary — used only if the full page cannot be read. */
  feedText: string | null;
  publishedAt: string | null;
  priority: number;
}

const TRACKING_PARAM_RX = /^(?:utm_|fbclid|gclid|mc_|ref$|source$|cmpid|ocid)/i;

/** One id per article however its URL was decorated. */
export function canonicalUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    for (const key of [...u.searchParams.keys()]) if (TRACKING_PARAM_RX.test(key)) u.searchParams.delete(key);
    const host = u.hostname.toLowerCase().replace(/^(?:www|m|amp)\./, "");
    const path = u.pathname.replace(/\/amp\/?$/, "/").replace(/\/+$/, "");
    const qs = u.searchParams.toString();
    return `${host}${path}${qs ? `?${qs}` : ""}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^(?:www|m|amp)\./, "");
  } catch {
    return "unknown";
  }
}

function gdeltTimestampToIso(ts: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(ts);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null;
}

/** A link to one post on X (x.com/<user>/status/<id>). */
export function isXPostLink(url: string): boolean {
  return /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/\d+/i.test(url);
}

async function gatherAfricaWire(env: Env): Promise<Candidate[]> {
  try {
    const stub = env.AFRICA_WIRE_ACTOR.get(env.AFRICA_WIRE_ACTOR.idFromName("global"));
    const res = await stub.fetch(`http://africa-wire-actor/escalation-candidates?maxAgeHours=${CANDIDATE_MAX_AGE_HOURS}`);
    if (!res.ok) return [];
    const data = await res.json<{ candidates: EscalationCandidate[] }>();
    return data.candidates.map((c) => ({
      id: hashId(canonicalUrl(c.link)),
      url: c.link,
      domain: domainOf(c.link),
      // A post on X is read from its own text, like a Telegram post: x.com serves no readable page without JavaScript,
      // so fetching it gave the coder X's "JavaScript is disabled" notice and every post was rejected.
      origin: isXPostLink(c.link) ? ("x" as const) : ("africa-wire" as const),
      title: c.title,
      feedText: isXPostLink(c.link) ? c.description.trim() : `${c.title}. ${c.description}`.trim(),
      publishedAt: c.published,
      priority: c.priority,
    }));
  } catch (err) {
    console.error("[escalation] Africa Wire candidates failed", err);
    return [];
  }
}

const AFRICA_FOCUSED_FEEDS = new Set(["allafrica.com", "dabangasudan.org", "sudantribune.com", "africanews.com"]);

async function gatherWireFeeds(): Promise<Candidate[]> {
  try {
    const items = await fetchWireArticleItems();
    return items
      // These feeds are mostly world news; only items that mention somewhere
      // in Africa are worth reading (Africa-focused outlets are exempt).
      .filter((it) => isCandidateText(`${it.title} ${it.description}`) && (AFRICA_FOCUSED_FEEDS.has(it.domain) || mentionsAfrica(`${it.title} ${it.description}`)))
      // Older than the active window: cannot be about an event inside it.
      .filter((it) => !(Date.now() - Date.parse(it.published ?? "") > CANDIDATE_MAX_AGE_HOURS * 3600_000))
      .map((it) => ({
        id: hashId(canonicalUrl(it.link)),
        url: it.link,
        domain: domainOf(it.link),
        origin: "wire-feed" as const,
        title: it.title,
        feedText: it.description,
        publishedAt: it.published,
        priority: candidatePriority(`${it.title} ${it.description}`),
      }));
  } catch (err) {
    console.error("[escalation] wire-feed candidates failed", err);
    return [];
  }
}

/**
 * Posts from the Telegram channels the Lens follows (lib/osintFeed.ts). A post is its own text: there is no page
 * behind it to read. English posts pass the same keyword filter as wire feeds; posts in other languages go to the
 * coder as they are, after the English ones. Every post is filed under the one outlet "t.me", so Telegram channels
 * never count as corroborating one another, and an incident known only from Telegram stays a single-source claim.
 */
async function gatherTelegram(env: Env): Promise<Candidate[]> {
  try {
    const items = await fetchTelegramPostItems(env.DB);
    return items
      .filter((it) => !it.english || isCandidateText(it.text))
      // The global channels mostly cover other wars: only their posts that mention somewhere in Africa are read.
      .filter((it) => it.regional || mentionsAfrica(it.text))
      .filter((it) => !(Date.now() - Date.parse(it.published ?? "") > CANDIDATE_MAX_AGE_HOURS * 3600_000))
      .map((it) => ({
        id: hashId(canonicalUrl(it.link)),
        url: it.link,
        domain: TELEGRAM_OUTLET,
        origin: "telegram" as const,
        title: it.title,
        feedText: it.text,
        publishedAt: it.published,
        // Posts in Amharic, Oromo, Somali... are ranked by their own conflict words too, not read last by default.
        priority: candidatePriority(it.text),
      }))
      .sort((a, b) => b.priority - a.priority || (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  } catch (err) {
    console.error("[escalation] Telegram candidates failed", err);
    return [];
  }
}

/** The article URLs behind GDELT's conflict-coded events: Africa and the
 *  Middle East first, then the rest of the world. GDELT's event code and coordinates are used ONLY
 *  to pick these URLs for reading — the article itself decides everything
 *  else, including where the event really was. */
async function gatherGdelt(env: Env): Promise<Candidate[]> {
  try {
    const since = toGdeltTimestamp(new Date(Date.now() - GDELT_CANDIDATE_WINDOW_HOURS * 3600_000));
    const AFRICA_ME_BOX = `((lat BETWEEN -36 AND 38 AND lon BETWEEN -19 AND 53) OR (lat BETWEEN 12 AND 42 AND lon BETWEEN 25 AND 64))`;
    const query = (where: string, limit: number) =>
      all<{ source_url: string; mentions: number | null; date_added: string; lat: number; lon: number; place_name: string }>(
        env.DB,
        `SELECT source_url, MAX(num_mentions) AS mentions, MAX(date_added) AS date_added, MIN(lat) AS lat, MIN(lon) AS lon, MIN(place_name) AS place_name
         FROM gdelt_bulk_events
         WHERE date_added >= ? AND source_url LIKE 'http%'
           AND (event_code LIKE '15%' OR event_code LIKE '18%' OR event_code LIKE '19%' OR event_code LIKE '20%')
           AND ${where}
         GROUP BY source_url ORDER BY mentions DESC LIMIT ${limit}`,
        [since]
      );
    // Africa and the Middle East first, with the larger share; the rest of the world after (lib/globalCoverage.ts).
    const [home, world] = await Promise.all([query(AFRICA_ME_BOX, 4000), query(`NOT ${AFRICA_ME_BOX}`, 2500).catch(() => [])]);
    // The boxes take in parts of Europe, the Caucasus and South Asia, so each row is placed in its country here. The
    // reading budget is shared out country by country, most-mentioned first within each, so that the heavily reported
    // wars (Sudan, Gaza, Ukraine) cannot fill every place and leave none for Ethiopia or Mozambique.
    const place = (rows: typeof home) => rows
      .map((r) => ({ r, country: countryAt(r.lat, r.lon) ?? resolveCountryCode((r.place_name ?? "").split(",").pop()?.trim()) }))
      .filter((x): x is { r: (typeof rows)[number]; country: string } => x.country !== null);
    const homeLocated = place(home).filter((x) => !GLOBAL_CODES.has(x.country));
    const worldLocated = place([...world, ...home]).filter((x) => GLOBAL_CODES.has(x.country));
    return [...interleaveByKey(homeLocated, (x) => x.country, 600), ...interleaveByKey(worldLocated, (x) => x.country, 300)]
      .map(({ r }) => ({
        id: hashId(canonicalUrl(r.source_url)),
        url: r.source_url,
        domain: domainOf(r.source_url),
        origin: "gdelt" as const,
        title: null,
        feedText: null,
        publishedAt: gdeltTimestampToIso(r.date_added),
        priority: r.mentions ?? 0,
      }));
  } catch (err) {
    console.error("[escalation] GDELT candidates failed", err);
    return [];
  }
}

/** Which country a candidate is about, from its headline and text: the place it names, else Ge'ez script (Amharic
 *  or Tigrinya) as Ethiopia, else unknown. Used only to share reading slots fairly, never as its location. */
export function candidateCountry(c: Pick<Candidate, "title" | "feedText">): string {
  const text = `${c.title ?? ""} ${c.feedText ?? ""}`.slice(0, 1500);
  const at = locateText(text);
  if (at) return at.countryCode;
  if (/[\u1200-\u137F]/.test(text)) return "ET";
  return "?";
}

/** A list reordered to take one candidate per country in turn, keeping each country's own order. */
/** Reading order: what was published in the last six hours first, then the last day, then the rest; within each,
 *  the more serious first, then the newest. So a backlog never holds today's news behind yesterday's. */
export function freshFirst<T extends { priority?: number; publishedAt?: string | null }>(list: T[], now = Date.now()): T[] {
  const band = (c: T) => {
    const t = Date.parse(c.publishedAt ?? "");
    if (!Number.isFinite(t)) return 1;
    const h = (now - t) / 3600_000;
    return h <= 6 ? 0 : h <= 24 ? 1 : 2;
  };
  return [...list].sort((a, b) => band(a) - band(b) || (b.priority ?? 0) - (a.priority ?? 0) || (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
}

export function shareByCountry(list: Candidate[]): Candidate[] {
  return interleaveByKey(list, candidateCountry, list.length);
}

/** Takes up to `n` items, one per key in turn (each key's items in their existing order), so that no one key can
 *  take every place. */
export function interleaveByKey<T>(items: T[], key: (t: T) => string, n: number): T[] {
  const groups = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(it);
  }
  const queues = [...groups.values()];
  const out: T[] = [];
  for (let i = 0; out.length < n; i++) {
    let took = false;
    for (const q of queues) {
      if (i < q.length) {
        out.push(q[i]);
        took = true;
        if (out.length >= n) break;
      }
    }
    if (!took) break;
  }
  return out;
}

/** Round-robin across the three origins so no single source starves the
 *  others within one tick's reading budget. Each list is already in its own
 *  priority order. */
export function pickBatch(lists: Candidate[][], n: number): Candidate[] {
  const queues = lists.map((l) => [...l]);
  const seen = new Set<string>();
  const out: Candidate[] = [];
  while (out.length < n && queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      while (q.length > 0) {
        const c = q.shift()!;
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        out.push(c);
        break;
      }
      if (out.length >= n) break;
    }
  }
  return out;
}

// ── Reading and coding one article ───────────────────────────────────────

function excerptAround(text: string, indicators: VerifiedIndicator[]): string {
  const lower = text.toLowerCase();
  for (const ind of indicators) {
    const probe = ind.quote.slice(0, 40).toLowerCase();
    const at = probe.length >= 12 ? lower.indexOf(probe) : -1;
    if (at >= 0) return text.slice(Math.max(0, at - 250), at + 500).replace(/\s+/g, " ").trim();
  }
  return text.slice(0, 700).replace(/\s+/g, " ").trim();
}

interface ProcessStats {
  coded: number;
  rejected: number;
  unreadable: number;
  errors: number;
  reports: number;
  /** Articles for which no model returned a coding this tick. */
  modelFailures: number;
  /** Major headline-only events queued for an opening-paragraph reading. */
  priority?: number;
  /** Reports stored this tick by the headline first pass. */
  headlineCoded: number;
  /** Candidates passed over unread because their headline is off-topic (lib/titleGate.ts). */
  headlineSkipped: number;
  /** Per country (candidateCountry), this round: candidates waiting to be read, passed over by headline, read now. */
  byCountry?: Record<string, { waiting: number; skipped: number; read: number }>;
}

async function claimArticle(env: Env, c: Candidate): Promise<boolean> {
  const now = nowIso();
  const inserted = await env.DB.prepare(
    `INSERT INTO escalation_articles (id, url, domain, title, origin, published_at, status, attempts, processed_at)
     VALUES (?,?,?,?,?,?, 'processing', 1, ?) ON CONFLICT(id) DO NOTHING`
  )
    .bind(c.id, c.url, c.domain, c.title, c.origin, c.publishedAt, now)
    .run();
  if ((inserted.meta?.changes ?? 0) > 0) return true;
  // Already known: retry only a failed or abandoned attempt, a bounded number
  // of times — or take an article the headline first pass coded, to read it
  // in full (processCandidate then replaces the first-pass coding).
  const stale = new Date(Date.now() - 15 * 60_000).toISOString();
  const retried = await env.DB.prepare(
    `UPDATE escalation_articles SET status = 'processing', attempts = attempts + 1, processed_at = ?
     WHERE id = ? AND ((status = 'error' AND (attempts < ? OR rejection_reason = 'model_unavailable'))
                    OR (status = 'processing' AND processed_at < ?)
                    OR (status = 'coded' AND model = ? AND attempts < ?))`
  )
    .bind(now, c.id, MAX_ATTEMPTS, stale, HEADLINE_CODER, MAX_ATTEMPTS)
    .run();
  return (retried.meta?.changes ?? 0) > 0;
}

/**
 * One report that names several distinct places (strikes "near Irob, Badme and Sheraro") becomes one report per place,
 * so each place is its own incident and alert rather than one bundled under a single pin. Places count as distinct
 * when they are more than DISTINCT_PLACE_KM apart; only towns and places the report's own description names, in its
 * country or just across its border, are used. A death toll stated for the event as a whole stays with the report's
 * own place (or the first named), and the others say so, so one toll is not counted three times.
 */
export function splitByPlace<T extends Pick<VerifiedReport, "countryCode" | "countryName" | "place" | "admin1" | "modelLat" | "modelLon" | "fatalities" | "whatHappened" | "notes">>(r: T): T[] {
  const named = namedLocations(r.whatHappened).filter((l) => l.precision === "place" && (l.countryCode === r.countryCode || isInOrNearCountry(r.countryCode, l.lat, l.lon)));
  const places: typeof named = [];
  for (const l of named) if (!places.some((p) => distanceKm(p.lat, p.lon, l.lat, l.lon) <= DISTINCT_PLACE_KM)) places.push(l);
  if (places.length < 2) return [r];
  const ownKey = r.place ? looseKey(r.place) : null;
  const ownIdx = Math.max(0, places.findIndex((p) => ownKey && (looseKey(p.label) === ownKey || looseKey(p.matchedName) === ownKey)));
  const others = places.map((p) => p.label);
  return places.map((p, i) => ({
    ...r,
    countryCode: p.countryCode,
    countryName: countryName(p.countryCode),
    place: p.label,
    admin1: p.countryCode === r.countryCode ? r.admin1 : null,
    modelLat: null,
    modelLon: null,
    fatalities: i === ownIdx ? r.fatalities : null,
    notes: [...r.notes, `One of ${places.length} places the report names (${others.join(", ")}): filed as its own incident.${i !== ownIdx && r.fatalities ? ` The toll of ${r.fatalities} is given for the event as a whole and kept with ${places[ownIdx].label}.` : ""}`],
  }));
}

async function storeReports(env: Env, articleId: string, reports: VerifiedReport[], text: string, geocodeBudget: GeocodeBudget, meta: { title: string | null; publishedAt: string | null } | null = null): Promise<void> {
  for (const raw of reports.flatMap(splitByPlace)) {
    const checked = await confirmedPlace(env, raw.whatHappened, { countryCode: raw.countryCode, place: raw.place, admin1: raw.admin1, modelLat: raw.modelLat, modelLon: raw.modelLon }, text, meta, geocodeBudget);
    const loc = checked.loc;
    const r = {
      ...raw,
      countryCode: checked.q.countryCode,
      countryName: countryName(checked.q.countryCode),
      place: checked.q.place,
      admin1: checked.q.admin1,
      notes: [...raw.notes, ...checked.notes],
    };
    await run(
      env.DB,
      `INSERT INTO escalation_reports
        (id, article_id, incident_id, country_code, country_name, place, admin1, lat, lon, geo_precision, geo_method, geo_label,
         event_date, date_basis, actors, indicators, fatalities, trajectory, trajectory_reason, what_happened, significance, confidence, notes, excerpt, created_at,
         taxonomy, taxonomy_secondary, incident_type, master_category)
       VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        newId(), articleId, r.countryCode, r.countryName, r.place, r.admin1, loc.lat, loc.lon, loc.precision, loc.method, loc.label,
        r.eventDate, r.dateBasis, JSON.stringify(r.actors), JSON.stringify(r.indicators), r.fatalities, r.trajectory, r.trajectoryReason,
        r.whatHappened, r.significance, r.confidence, JSON.stringify(lateReportNotes(r, loc.label)), excerptAround(text, r.indicators), nowIso(),
        r.taxonomy ?? null, JSON.stringify(r.taxonomySecondary ?? []), r.incidentType ?? null, r.masterCategory ?? null,
      ]
    );
  }
}

// ── The headline first pass ──────────────────────────────────────────────

/** Items the first pass has already looked at and found nothing in. They are
 *  not stored (the full reading may still find an event the rules cannot
 *  see), so this only saves looking at them again on every tick. Per
 *  isolate; losing it costs a few milliseconds of pattern matching. */
const headlineSeen = new Set<string>();
/** First-pass articles already checked against the rules now in force. */
const headlineRechecked = new Set<string>();
/** The most first-pass codings withdrawn in one tick after a rule change. */
const HEADLINE_WITHDRAWALS_PER_TICK = 60;

/** Test hook. */
export function resetHeadlinePass(): void {
  headlineSeen.clear();
  headlineRechecked.clear();
}

interface ArticleOnRecord {
  id: string;
  status: string;
  attempts: number;
  rejection_reason: string | null;
  model: string | null;
}

/**
 * Codes candidates from their headline and feed summary with fixed rules
 * (lib/headlineCoder.ts) — no model, no article download, no cost — and
 * stores the positives as low-confidence reports.
 *
 * `onRecord` is every recent row of escalation_articles by id, and is kept
 * up to date with what is stored here. An article is looked at when it has
 * no row yet, or when the attempt to read it in full got nowhere (the page
 * could not be opened, or no model answered): its headline is then the only
 * reading there is. An article a model has read and decided on is never
 * second-guessed from its headline.
 */
async function runHeadlinePass(env: Env, candidates: Candidate[], onRecord: Map<string, ArticleOnRecord>, stats: ProcessStats): Promise<void> {
  if (headlineSeen.size > 20_000) headlineSeen.clear();
  const now = new Date();
  // Never calls the online geocoder: the place was found in the platform's own gazetteer.
  const noGeocoding: GeocodeBudget = { remaining: 0 };
  const newestFirst = [...candidates].sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));

  // The rules are tightened from time to time. A first-pass coding made
  // under older rules that today's rules would not make is withdrawn —
  // its reports removed, and the article returned to the unread pile — so
  // a marker never outlives the rule that put it there. Each article is
  // checked once per isolate, which is whenever new code is deployed.
  let withdrawn = 0;
  for (const c of newestFirst) {
    if (withdrawn >= HEADLINE_WITHDRAWALS_PER_TICK) break;
    const row = onRecord.get(c.id);
    if (!c.title || !row || row.model !== HEADLINE_CODER || row.status !== "coded" || headlineRechecked.has(c.id)) continue;
    try {
      const item = { title: c.title, feedText: c.feedText, publishedAt: c.publishedAt };
      const outcome = verifyCoding(codeHeadline(item, now), { url: c.url, title: c.title, text: headlineText(item), textBasis: HEADLINE_TEXT_BASIS, publishedAt: c.publishedAt, domain: c.domain }, now);
      if (outcome.reports.length > 0) {
        headlineRechecked.add(c.id);
        continue;
      }
      await run(env.DB, "DELETE FROM escalation_reports WHERE article_id = ?", [c.id]);
      await run(env.DB, "DELETE FROM escalation_articles WHERE id = ? AND model = ? AND status = 'coded'", [c.id, HEADLINE_CODER]);
      onRecord.delete(c.id);
      headlineSeen.add(c.id);
      withdrawn++;
    } catch (err) {
      headlineRechecked.add(c.id);
      console.error(`[escalation] headline recheck failed for ${c.url}`, err);
    }
  }
  if (withdrawn > 0) console.log(`[escalation] withdrew ${withdrawn} first-pass coding(s) that the current rules do not support`);

  for (const c of newestFirst) {
    if (stats.headlineCoded >= HEADLINE_REPORTS_PER_TICK) break;
    const row = onRecord.get(c.id);
    if (!c.title || headlineSeen.has(c.id) || (row && row.status !== "error" && row.status !== "unreadable")) continue;
    try {
      const item = { title: c.title, feedText: c.feedText, publishedAt: c.publishedAt };
      const text = headlineText(item);
      const outcome = verifyCoding(codeHeadline(item, now), { url: c.url, title: c.title, text, textBasis: HEADLINE_TEXT_BASIS, publishedAt: c.publishedAt, domain: c.domain }, now);
      const reports = outcome.reports.filter((r) => isLive({ ...r, publishedAt: c.publishedAt }, now));
      if (reports.length === 0) {
        headlineSeen.add(c.id);
        continue;
      }
      // A page that could not be opened, or that failed repeatedly, is not
      // tried again; one that only lacked a model is, when a model answers.
      const attempts = !row || (row.status === "error" && row.rejection_reason === "model_unavailable") ? 0 : MAX_ATTEMPTS;
      const ts = nowIso();
      const taken = row
        ? await env.DB.prepare(
            `UPDATE escalation_articles SET status = 'processing', text_basis = ?, model = ?, attempts = ?, rejection_reason = NULL, rejection_note = NULL, report_count = 0, processed_at = ?
             WHERE id = ? AND status IN ('error', 'unreadable')`
          )
            .bind(HEADLINE_TEXT_BASIS, HEADLINE_CODER, attempts, ts, c.id)
            .run()
        : await env.DB.prepare(
            `INSERT INTO escalation_articles (id, url, domain, title, origin, published_at, text_basis, status, report_count, attempts, model, processed_at)
             VALUES (?,?,?,?,?,?,?, 'processing', 0, ?, ?, ?) ON CONFLICT(id) DO NOTHING`
          )
            .bind(c.id, c.url, c.domain, c.title, c.origin, c.publishedAt, HEADLINE_TEXT_BASIS, attempts, HEADLINE_CODER, ts)
            .run();
      if ((taken.meta?.changes ?? 0) === 0) {
        // Another run got there first; whatever it decided stands.
        onRecord.set(c.id, row ?? { id: c.id, status: "processing", attempts: 0, rejection_reason: null, model: null });
        continue;
      }
      await storeReports(env, c.id, reports, text, noGeocoding);
      await run(env.DB, `UPDATE escalation_articles SET status = 'coded', report_count = ? WHERE id = ?`, [reports.length, c.id]);
      onRecord.set(c.id, { id: c.id, status: "coded", attempts, rejection_reason: null, model: HEADLINE_CODER });
      stats.headlineCoded += reports.length;
    } catch (err) {
      headlineSeen.add(c.id);
      console.error(`[escalation] headline pass failed for ${c.url}`, err);
    }
  }
}

/** What is read of an article: its first seven paragraphs, never more. The lead gives the who and the toll, the
 *  next ones the exact place, the date, the method, who is blamed and who claimed it ("…killed miners near the Egyptian border." /
 *  "Warplanes struck sites in the Shamal al-Wadi area of far northern Red Sea State…"). Only articles whose headline
 *  passes the gate (lib/titleGate.ts) are read at all. */
export const OPENING_PARAGRAPHS = 7;
const OPENING_PARA_CHARS = 1200;
const OPENING_MAX_CHARS = 8400;

function capParagraph(p: string, max: number): string {
  if (p.length <= max) return p;
  const cut = p.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(". "), Math.floor(max / 2)) + 1);
}

export function openingParagraph(text: string, count = OPENING_PARAGRAPHS): string {
  const paras = text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter((p) => p.length > 0);
  // The lead is the first substantial paragraph (a stray caption or byline before it is skipped);
  // the paragraphs that follow it are taken as they come, skipping only fragments.
  const start = Math.max(0, paras.findIndex((p) => p.length >= 80));
  const picked = [paras[start] ?? "", ...paras.slice(start + 1).filter((p) => p.length >= 40).slice(0, count - 1)].filter(Boolean);
  const out: string[] = [];
  let used = 0;
  for (const p of picked) {
    const room = Math.min(OPENING_PARA_CHARS, OPENING_MAX_CHARS - used);
    if (room < 200) break;
    const capped = capParagraph(p, room);
    out.push(capped);
    used += capped.length + 2;
  }
  return out.join("\n\n");
}

async function processCandidate(env: Env, c: Candidate, geocodeBudget: GeocodeBudget, stats: ProcessStats, opening = false): Promise<void> {
  const finish = (status: string, fields: { reason?: string | null; note?: string | null; reports?: number; model?: string | null; title?: string | null; textBasis?: string | null; publishedAt?: string | null }) =>
    run(
      env.DB,
      `UPDATE escalation_articles SET status = ?, rejection_reason = ?, rejection_note = ?, report_count = ?, model = ?, title = COALESCE(?, title), text_basis = ?, published_at = COALESCE(?, published_at), processed_at = ? WHERE id = ?`,
      [status, fields.reason ?? null, fields.note ?? null, fields.reports ?? 0, fields.model ?? null, fields.title ?? null, fields.textBasis ?? null, fields.publishedAt ?? null, nowIso(), c.id]
    );

  // An article the headline first pass already coded is here to be read in
  // full. Its first-pass reports stay in place until this reading has an
  // answer, and are kept if it cannot produce one.
  const firstPass = (await first<{ model: string | null }>(env.DB, "SELECT model FROM escalation_articles WHERE id = ?", [c.id]))?.model === HEADLINE_CODER;
  const dropFirstPass = () => (firstPass ? run(env.DB, "DELETE FROM escalation_reports WHERE article_id = ?", [c.id]) : Promise.resolve());
  /** Puts a first-pass article back as it was. "final": no further attempt
   *  at a full reading; "uncounted": this attempt does not count against the
   *  limit (no model was available); "counted": it does. */
  const keepFirstPass = (attempt: "final" | "uncounted" | "counted") => {
    const attempts = attempt === "final" ? String(MAX_ATTEMPTS) : attempt === "uncounted" ? "MAX(0, attempts - 1)" : "attempts";
    return run(env.DB, `UPDATE escalation_articles SET status = 'coded', attempts = ${attempts} WHERE id = ?`, [c.id]);
  };

  try {
    // A Telegram or X post has no page behind it: its own text is all there is.
    const isPost = c.origin === "telegram" || c.origin === "x" || isXPostLink(c.url);
    const page = isPost ? null : await readArticle(c.url);
    // The headline gate: only headlines about conflict, security, crime, intercommunal violence or killing are read.
    // (Most candidates are passed over before this, unfetched; this catches those whose headline is only known
    // from the page, such as GDELT's.) An article the headline pass already coded passed it then.
    const gate = gateText({ title: c.title ?? page?.title ?? null, feedText: c.feedText, origin: c.origin });
    if (!firstPass && gate && !titleIsRelevant(gate)) {
      stats.rejected++;
      await finish("rejected", { reason: "headline_not_relevant", note: "The headline is not about conflict, security, crime, intercommunal violence or killing; not read.", title: c.title ?? page?.title ?? null, publishedAt: page?.publishedAt ?? c.publishedAt });
      return;
    }
    void opening; // every reading is now the opening paragraphs
    let article: ArticleForCoding | null = null;
    if (page) {
      // The whole article is read (up to the reader's length limit), so every event in it, and its date, place and
      // actors, come from the paragraphs that report them.
      article = { url: c.url, title: c.title ?? page.title ?? "(untitled)", text: page.text, textBasis: "full_text", publishedAt: page.publishedAt ?? c.publishedAt, domain: c.domain };
    } else if (c.feedText && c.feedText.length >= (isPost ? (c.origin === "telegram" ? 80 : 40) : 200)) {
      // (A Telegram or X post is short by nature, so less text is asked of it; it is still coded at reduced confidence.)
      // The page could not be read; the feed's own summary is long enough to
      // code from, at reduced confidence (see verifyCoding). Held to the same length as seven paragraphs.
      article = { url: c.url, title: c.title ?? "(untitled)", text: c.feedText.slice(0, OPENING_MAX_CHARS), textBasis: "feed_summary", publishedAt: c.publishedAt, domain: c.domain };
    }
    if (!article) {
      stats.unreadable++;
      if (firstPass) await keepFirstPass("final"); // nothing more can be read: the headline reading stands
      else await finish("unreadable", { reason: "unreadable", note: "The article page could not be fetched or had no readable body." });
      return;
    }
    // Too old to count (see isLive), with a few hours' allowance for a
    // page that gives its publication time without a time zone. Checked
    // before the model is called, so nothing is spent on it.
    // No age limit since 13 Dec 2026: an older article is read and its incidents are collected like any other.
    if (false as boolean) {
      stats.rejected++;
      await dropFirstPass();
      await finish("rejected", { reason: "retrospective", note: `Published more than ${ACTIVE_WINDOW_HOURS} hours ago.`, title: article.title, textBasis: article.textBasis, publishedAt: article.publishedAt });
      return;
    }

    // A source analysts muted (Training) is not read; the lessons that bear on this article go to the coder.
    if ((await taughtSourceRating(env, article.domain).catch(() => null)) === "muted") {
      stats.rejected++;
      await dropFirstPass();
      await finish("rejected", { reason: "not_security_related", note: "Source muted by an analyst (Training).", title: article.title, textBasis: article.textBasis, publishedAt: article.publishedAt });
      return;
    }
    const lessons = await lessonsForArticle(env, article).catch(() => "");
    const coded = await codeArticle(env, article, new Date(), lessons);
    if (!coded) {
      stats.errors++;
      stats.modelFailures++;
      if (firstPass) await keepFirstPass("uncounted"); // retried when a model next answers
      else await finish("error", { reason: "model_unavailable", note: "No model produced a coding for this article; it will be retried.", title: article.title, textBasis: article.textBasis });
      return;
    }
    const verified = verifyCoding(coded.raw, article);
    // Pure incidents only: every record the coder made is checked again, by rule and by a second AI reading of the
    // article, and reactions, commentary and follow-ups are dropped (lib/incidentReview.ts).
    const reviewed = await pureIncidents(env, article, verified.reports, verifySituations(coded.raw, article));
    const outcome = { ...verified, reports: reviewed.reports };
    const situations = reviewed.situations;
    if (outcome.reports.length === 0) {
      // The model found an event but none of what it returned survived
      // verification (a misquoted passage, say). That is a failed reading,
      // not a finding that the headline was wrong: the first pass stands.
      if (firstPass && coded.raw?.is_event_report === true) {
        stats.errors++;
        await keepFirstPass("final");
        return;
      }
      stats.rejected++;
      await dropFirstPass();
      // Not armed conflict, but it may still be a humanitarian or political event worth showing (lib/situationEvents.ts).
      await storeSituations(env, c, article, situations, geocodeBudget);
      await finish("rejected", { reason: outcome.rejectionReason, note: outcome.rejectionNote, model: coded.model, title: article.title, textBasis: article.textBasis, publishedAt: article.publishedAt });
      return;
    }

    await dropFirstPass();
    await storeReports(env, c.id, outcome.reports, article.text, geocodeBudget, { title: article.title, publishedAt: article.publishedAt });
    // The non-armed incidents the same article reports (a crime, an arrest, an accident next to the armed events).
    await storeSituations(env, c, article, situations, geocodeBudget);
    stats.reports += outcome.reports.length;
    stats.coded++;
    await finish("coded", { reports: outcome.reports.length, model: coded.model, title: article.title, textBasis: article.textBasis, publishedAt: article.publishedAt });
  } catch (err) {
    stats.errors++;
    console.error(`[escalation] processing failed for ${c.url}`, err);
    if (firstPass) await keepFirstPass("counted").catch(() => {});
    else await finish("error", { reason: "processing_error", note: err instanceof Error ? err.message.slice(0, 200) : "unknown error" }).catch(() => {});
  }
}

// ── Humanitarian and political events ────────────────────────────────────

let situationReady = false;
async function ensureSituationTable(env: Env): Promise<void> {
  if (situationReady) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS situation_events (
      id TEXT PRIMARY KEY, article_id TEXT NOT NULL, url TEXT NOT NULL, domain TEXT NOT NULL, title TEXT NOT NULL,
      type TEXT NOT NULL, category TEXT NOT NULL, severity INTEGER NOT NULL, country_code TEXT NOT NULL, country_name TEXT NOT NULL,
      place TEXT, lat REAL NOT NULL, lon REAL NOT NULL, precision TEXT NOT NULL, event_date TEXT NOT NULL,
      deaths INTEGER, affected INTEGER, summary TEXT NOT NULL, quote TEXT NOT NULL, confidence TEXT NOT NULL, created_at TEXT NOT NULL
    )`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_situation_events_date ON situation_events (event_date)`),
  ]);
  // Added December 2026: the taxonomy category and whether the date was stated or is the publication date.
  // followup_n / followup_at: searched for again (lib/followUp.ts); manual_by / manual_at: moved or edited by an analyst,
  // after which nothing automatic changes it (13 Dec 2026).
  for (const col of ["taxonomy TEXT", "date_basis TEXT", "incident_type TEXT", "master_category TEXT", "followup_n INTEGER", "followup_at TEXT", "manual_by TEXT", "manual_at TEXT"]) {
    try {
      await env.DB.prepare(`ALTER TABLE situation_events ADD COLUMN ${col}`).run();
    } catch {
      // already there
    }
  }
  situationReady = true;
}

/**
 * The records an article yields, pure incidents only: a record whose description is an official's reaction, an
 * order, a statement, an investigation, a funeral or a trial is dropped by rule; then a second AI reading checks
 * every record against the article, drops what is not an incident (or not supported), and fills in any of the 5 Ws
 * and H the article gives but the record left out.
 */
export async function pureIncidents(
  env: Env,
  article: ArticleForCoding,
  reports: VerifiedReport[],
  situations: VerifiedSituation[]
): Promise<{ reports: VerifiedReport[]; situations: VerifiedSituation[] }> {
  // A record written about a reaction (a statement, an order, a trial) is not dropped (13 Dec 2026): the AI review
  // below rewrites it as the incident the reaction refers to. Only a headline-only reading, which cannot be reviewed
  // against an article, still drops it.
  if (article.textBasis === HEADLINE_TEXT_BASIS)
    return { reports: reports.filter((r) => !isReactionOnly(r.whatHappened)), situations: situations.filter((s) => !isReactionOnly(s.summary)) };
  const r1 = reports;
  const s1 = situations;
  if (!r1.length && !s1.length) return { reports: r1, situations: s1 };
  const candidates: ReviewCandidate[] = [
    ...r1.map((r) => ({ description: r.whatHappened, place: r.place, date: r.eventDate, category: r.masterCategory })),
    ...s1.map((s) => ({ description: s.summary, place: s.place, date: s.eventDate, category: s.masterCategory })),
  ];
  const verdicts = await reviewIncidents(env, article, candidates);
  // No model answered: a reaction-only record cannot be rewritten, so it is held back.
  if (!verdicts) return { reports: r1.filter((r) => !isReactionOnly(r.whatHappened)), situations: s1.filter((s) => !isReactionOnly(s.summary)) };
  const out = { reports: [] as VerifiedReport[], situations: [] as VerifiedSituation[] };
  r1.forEach((r, i) => {
    const v = verdicts[i];
    if (!v.keep) return;
    if (v.corrected && !isReactionOnly(v.corrected)) out.reports.push({ ...r, whatHappened: v.corrected });
    else if (!isReactionOnly(r.whatHappened)) out.reports.push(r);
  });
  s1.forEach((s, j) => {
    const v = verdicts[r1.length + j];
    if (!v.keep) return;
    if (v.corrected && !isReactionOnly(v.corrected)) out.situations.push({ ...s, summary: v.corrected });
    else if (!isReactionOnly(s.summary)) out.situations.push(s);
  });
  return out;
}

/** Every non-armed incident an article reports, each its own record (the first keeps the article's old id). */
async function storeSituations(env: Env, c: Candidate, article: ArticleForCoding, list: VerifiedSituation[], budget: GeocodeBudget): Promise<void> {
  for (let k = 0; k < list.length; k++) {
    await storeSituation(env, c, article, list[k], budget, k).catch((err) => console.error("[situation] could not store", err));
  }
}

async function storeSituation(env: Env, c: Candidate, article: ArticleForCoding, v: VerifiedSituation, budget: GeocodeBudget, k = 0): Promise<void> {
  await ensureSituationTable(env);
  const checked = await confirmedPlace(env, v.summary, { countryCode: v.countryCode, place: v.place, admin1: v.admin1, modelLat: v.modelLat, modelLon: v.modelLon }, `${article.title}\n${article.text}`, { title: article.title, publishedAt: article.publishedAt }, budget);
  let loc = checked.loc;
  v = { ...v, countryCode: checked.q.countryCode, countryName: countryName(checked.q.countryCode), place: checked.q.place, admin1: checked.q.admin1 };
  // One incident, one record: the AI compares it with what is already held for the country and days around it
  // (lib/duplicateCheck.ts). A duplicate of an armed-conflict report is not stored again; a duplicate of another
  // record takes that record's type and place, so the two are shown as one incident with both sources.
  const dup = await duplicateOf(env, c.id, { ...v, lat: loc.lat, lon: loc.lon, precision: loc.precision }).catch(() => null);
  if (dup?.kind === "report") return;
  if (dup) {
    v = { ...v, type: dup.type ?? v.type };
    const manual = await first<{ manual_at: string | null }>(env.DB, `SELECT manual_at FROM situation_events WHERE id = ?`, [dup.id]).catch(() => null);
    if (!manual?.manual_at && (PRECISION_SCORE[loc.precision] ?? 0) > (PRECISION_SCORE[dup.precision] ?? 0)) {
      // The new report places it better: the record already held moves to the new place (corrected as new
      // information becomes available).
      await run(
        env.DB,
        `UPDATE situation_events SET place = ?, lat = ?, lon = ?, precision = ? WHERE type = ? AND country_code = ? AND COALESCE(place, '') = ? AND abs(lat - ?) < 0.05 AND abs(lon - ?) < 0.05 AND manual_at IS NULL`,
        [loc.precision === "country" ? null : loc.label, loc.lat, loc.lon, loc.precision, dup.type ?? v.type, v.countryCode, dup.place ?? "", dup.lat, dup.lon]
      );
    } else {
      v = { ...v, place: dup.place };
      loc = { ...loc, lat: dup.lat, lon: dup.lon, precision: dup.precision as typeof loc.precision, label: dup.place ?? loc.label };
    }
  }
  await run(
    env.DB,
    `INSERT OR REPLACE INTO situation_events (id, article_id, url, domain, title, type, category, severity, country_code, country_name, place, lat, lon, precision, event_date, deaths, affected, summary, quote, confidence, created_at, taxonomy, date_basis, incident_type, master_category)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [k === 0 ? `sit:${c.id}` : `sit:${c.id}:${k}`, c.id, c.url, c.domain, article.title, v.type, v.category, v.severity, v.countryCode, v.countryName, loc.precision === "country" ? null : loc.label, loc.lat, loc.lon, loc.precision, v.eventDate, v.deaths, v.affected, v.summary, v.quote, v.confidence, nowIso(), v.taxonomy, v.dateBasis, v.incidentType ?? null, v.masterCategory ?? null]
  );
  // Aid or NGO staff involved, or an abduction, in a non-armed record (a crash, an arrest, a robbery): flagged at once
  // as Elevated, with the aid-worker sound when staff are involved (13 Dec 2026). A duplicate of a record already held
  // raises nothing new.
  const aid = involvesAidWorkers(v.summary);
  const abducted = isAbduction(v.incidentType ?? null, v.summary);
  if (!dup && (aid || abducted) && isFreshEvent(v.eventDate)) {
    const id = k === 0 ? `sit:${c.id}` : `sit:${c.id}:${k}`;
    const title = `Elevated${aid ? " · Aid workers" : ""}: ${v.summary.split(/(?<=[.!?])\s/)[0].slice(0, 160)}`;
    const snapshot = JSON.stringify({ situationId: id, aidWorkers: aid, abduction: abducted, criteriaMet: [aid ? "Humanitarian or NGO staff, premises or convoys involved — always flagged." : "An abduction reported — always flagged."], sourceCount: 1 });
    const geoLabel = loc.precision === "country" ? `${v.countryName} (location not specified in reporting)` : `${loc.label}, ${v.countryName}`;
    const rows = await all<Record<string, unknown>>(
      env.DB,
      `INSERT INTO alerts (id, query_id, level, title, description, metric_snapshot, geo_label, geo_lat, geo_lng, created_at) VALUES (?,NULL,'elevated',?,?,?,?,?,?,?) RETURNING *`,
      [newId(), title, v.summary, snapshot, geoLabel, loc.lat, loc.lon, nowIso()]
    ).catch(() => []);
    if (rows[0]) await broadcast(env, "alert", { ...rows[0], metric_snapshot: JSON.parse(snapshot) }).catch(() => null);
  }
}

/** The record already held that a new non-armed record is the same incident as, by the AI's reading. */
async function duplicateOf(
  env: Env,
  articleId: string,
  v: { countryCode: string; eventDate: string; summary: string; place: string | null; masterCategory?: string | null; lat: number; lon: number; precision: string }
): Promise<DupCandidate | null> {
  const day = Date.parse(`${v.eventDate}T12:00:00Z`);
  const from = new Date(day - 3 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(day + 3 * 86_400_000).toISOString().slice(0, 10);
  const sits = await all<{ id: string; type: string; event_date: string; place: string | null; master_category: string | null; summary: string; lat: number; lon: number; precision: string }>(
    env.DB,
    `SELECT id, type, event_date, place, master_category, summary, lat, lon, precision FROM situation_events
      WHERE (country_code = ? OR (lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?)) AND event_date BETWEEN ? AND ? AND article_id != ? ORDER BY created_at DESC LIMIT 40`,
    [v.countryCode, ...nearBox(v.lat, v.lon), from, to, articleId]
  ).catch(() => []);
  const reps = await all<{ id: string; event_date: string; place: string | null; master_category: string | null; what_happened: string; lat: number; lon: number; geo_precision: string }>(
    env.DB,
    `SELECT id, event_date, place, master_category, what_happened, lat, lon, geo_precision FROM escalation_reports
      WHERE (country_code = ? OR (lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?)) AND substr(event_date, 1, 10) BETWEEN ? AND ? AND article_id != ? ORDER BY created_at DESC LIMIT 20`,
    [v.countryCode, ...nearBox(v.lat, v.lon), from, to, articleId]
  ).catch(() => []);
  // Only one row per already-merged incident (the rows that share a place and type are one incident).
  const seen = new Set<string>();
  const cands: DupCandidate[] = [];
  for (const r of sits) {
    const k = `${r.type}|${r.place ?? ""}|${r.lat.toFixed(2)},${r.lon.toFixed(2)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    cands.push({ id: r.id, kind: "situation", date: r.event_date, place: r.place, category: r.master_category, description: r.summary, lat: r.lat, lon: r.lon, precision: r.precision, type: r.type });
  }
  for (const r of reps) cands.push({ id: r.id, kind: "report", date: r.event_date.slice(0, 10), place: r.place, category: r.master_category, description: r.what_happened, lat: r.lat, lon: r.lon, precision: r.geo_precision });
  const near = plausibleCandidates({ lat: v.lat, lon: v.lon, precision: v.precision, description: v.summary }, cands);
  return sameIncident(env, { description: v.summary, date: v.eventDate, place: v.place, category: v.masterCategory ?? null }, near);
}

/** Humanitarian and political events of the last `days` days, with reports of the same event folded together. */
export async function getSituationEvents(env: Env, days = 7): Promise<SituationEvent[]> {
  await ensureSituationTable(env);
  const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const rows = await all<Record<string, unknown>>(env.DB, `SELECT * FROM situation_events WHERE event_date >= ? ORDER BY event_date DESC LIMIT 2000`, [since]);
  return groupSituationRows(
    rows.map((r) => ({
      id: String(r.id), articleId: String(r.article_id), url: String(r.url), domain: String(r.domain), title: String(r.title),
      type: String(r.type), category: r.category as SituationRow["category"], severity: Number(r.severity) as SituationRow["severity"],
      countryCode: String(r.country_code), countryName: String(r.country_name), place: (r.place as string | null) ?? null,
      lat: Number(r.lat), lon: Number(r.lon), precision: String(r.precision), eventDate: String(r.event_date),
      deaths: r.deaths == null ? null : Number(r.deaths), affected: r.affected == null ? null : Number(r.affected),
      summary: String(r.summary), quote: String(r.quote), confidence: String(r.confidence),
      taxonomy: asTaxonomyCode(r.taxonomy) ?? SITUATION_BY_ID[String(r.type)]?.taxonomy ?? null,
      incidentType: (r.incident_type as string | null | undefined) ?? null,
      masterCategory: asMasterCode(r.master_category) ?? masterOf(String(r.taxonomy ?? SITUATION_BY_ID[String(r.type)]?.taxonomy ?? ""), (r.incident_type as string | null) ?? null),
      manual: !!r.manual_at,
    }))
  );
}

/** The event (all its stored rows) a map pin stands for; the pin's id is one of its rows. */
export async function getSituationEvent(env: Env, id: string): Promise<SituationEvent | null> {
  await ensureSituationTable(env);
  const row = await first<{ event_date: string; country_code: string }>(env.DB, `SELECT event_date, country_code FROM situation_events WHERE id = ?`, [id]);
  if (!row) return null;
  const day = Date.parse(`${row.event_date}T12:00:00Z`);
  const from = new Date(day - 6 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(day + 6 * 86_400_000).toISOString().slice(0, 10);
  const rows = await all<Record<string, unknown>>(env.DB, `SELECT * FROM situation_events WHERE country_code = ? AND event_date BETWEEN ? AND ?`, [row.country_code, from, to]);
  const events = groupSituationRows(
    rows.map((r) => ({
      id: String(r.id), articleId: String(r.article_id), url: String(r.url), domain: String(r.domain), title: String(r.title),
      type: String(r.type), category: r.category as SituationRow["category"], severity: Number(r.severity) as SituationRow["severity"],
      countryCode: String(r.country_code), countryName: String(r.country_name), place: (r.place as string | null) ?? null,
      lat: Number(r.lat), lon: Number(r.lon), precision: String(r.precision), eventDate: String(r.event_date),
      deaths: r.deaths == null ? null : Number(r.deaths), affected: r.affected == null ? null : Number(r.affected),
      summary: String(r.summary), quote: String(r.quote), confidence: String(r.confidence),
      taxonomy: asTaxonomyCode(r.taxonomy) ?? null, incidentType: (r.incident_type as string | null) ?? null,
      masterCategory: asMasterCode(r.master_category), manual: !!r.manual_at,
    }))
  );
  return events.find((e) => e.ids.includes(id)) ?? null;
}

/** Admin: move an event's pin. Every row of the event moves, and nothing automatic moves it again. */
export async function relocateSituation(env: Env, id: string, to: { lat: number; lon: number; label: string | null; countryCode?: string | null; userId: string }): Promise<SituationEvent | null> {
  const ev = await getSituationEvent(env, id);
  if (!ev) return null;
  const code = to.countryCode ?? countryAt(to.lat, to.lon) ?? ev.countryCode;
  const marks = ev.ids.map(() => "?").join(",");
  await run(
    env.DB,
    `UPDATE situation_events SET country_code = ?, country_name = ?, place = ?, lat = ?, lon = ?, precision = 'place', manual_by = ?, manual_at = ? WHERE id IN (${marks})`,
    [code, countryName(code), to.label ?? ev.place, to.lat, to.lon, to.userId, nowIso(), ...ev.ids]
  );
  return getSituationEvent(env, id);
}

/** Admin: correct an event's category, subcategory, description or date. Fields left out keep their value. */
export async function editSituation(
  env: Env,
  id: string,
  edit: { masterCategory?: string | null; incidentType?: string | null; summary?: string | null; eventDate?: string | null; userId: string }
): Promise<SituationEvent | null> {
  const ev = await getSituationEvent(env, id);
  if (!ev) return null;
  const sets: string[] = [];
  const args: unknown[] = [];
  if (edit.masterCategory !== undefined) {
    sets.push("master_category = ?");
    args.push(asMasterCode(edit.masterCategory) ?? null);
  }
  if (edit.incidentType !== undefined) {
    const sub = edit.incidentType && SUBCATEGORY_CODES.includes(edit.incidentType) ? edit.incidentType : null;
    sets.push("incident_type = ?");
    args.push(sub);
    // A subcategory belongs to one category: choosing it sets the category too.
    if (sub && edit.masterCategory === undefined) {
      sets.push("master_category = ?");
      args.push(masterOfSub(sub));
    }
  }
  if (edit.summary && edit.summary.trim()) {
    sets.push("summary = ?");
    args.push(edit.summary.trim().slice(0, 2000));
  }
  if (edit.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(edit.eventDate)) {
    sets.push("event_date = ?, date_basis = 'stated'");
    args.push(edit.eventDate);
  }
  if (!sets.length) return ev;
  await run(env.DB, `UPDATE situation_events SET ${sets.join(", ")}, manual_by = ?, manual_at = ? WHERE id IN (${ev.ids.map(() => "?").join(",")})`, [...args, edit.userId, nowIso(), ...ev.ids]);
  return getSituationEvent(env, id);
}

/** Admin: take an event off the map (not an incident, or wrong). */
export async function removeSituation(env: Env, id: string): Promise<SituationEvent | null> {
  const ev = await getSituationEvent(env, id);
  if (!ev) return null;
  await run(env.DB, `DELETE FROM situation_events WHERE id IN (${ev.ids.map(() => "?").join(",")})`, ev.ids);
  return ev;
}

// ── Incidents ────────────────────────────────────────────────────────────

export interface StoredReport {
  id: string;
  articleId: string;
  incidentId: string | null;
  countryCode: string;
  countryName: string;
  place: string | null;
  admin1: string | null;
  lat: number;
  lon: number;
  geoPrecision: GeoPrecision;
  geoMethod: string;
  geoLabel: string | null;
  eventDate: string;
  dateBasis: string;
  actors: string[];
  indicators: VerifiedIndicator[];
  fatalities: number | null;
  trajectory: Trajectory;
  trajectoryReason: string | null;
  whatHappened: string;
  significance: string | null;
  confidence: Confidence;
  notes: string[];
  excerpt: string | null;
  /** Taxonomy category codes (null for reports coded before categories existed). */
  taxonomy: TaxonomyCode | null;
  taxonomySecondary: TaxonomyCode[];
  /** Master taxonomy (lib/incidentTypes.ts): primary category and subcategory ("NSAG-06"), or null. */
  masterCategory: MasterCode | null;
  incidentType: string | null;
  // from the article row
  url: string;
  title: string | null;
  domain: string;
  publishedAt: string | null;
  textBasis: string | null;
}

interface ReportDbRow {
  id: string; article_id: string; incident_id: string | null; country_code: string; country_name: string; place: string | null; admin1: string | null;
  lat: number; lon: number; geo_precision: GeoPrecision; geo_method: string; geo_label: string | null; event_date: string; date_basis: string;
  actors: string; indicators: string; fatalities: number | null; trajectory: Trajectory; trajectory_reason: string | null; what_happened: string;
  significance: string | null; confidence: Confidence; notes: string; excerpt: string | null; taxonomy?: string | null; taxonomy_secondary?: string | null; incident_type?: string | null; master_category?: string | null;
  url: string; title: string | null; domain: string; published_at: string | null; text_basis: string | null;
}

function parseJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

function toStoredReport(r: ReportDbRow): StoredReport {
  return {
    id: r.id, articleId: r.article_id, incidentId: r.incident_id, countryCode: r.country_code, countryName: r.country_name, place: r.place, admin1: r.admin1,
    lat: r.lat, lon: r.lon, geoPrecision: r.geo_precision, geoMethod: r.geo_method, geoLabel: r.geo_label, eventDate: r.event_date, dateBasis: r.date_basis,
    actors: parseJson<string[]>(r.actors, []), indicators: parseJson<VerifiedIndicator[]>(r.indicators, []), fatalities: r.fatalities, trajectory: r.trajectory,
    trajectoryReason: r.trajectory_reason, whatHappened: r.what_happened, significance: r.significance, confidence: r.confidence, notes: parseJson<string[]>(r.notes, []),
    excerpt: r.excerpt, url: r.url, title: r.title, domain: r.domain, publishedAt: r.published_at, textBasis: r.text_basis,
    taxonomy: asTaxonomyCode(r.taxonomy) ?? classifyText(r.what_happened).codes[0] ?? null,
    taxonomySecondary: parseJson<string[]>(r.taxonomy_secondary ?? null, []).map(asTaxonomyCode).filter((c): c is TaxonomyCode => !!c),
    incidentType: r.incident_type ?? null,
    masterCategory: asMasterCode(r.master_category) ?? masterOf(asTaxonomyCode(r.taxonomy) ?? classifyText(r.what_happened).codes[0] ?? null, r.incident_type ?? null),
  };
}

const REPORT_SELECT = `SELECT r.*, a.url, a.title, a.domain, a.published_at, a.text_basis FROM escalation_reports r JOIN escalation_articles a ON a.id = r.article_id`;

/**
 * Is this report's event inside the active window (the last two days; four for a severe event)?
 *
 * Two checks, because an event date is only known to the day:
 *   - the article was published within the window — an article older than
 *     that cannot be reporting something that happened inside it;
 *   - the event's own date (the day the article gives, or the publication
 *     day when it gives none) is today or yesterday.
 * So a marker stands for something reported in the last two days as having
 * happened within them; older events never count, however recently they were
 * written about — except in areas under internet restrictions
 * (COMMS_RESTRICTED_AREAS, or a country IODA measures as degraded), where the
 * event may be up to seven days old because news gets out late; the report
 * must still be fresh. A severe event (SEVERE_WINDOW_HOURS: a toll of
 * MASS_CASUALTY_THRESHOLD or more, or a critical-tier indicator) stays for
 * four days.
 */
export function isSevere(report: { fatalities?: number | null; indicators?: { id: string }[] }): boolean {
  if ((report.fatalities ?? 0) >= MASS_CASUALTY_THRESHOLD) return true;
  return (report.indicators ?? []).some((i) => INDICATOR_BY_ID[i.id as IndicatorId]?.tier === "critical");
}

/** A report's notes, plus one saying why an event older than the usual window still counts, when it does. */
export function lateReportNotes(r: { countryCode: string; admin1: string | null; place: string | null; eventDate: string; notes: string[] }, geoLabel: string | null, now: Date = new Date()): string[] {
  const ageHours = (now.getTime() - Date.parse(`${r.eventDate}T00:00:00Z`)) / 3600_000;
  if (!(ageHours > ACTIVE_WINDOW_HOURS + 24)) return r.notes;
  const why = restrictionFor({ countryCode: r.countryCode, admin1: r.admin1, place: r.place, geoLabel }, degradedCountries);
  return why ? [...r.notes, `Reported late from an area under ${why}: the event is older than the usual two days and still counts.`] : r.notes;
}

/** Countries IODA measures as degraded, set at the start of each pipeline tick (lib/commsRestrictions.ts). */
let degradedCountries = new Set<string>();
/** Test hook. */
export function setDegradedCountries(codes: Iterable<string>): void {
  degradedCountries = new Set(codes);
}

export function isLive(report: { eventDate: string; publishedAt?: string | null; fatalities?: number | null; indicators?: { id: string }[] } & Partial<RestrictionReport>, now: Date): boolean {
  const window = isSevere(report) ? SEVERE_WINDOW_HOURS : ACTIVE_WINDOW_HOURS;
  const start = Date.parse(`${report.eventDate}T00:00:00Z`);
  if (!Number.isFinite(start)) return false;
  // Under internet restrictions news gets out late, so the event may be up to a week old; the report itself must
  // still be fresh (the publication check below is unchanged).
  const restricted = report.countryCode ? restrictionFor(report as RestrictionReport, degradedCountries) !== null : false;
  const eventWindow = restricted ? Math.max(window, RESTRICTED_WINDOW_HOURS) : window;
  if (now.getTime() - start > (eventWindow + 24) * 3600_000) return false;
  const published = report.publishedAt ? Date.parse(report.publishedAt) : NaN;
  if (Number.isFinite(published) && now.getTime() - published > window * 3600_000) return false;
  return true;
}

/** Region key for grouping — the resolved region's canonical name when the
 *  gazetteer knows it ("Tigray Region" and "Tigray" are one region). */
export function regionKeyOf(countryCode: string, admin1: string | null | undefined): string {
  if (!admin1) return "";
  const known = lookupKnownPlace(countryCode, admin1);
  return looseKey(known?.name ?? admin1);
}

export interface IncidentAnchor {
  id: string;
  countryCode: string;
  regionKey: string;
  lat: number;
  lon: number;
  geoPrecision: GeoPrecision;
  reportCount: number;
  /** An admin set this incident's position by hand. It then takes only reports located within CLUSTER_RADIUS_KM
   *  of that spot: a report naming just the region, or a place elsewhere in it, opens or joins its own incident,
   *  so a pinned Badme incident cannot take in fighting reported at Irob and keep showing Badme. */
  pinned?: boolean;
  /** The place the incident is at, for telling two nearby fronts apart (Tsorona and Irob are 45 km apart). */
  label?: string | null;
}

/** Two named places further apart than this are separate incidents, even within CLUSTER_RADIUS_KM. */
export const DISTINCT_PLACE_KM = 20;
const placeKey = (label: string | null | undefined) => looseKey((label ?? "").split(",")[0]);

const isPointLevel = (p: GeoPrecision) => p === "place" || p === "approximate";

/** Which existing incident a report belongs to, or null to open a new one.
 *  Never crosses a country border.
 *    - A report with a located place joins an incident anchored within
 *      CLUSTER_RADIUS_KM, or a region-level incident for the same region
 *      (which it then makes more specific).
 *    - A report that names only a region joins that region's incident.
 *    - A report that names only the country joins that country's
 *      country-level incident. */
/** Reports this close together with no place name between them are the same spot. */
export const SAME_SPOT_KM = 5;

/**
 * Which incident a report belongs to. Incidents are NOT grouped: one incident is one event at one place. Reports
 * join an incident only when they report the same place, so several outlets covering one event add their sources
 * to one alert, but fighting at Irob and fighting at Tsorona, or two towns in one state, are always separate.
 *   - a located report joins the incident at the same named place (within CLUSTER_RADIUS_KM, for spelling and
 *     geocoding drift), or one within SAME_SPOT_KM when either has no name;
 *   - a report naming only a region joins only the incident for that region (never one at a town in it);
 *   - a report naming only the country joins only that country's country-level incident.
 */
export function assignIncident(report: Pick<StoredReport, "countryCode" | "admin1" | "lat" | "lon" | "geoPrecision" | "geoLabel">, incidents: IncidentAnchor[]): string | null {
  const sameCountry = incidents.filter((i) => i.countryCode === report.countryCode);
  const regionKey = report.geoPrecision === "region" && !report.admin1 ? looseKey(report.geoLabel ?? "") : regionKeyOf(report.countryCode, report.admin1);

  if (isPointLevel(report.geoPrecision)) {
    const mine = placeKey(report.geoLabel);
    const near = sameCountry
      .filter((i) => isPointLevel(i.geoPrecision))
      .map((i) => ({ i, d: distanceKm(report.lat, report.lon, i.lat, i.lon) }))
      .filter((x) => {
        const theirs = placeKey(x.i.label);
        if (mine && theirs) return mine === theirs && x.d <= CLUSTER_RADIUS_KM;
        return x.d <= SAME_SPOT_KM;
      })
      .sort((a, b) => a.d - b.d)[0];
    return near?.i.id ?? null;
  }
  if (report.geoPrecision === "region") {
    if (!regionKey) return null;
    const matches = sameCountry.filter((i) => i.geoPrecision === "region" && i.regionKey === regionKey && !i.pinned).sort((a, b) => b.reportCount - a.reportCount);
    return matches[0]?.id ?? null;
  }
  return sameCountry.find((i) => i.geoPrecision === "country")?.id ?? null;
}

export interface IncidentSourceRef {
  n: number;
  url: string;
  title: string | null;
  domain: string;
  publishedAt: string | null;
  textBasis: string | null;
}

export interface IncidentIndicator {
  id: IndicatorId;
  label: string;
  tier: string;
  evidence: { quote: string; source: number }[];
}

export interface IncidentComputed {
  level: EscalationLevel;
  criteriaMet: string[];
  notes: string[];
  indicators: IncidentIndicator[];
  sources: IncidentSourceRef[];
  actors: string[];
  places: string[];
  fatalitiesMax: number | null;
  /** The incident's categories: the commonest primary among its reports first, then the rest. */
  categories: TaxonomyCode[];
  /** Master taxonomy (lib/incidentTypes.ts): the commonest primary category among its reports, and their subcategories
   *  in that category, the commonest first. */
  masterCategory: MasterCode | null;
  incidentTypes: string[];
  /** Humanitarian or NGO staff, premises or convoys involved (lib/aidWorkers.ts): alerted with its own sound. */
  aidWorkers: boolean;
  /** An abduction, which always escalates. */
  abduction: boolean;
  location: { lat: number; lon: number; precision: GeoPrecision; label: string | null; admin1: string | null; method: string };
  firstEventDate: string;
  lastEventDate: string;
  contentHash: string;
  synthesisSources: SynthesisSource[];
}

const PRECISION_RANK: Record<GeoPrecision, number> = { place: 3, approximate: 2, region: 1, country: 0 };

/** Everything about an incident that follows mechanically from its live
 *  reports: level and criteria, the indicator list with quotes and source
 *  numbers, the source list, and the marker position. Pure — covered by
 *  test/incidents.test.ts. */
/** The categories that can raise an escalation alert: armed groups, state forces, intercommunal and political
 *  violence. Protests, accidents, natural hazards and health are mapped as pins only. Crime escalates only when it is
 *  deadly (5 or more killed — "gunmen kill 12 villagers" is often banditry read as crime); a robbery with a shoot-out
 *  stays a pin. Uncategorised (older) reports keep the old behaviour. */
export const ESCALATING_CATEGORIES = new Set(["NSAG", "STF", "ICV", "POL"]);
export const escalates = (m: string | null | undefined, deaths = 0) => !m || ESCALATING_CATEGORIES.has(m) || (m === "CRM" && deaths >= NOTABLE_FATALITY_THRESHOLD);

export function computeIncident(live: StoredReport[]): IncidentComputed {
  // Sources: one per article, newest first, numbered from 1.
  const byArticle = new Map<string, StoredReport>();
  for (const r of [...live].sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""))) if (!byArticle.has(r.articleId)) byArticle.set(r.articleId, r);
  // A post on X shows as "X @handle (who the account is)" (data/xAccountLeans.ts).
  const sources: IncidentSourceRef[] = [...byArticle.values()].map((r, i) => ({ n: i + 1, url: r.url, title: r.title, domain: xSourceName(r.url) ?? r.domain, publishedAt: r.publishedAt, textBasis: r.textBasis }));
  const sourceNumber = new Map<string, number>([...byArticle.keys()].map((id, i) => [id, i + 1]));

  // Independent sources: one per publisher — and syndicated copies of the
  // same wire story (identical supporting quotes on different sites) count
  // as ONE source, so a single agency report republished by three outlets
  // is not mistaken for three-way corroboration.
  //
  // The same goes for one story under one headline on two sites. An
  // aggregator often adds a prefix ("Sudan: ...") and trims the summary, so
  // the headline is compared from its end and the summary from its start.
  const quoteOwner = new Map<string, string>();
  const sourceKeyOf = new Map<string, string>();
  const stories: { title: string; opening: string; owner: string }[] = [];
  for (const r of [...live].sort((a, b) => (a.publishedAt ?? "").localeCompare(b.publishedAt ?? ""))) {
    const quotes = r.indicators.map((i) => normalizeForMatch(i.quote)).filter((q) => q.length >= 40);
    const title = normalizeForMatch(r.title ?? "");
    // Headline-only reports keep "headline. summary" as their excerpt.
    const opening = r.textBasis === HEADLINE_TEXT_BASIS && title ? normalizeForMatch(r.excerpt ?? "").slice(title.length).trim().slice(0, 60) : "";
    const sameStory = stories.find(
      (s) =>
        (title.length >= 25 && s.title.length >= 25 && (title.endsWith(s.title) || s.title.endsWith(title))) ||
        (opening.length >= 60 && opening === s.opening)
    );
    const owner = quotes.map((q) => quoteOwner.get(q)).find((o): o is string => !!o) ?? sameStory?.owner ?? r.domain;
    for (const q of quotes) if (!quoteOwner.has(q)) quoteOwner.set(q, owner);
    stories.push({ title, opening, owner });
    sourceKeyOf.set(r.id, owner);
  }

  // Only conflict escalates (13 Dec 2026): a robbery with a shoot-out, a protest, an accident, a flood or an outbreak
  // is a teardrop pin, never an Elevated or Critical alert, whatever indicator the reading attached to it.
  // Abductions always escalate, and anything involving aid or NGO staff is always flagged (13 Dec 2026).
  const current = live.filter((r) => r.trajectory !== "de-escalation");
  const abduction = current.some((r) => isAbduction(r.incidentType, r.whatHappened));
  const aidWorkers = current.some((r) => involvesAidWorkers(r.whatHappened, r.actors.join("; ")));
  const deadliest = Math.max(0, ...live.map((r) => r.fatalities ?? 0));
  const conflictRelevant = (r: StoredReport) => escalates(r.masterCategory, deadliest) || isAbduction(r.incidentType, r.whatHappened);
  const decided = decideLevel(
    live.map((r) => ({
      sourceKey: sourceKeyOf.get(r.id) ?? r.domain,
      indicators: conflictRelevant(r) ? r.indicators.map((i) => i.id) : [],
      fatalities: conflictRelevant(r) ? r.fatalities : null,
      trajectory: r.trajectory,
      confidence: r.confidence,
    }))
  );
  // Still a real event on the map, at Watch.
  let decision = decided.level === "none" && live.some((r) => r.indicators.length && r.trajectory !== "de-escalation") ? { ...decided, level: "watch" as const } : decided;
  if ((abduction || aidWorkers) && decision.level !== "critical") {
    const why = [abduction && "an abduction reported", aidWorkers && "humanitarian or NGO staff, premises or convoys involved"].filter(Boolean).join("; ");
    decision = { ...decision, level: "elevated" as const, criteriaMet: [...decision.criteriaMet, `${why.charAt(0).toUpperCase()}${why.slice(1)} — always flagged.`] };
  }

  const indicatorMap = new Map<IndicatorId, IncidentIndicator>();
  for (const r of live) {
    if (r.trajectory === "de-escalation") continue;
    for (const ind of r.indicators) {
      const def = INDICATOR_BY_ID[ind.id];
      if (!def) continue;
      let entry = indicatorMap.get(ind.id);
      if (!entry) indicatorMap.set(ind.id, (entry = { id: ind.id, label: def.label, tier: def.tier, evidence: [] }));
      const n = sourceNumber.get(r.articleId)!;
      if (!entry.evidence.some((e) => e.source === n)) entry.evidence.push({ quote: ind.quote, source: n });
    }
  }
  const tierOrder = { critical: 0, posture: 1, contextual: 2 } as Record<string, number>;
  const indicators = [...indicatorMap.values()].sort((a, b) => tierOrder[a.tier] - tierOrder[b.tier] || b.evidence.length - a.evidence.length);

  // Marker position: the most specific location named, and among equally
  // specific ones the place most reports name (ties to the most recent).
  const bestRank = Math.max(...live.map((r) => PRECISION_RANK[r.geoPrecision]));
  const best = live.filter((r) => PRECISION_RANK[r.geoPrecision] === bestRank);
  const counts = new Map<string, { count: number; latest: string; report: StoredReport }>();
  for (const r of best) {
    const key = looseKey(r.geoLabel ?? "") || "_";
    const c = counts.get(key);
    if (!c) counts.set(key, { count: 1, latest: r.eventDate, report: r });
    else {
      c.count++;
      if (r.eventDate > c.latest) {
        c.latest = r.eventDate;
        c.report = r;
      }
    }
  }
  const anchor = [...counts.values()].sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest))[0].report;
  const admin1 = anchor.admin1 ? (lookupKnownPlace(anchor.countryCode, anchor.admin1)?.name ?? anchor.admin1) : (live.find((r) => r.admin1)?.admin1 ?? null);

  const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))];
  const dates = live.map((r) => r.eventDate).sort();
  const fatalities = live.map((r) => r.fatalities).filter((f): f is number => f != null);

  const synthesisSources: SynthesisSource[] = live
    .slice()
    .sort((a, b) => (sourceNumber.get(a.articleId)! - sourceNumber.get(b.articleId)!))
    .slice(0, 8)
    .map((r) => ({
      n: sourceNumber.get(r.articleId)!,
      // A post on X is named with its account and who that account is (data/xAccountLeans.ts).
      domain: xSourceName(r.url) ?? r.domain,
      title: r.title ?? "(untitled)",
      publishedAt: r.publishedAt,
      eventDate: r.eventDate,
      place: r.geoLabel ?? r.place,
      actors: r.actors,
      indicators: r.indicators.map((i) => ({ label: i.label, quote: i.quote })),
      fatalities: r.fatalities,
      whatHappened: r.whatHappened,
      significance: r.significance,
      trajectoryReason: r.trajectoryReason,
      confidence: r.confidence,
      excerpt: (r.excerpt ?? "").slice(0, 700),
    }));

  return {
    level: decision.level,
    criteriaMet: decision.criteriaMet,
    notes: decision.notes,
    indicators,
    sources,
    actors: uniq(live.flatMap((r) => r.actors)).slice(0, 12),
    places: uniq(live.map((r) => r.geoLabel ?? r.place)),
    fatalitiesMax: fatalities.length ? Math.max(...fatalities) : null,
    categories: incidentCategories(live),
    masterCategory: incidentMaster(live),
    incidentTypes: incidentTypesOf(live),
    aidWorkers,
    abduction,
    location: { lat: anchor.lat, lon: anchor.lon, precision: anchor.geoPrecision, label: anchor.geoLabel, admin1, method: anchor.geoMethod },
    firstEventDate: dates[0],
    lastEventDate: dates[dates.length - 1],
    contentHash: hashId(`${decision.level}|${live.map((r) => r.id).sort().join(",")}`),
    synthesisSources,
  };
}

/** An incident's primary category: the one most of its reports give. */
export function incidentMaster(reports: { masterCategory?: MasterCode | null }[]): MasterCode | null {
  const n = new Map<MasterCode, number>();
  for (const r of reports) if (r.masterCategory) n.set(r.masterCategory, (n.get(r.masterCategory) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** An incident's subcategories from its reports, the commonest first, only those of its primary category. */
export function incidentTypesOf(reports: { masterCategory?: MasterCode | null; incidentType?: string | null }[]): string[] {
  const main = incidentMaster(reports);
  const n = new Map<string, number>();
  for (const r of reports) if (r.incidentType && r.masterCategory === main) n.set(r.incidentType, (n.get(r.incidentType) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** An incident's categories from its reports: primaries by how many reports give them, then secondaries. */
export function incidentCategories(reports: { taxonomy?: TaxonomyCode | null; taxonomySecondary?: TaxonomyCode[] }[]): TaxonomyCode[] {
  const n = new Map<TaxonomyCode, number>();
  for (const r of reports) if (r.taxonomy) n.set(r.taxonomy, (n.get(r.taxonomy) ?? 0) + 10);
  for (const r of reports) for (const c of r.taxonomySecondary ?? []) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** "Mekelle, Tigray" / "Tigray" / null (country-level). */
export function locationLabel(loc: IncidentComputed["location"]): string | null {
  if (loc.precision === "country") return null;
  if (loc.precision === "region") return loc.label ?? loc.admin1;
  if (loc.label && loc.admin1 && looseKey(loc.label) !== looseKey(loc.admin1)) return `${loc.label}, ${loc.admin1}`;
  return loc.label ?? loc.admin1;
}

const stripCitations = (s: string | null | undefined) => (s ?? "").replace(/\s*\[\d+\]/g, "").replace(/\s+/g, " ").trim();

async function broadcast(env: Env, type: string, payload: unknown) {
  const id = env.LIVE_FEED.idFromName("global");
  await env.LIVE_FEED.get(id).fetch("http://live-feed/broadcast", {
    method: "POST",
    body: JSON.stringify({ type, payload, ownerIds: [] }), // house signal — admins only over the live socket; everyone can still poll the REST endpoints
  });
}

interface IncidentDbRow {
  id: string; country_code: string; country_name: string; region_key: string; location_label: string | null; admin1: string | null; lat: number; lon: number;
  geo_precision: GeoPrecision; level: EscalationLevel; status: string; headline: string | null; summary: string | null; assessment: string | null;
  outlook: string | null; caveats: string | null; advice?: string | null; detail: string; content_hash: string | null; state_hash: string | null; synthesis_model: string | null; alerted_level: string | null;
  alert_id: string | null; first_event_date: string | null; last_event_date: string | null; created_at: string; updated_at: string;
  keep_until?: string | null; manual_lat?: number | null; manual_lon?: number | null; manual_label?: string | null; manual_admin1?: string | null; manual_by?: string | null; manual_at?: string | null;
}

/**
 * One-off repair for reports coded before the event-description rule
 * (lib/eventPlace.ts) existed: any report from the last three days whose
 * place is not named in its own description of the event, where that
 * description names one other town or region, is moved there and released
 * from its incident. The next steps of the same tick re-file it — into the
 * incident at its true location — and close any incident left with no
 * reports, resolving its alert. This is how a strike on Riyadh that had been
 * placed at the story's dateline (Dubai) is put back in Riyadh.
 *
 * Second version: the first one also moved places the story itself reported
 * on (an attack on Dammam's airport, in a story whose description named
 * Riyadh) — those moves are undone, and a report whose description names a
 * site inside its town (King Fahd International Airport, in Dammam) is placed
 * at the site.
 */
const RELOCATION_KEY = "relocated_by_evidence_v2";
/** The note the first version left on a report it moved away from a place that was not the dateline. */
const PASSING_MOVE_RX = /^Located at .+, the place the event's own description names, not (.+)\.$/;

const COUNTRY_CORRECTION_KEY = "country_correction_v2";

/** Capitals of the countries most often misplaced by the model. */
const CAPITALS: Record<string, string> = { SD: "khartoum", ET: "addis ababa", EG: "cairo", SS: "juba", SO: "mogadishu", ER: "asmara", LY: "tripoli", SA: "riyadh", CD: "kinshasa", NG: "abuja", KE: "nairobi", UG: "kampala" };

/**
 * One-time re-reading of stored articles whose recorded country or place
 * contradicts their own headline (a story about Ethiopia recorded in Sudan's
 * capital). Their reports are removed and the articles are made fresh again,
 * so the AI reads them once more on the normal reading path — the opening
 * paragraphs for major events — and the corrected rules apply.
 */
/** Once per change of rules: every report behind an incident on the map, and every report of the last week, is
 *  cleared with its article, so the article is read again, in full, under the current rules (place and date from the
 *  body, channel names never places, claims folded into the attack, old events dropped) when it is next among the
 *  candidates. Incidents left without reports are taken off the map. Nothing has to be removed by hand. */
const RECHECK_KEY = "recheck_2026_11_23";
export async function recheckUnderNewRules(env: Env): Promise<number> {
  if ((await getState(env, RECHECK_KEY)) === "1") return 0;
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const rows = await all<{ article_id: string }>(
    env.DB,
    `SELECT DISTINCT r.article_id FROM escalation_reports r
     LEFT JOIN escalation_incidents i ON i.id = r.incident_id
     WHERE i.status = 'active' OR r.created_at >= ?`,
    [since]
  );
  for (let i = 0; i < rows.length; i += 50) {
    const ids = rows.slice(i, i + 50).map((r) => r.article_id);
    const marks = ids.map(() => "?").join(",");
    await run(env.DB, `DELETE FROM escalation_reports WHERE article_id IN (${marks})`, ids);
    await run(env.DB, `DELETE FROM escalation_articles WHERE id IN (${marks})`, ids);
  }
  await run(env.DB, `UPDATE escalation_incidents SET status = 'dismissed', updated_at = ? WHERE status = 'active' AND NOT EXISTS (SELECT 1 FROM escalation_reports r WHERE r.incident_id = escalation_incidents.id)`, [nowIso()]);
  await setState(env, RECHECK_KEY, "1");
  console.log(`[escalation] re-reading ${rows.length} article(s) under the current rules`);
  return rows.length;
}

/**
 * Once (22 Dec 2026): the X posts collected so far were read by fetching x.com, which serves no text without
 * JavaScript, so each was rejected or left unreadable. They are cleared so they are read again from their own text.
 */
export async function rereadXPosts(env: Env): Promise<number> {
  const KEY = "x_posts_reread_v1";
  if ((await getState(env, KEY)) === "1") return 0;
  const res = await env.DB.prepare(`DELETE FROM escalation_articles WHERE domain IN ('x.com', 'twitter.com') AND status IN ('rejected', 'unreadable', 'error')`).run();
  await setState(env, KEY, "1");
  const n = res.meta?.changes ?? 0;
  console.log(`[escalation] re-reading ${n} X post(s) from their own text`);
  return n;
}

export async function correctStoredCountries(env: Env): Promise<number> {
  if ((await getState(env, COUNTRY_CORRECTION_KEY)) === "1") return 0;
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const rows = await all<{ id: string; country_code: string; place: string | null; title: string | null }>(
    env.DB,
    `SELECT r.id, r.country_code, r.place, a.title FROM escalation_reports r JOIN escalation_articles a ON a.id = r.article_id WHERE r.created_at >= ? AND a.title IS NOT NULL`,
    [since]
  );
  const articles = new Set<string>();
  for (const r of rows) {
    const titleNorm = normalizeName(r.title ?? "");
    const titleCountry = locateText((r.title ?? "").replace(/\s*\(Telegram:[^)]*\)\s*$/, ""))?.countryCode ?? null;
    const placeInTitle = !!r.place && titleNorm.includes(normalizeName(r.place));
    const wrongCountry = !!titleCountry && titleCountry !== r.country_code && !placeInTitle;
    const unnamedCapital = !!r.place && !placeInTitle && CAPITALS[r.country_code] === normalizeName(r.place);
    if (wrongCountry || unnamedCapital) articles.add(r.id);
  }
  // Keyed by report id, so resolve each report's article and clear it.
  let fixed = 0;
  for (const reportId of articles) {
    const row = await first<{ article_id: string }>(env.DB, "SELECT article_id FROM escalation_reports WHERE id = ?", [reportId]);
    if (!row) continue;
    await run(env.DB, "DELETE FROM escalation_reports WHERE article_id = ?", [row.article_id]);
    await run(env.DB, "DELETE FROM escalation_articles WHERE id = ?", [row.article_id]);
    fixed++;
  }
  await setState(env, COUNTRY_CORRECTION_KEY, "1");
  if (fixed > 0) console.log(`[escalation] queued ${fixed} stored article(s) for a fresh reading: their recorded country or place contradicted the headline`);
  return fixed;
}

export async function relocateRecentReports(env: Env): Promise<number> {
  if ((await getState(env, RELOCATION_KEY)) === "1") return 0;
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const rows = (await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.created_at >= ? AND (r.incident_id IS NULL OR r.incident_id != 'stale')`, [since])).map(toStoredReport);
  const budget: GeocodeBudget = { remaining: 4 };
  let moved = 0;
  for (const r of rows) {
    // Undo a first-version move away from a town the story itself reported on.
    const undone = r.notes.map((n) => PASSING_MOVE_RX.exec(n)?.[1]).find(Boolean);
    const back = undone ? locateText(undone) : null;
    const start = back && back.precision !== "country" ? { countryCode: back.countryCode, place: back.precision === "place" ? back.label : null, admin1: back.precision === "region" ? back.label : null } : null;
    const notes = start ? r.notes.filter((n) => !PASSING_MOVE_RX.test(n)) : r.notes;
    const from = start ?? { countryCode: r.countryCode, place: r.place, admin1: r.admin1 };
    const refined = placeFromEvidence({ ...from, evidence: [r.whatHappened, ...r.indicators.map((i) => i.quote)], filedFrom: datelinePlaces(r.excerpt ?? "") });
    const fix = refined ?? (start ? { ...start, note: `Returned to ${start.place ?? start.admin1}, which the story itself reports on.` } : null);
    if (!fix) continue;
    r.notes = notes;
    const loc = await resolvePlace(env, { countryCode: fix.countryCode, place: fix.place, admin1: fix.admin1, modelLat: null, modelLon: null }, budget);
    await run(
      env.DB,
      `UPDATE escalation_reports SET country_code = ?, country_name = ?, place = ?, admin1 = ?, lat = ?, lon = ?, geo_precision = ?, geo_method = ?, geo_label = ?, notes = ?, incident_id = NULL WHERE id = ?`,
      [fix.countryCode, countryName(fix.countryCode), fix.place, fix.admin1, loc.lat, loc.lon, loc.precision, loc.method, loc.label, JSON.stringify([...r.notes, fix.note]), r.id]
    );
    moved++;
  }
  await setState(env, RELOCATION_KEY, "1");
  if (moved > 0) console.log(`[escalation] moved ${moved} report(s) to the place their own description names`);
  return moved;
}

/** Brings back reports parked as stale, and incidents expired, that are live
 *  again — after a widened window, or because a severe event's longer window
 *  covers them. Only the last week is looked at. */
async function reviveLive(env: Env): Promise<void> {
  const now = new Date();
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const stale = (await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.incident_id = 'stale' AND r.created_at >= ?`, [since])).map(toStoredReport);
  for (const r of stale) if (isLive(r, now)) await run(env.DB, "UPDATE escalation_reports SET incident_id = NULL WHERE id = ?", [r.id]);

  const expired = await all<{ id: string }>(env.DB, "SELECT id FROM escalation_incidents WHERE status = 'expired' AND updated_at >= ?", [since]);
  for (const inc of expired) {
    const reports = (await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.incident_id = ?`, [inc.id])).map(toStoredReport);
    if (reports.some((r) => isLive(r, now))) await run(env.DB, "UPDATE escalation_incidents SET status = 'active', updated_at = ? WHERE id = ?", [nowIso(), inc.id]);
  }
}

async function assignNewReports(env: Env): Promise<void> {
  await reviveLive(env);
  const unassigned = (await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.incident_id IS NULL ORDER BY r.created_at`)).map(toStoredReport);
  if (unassigned.length === 0) return;
  const rows = await all<IncidentDbRow & { report_count: number }>(
    env.DB,
    `SELECT i.*, (SELECT COUNT(*) FROM escalation_reports r WHERE r.incident_id = i.id) AS report_count FROM escalation_incidents i WHERE i.status = 'active'`
  );
  const anchors: IncidentAnchor[] = rows.map((i) => ({ id: i.id, countryCode: i.country_code, regionKey: i.region_key, lat: i.lat, lon: i.lon, geoPrecision: i.geo_precision, reportCount: i.report_count, pinned: i.manual_lat != null, label: i.location_label }));

  // Most specifically located first, so a vaguer report joins the incident a
  // precise one has already anchored rather than the other way round.
  unassigned.sort((a, b) => PRECISION_RANK[b.geoPrecision] - PRECISION_RANK[a.geoPrecision]);
  const now = new Date();
  for (const r of unassigned) {
    if (!isLive(r, now)) {
      // Too old to open or extend an incident; park it so it is not re-examined every tick.
      await run(env.DB, "UPDATE escalation_reports SET incident_id = 'stale' WHERE id = ?", [r.id]);
      continue;
    }
    let incidentId = assignIncident(r, anchors) ?? (await sameIncidentAs(env, r, anchors).catch(() => null));
    if (!incidentId) {
      incidentId = newId();
      const regionKey = r.geoPrecision === "region" && !r.admin1 ? looseKey(r.geoLabel ?? "") : regionKeyOf(r.countryCode, r.admin1);
      const ts = nowIso();
      await run(
        env.DB,
        `INSERT INTO escalation_incidents (id, country_code, country_name, region_key, location_label, admin1, lat, lon, geo_precision, level, status, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?, 'none', 'active', ?, ?)`,
        [incidentId, r.countryCode, r.countryName, regionKey, r.geoLabel, r.admin1, r.lat, r.lon, r.geoPrecision, ts, ts]
      );
      anchors.push({ id: incidentId, countryCode: r.countryCode, regionKey, lat: r.lat, lon: r.lon, geoPrecision: r.geoPrecision, reportCount: 0, label: r.geoLabel });
    }
    const anchor = anchors.find((a) => a.id === incidentId)!;
    anchor.reportCount++;
    // A located report makes a region-level incident more specific.
    if (isPointLevel(r.geoPrecision) && !isPointLevel(anchor.geoPrecision)) {
      anchor.lat = r.lat;
      anchor.lon = r.lon;
      anchor.geoPrecision = r.geoPrecision;
    }
    await run(env.DB, "UPDATE escalation_reports SET incident_id = ? WHERE id = ?", [incidentId, r.id]);
  }
}

/**
 * The active incident a report describes when the place rules found none: two outlets often place one attack at
 * different levels (a town and its state) or under different names, so the AI reads the report against the other
 * incidents of the country in the days around it (lib/duplicateCheck.ts).
 */
async function sameIncidentAs(env: Env, r: StoredReport, anchors: IncidentAnchor[]): Promise<string | null> {
  // Incidents of the same country, or across a border nearby (an attack on a ship placed at Djibouti by one outlet
  // and at Zeila by another).
  const [la0, la1, lo0, lo1] = nearBox(r.lat, r.lon);
  const ids = anchors.filter((a) => a.countryCode === r.countryCode || (a.lat >= la0 && a.lat <= la1 && a.lon >= lo0 && a.lon <= lo1)).map((a) => a.id);
  if (!ids.length) return null;
  const day = Date.parse(`${r.eventDate.slice(0, 10)}T12:00:00Z`);
  const from = new Date(day - 3 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(day + 3 * 86_400_000).toISOString().slice(0, 10);
  const rows = await all<{ incident_id: string; event_date: string; place: string | null; admin1: string | null; master_category: string | null; incident_type: string | null; fatalities: number | null; actors: string; what_happened: string; lat: number; lon: number; geo_precision: string }>(
    env.DB,
    `SELECT incident_id, event_date, place, admin1, master_category, incident_type, fatalities, actors, what_happened, lat, lon, geo_precision FROM escalation_reports
      WHERE (country_code = ? OR (lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?)) AND incident_id IS NOT NULL AND incident_id != 'stale' AND substr(event_date, 1, 10) BETWEEN ? AND ? AND id != ?
      ORDER BY created_at DESC LIMIT 80`,
    [r.countryCode, la0, la1, lo0, lo1, from, to, r.id]
  );
  // The comparison rules (lib/incidentSimilarity.ts) first: the same date, place or area, type, actors and toll
  // settle it at once; a pair they leave open goes to the AI with what they found; the rest are other incidents.
  const me = { date: r.eventDate.slice(0, 10), lat: r.lat, lon: r.lon, precision: r.geoPrecision, category: r.masterCategory ?? null, sub: r.incidentType ?? null, deaths: r.fatalities, actors: r.actors, place: r.place, admin1: r.admin1, description: r.whatHappened };
  const scored: { c: DupCandidate; s: Similarity }[] = [];
  const seen = new Set<string>();
  for (const x of rows) {
    if (seen.has(x.incident_id) || !ids.includes(x.incident_id)) continue;
    seen.add(x.incident_id);
    const s = similarity(me, { date: x.event_date.slice(0, 10), lat: x.lat, lon: x.lon, precision: x.geo_precision, category: x.master_category, sub: x.incident_type, deaths: x.fatalities, actors: actorNames(x.actors), place: x.place, admin1: x.admin1, description: x.what_happened });
    if (s.verdict === "different") continue;
    scored.push({ c: { id: x.incident_id, kind: "report", date: x.event_date.slice(0, 10), place: x.place, category: x.master_category, description: x.what_happened, lat: x.lat, lon: x.lon, precision: x.geo_precision, rule: `similarity ${s.score} (${s.why})` }, s });
  }
  scored.sort((a, b) => b.s.score - a.s.score);
  const sure = scored.find((x) => x.s.verdict === "same");
  if (sure) return sure.c.id;
  const hit = await sameIncident(env, { description: r.whatHappened, date: r.eventDate.slice(0, 10), place: r.place, category: r.masterCategory ?? null }, scored.map((x) => x.c));
  return hit?.id ?? null;
}

/** The names in a stored actors column (JSON list of names or of { name }). */
function actorNames(json: string | null | undefined): string[] {
  return parseJson<unknown[]>(json, []).map((x) => (typeof x === "string" ? x : String((x as { name?: string })?.name ?? ""))).filter(Boolean);
}

async function resolveAlert(env: Env, alertId: string | null): Promise<void> {
  if (!alertId) return;
  await run(env.DB, "UPDATE alerts SET resolved_at = ? WHERE id = ? AND resolved_at IS NULL", [nowIso(), alertId]);
}

async function refreshIncidents(env: Env): Promise<{ active: number; elevated: number; critical: number; synthesized: number }> {
  const now = new Date();
  const incidents = await all<IncidentDbRow>(env.DB, "SELECT * FROM escalation_incidents WHERE status = 'active'");
  const out = { active: 0, elevated: 0, critical: 0, synthesized: 0 };
  let synthBudget = SYNTHESES_PER_TICK;

  // One query for every active incident's reports, grouped in memory — the
  // steady-state cost of a tick with nothing new is two reads and no writes.
  const reportsByIncident = new Map<string, StoredReport[]>();
  for (const row of await all<ReportDbRow>(env.DB, `${REPORT_SELECT} JOIN escalation_incidents i ON i.id = r.incident_id WHERE i.status = 'active'`)) {
    const r = toStoredReport(row);
    if (!reportsByIncident.has(r.incidentId!)) reportsByIncident.set(r.incidentId!, []);
    reportsByIncident.get(r.incidentId!)!.push(r);
  }

  for (const inc of incidents) {
    const kept = !!inc.keep_until && inc.keep_until > now.toISOString();
    // An admin asked for it to stay on the map: until then all its reports count, however old, so an incident
    // brought back (or rebuilt from reports that had aged out) is written, flagged and alerted like a live one.
    const live = kept ? reportsByIncident.get(inc.id) ?? [] : (reportsByIncident.get(inc.id) ?? []).filter((r) => isLive(r, now));
    if (live.length === 0 && kept) {
      out.active++;
      continue;
    }
    if (live.length === 0) {
      await run(env.DB, "UPDATE escalation_incidents SET status = 'expired', updated_at = ? WHERE id = ?", [nowIso(), inc.id]);
      await resolveAlert(env, inc.alert_id);
      continue;
    }

    const c = computeIncident(live);
    // An accident (a crash, a collapse) is not an escalation, whoever was on board: it never raises a flag, a
    // triangle or an alert, so it does not change the risk picture (13 Dec 2026).
    // (Unless it involves aid or NGO staff: that is always flagged.)
    if (live.every((r) => r.masterCategory === "ACC") && !c.aidWorkers) (c as { level: string }).level = "watch";
    const label = locationLabel(c.location);
    const flagged = c.level === "elevated" || c.level === "critical";
    out.active++;
    if (c.level === "elevated") out.elevated++;
    if (c.level === "critical") out.critical++;

    // Nothing about this incident changed since it was last written, and it
    // is not waiting on an analyst retry: leave the row and its alert alone.
    // Written before the 5W+H headlines and local-context assessments (21 Dec 2026): written again once.
    const oldStyle = !!inc.synthesis_model && inc.synthesis_model !== "fallback" && inc.synthesis_model !== HEADLINE_SYNTHESIS && !inc.synthesis_model.endsWith(SYNTHESIS_STYLE);
    const hasAnalystText = !!inc.headline && !!inc.summary && inc.synthesis_model !== "fallback" && inc.content_hash === c.contentHash && !oldStyle;
    if (inc.state_hash === c.contentHash && inc.level === c.level && (!flagged || hasAnalystText)) continue;

    // Known so far only from headlines (no source read in full): the text is
    // assembled from those headlines directly. The analyst model is kept for
    // incidents with an article behind them — on the free allowance its calls
    // come out of the same budget as reading the articles.
    const headlinesOnly = c.sources.length > 0 && c.sources.every((s) => s.textBasis === HEADLINE_TEXT_BASIS);

    let synthesis: IncidentSynthesis | null = inc.headline && inc.summary ? { headline: inc.headline, summary: inc.summary, assessment: inc.assessment ?? "", outlook: inc.outlook ?? "", caveats: inc.caveats, advice: parseJson<string[]>(inc.advice ?? null, []) } : null;
    let synthesisModel = inc.synthesis_model;
    let storedHash = inc.content_hash;
    if (flagged && (c.contentHash !== inc.content_hash || !synthesis || inc.synthesis_model === "fallback" || oldStyle)) {
      const input = {
        locationLabel: label ?? "location not specified in reporting",
        countryName: inc.country_name,
        level: c.level as "elevated" | "critical",
        criteriaMet: c.criteriaMet,
        sources: c.synthesisSources,
        // What else the Lens recorded around this place lately, so the assessment can say what is new (lib/escalationCoder.ts).
        localContext: headlinesOnly ? undefined : await localContext(env, inc.id, c.location.lat, c.location.lon, live.map((r) => r.eventDate).sort().slice(-1)[0] ?? nowIso()).catch(() => undefined),
      };
      let fresh: { synthesis: IncidentSynthesis; model: string } | null = null;
      if (headlinesOnly) {
        fresh = { synthesis: headlineSynthesis(input), model: HEADLINE_SYNTHESIS };
      } else if (synthBudget > 0) {
        synthBudget--;
        fresh = await synthesizeIncident(env, input);
        if (fresh) out.synthesized++;
      }
      if (fresh) {
        synthesis = fresh.synthesis;
        synthesisModel = fresh.model === HEADLINE_SYNTHESIS ? fresh.model : `${fresh.model}${SYNTHESIS_STYLE}`;
        storedHash = c.contentHash;
      } else if (!synthesis || inc.synthesis_model === "fallback" || inc.synthesis_model === HEADLINE_SYNTHESIS) {
        // No analyst text exists for this incident yet: show text assembled
        // directly from the coded reports, and retry the analyst next tick.
        // (A headline-only text is replaced the same way: once an article
        // has been read, text calling the incident "preliminary" is wrong.)
        synthesis = fallbackSynthesis(input);
        synthesisModel = "fallback";
        storedHash = c.contentHash;
      }
      // Otherwise keep the previous analyst text for now; the stale hash
      // means the analyst is asked again on the next tick.
    }

    // Watch: a real coded event below the Elevated threshold. It is shown on
    // the map for monitoring but never alerted, so its text is assembled
    // directly from the coded reports and no model is called for it.
    if (c.level === "watch") {
      const watchLabels = [...new Set(live.flatMap((r) => (r.indicators ?? []).map((i) => i.id)))]
        .map((id) => INDICATOR_BY_ID[id]?.label.toLowerCase())
        .filter((s): s is string => !!s);
      const where = label ? `${label}, ${inc.country_name}` : inc.country_name;
      synthesis = {
        headline: `Watch: ${watchLabels.join(", ") || "armed event"} in ${where}`,
        summary: c.criteriaMet.join(" ") || "A coded armed event below the Elevated threshold, reported by one source.",
        assessment: "",
        outlook: "",
        caveats: "Preliminary. Single or uncorroborated reporting; shown for monitoring only, not an alert.",
      };
      synthesisModel = HEADLINE_SYNTHESIS;
      storedHash = c.contentHash;
    }

    const detail = {
      criteriaMet: c.criteriaMet,
      notes: c.notes,
      indicators: c.indicators,
      sources: c.sources,
      actors: c.actors,
      places: c.places,
      fatalitiesMax: c.fatalitiesMax,
      categories: c.categories,
      masterCategory: c.masterCategory,
      incidentTypes: c.incidentTypes,
      geoMethod: c.location.method,
      reportCount: live.length,
    };
    await run(
      env.DB,
      // A position an admin set by hand stands until they undo it; the reports only move incidents nobody has moved.
      `UPDATE escalation_incidents SET location_label = COALESCE(manual_label, ?), admin1 = COALESCE(manual_admin1, ?), lat = COALESCE(manual_lat, ?), lon = COALESCE(manual_lon, ?),
         geo_precision = CASE WHEN manual_lat IS NOT NULL THEN 'place' ELSE ? END, level = ?, headline = ?, summary = ?, assessment = ?, outlook = ?, caveats = ?, advice = ?,
         detail = ?, content_hash = ?, state_hash = ?, synthesis_model = ?, first_event_date = ?, last_event_date = ?, updated_at = ? WHERE id = ?`,
      [
        label, c.location.admin1, c.location.lat, c.location.lon, c.location.precision, c.level,
        synthesis?.headline ?? null, synthesis?.summary ?? null, synthesis?.assessment ?? null, synthesis?.outlook ?? null, synthesis?.caveats ?? null, synthesis?.advice?.length ? JSON.stringify(synthesis.advice) : null,
        JSON.stringify(detail), flagged ? storedHash : inc.content_hash, c.contentHash, synthesisModel, c.firstEventDate, c.lastEventDate, nowIso(), inc.id,
      ]
    );

    // Alerts: one per incident, a second only on a rise to Critical; kept in
    // step with the incident and closed when it drops below Elevated.
    if (!flagged) {
      if (inc.alert_id) {
        await resolveAlert(env, inc.alert_id);
        await run(env.DB, "UPDATE escalation_incidents SET alert_id = NULL, alerted_level = NULL WHERE id = ?", [inc.id]);
      }
      continue;
    }
    if (!synthesis) continue;
    const geoLabel = label ? `${label}, ${inc.country_name}` : `${inc.country_name} (location not specified in reporting)`;
    const title = `${c.level === "critical" ? "Critical" : "Elevated"}${c.aidWorkers ? " · Aid workers" : ""}: ${synthesis.headline}`;
    const description = [stripCitations(synthesis.summary), stripCitations(synthesis.assessment)].filter(Boolean).join(" ");
    const snapshot = JSON.stringify({
      incidentId: inc.id,
      criteriaMet: c.criteriaMet,
      indicators: c.indicators.map((i) => i.label),
      sourceCount: c.sources.length,
      fatalitiesMax: c.fatalitiesMax,
      geoPrecision: c.location.precision,
      aidWorkers: c.aidWorkers,
      abduction: c.abduction,
    });
    // An alert is raised only for what is happening now: an incident whose latest event is from an earlier day
    // (reported late, or a feed catching up) stays on the map but raises no alert (lib/freshness.ts).
    const needsNewAlert = !inc.alert_id || (inc.alerted_level === "elevated" && c.level === "critical");
    // An incident an admin chose to keep on the map is alerted whatever the date of its reports.
    if (needsNewAlert && !isFreshEvent(c.lastEventDate) && !inc.keep_until) {
      if (!inc.alert_id) continue;
      await run(env.DB, "UPDATE alerts SET description = ?, metric_snapshot = ?, geo_label = ?, geo_lat = ?, geo_lng = ? WHERE id = ?", [description, snapshot, geoLabel, c.location.lat, c.location.lon, inc.alert_id]);
    } else if (needsNewAlert) {
      await resolveAlert(env, inc.alert_id);
      const alertId = newId();
      const rows = await all<Record<string, unknown>>(
        env.DB,
        `INSERT INTO alerts (id, query_id, level, title, description, metric_snapshot, geo_label, geo_lat, geo_lng, created_at)
         VALUES (?,NULL,?,?,?,?,?,?,?,?) RETURNING *`,
        [alertId, c.level, title, description, snapshot, geoLabel, c.location.lat, c.location.lon, nowIso()]
      );
      await run(env.DB, "UPDATE escalation_incidents SET alert_id = ?, alerted_level = ? WHERE id = ?", [alertId, c.level, inc.id]);
      if (rows[0]) await broadcast(env, "alert", { ...rows[0], metric_snapshot: JSON.parse(snapshot) }).catch((err) => console.error("[escalation] broadcast failed", err));
    } else {
      await run(env.DB, "UPDATE alerts SET level = ?, title = ?, description = ?, metric_snapshot = ?, geo_label = ?, geo_lat = ?, geo_lng = ? WHERE id = ?", [
        c.level, title, description, snapshot, geoLabel, c.location.lat, c.location.lon, inc.alert_id,
      ]);
      if (inc.alerted_level !== c.level) await run(env.DB, "UPDATE escalation_incidents SET alerted_level = ? WHERE id = ?", [c.level, inc.id]);
    }
  }
  return out;
}

/** Closes the alerts the old country-level scorer raised ("Elevated
 *  escalation: Kenya") — they were produced by the logic this pipeline
 *  replaces and have no incident, criteria or sources behind them. */
async function retireLegacyAlerts(env: Env): Promise<void> {
  await run(
    env.DB,
    `UPDATE alerts SET resolved_at = ? WHERE query_id IS NULL AND resolved_at IS NULL AND title LIKE '% escalation: %' AND metric_snapshot NOT LIKE '%"incidentId"%'`,
    [nowIso()]
  );
}

async function pruneOldRows(env: Env): Promise<void> {
  const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
  await run(env.DB, "DELETE FROM escalation_reports WHERE created_at < ?", [cutoff]);
  await run(env.DB, "DELETE FROM escalation_articles WHERE processed_at < ?", [cutoff]);
  await run(env.DB, "DELETE FROM escalation_incidents WHERE status = 'expired' AND updated_at < ?", [cutoff]);
}

/** One pipeline tick — called from index.ts's scheduled() handler. */
/** The last tick's summary (articles read, provider, model errors), or null before the first. */
export async function lastEscalationRun(env: Env): Promise<Record<string, unknown> | null> {
  await ensureTables(env);
  const raw = await getState(env, "last_run");
  try {
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function runEscalationPipeline(env: Env): Promise<void> {
  await ensureTables(env);

  // One tick at a time: a slow tick must not overlap the next cron firing.
  const lock = await getState(env, "lock");
  if (lock && Date.now() - Number(lock) < LOCK_TTL_MS) return;
  await setState(env, "lock", String(Date.now()));

  const stats: ProcessStats & { candidates: number; fresh: number } = { coded: 0, rejected: 0, unreadable: 0, errors: 0, reports: 0, modelFailures: 0, headlineCoded: 0, headlineSkipped: 0, candidates: 0, fresh: 0 };
  let aiBudgetReached = false;
  try {
    await retireLegacyAlerts(env);
    // Where the internet is down, late-reported events still count (isLive).
    degradedCountries = await restrictedCountries(env).catch(() => degradedCountries);

    // On the free Workers AI allowance, reading stops for the day once the
    // coder's share of it is spent (lib/aiBudget.ts). Checked here, before
    // any article is fetched, so a spent allowance costs nothing further —
    // not even the downloads. Reading resumes by itself after 00:00 UTC.
    // It is also paced through the day (freeAllowancePacing).
    // On Claude, reading is paced the same way against today's Claude call limit (lib/aiSettings.ts); when that is
    // reached and the provider is automatic, reading carries on with Cloudflare's allowance.
    // Before anything is read: clear what was stored under older rules, once, so it is read again (see below).
    await recheckUnderNewRules(env).catch((err) => console.error("[escalation] recheck failed", err));
    await rereadXPosts(env).catch((err) => console.error("[escalation] X re-read failed", err));
    let paceLimit = Number.POSITIVE_INFINITY;
    const settings = await loadAiSettings(env);
    let onCloudflare = describeProvider(env).provider === "workers-ai";
    if (!onCloudflare) {
      const pace = claudePacing(await getClaudeUsage(env));
      if (pace.reached && settings.provider === "auto") onCloudflare = true;
      else {
        aiBudgetReached = pace.reached;
        paceLimit = pace.articles;
      }
    }
    if (onCloudflare) {
      const pace = freeAllowancePacing(await getAiUsage(env));
      aiBudgetReached = pace.reached;
      paceLimit = pace.articles;
    }

    if ((env.ESCALATION_PIPELINE_ENABLED ?? "true") !== "false") {
      const reading = paceLimit > 0;
      // GDELT rows carry no headline, so they are only fetched when articles can be read in full.
      const [africaWire, wireFeeds, gdelt, telegram] = await Promise.all([gatherAfricaWire(env), gatherWireFeeds(), reading ? gatherGdelt(env) : Promise.resolve([] as Candidate[]), gatherTelegram(env)]);
      // Wire feeds are generalist (world news); order them by priority so the
      // Africa-relevant conflict items are read first.
      // Each source's list is read newest first (freshFirst), so the latest reports are reached within a round.
      const now0 = Date.now();
      for (const list of [africaWire, wireFeeds, telegram]) list.splice(0, list.length, ...freshFirst(list, now0));
      stats.candidates = africaWire.length + wireFeeds.length + gdelt.length + telegram.length;

      // What is already on record. (Candidates are at most
      // CANDIDATE_MAX_AGE_HOURS old, so only recent rows can match.)
      const knownSince = new Date(Date.now() - 60 * 86_400_000).toISOString();
      const onRecord = new Map(
        (await all<ArticleOnRecord>(env.DB, `SELECT id, status, attempts, rejection_reason, model FROM escalation_articles WHERE processed_at >= ?`, [knownSince])).map((r) => [r.id, r])
      );

      // Election and transition headlines for the timelines: proposals only, for review.
      await proposeElectionEntries(env, [...africaWire, ...wireFeeds].map((c) => ({ url: c.url, domain: c.domain, title: c.title, publishedAt: c.publishedAt }))).catch((err) => console.error("[election] proposals failed", err));

      // The headline first pass: every candidate with a headline, at no cost.
      if ((env.ESCALATION_HEADLINE_TIER ?? "true") !== "false") await runHeadlinePass(env, [...africaWire, ...wireFeeds], onRecord, stats);

      if (reading) {
        const rows = [...onRecord.values()];
        // Awaiting a full reading: what the first pass coded, now or earlier.
        const awaitingFullReading = new Set(rows.filter((r) => r.model === HEADLINE_CODER && (r.status === "coded" || r.status === "processing") && r.attempts < MAX_ATTEMPTS).map((r) => r.id));
        // Decided — not to be read again: coded, rejected, unreadable, or out
        // of retries. An article that failed only because no model answered
        // stays retryable however many times that has happened: a model
        // outage or an empty credit balance must not permanently discard the
        // news of that period.
        const decided = new Set(rows.filter((r) => !(r.status === "error" && (r.attempts < MAX_ATTEMPTS || r.rejection_reason === "model_unavailable")) && !awaitingFullReading.has(r.id)).map((r) => r.id));
        // Passed over unfetched: candidates whose headline (or, for a post, its opening) is not about conflict,
        // security, crime, intercommunal violence or killing (lib/titleGate.ts). Untitled ones are fetched and
        // judged by the page's own headline.
        const offTopic = new Set<string>();
        const byCountry: Record<string, { waiting: number; skipped: number; read: number }> = {};
        const tally = (c: Candidate, k: "waiting" | "skipped" | "read") => {
          const code = candidateCountry(c);
          (byCountry[code] ??= { waiting: 0, skipped: 0, read: 0 })[k]++;
        };
        const freshOf = (list: Candidate[]) =>
          list.filter((c) => {
            if (decided.has(c.id) || awaitingFullReading.has(c.id)) return false;
            const g = gateText(c);
            if (g && !titleIsRelevant(g)) {
              if (!offTopic.has(c.id)) tally(c, "skipped");
              offTopic.add(c.id);
              stats.headlineSkipped = offTopic.size;
              return false;
            }
            return true;
          });

        // First-pass articles are read first within their share of the tick,
        // those behind a marker already on the map before the rest: the
        // reading either confirms the marker or takes it down.
        const flagged = new Set(
          awaitingFullReading.size === 0
            ? []
            : (
                await all<{ article_id: string }>(
                  env.DB,
                  `SELECT DISTINCT r.article_id FROM escalation_reports r JOIN escalation_incidents i ON i.id = r.incident_id
                   WHERE i.status = 'active' AND i.level IN ('elevated','critical')`
                )
              ).map((r) => r.article_id)
        );
        const seenUpgrade = new Set<string>();
        const upgrades = [...africaWire, ...wireFeeds]
          .filter((c) => awaitingFullReading.has(c.id) && !seenUpgrade.has(c.id) && !!seenUpgrade.add(c.id))
          .sort((a, b) => Number(flagged.has(b.id)) - Number(flagged.has(a.id)) || (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));

        // Major events the headlines name only by country go first: their
        // opening paragraph is read, so they are not left for the budget.
        const headlineFresh = [...freshOf(africaWire), ...freshOf(wireFeeds)];
        const priorityOpening = new Set(headlineFresh.filter((c) => c.title && isMajorUnlocated({ title: c.title, feedText: c.feedText, publishedAt: c.publishedAt }, new Date())).map((c) => c.id));
        const priorityList = headlineFresh.filter((c) => priorityOpening.has(c.id));
        stats.priority = priorityList.length;
        // Each list takes its turn country by country (GDELT is already shared out that way), so the most reported
        // wars cannot take every reading slot: without this, Sudan and Congo stories filled each round and
        // Ethiopia's (often in Amharic, on Telegram, last in line) were rarely reached.
        const lists = [priorityList, upgrades, shareByCountry(freshOf(africaWire)), shareByCountry(freshOf(wireFeeds)), freshOf(gdelt), shareByCountry(freshOf(telegram))];
        stats.fresh = new Set(lists.flat().map((c) => c.id)).size;

        // On Claude each round reads up to 25 (still paced against the day's limit), so new reports are reached within
        // a round or two of appearing; on Cloudflare's allowance, 12.
        const perTick = Math.min(paceLimit, Math.max(1, Math.min(60, Number(env.ESCALATION_ARTICLES_PER_TICK) || (onCloudflare ? DEFAULT_ARTICLES_PER_TICK : CLAUDE_ARTICLES_PER_TICK))));
        const concurrency = CODING_CONCURRENCY;
        const batch = pickBatch(lists, perTick);
        for (const c of new Map(lists.flat().map((c) => [c.id, c])).values()) tally(c, "waiting");
        for (const c of batch) tally(c, "read");
        stats.byCountry = byCountry;
        const geocodeBudget: GeocodeBudget = { remaining: GEOCODER_CALLS_PER_TICK };

        for (let i = 0; i < batch.length; i += concurrency) {
          const failuresBefore = stats.modelFailures;
          const chunk = batch.slice(i, i + concurrency);
          await Promise.all(
            chunk.map(async (c) => {
              if (await claimArticle(env, c)) await processCandidate(env, c, geocodeBudget, stats, priorityOpening.has(c.id));
            })
          );
          // If no model answered for a whole group, the model is down or out of
          // credit: stop reading for this tick instead of fetching more articles
          // that cannot be coded. They stay queued and are retried next tick.
          if (stats.modelFailures - failuresBefore >= chunk.length) break;
        }
      }
    }

    await relocateRecentReports(env).catch((err) => console.error("[escalation] relocation failed", err));
    await restoreMovedIncidentsOnce(env).catch((err) => console.error("[escalation] restoring moved incidents failed", err));
    await restoreRemovedAxumOnce(env).catch((err) => console.error("[escalation] restoring removed incidents failed", err));
    aiLocateBudget = AI_LOCATE_PER_TICK;
    await flushLessonUses(env).catch(() => undefined);
    await auditLocations(env).catch((err) => console.error("[escalation] location audit failed", err));
    await relabelNsagOnce(env).catch((err) => console.error("[escalation] NSAG relabel failed", err));
    await recategoriseOnce(env).catch((err) => console.error("[escalation] recategorise failed", err));
    await dropReactionsOnce(env).catch((err) => console.error("[escalation] reaction clean-up failed", err));
    await dedupeHeldRecords(env).catch((err) => console.error("[escalation] duplicate clean-up failed", err));
    await sweepDuplicates(env).catch((err) => console.error("[escalation] duplicate sweep failed", err));
    await followUpThinRecords(env).catch((err) => console.error("[escalation] follow-up failed", err));
    await recheckPlacements(env).catch((err) => console.error("[escalation] placement re-check failed", err));
    await releaseStrayReportsOnce(env).catch((err) => console.error("[escalation] releasing stray reports failed", err));
    await restoreTsoronaOnce(env).catch((err) => console.error("[escalation] restoring the Tsorona incident failed", err));
    await separateIrobOnce(env).catch((err) => console.error("[escalation] separating the Irob incident failed", err));
    await restoreFrontOnce(env, TSORONA).catch((err) => console.error("[escalation] restoring Tsorona failed", err));
    await restoreFrontOnce(env, IROB).catch((err) => console.error("[escalation] restoring Irob failed", err));
    await reopenTsoronaAlertOnce(env).catch((err) => console.error("[escalation] reopening the Tsorona alert failed", err));
    await splitStoredReportsOnce(env).catch((err) => console.error("[escalation] splitting reports by place failed", err));
    await ungroupIncidentsOnce(env).catch((err) => console.error("[escalation] ungrouping incidents failed", err));
    await correctStoredCountries(env).catch((err) => console.error("[escalation] country correction failed", err));
    await assignNewReports(env);
    const incidents = await refreshIncidents(env);
    // Each client's own escalation, by its profile (lib/clientEscalation.ts).
    await import("./lib/clientEscalation").then((m) => m.runClientAlerts(env)).catch((err) => console.error("[escalation] client alerts failed", err));
    if (new Date().getUTCMinutes() < 5) await pruneOldRows(env);

    await setState(env, "last_run", JSON.stringify({ at: nowIso(), ...stats, incidents, ...describeProvider(env), aiBudgetReached, lastModelError: stats.modelFailures > 0 ? getLastModelError() : null }));
    if (stats.coded + stats.rejected + stats.unreadable + stats.errors + stats.headlineCoded > 0) {
      console.log(`[escalation] tick: ${stats.headlineCoded} from headlines; ${stats.coded} coded (${stats.reports} reports), ${stats.rejected} rejected, ${stats.unreadable} unreadable, ${stats.errors} errors (${stats.modelFailures} with no model answer); backlog ${stats.fresh}; incidents ${incidents.elevated} elevated / ${incidents.critical} critical`);
    }
  } finally {
    await setState(env, "lock", "0");
  }
}

// ── Read API ─────────────────────────────────────────────────────────────

export interface IncidentView {
  id: string;
  /** An admin placed this incident by hand; the reporting no longer moves it. */
  movedByAnalyst?: boolean;
  /** An admin is keeping it on the map until then, whatever the age of its reports. */
  keptUntil?: string | null;
  countryCode: string;
  countryName: string;
  /** "Mekelle, Tigray" — null when reporting names no place below the country. */
  locationLabel: string | null;
  lat: number;
  lon: number;
  geoPrecision: GeoPrecision;
  geoMethod: string | null;
  level: "watch" | "elevated" | "critical";
  headline: string;
  summary: string;
  assessment: string;
  outlook: string;
  caveats: string | null;
  /** Practical advice for organisations nearby: the analyst's, or rule-based until it has written some. */
  advice: string[];
  /** True when the text was written by the analyst model; false when it was
   *  assembled directly from the coded reports because that call failed. */
  analystWritten: boolean;
  /** True while the incident is known only from headlines — no article
   *  behind it has yet been read in full. */
  preliminary: boolean;
  criteriaMet: string[];
  indicators: IncidentIndicator[];
  sources: IncidentSourceRef[];
  actors: string[];
  places: string[];
  fatalitiesMax: number | null;
  /** Taxonomy categories (lib/incidentTaxonomy.ts), the main one first; and its priority, P1 (critical) to P4. */
  categories: TaxonomyCode[];
  category: TaxonomyCode | null;
  /** Master taxonomy (lib/incidentTypes.ts): primary category code and label, subcategory codes (commonest first)
   *  and the first one's label. */
  masterCategory: MasterCode | null;
  masterLabel: string | null;
  incidentTypes: string[];
  incidentType: string | null;
  priority: Priority;
  reportCount: number;
  firstEventDate: string | null;
  lastEventDate: string | null;
  updatedAt: string;
  /** A terrorist attack (lib/terrorism.ts): coded as one, or by a UN-listed group. */
  terrorism: boolean;
  /** The listed groups named among its actors. */
  terrorGroups: string[];
}

interface IncidentDetailJson {
  criteriaMet?: string[];
  indicators?: IncidentIndicator[];
  sources?: IncidentSourceRef[];
  actors?: string[];
  places?: string[];
  fatalitiesMax?: number | null;
  categories?: TaxonomyCode[];
  masterCategory?: string | null;
  incidentTypes?: string[];
  geoMethod?: string;
  reportCount?: number;
}

function toIncidentView(r: IncidentDbRow): IncidentView {
  const d = parseJson<IncidentDetailJson>(r.detail, {});
  // Older incidents may carry "TER" (folded into CON, Non-State Armed Group, in December 2026).
  const categories = [...new Set((d.categories ?? []).map(asTaxonomyCode).filter((c): c is TaxonomyCode => !!c))];
  return {
    id: r.id,
    countryCode: r.country_code,
    countryName: r.country_name,
    locationLabel: r.location_label,
    lat: r.lat,
    lon: r.lon,
    geoPrecision: r.geo_precision,
    geoMethod: r.manual_at ? "moved by an analyst" : d.geoMethod ?? null,
    movedByAnalyst: !!r.manual_at,
    keptUntil: r.keep_until && r.keep_until > new Date().toISOString() ? r.keep_until : null,
    level: r.level as "watch" | "elevated" | "critical",
    headline: r.headline ?? "",
    summary: r.summary ?? "",
    assessment: r.assessment ?? "",
    outlook: r.outlook ?? "",
    caveats: r.caveats,
    advice: (() => {
      const own = parseJson<string[]>(r.advice ?? null, []);
      if (own.length) return own;
      return defaultAdvice({
        level: r.level as "watch" | "elevated" | "critical",
        locationLabel: r.location_label,
        countryName: r.country_name,
        geoPrecision: r.geo_precision,
        indicatorIds: (d.indicators ?? []).map((x: { id: string }) => x.id),
        preliminary: (d.sources ?? []).length > 0 && (d.sources ?? []).every((x) => x.textBasis === HEADLINE_TEXT_BASIS),
      });
    })(),
    analystWritten: !!r.synthesis_model && r.synthesis_model !== "fallback" && r.synthesis_model !== HEADLINE_SYNTHESIS,
    preliminary: (d.sources ?? []).length > 0 && (d.sources ?? []).every((s) => s.textBasis === HEADLINE_TEXT_BASIS),
    criteriaMet: d.criteriaMet ?? [],
    indicators: d.indicators ?? [],
    sources: d.sources ?? [],
    actors: d.actors ?? [],
    places: d.places ?? [],
    fatalitiesMax: d.fatalitiesMax ?? null,
    categories,
    category: categories[0] ?? null,
    ...(() => {
      const m = asMasterCode(d.masterCategory) ?? masterOf(categories[0] ?? null, d.incidentTypes?.[0] ?? null);
      return { masterCategory: m, masterLabel: m ? MASTER_BY_CODE[m].label : null };
    })(),
    incidentTypes: d.incidentTypes ?? [],
    incidentType: subcategoryLabel(d.incidentTypes?.[0]),
    priority: priorityFor(categories[0] ?? null, d.fatalitiesMax ?? null, null, { text: r.headline ?? "" }),
    reportCount: d.reportCount ?? 0,
    firstEventDate: r.first_event_date,
    lastEventDate: r.last_event_date,
    updatedAt: r.updated_at,
    ...(() => {
      const t = isTerrorism((d.indicators ?? []).map((i) => i.id), d.actors ?? []);
      return { terrorism: t.terrorism, terrorGroups: t.groups };
    })(),
  };
}

/** Every incident currently flagged Elevated or Critical. */
export async function getFlaggedIncidents(env: Env): Promise<IncidentView[]> {
  await ensureTables(env);
  const rows = await all<IncidentDbRow>(
    env.DB,
    `SELECT * FROM escalation_incidents WHERE status = 'active' AND level IN ('elevated','critical') AND headline IS NOT NULL
     ORDER BY CASE level WHEN 'critical' THEN 0 WHEN 'elevated' THEN 1 ELSE 2 END, last_event_date DESC, updated_at DESC`
  );
  return rows.map(toIncidentView);
}

/** Active incidents at every level, watch included, whose point lies in a box. Incidents located only to a country
 *  are left out: their point is the country's middle, which says nothing about whether they happened near a place. */
export async function getIncidentsInBox(
  env: Env,
  box: { minLat: number; maxLat: number; minLon: number; maxLon: number },
  /** history: also incidents that have since expired (never dismissed ones), last seen on or after `since`. */
  opts: { history?: boolean; since?: string | null; limit?: number } = {}
): Promise<IncidentView[]> {
  await ensureTables(env);
  const rows = await all<IncidentDbRow>(
    env.DB,
    `SELECT * FROM escalation_incidents WHERE ${opts.history ? "status != 'dismissed'" : "status = 'active'"} AND headline IS NOT NULL AND geo_precision != 'country'
     AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?${opts.since ? " AND COALESCE(last_event_date, updated_at) >= ?" : ""} ORDER BY updated_at DESC LIMIT ?`,
    [box.minLat, box.maxLat, box.minLon, box.maxLon, ...(opts.since ? [opts.since] : []), opts.limit ?? 500]
  );
  return rows.map(toIncidentView);
}

/**
 * How the reports of the last two days lean compared with the two days before, grouped by country or by incident:
 * the net of escalation minus de-escalation reports, and how many reports each period has.
 */
export async function getTrendInputs(env: Env, by: "country_code" | "incident_id"): Promise<Map<string, { net: number; recent: number; prior: number }>> {
  await ensureTables(env);
  const today = new Date();
  const day = (offset: number) => new Date(today.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
  const recentFrom = day(-1);
  const priorFrom = day(-3);
  const rows = await all<{ key: string | null; event_date: string; trajectory: string }>(
    env.DB,
    `SELECT ${by} AS key, event_date, trajectory FROM escalation_reports WHERE event_date >= ? AND ${by} IS NOT NULL`,
    [priorFrom]
  );
  const out = new Map<string, { net: number; recent: number; prior: number }>();
  for (const r of rows) {
    if (!r.key) continue;
    const cur = out.get(r.key) ?? { net: 0, recent: 0, prior: 0 };
    if (r.event_date >= recentFrom) {
      cur.recent += 1;
      if (r.trajectory === "escalation") cur.net += 1;
      else if (r.trajectory === "de-escalation") cur.net -= 1;
    } else {
      cur.prior += 1;
    }
    out.set(r.key, cur);
  }
  return out;
}

/** Everything the map shows: alerted incidents plus Watch (monitoring only, never alerted). */
export async function getMapIncidents(env: Env): Promise<IncidentView[]> {
  await ensureTables(env);
  const rows = await all<IncidentDbRow>(
    env.DB,
    `SELECT * FROM escalation_incidents WHERE status = 'active' AND level IN ('watch','elevated','critical') AND headline IS NOT NULL
     ORDER BY CASE level WHEN 'critical' THEN 0 WHEN 'elevated' THEN 1 ELSE 2 END, last_event_date DESC, updated_at DESC`
  );
  return rows.map(toIncidentView);
}

/**
 * An escalation shows as a warning triangle for its first 36 hours: while its newest report is less than 36 hours old
 * (or an admin is keeping it on the map). After that it shows as an ordinary incident pin of its kind on the risk
 * picture, in its actor's colour and symbol (lib/riskPicture.ts). While it is a triangle, no pin sits under it.
 */
export const ESCALATION_MARKER_HOURS = 36;
export async function triangleIncidentIds(env: Env, now = Date.now()): Promise<Set<string>> {
  return new Set((await triangleIncidents(env, now)).map((t) => t.id));
}
/** The escalations shown as triangles now, with where they are drawn. */
export async function triangleIncidents(env: Env, now = Date.now()): Promise<{ id: string; lat: number; lon: number }[]> {
  await ensureTables(env);
  const since = new Date(now - ESCALATION_MARKER_HOURS * 3600_000).toISOString();
  return all<{ id: string; lat: number; lon: number }>(
    env.DB,
    `SELECT i.id, COALESCE(i.manual_lat, i.lat) AS lat, COALESCE(i.manual_lon, i.lon) AS lon FROM escalation_incidents i
      WHERE i.status = 'active' AND i.level IN ('watch','elevated','critical') AND i.headline IS NOT NULL
        AND ((i.keep_until IS NOT NULL AND i.keep_until > ?) OR (SELECT MAX(r.created_at) FROM escalation_reports r WHERE r.incident_id = i.id) >= ?)
        -- read by the AI: at least one report from an article read in full (not a headline matched by rules)
        AND EXISTS (SELECT 1 FROM escalation_reports r JOIN escalation_articles a ON a.id = r.article_id WHERE r.incident_id = i.id AND COALESCE(a.text_basis, '') != 'headline')`,
    [new Date(now).toISOString(), since]
  );
}

/** The live reports of each incident (for a client's own escalation profile, lib/clientEscalation.ts). */
export async function liveReportsByIncident(env: Env, ids: string[], now = Date.now()): Promise<Map<string, StoredReport[]>> {
  await ensureTables(env);
  const out = new Map<string, StoredReport[]>();
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const rows = (await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.incident_id IN (${chunk.map(() => "?").join(",")})`, chunk)).map(toStoredReport);
    for (const r of rows) {
      if (!r.incidentId || !isLive(r, new Date(now))) continue;
      const list = out.get(r.incidentId) ?? [];
      list.push(r);
      out.set(r.incidentId, list);
    }
  }
  return out;
}

/** The escalations shown as triangles on the map now (see triangleIncidentIds). */
export async function getEscalationMarkers(env: Env): Promise<IncidentView[]> {
  const [all, fresh] = await Promise.all([getMapIncidents(env), triangleIncidentIds(env)]);
  // Only incidents the AI has read at least one article for: a headline matched by rules alone (preliminary) puts
  // that article first in the reading queue but puts nothing on the map.
  return all.filter((i) => fresh.has(i.id) && !i.preliminary);
}

/** Where and when every located incident of the last `days` days was, whatever became of it. Used as the baseline for map pulses. */
export async function getIncidentHistoryPoints(env: Env, days: number): Promise<{ lat: number; lon: number; when: string }[]> {
  await ensureTables(env);
  const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  return all<{ lat: number; lon: number; when: string }>(
    env.DB,
    `SELECT lat, lon, COALESCE(last_event_date, substr(updated_at, 1, 10)) AS "when" FROM escalation_incidents
     WHERE headline IS NOT NULL AND geo_precision IN ('place','approximate','region') AND COALESCE(last_event_date, substr(updated_at, 1, 10)) >= ?`,
    [since]
  );
}

/**
 * An admin moves a mislocated incident to where it really happened. The position is kept apart from the one the
 * reporting gives, so the next refresh does not put it back; the country follows the new point, the region is the
 * province it falls in, and the label is what the admin typed or the nearest town. Any alert raised for the incident
 * moves with it.
 */
export async function relocateIncident(env: Env, id: string, to: { lat: number; lon: number; label?: string | null; userId: string }): Promise<(IncidentView & { active: boolean }) | null> {
  await ensureTables(env);
  const inc = await first<IncidentDbRow>(env.DB, "SELECT * FROM escalation_incidents WHERE id = ?", [id]);
  if (!inc) return null;
  const province = provinceAt(to.lat, to.lon);
  // Border towns sit on coarse outlines: the incident keeps its country unless the new point is plainly elsewhere
  // (not in one of its provinces and no town of it within 15 km).
  // Disputed and border places (Badme, Abyei, Mandera) fall on the "wrong" side of coarse outlines, so a move
  // within 40 km of the incident's own country keeps it there; only a move plainly into another country changes it.
  const stays = province?.country === inc.country_code || !!nearestTown(to.lat, to.lon, inc.country_code, 40);
  const code = stays ? inc.country_code : countryAt(to.lat, to.lon) ?? province?.country ?? inc.country_code;
  const admin1 = province && province.country === code ? province.name : stays ? inc.admin1 : null;
  let label = to.label?.trim() || null;
  if (!label) {
    // The name of the spot itself when there is one within 8 km (whatever side of a border), else the main town near.
    const town = nearestTown(to.lat, to.lon, null, 8, true) ?? nearestTown(to.lat, to.lon, code, 25);
    label = town ? (admin1 && admin1 !== town ? `${town}, ${admin1}` : town) : admin1;
  }
  const now = nowIso();
  await run(
    env.DB,
    `UPDATE escalation_incidents SET manual_lat = ?, manual_lon = ?, manual_label = ?, manual_admin1 = ?, manual_by = ?, manual_at = ?,
       lat = ?, lon = ?, location_label = ?, admin1 = ?, geo_precision = 'place', country_code = ?, country_name = ?, updated_at = ? WHERE id = ?`,
    [to.lat, to.lon, label, admin1, to.userId, now, to.lat, to.lon, label, admin1, code, countryName(code), now, id]
  );
  if (inc.alert_id) await run(env.DB, "UPDATE alerts SET geo_lat = ?, geo_lng = ?, geo_label = ? WHERE id = ?", [to.lat, to.lon, label ? `${label}, ${countryName(code)}` : countryName(code), inc.alert_id]);
  const view = await getIncident(env, id);
  return view ? { ...view, active: inc.status === "active" } : null;
}

/**
 * An admin keeps an incident on the map for `days` more days, even after its reports age out of the active window
 * (and brings back one that has just expired). Its alert, if it had one, is reopened. days 0 lets it expire normally.
 */
export async function keepIncident(env: Env, id: string, days: number): Promise<IncidentView | null> {
  await ensureTables(env);
  const inc = await first<IncidentDbRow>(env.DB, "SELECT * FROM escalation_incidents WHERE id = ?", [id]);
  // A removed (dismissed) incident can be brought back too: the admin who removed it changed their mind.
  if (!inc || (inc.status === "dismissed" && days <= 0)) return null;
  const until = days > 0 ? new Date(Date.now() + days * 86_400_000).toISOString() : null;
  await run(env.DB, `UPDATE escalation_incidents SET keep_until = ?, status = CASE WHEN ? IS NOT NULL THEN 'active' ELSE status END, updated_at = ? WHERE id = ?`, [until, until, nowIso(), id]);
  if (until && inc.alert_id) await run(env.DB, "UPDATE alerts SET resolved_at = NULL WHERE id = ?", [inc.alert_id]);
  return getIncident(env, id);
}

/** Admin: every incident of the last `days` days, whatever became of it (on the map, expired, removed, or its alert
 *  closed), whose headline, summary, place or any of its reports and their articles mention the text. */
export async function searchIncidents(env: Env, q: string, days = 14): Promise<(IncidentView & { status: string; alertOpen: boolean })[]> {
  await ensureTables(env);
  const text = q.trim().toLowerCase();
  if (text.length < 3) return [];
  const like = `%${text}%`;
  const rows = await all<IncidentDbRow & { status: string; alert_open: number | null }>(
    env.DB,
    `SELECT i.*, (SELECT CASE WHEN al.resolved_at IS NULL THEN 1 ELSE 0 END FROM alerts al WHERE al.id = i.alert_id) AS alert_open
       FROM escalation_incidents i
      WHERE i.updated_at >= ? AND i.headline IS NOT NULL AND (
        LOWER(COALESCE(i.headline,'') || ' ' || COALESCE(i.summary,'') || ' ' || COALESCE(i.location_label,'') || ' ' || COALESCE(i.manual_label,'')) LIKE ?
        OR EXISTS (SELECT 1 FROM escalation_reports r JOIN escalation_articles a ON a.id = r.article_id WHERE r.incident_id = i.id
                   AND LOWER(COALESCE(r.place,'') || ' ' || COALESCE(r.geo_label,'') || ' ' || COALESCE(r.what_happened,'') || ' ' || COALESCE(a.title,'')) LIKE ?))
      ORDER BY i.updated_at DESC LIMIT 40`,
    [new Date(Date.now() - days * 86_400_000).toISOString(), like, like]
  );
  return rows.map((r) => ({ ...toIncidentView(r), status: r.status, alertOpen: r.alert_open === 1 }));
}

/** Admin: recently expired incidents, newest first, to bring one back with keepIncident. */
export async function recentlyExpired(env: Env, days = 7): Promise<(IncidentView & { removed: boolean })[]> {
  await ensureTables(env);
  const rows = await all<IncidentDbRow>(
    env.DB,
    `SELECT * FROM escalation_incidents WHERE status IN ('expired','dismissed') AND headline IS NOT NULL AND level IN ('watch','elevated','critical') AND updated_at >= ? ORDER BY updated_at DESC LIMIT 80`,
    [new Date(Date.now() - days * 86_400_000).toISOString()]
  );
  return rows.map((r) => ({ ...toIncidentView(r), removed: r.status === "dismissed" }));
}

/** One-off (30 Nov 2026): incidents an admin moved that then left the map — the Aksum incident moved to Badme,
 *  which had also been filed under Eritrea by the first version of the move — are put right under the current
 *  border rule and kept on the map for a week. */
const RESTORE_MOVED_KEY = "restore_moved_2026_11_30";
export async function restoreMovedIncidentsOnce(env: Env): Promise<number> {
  await ensureTables(env);
  if ((await getState(env, RESTORE_MOVED_KEY)) === "1") return 0;
  const rows = await all<IncidentDbRow>(env.DB, "SELECT * FROM escalation_incidents WHERE manual_at IS NOT NULL AND manual_at >= '2026-11-29' AND status != 'dismissed'");
  for (const r of rows) {
    if (r.manual_lat == null || r.manual_lon == null) continue;
    // A move the first version filed in another country: back to the incident's own country.
    if (r.country_code === "ER") await run(env.DB, "UPDATE escalation_incidents SET country_code = 'ET', country_name = 'Ethiopia' WHERE id = ?", [r.id]);
    await relocateIncident(env, r.id, { lat: r.manual_lat, lon: r.manual_lon, userId: r.manual_by ?? "admin" });
    if (r.status !== "active") await keepIncident(env, r.id, 7);
  }
  await setState(env, RESTORE_MOVED_KEY, "1");
  if (rows.length) console.log(`[escalation] restored ${rows.length} moved incident(s)`);
  return rows.length;
}

/** One-off (30 Nov 2026, second): the Axum incident had been removed by hand ("Remove from map"), which the first
 *  restore left alone. Removed incidents in Tigray and on the Eritrean border taken off on 30 November come back,
 *  corrected under the current border rule and kept for a week. */
const RESTORE_REMOVED_KEY = "restore_removed_2026_11_30";
export async function restoreRemovedAxumOnce(env: Env): Promise<number> {
  await ensureTables(env);
  if ((await getState(env, RESTORE_REMOVED_KEY)) === "1") return 0;
  const rows = await all<IncidentDbRow>(
    env.DB,
    `SELECT * FROM escalation_incidents WHERE status = 'dismissed' AND updated_at >= '2026-11-30' AND country_code IN ('ET','ER')
       AND (COALESCE(location_label,'') || ' ' || COALESCE(headline,'') || ' ' || COALESCE(admin1,'') || ' ' || COALESCE(manual_label,'')) LIKE ?
        OR (status = 'dismissed' AND updated_at >= '2026-11-30' AND country_code IN ('ET','ER') AND (COALESCE(location_label,'') || ' ' || COALESCE(headline,'') || ' ' || COALESCE(admin1,'')) LIKE ?)
        OR (status = 'dismissed' AND updated_at >= '2026-11-30' AND country_code IN ('ET','ER') AND (COALESCE(location_label,'') || ' ' || COALESCE(headline,'') || ' ' || COALESCE(admin1,'')) LIKE ?)`,
    ["%ksum%", "%xum%", "%Badme%"]
  );
  for (const r of rows) {
    if (r.country_code === "ER") await run(env.DB, "UPDATE escalation_incidents SET country_code = 'ET', country_name = 'Ethiopia' WHERE id = ?", [r.id]);
    if (r.manual_lat != null && r.manual_lon != null) await relocateIncident(env, r.id, { lat: r.manual_lat, lon: r.manual_lon, userId: r.manual_by ?? "admin" });
    await keepIncident(env, r.id, 7);
  }
  await setState(env, RESTORE_REMOVED_KEY, "1");
  if (rows.length) console.log(`[escalation] brought back ${rows.length} removed Tigray incident(s)`);
  return rows.length;
}

/** One-off (5 Dec 2026): reports that joined a hand-placed incident after it was placed, though they name only its
 *  region or a place more than CLUSTER_RADIUS_KM from the pin (the Badme incident took in fighting reported at Irob),
 *  are let go. Each is located again (the gazetteer now knows Irob and its towns) and joins or opens the incident it
 *  belongs to on the next assignment, and the pinned incident is written again from the reports that are its own. */
const RELEASE_STRAY_KEY = "release_stray_pinned_2026_12_05";
export async function releaseStrayReportsOnce(env: Env): Promise<number> {
  await ensureTables(env);
  if ((await getState(env, RELEASE_STRAY_KEY)) === "1") return 0;
  const pinned = await all<IncidentDbRow>(env.DB, "SELECT * FROM escalation_incidents WHERE manual_lat IS NOT NULL AND manual_at IS NOT NULL AND status != 'dismissed'");
  const budget: GeocodeBudget = { remaining: 4 };
  let released = 0;
  for (const inc of pinned) {
    const rows = (await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.incident_id = ? AND r.created_at > ?`, [inc.id, inc.manual_at])).map(toStoredReport);
    for (const r of rows) {
      if (isPointLevel(r.geoPrecision) && distanceKm(r.lat, r.lon, inc.manual_lat!, inc.manual_lon!) <= CLUSTER_RADIUS_KM) continue;
      const loc = await resolvePlace(env, { countryCode: r.countryCode, place: r.place, admin1: r.admin1, modelLat: null, modelLon: null }, budget);
      await run(env.DB, "UPDATE escalation_reports SET lat = ?, lon = ?, geo_precision = ?, geo_method = ?, geo_label = ?, incident_id = NULL WHERE id = ?", [loc.lat, loc.lon, loc.precision, loc.method, loc.label, r.id]);
      released++;
    }
    if (rows.length) await run(env.DB, "UPDATE escalation_incidents SET state_hash = NULL WHERE id = ?", [inc.id]);
  }
  await setState(env, RELEASE_STRAY_KEY, "1");
  if (released) console.log(`[escalation] released ${released} report(s) from hand-placed incidents they did not belong to`);
  return released;
}

/**
 * Admin: why an area's reporting did or did not become incidents. For the terms given (e.g. Tigray and its towns),
 * over the last `hours`: the articles and posts the pipeline looked at, what became of each (incident, or the reason
 * it was set aside), and the Telegram posts that never got past the first keyword filter.
 */
export const AREA_TERMS: Record<string, string[]> = {
  tigray: ["Tigray", "Tigrai", "Tigrayan", "ትግራይ", "ትግራይ", "Mekelle", "Mekele", "Mek'ele", "መቐለ", "መቀሌ", "Adigrat", "ዓዲግራት", "Axum", "Aksum", "ኣኽሱም", "አክሱም", "Adwa", "ዓድዋ", "Shire", "ሽረ", "Alamata", "ኣላማጣ", "Raya", "ራያ", "Humera", "ሑመራ", "Badme", "ባድመ", "Zalambessa", "Irob", "Tembien", "Abiy Addi", "Hawzen", "Wukro", "ውቕሮ", "Korem", "Maychew", "Mai Tsebri", "Tselemti", "Welkait", "Wolkait", "ወልቃይት", "TPLF", "ህወሓት", "ሕወሓት", "TDF", "Tigray Peace Force", "Tsimbla"],
};
export async function coverageCheck(env: Env, query: string, hours: number) {
  await ensureTables(env);
  const preset = AREA_TERMS[query.trim().toLowerCase()];
  const terms = preset ?? query.split(",").map((t) => t.trim()).filter((t) => t.length >= 3);
  if (!terms.length) return null;
  const rx = new RegExp(terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "iu");
  const since = new Date(Date.now() - hours * 3_600_000).toISOString();
  const articles = (
    await all<{ id: string; url: string; domain: string; title: string | null; origin: string; status: string; rejection_reason: string | null; rejection_note: string | null; report_count: number; published_at: string | null; processed_at: string }>(
      env.DB,
      "SELECT id, url, domain, title, origin, status, rejection_reason, rejection_note, report_count, published_at, processed_at FROM escalation_articles WHERE processed_at >= ? ORDER BY processed_at DESC LIMIT 20000",
      [since]
    )
  ).filter((a) => a.title && rx.test(a.title));
  const outcome = (a: (typeof articles)[number]) => (a.report_count > 0 ? "became an incident report" : a.status === "rejected" ? `set aside: ${a.rejection_reason ?? "no reason"}` : a.status);
  const byOutcome: Record<string, number> = {};
  for (const a of articles) byOutcome[outcome(a)] = (byOutcome[outcome(a)] ?? 0) + 1;
  let posts: { title: string; text: string; link: string; published: string | null; channel: string; english?: boolean; regional?: boolean }[] = [];
  try {
    posts = (await fetchTelegramPostItems(env.DB)).filter((p) => (!p.published || p.published >= since) && rx.test(`${p.title} ${p.text}`)) as typeof posts;
  } catch {
    posts = [];
  }
  const allSeen = new Set((await all<{ url: string }>(env.DB, "SELECT url FROM escalation_articles WHERE processed_at >= ?", [since])).map((r) => r.url));
  // The same filter the pipeline applies to Telegram posts (fetchCandidates): English posts must use conflict words,
  // and the global channels must mention somewhere in Africa; posts in other languages go straight to reading.
  const postRows = posts.map((p) => ({
    channel: p.channel,
    link: p.link,
    published: p.published,
    text: p.text.slice(0, 280),
    passedFilter: (!p.english || isCandidateText(p.text)) && (!!p.regional || mentionsAfrica(p.text)),
    read: allSeen.has(p.link) || allSeen.has(canonicalUrl(p.link)),
  }));
  const incidents = await all<{ id: string; headline: string | null; location_label: string | null; level: string; status: string }>(
    env.DB,
    "SELECT DISTINCT i.id, i.headline, i.location_label, i.level, i.status FROM escalation_incidents i JOIN escalation_reports r ON r.incident_id = i.id JOIN escalation_articles a ON a.id = r.article_id WHERE a.processed_at >= ?",
    [since]
  );
  return {
    terms,
    hours,
    articles: { total: articles.length, byOutcome, examples: articles.slice(0, 60).map((a) => ({ title: a.title, url: a.url, domain: a.domain, outcome: outcome(a), note: a.rejection_note, when: a.published_at ?? a.processed_at })) },
    telegram: {
      matching: postRows.length,
      passedFilter: postRows.filter((p) => p.passedFilter).length,
      read: postRows.filter((p) => p.read).length,
      neverRead: postRows.filter((p) => p.passedFilter && !p.read).length,
      blockedByFilter: postRows.filter((p) => !p.passedFilter).slice(0, 30),
      waiting: postRows.filter((p) => p.passedFilter && !p.read).slice(0, 30),
    },
    incidents: incidents.filter((i) => rx.test(`${i.headline ?? ""} ${i.location_label ?? ""}`)),
  };
}

/** Undoes an admin's move: the next refresh places the incident from its reporting again. */
export async function resetIncidentLocation(env: Env, id: string): Promise<boolean> {
  await ensureTables(env);
  const r = await env.DB.prepare("UPDATE escalation_incidents SET manual_lat = NULL, manual_lon = NULL, manual_label = NULL, manual_admin1 = NULL, manual_by = NULL, manual_at = NULL, state_hash = NULL, updated_at = ? WHERE id = ? AND manual_at IS NOT NULL").bind(nowIso(), id).run();
  return (r.meta?.changes ?? 0) > 0;
}

const TOWNS = placesJson as unknown as [string, string, number, number, number][];
/** The most important town within `km` of a point (larger towns win over slightly nearer villages), or with
 *  `closest`, simply the nearest. `code` null: any country. Known conflict places count as towns. */
function nearestTown(lat: number, lon: number, code: string | null, km: number, closest = false): string | null {
  let best: { name: string; score: number } | null = null;
  const pool: [string, string, number, number, number][] = [...TOWNS, ...CONFLICT_GAZETTEER.map((g) => [g.name, g.country, g.lat, g.lon, 5000] as [string, string, number, number, number])];
  for (const t of pool) {
    if ((code && t[1] !== code) || Math.abs(t[2] - lat) > km / 100 || Math.abs(t[3] - lon) > km / 100) continue;
    const d = distanceKm(lat, lon, t[2], t[3]);
    if (d > km) continue;
    const score = closest ? d : d - Math.log10(Math.max(10, t[4])) * 2;
    if (!best || score < best.score) best = { name: t[0], score };
  }
  return best?.name ?? null;
}

/** An admin takes a wrongly placed or out-of-date incident off the map. It is kept, marked "dismissed": it no
 *  longer shows, raises nothing, and new reports form a new incident rather than reviving it. */
/** One-off (7 Dec 2026): the alert on fighting in and around Tsorona was removed by mistake. It is brought back, with
 *  its alert, and kept on the map for three days. */
const RESTORE_TSORONA_KEY = "restore_tsorona_2026_12_07";
export async function restoreTsoronaOnce(env: Env): Promise<number> {
  await ensureTables(env);
  if ((await getState(env, RESTORE_TSORONA_KEY)) === "1") return 0;
  const like = ["%tsorona%", "%tserona%", "%tsorana%", "%tsoronna%"];
  const where = like.map(() => "LOWER(COALESCE(headline,'') || ' ' || COALESCE(location_label,'') || ' ' || COALESCE(summary,'')) LIKE ?").join(" OR ");
  const rows = await all<{ id: string }>(env.DB, `SELECT id FROM escalation_incidents WHERE status = 'dismissed' AND updated_at >= ? AND (${where})`, [
    new Date(Date.now() - 3 * 86_400_000).toISOString(), ...like,
  ]);
  for (const r of rows) await keepIncident(env, r.id, 3);
  await setState(env, RESTORE_TSORONA_KEY, "1");
  console.log(`[escalation] restored ${rows.length} Tsorona incident(s) removed by mistake`);
  return rows.length;
}

/** One-off (7 Dec 2026): the Irob escalation had been folded into the Tsorona incident 45 km away (and went when that
 *  was removed). Its reports get their own incident again, at Irob, alerted and kept on the map for three days; an
 *  Irob incident that was removed is brought back. Tsorona keeps its own. */
const SEPARATE_IROB_KEY = "separate_irob_2026_12_07";
const IROB_RE = /\b(irob|erob|alitena|alitiena|dawhan|dauhan)\b/i;
export async function separateIrobOnce(env: Env): Promise<number> {
  await ensureTables(env);
  if ((await getState(env, SEPARATE_IROB_KEY)) === "1") return 0;
  const since = new Date(Date.now() - 5 * 86_400_000).toISOString();
  const incs = await all<IncidentDbRow>(env.DB, "SELECT * FROM escalation_incidents WHERE updated_at >= ? AND (status = 'active' OR status = 'dismissed') AND country_code IN ('ET','ER')", [since]);
  const isIrob = (i: IncidentDbRow) => IROB_RE.test(i.location_label ?? "") || IROB_RE.test(i.manual_label ?? "");
  // Reports at Irob held by an incident placed elsewhere.
  const stray: StoredReport[] = [];
  for (const inc of incs.filter((i) => !isIrob(i))) {
    const rows = (await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.incident_id = ?`, [inc.id])).map(toStoredReport);
    stray.push(...rows.filter((r) => IROB_RE.test(`${r.geoLabel ?? ""} ${r.place ?? ""}`)));
    if (rows.some((r) => IROB_RE.test(`${r.geoLabel ?? ""} ${r.place ?? ""}`))) await run(env.DB, "UPDATE escalation_incidents SET state_hash = NULL WHERE id = ?", [inc.id]);
  }
  let target = incs.find((i) => isIrob(i) && i.status === "active") ?? incs.find((i) => isIrob(i));
  if (!target && stray.length) {
    const id = newId();
    const ts = nowIso();
    await run(
      env.DB,
      `INSERT INTO escalation_incidents (id, country_code, country_name, region_key, location_label, admin1, lat, lon, geo_precision, level, status, created_at, updated_at)
       VALUES (?, 'ET', 'Ethiopia', ?, 'Irob', 'Tigray', 14.45, 39.6, 'place', 'none', 'active', ?, ?)`,
      [id, regionKeyOf("ET", "Tigray"), ts, ts]
    );
    target = (await first<IncidentDbRow>(env.DB, "SELECT * FROM escalation_incidents WHERE id = ?", [id]))!;
  }
  if (target) {
    for (const r of stray) {
      const loc = await resolvePlace(env, { countryCode: "ET", place: r.place ?? "Irob", admin1: "Tigray", modelLat: null, modelLon: null }, { remaining: 0 });
      await run(env.DB, "UPDATE escalation_reports SET country_code = 'ET', country_name = 'Ethiopia', lat = ?, lon = ?, geo_precision = ?, geo_method = ?, geo_label = ?, incident_id = ? WHERE id = ?", [
        loc.lat, loc.lon, loc.precision, loc.method, loc.label, target.id, r.id,
      ]);
    }
    await keepIncident(env, target.id, 3);
    await run(env.DB, "UPDATE escalation_incidents SET state_hash = NULL WHERE id = ?", [target.id]);
  }
  await setState(env, SEPARATE_IROB_KEY, "1");
  console.log(`[escalation] Irob: ${stray.length} report(s) moved to their own incident${target ? "" : " (none found)"}`);
  return stray.length;
}

/** One-off (7 Dec 2026): incidents are no longer grouped (assignIncident). Reports in an active incident that are not
 *  at its place (another town, or only its region) are let go and get incidents of their own on the next assignment. */
const UNGROUP_KEY = "ungroup_incidents_2026_12_07";
export async function ungroupIncidentsOnce(env: Env): Promise<number> {
  await ensureTables(env);
  if ((await getState(env, UNGROUP_KEY)) === "1") return 0;
  const incs = await all<IncidentDbRow>(env.DB, "SELECT * FROM escalation_incidents WHERE status = 'active'");
  let released = 0;
  for (const inc of incs) {
    if (!isPointLevel(inc.geo_precision)) continue;
    const key = placeKey(inc.manual_label ?? inc.location_label);
    const rows = (await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.incident_id = ?`, [inc.id])).map(toStoredReport);
    const lat = inc.manual_lat ?? inc.lat;
    const lon = inc.manual_lon ?? inc.lon;
    const strays = rows.filter((r) => {
      if (!isPointLevel(r.geoPrecision)) return true;
      const mine = placeKey(r.geoLabel);
      if (mine && key) return mine !== key && distanceKm(r.lat, r.lon, lat, lon) > SAME_SPOT_KM;
      return distanceKm(r.lat, r.lon, lat, lon) > SAME_SPOT_KM * 3;
    });
    // Never empty an incident: if none of its reports is at its label, it keeps them all.
    if (!strays.length || strays.length === rows.length) continue;
    for (const r of strays) await run(env.DB, "UPDATE escalation_reports SET incident_id = NULL WHERE id = ?", [r.id]);
    await run(env.DB, "UPDATE escalation_incidents SET state_hash = NULL WHERE id = ?", [inc.id]);
    released += strays.length;
  }
  await setState(env, UNGROUP_KEY, "1");
  console.log(`[escalation] ungrouped: ${released} report(s) given incidents of their own`);
  return released;
}

/** A front to bring back from every report of the last five days that names it, whatever incident (removed, expired
 *  or folded into another) holds those reports now. */
interface FrontSpec { key: string; label: string; admin1: string; countryCode: string; countryName: string; lat: number; lon: number; names: string[] }
export const TSORONA: FrontSpec = { key: "restore_front_tsorona_v2", label: "Tsorona", admin1: "Debub", countryCode: "ER", countryName: "Eritrea", lat: 14.6167, lon: 39.2167, names: ["tsoron", "tseron", "tsoran", "tsorom", "tserona", "tsorona", "ጾሮና", "ፆሮና"] };
export const IROB: FrontSpec = { key: "restore_front_irob_v2", label: "Irob", admin1: "Tigray", countryCode: "ET", countryName: "Ethiopia", lat: 14.45, lon: 39.6, names: ["irob", "erob", "alitena", "alitiena", "dawhan", "dauhan", "ኢሮብ"] };

/** One-off (7 Dec 2026, second attempt): the Tsorona and Irob alerts had not come back. Every report of the last five
 *  days naming the front is gathered into one incident for it (the existing one when there is one), which is kept on
 *  the map for three days and alerted. */
export async function restoreFrontOnce(env: Env, f: FrontSpec): Promise<number> {
  await ensureTables(env);
  if ((await getState(env, f.key)) === "1") return 0;
  const since = new Date(Date.now() - 5 * 86_400_000).toISOString();
  const like = f.names.map(() => "(LOWER(COALESCE(r.place,'') || ' ' || COALESCE(r.geo_label,'') || ' ' || COALESCE(r.what_happened,'') || ' ' || COALESCE(a.title,'')) LIKE ?)").join(" OR ");
  const reports = (await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.created_at >= ? AND (${like})`, [since, ...f.names.map((n) => `%${n}%`)])).map(toStoredReport);
  const labelLike = f.names.map(() => "LOWER(COALESCE(location_label,'') || ' ' || COALESCE(manual_label,'') || ' ' || COALESCE(headline,'')) LIKE ?").join(" OR ");
  let target = await first<IncidentDbRow>(
    env.DB,
    `SELECT * FROM escalation_incidents WHERE updated_at >= ? AND (${labelLike}) ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, updated_at DESC LIMIT 1`,
    [since, ...f.names.map((n) => `%${n}%`)]
  );
  if (!target && reports.length) {
    const id = newId();
    const ts = nowIso();
    await run(
      env.DB,
      `INSERT INTO escalation_incidents (id, country_code, country_name, region_key, location_label, admin1, lat, lon, geo_precision, level, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'place', 'none', 'active', ?, ?)`,
      [id, f.countryCode, f.countryName, regionKeyOf(f.countryCode, f.admin1), f.label, f.admin1, f.lat, f.lon, ts, ts]
    );
    target = (await first<IncidentDbRow>(env.DB, "SELECT * FROM escalation_incidents WHERE id = ?", [id]))!;
  }
  if (target) {
    const touched = new Set<string>();
    for (const r of reports) {
      if (r.incidentId && r.incidentId !== target.id) touched.add(r.incidentId);
      await run(env.DB, "UPDATE escalation_reports SET incident_id = ? WHERE id = ?", [target.id, r.id]);
    }
    for (const id of touched) await run(env.DB, "UPDATE escalation_incidents SET state_hash = NULL WHERE id = ?", [id]);
    await keepIncident(env, target.id, 3);
    await run(env.DB, "UPDATE escalation_incidents SET state_hash = NULL, content_hash = NULL WHERE id = ?", [target.id]);
  }
  await setState(env, f.key, "1");
  console.log(`[escalation] ${f.label}: ${reports.length} report(s) gathered into ${target ? target.id : "no incident (none found)"}`);
  return reports.length;
}

/** One-off (7 Dec 2026, third attempt): it may be the alert, not the incident, that was closed. Any alert of the last
 *  five days whose title or text names Tsorona is reopened, and its incident kept on the map for three days. */
export async function reopenTsoronaAlertOnce(env: Env): Promise<number> {
  await ensureTables(env);
  const key = "reopen_tsorona_alert_2026_12_07";
  if ((await getState(env, key)) === "1") return 0;
  const names = TSORONA.names;
  const rows = await all<{ id: string; metric_snapshot: string | null }>(
    env.DB,
    `SELECT id, metric_snapshot FROM alerts WHERE created_at >= ? AND (${names.map(() => "LOWER(COALESCE(title,'') || ' ' || COALESCE(description,'') || ' ' || COALESCE(geo_label,'')) LIKE ?").join(" OR ")})`,
    [new Date(Date.now() - 5 * 86_400_000).toISOString(), ...names.map((n) => `%${n}%`)]
  );
  for (const r of rows) {
    await run(env.DB, "UPDATE alerts SET resolved_at = NULL WHERE id = ?", [r.id]);
    const incidentId = parseJson<{ incidentId?: string }>(r.metric_snapshot, {}).incidentId;
    if (incidentId) await keepIncident(env, incidentId, 3);
  }
  await setState(env, key, "1");
  console.log(`[escalation] Tsorona: ${rows.length} alert(s) reopened`);
  return rows.length;
}

/** One-off (7 Dec 2026): reports of the last four days that name several distinct places (the Telegram post on strikes
 *  near Irob, Badme and Sheraro) are split as new ones now are (splitByPlace), and each copy finds its own incident.
 *  Incidents that lose reports this way are written again; a kept incident stays kept. */
export async function splitStoredReportsOnce(env: Env): Promise<number> {
  await ensureTables(env);
  const key = "split_reports_by_place_2026_12_07";
  if ((await getState(env, key)) === "1") return 0;
  const since = new Date(Date.now() - 4 * 86_400_000).toISOString();
  const rows = (await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.created_at >= ?`, [since])).map(toStoredReport);
  const budget: GeocodeBudget = { remaining: 0 };
  let made = 0;
  for (const r of rows) {
    const parts = splitByPlace({ countryCode: r.countryCode, countryName: r.countryName, place: r.place, admin1: r.admin1, modelLat: null, modelLon: null, fatalities: r.fatalities, whatHappened: r.whatHappened, notes: [] });
    if (parts.length < 2) continue;
    for (const [i, p] of parts.entries()) {
      const loc = await resolvePlace(env, { countryCode: p.countryCode, place: p.place, admin1: p.admin1, modelLat: null, modelLon: null }, budget);
      if (i === 0) {
        await run(env.DB, "UPDATE escalation_reports SET country_code = ?, country_name = ?, place = ?, admin1 = ?, lat = ?, lon = ?, geo_precision = ?, geo_method = ?, geo_label = ?, fatalities = ?, incident_id = NULL WHERE id = ?", [
          p.countryCode, p.countryName, p.place, p.admin1, loc.lat, loc.lon, loc.precision, loc.method, loc.label, p.fatalities, r.id,
        ]);
      } else {
        await run(
          env.DB,
          `INSERT INTO escalation_reports (id, article_id, incident_id, country_code, country_name, place, admin1, lat, lon, geo_precision, geo_method, geo_label,
             event_date, date_basis, actors, indicators, fatalities, trajectory, trajectory_reason, what_happened, significance, confidence, notes, excerpt, created_at, taxonomy, taxonomy_secondary, incident_type, master_category)
           SELECT ?, article_id, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, event_date, date_basis, actors, indicators, ?, trajectory, trajectory_reason, what_happened, significance, confidence, notes, excerpt, created_at, taxonomy, taxonomy_secondary, incident_type, master_category
             FROM escalation_reports WHERE id = ?`,
          [newId(), p.countryCode, p.countryName, p.place, p.admin1, loc.lat, loc.lon, loc.precision, loc.method, loc.label, p.fatalities, r.id]
        );
        made++;
      }
    }
    if (r.incidentId) await run(env.DB, "UPDATE escalation_incidents SET state_hash = NULL WHERE id = ?", [r.incidentId]);
  }
  await setState(env, key, "1");
  console.log(`[escalation] split by place: ${made} report(s) added for places named alongside others`);
  return made;
}

/**
 * The location audit (lib/locationAudit.ts), every tick: the last week's reports and events not yet checked are
 * checked against their own words (a report filed under Chad that names Borno; a point outside its country; a point
 * far from the town it names; a country centre where a place is named). Those that fail are placed again, by the
 * gazetteers and then by an AI reading of their text; a report that moves leaves its incident and is grouped afresh,
 * unless an analyst placed that incident by hand. An event dated only by its publication gets the AI's date when the
 * date's words are in the text.
 */
const AUDIT_FIXES_PER_TICK = 20;
let auditColumns = false;
async function auditLocations(env: Env): Promise<{ checked: number; moved: number }> {
  await ensureSituationTable(env);
  if (!auditColumns) {
    for (const t of ["escalation_reports", "situation_events"]) {
      try {
        await env.DB.prepare(`ALTER TABLE ${t} ADD COLUMN loc_audit TEXT`).run();
      } catch {
        // already there
      }
    }
    auditColumns = true;
  }
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  // Checked again under rules added since (7 Dec 2026: the countries a text names by its people, "Yemeni army").
  const recheck = "loc_audit_recheck_2026_12_07_demonyms";
  if ((await getState(env, recheck)) !== "1") {
    await run(env.DB, `UPDATE escalation_reports SET loc_audit = NULL WHERE created_at >= ? AND loc_audit IN ('ok', 'checked', 'ai-checked')`, [since]);
    await run(env.DB, `UPDATE situation_events SET loc_audit = NULL WHERE created_at >= ? AND loc_audit IN ('ok', 'checked', 'ai-checked')`, [since]);
    await setState(env, recheck, "1");
  }
  const budget: GeocodeBudget = { remaining: 5 };
  let checked = 0, moved = 0, fixes = 0;

  const rows = (await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.created_at >= ? AND r.loc_audit IS NULL ORDER BY r.created_at DESC LIMIT 300`, [since])).map(toStoredReport);
  const ok: string[] = [];
  for (const r of rows) {
    const text = [r.title, r.whatHappened, r.excerpt].filter(Boolean).join("\n");
    const wrongCountry = reconcileCountry({ countryCode: r.countryCode, place: r.place, admin1: r.admin1 }, text).changed;
    const bad = wrongCountry || !!pointMismatch({ countryCode: r.countryCode, lat: r.lat, lon: r.lon, place: r.place, admin1: r.admin1, method: r.geoMethod, precision: r.geoPrecision });
    if (!bad) {
      ok.push(r.id);
      continue;
    }
    if (fixes >= AUDIT_FIXES_PER_TICK) continue;
    fixes++;
    checked++;
    const pinned = r.incidentId ? await first<{ manual_lat: number | null }>(env.DB, "SELECT manual_lat FROM escalation_incidents WHERE id = ?", [r.incidentId]) : null;
    if (pinned?.manual_lat != null) {
      await run(env.DB, "UPDATE escalation_reports SET loc_audit = 'pinned' WHERE id = ?", [r.id]);
      continue;
    }
    const c = await placeChecked(env, { countryCode: r.countryCode, place: r.place, admin1: r.admin1, modelLat: null, modelLon: null }, text, { title: r.title, publishedAt: r.publishedAt }, budget);
    const far = distanceKm(r.lat, r.lon, c.loc.lat, c.loc.lon) > 25 || c.q.countryCode !== r.countryCode;
    const newDate = r.dateBasis === "publication" && c.aiDate && c.aiDate <= new Date().toISOString().slice(0, 10) && Date.now() - Date.parse(`${c.aiDate}T00:00:00Z`) <= 7 * 86_400_000 ? c.aiDate : null;
    if (far || newDate) {
      moved++;
      await run(
        env.DB,
        `UPDATE escalation_reports SET country_code = ?, country_name = ?, place = ?, admin1 = ?, lat = ?, lon = ?, geo_precision = ?, geo_method = ?, geo_label = ?,
           event_date = ?, date_basis = ?, notes = ?, loc_audit = 'moved', incident_id = CASE WHEN ? THEN NULL ELSE incident_id END WHERE id = ?`,
        [
          c.q.countryCode, countryName(c.q.countryCode), c.q.place, c.q.admin1, c.loc.lat, c.loc.lon, c.loc.precision, c.loc.method, c.loc.label,
          newDate ?? r.eventDate, newDate ? "stated" : r.dateBasis, JSON.stringify([...r.notes, ...c.notes, ...(newDate ? [`Date ${newDate} from a second AI reading of the text.`] : [])]),
          far ? 1 : 0, r.id,
        ]
      );
      if (r.incidentId) await run(env.DB, "UPDATE escalation_incidents SET state_hash = NULL WHERE id = ?", [r.incidentId]);
    } else {
      await run(env.DB, "UPDATE escalation_reports SET loc_audit = ? WHERE id = ?", [c.aiUsed ? "ai-checked" : "checked", r.id]);
    }
  }
  for (let i = 0; i < ok.length; i += 90) {
    const ids = ok.slice(i, i + 90);
    await run(env.DB, `UPDATE escalation_reports SET loc_audit = 'ok' WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
  }

  // Non-armed events.
  const evs = await all<{ id: string; title: string; summary: string; quote: string; country_code: string; place: string | null; lat: number; lon: number; precision: string; event_date: string; created_at: string }>(
    env.DB,
    `SELECT id, title, summary, quote, country_code, place, lat, lon, precision, event_date, created_at FROM situation_events WHERE created_at >= ? AND loc_audit IS NULL ORDER BY created_at DESC LIMIT 300`,
    [since]
  );
  const evOk: string[] = [];
  for (const e of evs) {
    const text = `${e.title}\n${e.summary}\n${e.quote}`;
    const wrong = reconcileCountry({ countryCode: e.country_code, place: e.place, admin1: null }, text).changed;
    const bad = wrong || !!pointMismatch({ countryCode: e.country_code, lat: e.lat, lon: e.lon, place: e.place, admin1: null, precision: e.precision, method: e.precision === "country" ? "country-centroid" : null });
    if (!bad) {
      evOk.push(e.id);
      continue;
    }
    if (fixes >= AUDIT_FIXES_PER_TICK) continue;
    fixes++;
    checked++;
    const c = await placeChecked(env, { countryCode: e.country_code, place: e.place, admin1: null, modelLat: null, modelLon: null }, text, { title: e.title, publishedAt: e.created_at }, budget);
    const far = distanceKm(e.lat, e.lon, c.loc.lat, c.loc.lon) > 25 || c.q.countryCode !== e.country_code;
    if (far) moved++;
    await run(
      env.DB,
      `UPDATE situation_events SET country_code = ?, country_name = ?, place = ?, lat = ?, lon = ?, precision = ?, loc_audit = ? WHERE id = ?`,
      far
        ? [c.q.countryCode, countryName(c.q.countryCode), c.loc.precision === "country" ? null : c.loc.label, c.loc.lat, c.loc.lon, c.loc.precision, "moved", e.id]
        : [e.country_code, countryName(e.country_code), e.place, e.lat, e.lon, e.precision, c.aiUsed ? "ai-checked" : "checked", e.id]
    );
  }
  for (let i = 0; i < evOk.length; i += 90) {
    const ids = evOk.slice(i, i + 90);
    await run(env.DB, `UPDATE situation_events SET loc_audit = 'ok' WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
  }
  if (moved) console.log(`[escalation] location audit: ${checked} checked again, ${moved} moved or redated`);
  return { checked, moved };
}

/** One-off (7 Dec 2026, at Simon's request): the incident database's "AOG / Terrorism" sector reads "Non-State Armed
 *  Group (NSAG)". The sector code (AOG) is unchanged, so filters and coding are unaffected. */
async function relabelNsagOnce(env: Env): Promise<void> {
  const key = "relabel_nsag_2026_12_07";
  if ((await getState(env, key)) === "1") return;
  try {
    await run(env.DB, `UPDATE incidents SET sector = 'Non-State Armed Group (NSAG)' WHERE UPPER(TRIM(sector)) IN ('AOG / TERRORISM', 'AOG/TERRORISM', 'AOG', 'AOG (ARMED OPPOSITION GROUP)')`);
  } catch {
    // no incident database here
  }
  await setState(env, key, "1");
}

/**
 * Once (12 Dec 2026): the last 30 days recoded under the accuracy rules (lib/incidentTypes.ts enforceCategoryRules).
 * Arrests and dispersals filed as protests or political events become State Security Forces events; health records
 * that are response efforts, not outbreaks, are removed; the same for rows waiting in the daily review.
 */
export async function recategoriseOnce(env: Env): Promise<{ events: number; removed: number; reports: number; staged: number }> {
  const key = "recategorise_2026_12_12";
  const out = { events: 0, removed: 0, reports: 0, staged: 0 };
  await ensureTables(env);
  if ((await getState(env, key)) === "1") return out;
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  try {
    await ensureSituationTable(env);
    const rows = await all<{ id: string; type: string; taxonomy: string | null; master_category: string | null; incident_type: string | null; summary: string; deaths: number | null; affected: number | null }>(
      env.DB,
      `SELECT id, type, taxonomy, master_category, incident_type, summary, deaths, affected FROM situation_events WHERE event_date >= ?`,
      [since]
    );
    for (const r of rows) {
      const m = asMasterCode(r.master_category) ?? masterOf(r.taxonomy ?? SITUATION_BY_ID[r.type]?.taxonomy ?? null, r.incident_type);
      if (!m) continue;
      const ruled = enforceCategoryRules(m, r.incident_type ?? guessSubcategory(r.summary, m), r.summary, { deaths: r.deaths, affected: r.affected });
      if (!ruled) {
        await run(env.DB, `DELETE FROM situation_events WHERE id = ?`, [r.id]);
        out.removed++;
      } else if (ruled.master !== m || ruled.sub !== r.incident_type) {
        const type = ruled.master === "STF" && r.type === "protest_or_unrest" ? "arrest_or_crackdown" : r.type;
        await run(env.DB, `UPDATE situation_events SET master_category = ?, incident_type = ?, taxonomy = ?, type = ? WHERE id = ?`, [ruled.master, ruled.sub, legacyOf(ruled.master, ruled.sub), type, r.id]);
        out.events++;
      }
    }
  } catch (err) {
    console.error("[recategorise] situation events", err);
  }
  try {
    const reps = await all<{ id: string; master_category: string | null; incident_type: string | null; what_happened: string; fatalities: number | null }>(
      env.DB,
      `SELECT id, master_category, incident_type, what_happened, fatalities FROM escalation_reports WHERE event_date >= ? AND master_category IN ('PRO', 'POL')`,
      [since]
    );
    for (const r of reps) {
      const m = asMasterCode(r.master_category)!;
      const ruled = enforceCategoryRules(m, r.incident_type, r.what_happened, { deaths: r.fatalities });
      if (ruled && (ruled.master !== m || ruled.sub !== r.incident_type)) {
        await run(env.DB, `UPDATE escalation_reports SET master_category = ?, incident_type = ?, taxonomy = ? WHERE id = ?`, [ruled.master, ruled.sub, legacyOf(ruled.master, ruled.sub), r.id]);
        out.reports++;
      }
    }
  } catch (err) {
    console.error("[recategorise] reports", err);
  }
  try {
    const staged = await all<{ id: string; row_json: string }>(env.DB, `SELECT id, row_json FROM incident_staging WHERE status = 'pending'`);
    const bySector: Record<string, MasterCode> = { "Protests & Demonstrations": "PRO", "Political & Civil Unrest": "POL", Health: "HLT" };
    for (const s of staged) {
      let row: Record<string, unknown>;
      try {
        row = JSON.parse(s.row_json);
      } catch {
        continue;
      }
      const m = bySector[String(row.sector ?? "")];
      if (!m) continue;
      const text = String(row.details ?? "");
      const ruled = enforceCategoryRules(m, guessSubcategory(text, m), text);
      if (!ruled) {
        await run(env.DB, `UPDATE incident_staging SET status = 'rejected' WHERE id = ?`, [s.id]);
        out.staged++;
      } else if (ruled.master === "STF") {
        row.sector = MASTER_BY_CODE.STF.sectorName;
        row.operation = ruled.sub === "STF-13" ? "Intimidation & Harassment" : "Arrest & Detention";
        row.tactic = subcategoryLabel(ruled.sub);
        await run(env.DB, `UPDATE incident_staging SET row_json = ? WHERE id = ?`, [JSON.stringify(row), s.id]);
        out.staged++;
      }
    }
  } catch {
    // no review table here
  }
  await setState(env, key, "1");
  console.log("[recategorise]", JSON.stringify(out));
  return out;
}

/** Once (12 Dec 2026): records of the last 30 days whose description is a reaction to an incident (an official's
 *  statement, order or visit; an investigation, funeral or trial), not the incident, are removed (lib/incidentReview.ts). */
export async function dropReactionsOnce(env: Env): Promise<{ events: number; reports: number; staged: number }> {
  const key = "drop_reactions_2026_12_12";
  const out = { events: 0, reports: 0, staged: 0 };
  await ensureTables(env);
  if ((await getState(env, key)) === "1") return out;
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  try {
    await ensureSituationTable(env);
    for (const r of await all<{ id: string; summary: string }>(env.DB, `SELECT id, summary FROM situation_events WHERE event_date >= ?`, [since])) {
      if (!isReactionOnly(r.summary)) continue;
      await run(env.DB, `DELETE FROM situation_events WHERE id = ?`, [r.id]);
      out.events++;
    }
  } catch (err) {
    console.error("[reactions] situation events", err);
  }
  try {
    for (const r of await all<{ id: string; what_happened: string }>(env.DB, `SELECT id, what_happened FROM escalation_reports WHERE event_date >= ?`, [since])) {
      if (!isReactionOnly(r.what_happened)) continue;
      await run(env.DB, `DELETE FROM escalation_reports WHERE id = ?`, [r.id]);
      out.reports++;
    }
  } catch (err) {
    console.error("[reactions] reports", err);
  }
  try {
    for (const r of await all<{ id: string; row_json: string }>(env.DB, `SELECT id, row_json FROM incident_staging WHERE status = 'pending'`)) {
      let details = "";
      try {
        details = String(JSON.parse(r.row_json).details ?? "");
      } catch {
        continue;
      }
      if (!isReactionOnly(details)) continue;
      await run(env.DB, `UPDATE incident_staging SET status = 'rejected' WHERE id = ?`, [r.id]);
      out.staged++;
    }
  } catch {
    // no review table here
  }
  await setState(env, key, "1");
  console.log("[reactions]", JSON.stringify(out));
  return out;
}

/**
 * The records held before the AI duplicate check existed (13 Dec 2026), the last 14 days, checked the same way a
 * few dozen at a time until all are done: a non-armed record that the AI reads as one already held takes that
 * record's type and place (so the two show as one, with both sources); an armed-conflict incident that is the same
 * as an earlier one hands it its reports and is closed.
 */
/**
 * The standing duplicate sweep (13 Dec 2026, "three helicopter crashes in Baidoa"): every tick, every record on the
 * map from the last 14 days — non-armed events and armed-conflict incidents alike, across both — is compared with
 * the others that could be the same incident (the comparison rules, lib/incidentSimilarity.ts, then the AI). Each pair is judged once
 * (dedupe_pairs_v4); a duplicate is folded into the record that is better placed or better sourced:
 *  - two events: the other's rows take the kept one's type, category and place, so they show as one with all sources;
 *  - two incidents: the other's reports move to the kept one, and it is closed;
 *  - an event and an incident: the one with fewer sources goes (an accident stays an event, never an escalation).
 * An analyst's moved or edited record is always the one kept.
 */
export async function sweepDuplicates(env: Env, budget = 40): Promise<{ asked: number; merged: number }> {
  await ensureTables(env);
  await ensureSituationTable(env);
  // v4 (23 Dec 2026): every pair judged again under the comparison rules (lib/incidentSimilarity.ts).
  await run(env.DB, `CREATE TABLE IF NOT EXISTS dedupe_pairs_v4 (a TEXT NOT NULL, b TEXT NOT NULL, same INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY (a, b))`);
  const out = { asked: 0, merged: 0 };
  const since = new Date(Date.now() - 21 * 86_400_000).toISOString().slice(0, 10);
  const events = await getSituationEvents(env, 21);
  const evById = new Map<string, SituationEvent>();
  const items: SweepItem[] = [];
  for (const e of events) {
    const key = `s:${[...e.ids].sort()[0]}`;
    evById.set(key, e);
    items.push({ key, kind: "situation", countryCode: e.countryCode, date: e.lastDate, lat: e.lat, lon: e.lon, precision: e.precision, category: e.masterCategory, description: e.summary, place: e.place, sources: e.outlets, manual: e.movedByAnalyst, deaths: e.deaths, sub: e.incidentType });
  }
  const incs = await all<{ id: string; country_code: string; lat: number; lon: number; geo_precision: string; location_label: string | null; admin1: string | null; manual_lat: number | null; date: string; what: string; cat: string | null; sub: string | null; deaths: number | null; actors: string | null; n: number }>(
    env.DB,
    `SELECT i.id, i.country_code, COALESCE(i.manual_lat, i.lat) AS lat, COALESCE(i.manual_lon, i.lon) AS lon, i.geo_precision, i.location_label, i.admin1, i.manual_lat,
            (SELECT MAX(substr(r.event_date, 1, 10)) FROM escalation_reports r WHERE r.incident_id = i.id) AS date,
            (SELECT r.what_happened FROM escalation_reports r WHERE r.incident_id = i.id ORDER BY length(r.what_happened) DESC LIMIT 1) AS what,
            (SELECT r.master_category FROM escalation_reports r WHERE r.incident_id = i.id AND r.master_category IS NOT NULL LIMIT 1) AS cat,
            (SELECT r.incident_type FROM escalation_reports r WHERE r.incident_id = i.id AND r.incident_type IS NOT NULL LIMIT 1) AS sub,
            (SELECT MAX(r.fatalities) FROM escalation_reports r WHERE r.incident_id = i.id) AS deaths,
            (SELECT group_concat(r.actors, '|') FROM escalation_reports r WHERE r.incident_id = i.id) AS actors,
            (SELECT COUNT(*) FROM escalation_reports r WHERE r.incident_id = i.id) AS n
       FROM escalation_incidents i WHERE i.status = 'active'`
  );
  for (const i of incs) {
    if (!i.date || i.date < since || !i.what) continue;
    const actors = (i.actors ?? "").split("|").flatMap((a) => parseJson<unknown[]>(a, [])).map((x) => (typeof x === "string" ? x : String((x as { name?: string })?.name ?? ""))).filter(Boolean);
    items.push({ key: `i:${i.id}`, kind: "incident", countryCode: i.country_code, date: i.date, lat: i.lat, lon: i.lon, precision: i.manual_lat != null ? "place" : i.geo_precision, category: i.cat, description: i.what, place: i.location_label, admin1: i.admin1, sources: i.n, manual: i.manual_lat != null, actors: [...new Set(actors)].slice(0, 8), deaths: i.deaths, sub: i.sub });
  }
  items.sort((a, b) => a.date.localeCompare(b.date));
  const judged = new Set((await all<{ a: string; b: string }>(env.DB, `SELECT a, b FROM dedupe_pairs_v4`)).map((p) => `${p.a}|${p.b}`));
  const pairKey = (x: string, y: string) => (x < y ? [x, y] : [y, x]);
  const gone = new Set<string>();
  const better = (a: SweepItem, b: SweepItem) =>
    Number(a.manual) - Number(b.manual) ||
    (a.kind === "situation" && a.category === "ACC" ? 1 : 0) - (b.kind === "situation" && b.category === "ACC" ? 1 : 0) ||
    (PRECISION_SCORE[a.precision] ?? 0) - (PRECISION_SCORE[b.precision] ?? 0) ||
    a.sources - b.sources;
  // Each record against every earlier one within three days and reach (lib/incidentSimilarity.ts): a pair the rules
  // call the same is merged at once; a pair they leave open goes to the AI with what the rules found; the rest are
  // different. The strongest pairs go first.
  const sim = (x: SweepItem, y: SweepItem) =>
    similarity(
      { date: x.date, lat: x.lat, lon: x.lon, precision: x.precision, countryCode: x.countryCode, category: x.category, sub: x.sub, deaths: x.deaths, actors: x.actors, place: x.place, admin1: x.admin1, description: x.description },
      { date: y.date, lat: y.lat, lon: y.lon, precision: y.precision, countryCode: y.countryCode, category: y.category, sub: y.sub, deaths: y.deaths, actors: y.actors, place: y.place, admin1: y.admin1, description: y.description }
    );
  const dayOf = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00Z`);
  const work: { item: SweepItem; cands: { c: SweepItem; s: Similarity }[]; best: number }[] = [];
  for (const [n, a] of items.entries()) {
    const cands: { c: SweepItem; s: Similarity }[] = [];
    for (let m = n - 1; m >= 0; m--) {
      const b = items[m];
      if (dayOf(a.date) - dayOf(b.date) > 3 * 86_400_000) break; // sorted by date
      if (judged.has(pairKey(a.key, b.key).join("|"))) continue;
      if (Math.abs(a.lat - b.lat) > 6 || Math.abs(a.lon - b.lon) > 6) continue;
      const s = sim(a, b);
      if (s.verdict === "different") continue;
      cands.push({ c: b, s });
    }
    if (cands.length) {
      cands.sort((x, y) => y.s.score - x.s.score);
      work.push({ item: a, cands: cands.slice(0, 12), best: cands[0].s.score });
    }
  }
  work.sort((x, y) => y.best - x.best);
  for (const { item, cands: scored } of work) {
    if (out.asked + out.merged >= budget) break;
    if (gone.has(item.key)) continue;
    const open = scored.filter(({ c }) => !gone.has(c.key) && !judged.has(pairKey(item.key, c.key).join("|")));
    if (!open.length) continue;
    let hitKey: string | null = null;
    let where: { place: string | null; admin1: string | null } | null = null;
    const sure = open.find(({ s }) => s.verdict === "same");
    if (sure) {
      hitKey = sure.c.key;
    } else {
      out.asked++;
      const verdict = await sameIncidentWhere(
        env,
        { description: item.description, date: item.date, place: item.place, category: item.category },
        open.map(({ c, s }) => ({ id: c.key, kind: c.kind === "incident" ? ("report" as const) : ("situation" as const), date: c.date, place: c.place, category: c.category, description: c.description, lat: c.lat, lon: c.lon, precision: c.precision, rule: `similarity ${s.score} (${s.why})` }))
      );
      hitKey = verdict?.match.id ?? null;
      where = verdict ? { place: verdict.place, admin1: verdict.admin1 } : null;
    }
    for (const { c } of open) {
      const [a, b] = pairKey(item.key, c.key);
      await run(env.DB, `INSERT OR REPLACE INTO dedupe_pairs_v4 (a, b, same, at) VALUES (?, ?, ?, ?)`, [a, b, hitKey === c.key ? 1 : 0, nowIso()]);
      judged.add(`${a}|${b}`);
    }
    if (!hitKey) continue;
    const other = open.find(({ c }) => c.key === hitKey)!.c;
    const [keep, drop] = better(item, other) >= 0 ? [item, other] : [other, item];
    if (drop.manual) continue; // two records an analyst has edited are left for the analyst
    await mergeInto(env, keep, drop, evById);
    gone.add(drop.key);
    out.merged++;
    // The kept incident's write-up is redone with every source, so the alert shows where they disagree.
    if (keep.kind === "incident") await run(env.DB, "UPDATE escalation_incidents SET state_hash = NULL WHERE id = ?", [keep.key.slice(2)]);
    // Placed where the two records' details say it happened (not on whichever village either was pinned to).
    if (!keep.manual && (where?.place || where?.admin1)) await placeMerged(env, keep, drop, evById, where.place, where.admin1).catch(() => null);
  }
  // Old verdicts are forgotten after three weeks, with the records they were about.
  await run(env.DB, `DELETE FROM dedupe_pairs_v4 WHERE at < ?`, [new Date(Date.now() - 28 * 86_400_000).toISOString()]);
  if (out.asked) console.log("[duplicate sweep]", JSON.stringify(out));
  return out;
}

/** Moves a merged incident to the place the AI read from both records' details. */
async function placeMerged(env: Env, keep: SweepItem, drop: SweepItem, evById: Map<string, SituationEvent>, place: string | null, admin1: string | null): Promise<void> {
  const c = await placeChecked(env, { countryCode: keep.countryCode, place, admin1, modelLat: null, modelLon: null }, `${keep.description}\n${drop.description}`, null, { remaining: 2 });
  if (c.notes.some((n) => n.startsWith("Location uncertain")) || c.loc.precision === "country") return;
  if ((PRECISION_SCORE[c.loc.precision] ?? 0) < (PRECISION_SCORE[keep.precision] ?? 0) && c.loc.precision === "region") return;
  if (keep.kind === "situation") {
    const ids = [...(evById.get(keep.key)?.ids ?? []), ...(drop.kind === "situation" ? evById.get(drop.key)?.ids ?? [] : [])];
    if (!ids.length) return;
    await run(
      env.DB,
      `UPDATE situation_events SET country_code = ?, country_name = ?, place = ?, lat = ?, lon = ?, precision = ? WHERE manual_at IS NULL AND id IN (${ids.map(() => "?").join(",")})`,
      [c.q.countryCode, countryName(c.q.countryCode), c.loc.label, c.loc.lat, c.loc.lon, c.loc.precision, ...ids]
    );
  } else {
    const id = keep.key.slice(2);
    await run(
      env.DB,
      `UPDATE escalation_reports SET country_code = ?, country_name = ?, place = ?, admin1 = ?, lat = ?, lon = ?, geo_precision = ?, geo_method = ?, geo_label = ? WHERE incident_id = ?`,
      [c.q.countryCode, countryName(c.q.countryCode), c.q.place, c.q.admin1, c.loc.lat, c.loc.lon, c.loc.precision, c.loc.method, c.loc.label, id]
    );
    await run(env.DB, `UPDATE escalation_incidents SET lat = ?, lon = ?, geo_precision = ?, location_label = ?, state_hash = NULL WHERE id = ? AND manual_lat IS NULL`, [c.loc.lat, c.loc.lon, c.loc.precision, c.loc.label, id]);
  }
}

async function mergeInto(env: Env, keep: SweepItem, drop: SweepItem, evById: Map<string, SituationEvent>): Promise<void> {
  // The duplicate leaves the review queue too: the kept record's rows carry the incident (lib/pinEdits.ts).
  {
    const { rejectStagedFor } = await import("./lib/pinEdits");
    const dropRef = drop.kind === "incident" ? `inc:${drop.key.slice(2)}` : `sit:${drop.key.slice(2)}`;
    await rejectStagedFor(env, dropRef).catch(() => 0);
  }
  const dropIds = drop.kind === "situation" ? evById.get(drop.key)?.ids ?? [] : [];
  const marks = dropIds.map(() => "?").join(",");
  if (keep.kind === "situation" && drop.kind === "situation") {
    const k = evById.get(keep.key);
    if (!k || !dropIds.length) return;
    const lead = await first<{ type: string; incident_type: string | null; master_category: string | null; taxonomy: string | null }>(env.DB, `SELECT type, incident_type, master_category, taxonomy FROM situation_events WHERE id = ?`, [k.ids[0]]);
    if (!lead) return;
    await run(
      env.DB,
      `UPDATE situation_events SET type = ?, incident_type = ?, master_category = ?, taxonomy = ?, place = ?, lat = ?, lon = ?, precision = ? WHERE id IN (${marks})`,
      [lead.type, lead.incident_type, lead.master_category, lead.taxonomy, k.place, k.lat, k.lon, k.precision, ...dropIds]
    );
  } else if (keep.kind === "incident" && drop.kind === "incident") {
    const keepId = keep.key.slice(2), dropId = drop.key.slice(2);
    await run(env.DB, `UPDATE escalation_reports SET incident_id = ? WHERE incident_id = ?`, [keepId, dropId]);
    await run(env.DB, `UPDATE escalation_incidents SET status = 'dismissed', updated_at = ? WHERE id = ?`, [nowIso(), dropId]);
  } else if (drop.kind === "situation") {
    if (dropIds.length) await run(env.DB, `DELETE FROM situation_events WHERE id IN (${marks})`, dropIds);
  } else {
    // The incident duplicates an event that is kept: it is closed, its reports stay with it so it does not return.
    await run(env.DB, `UPDATE escalation_incidents SET status = 'dismissed', updated_at = ? WHERE id = ?`, [nowIso(), drop.key.slice(2)]);
  }
}

export async function dedupeHeldRecords(env: Env, budget = 40): Promise<{ checked: number; merged: number; done: boolean }> {
  const startKey = "dedupe_start_2026_12_13";
  const sitKey = "dedupe_sit_cursor_2026_12_13";
  const incKey = "dedupe_inc_cursor_2026_12_13";
  const out = { checked: 0, merged: 0, done: false };
  await ensureTables(env);
  await ensureSituationTable(env);
  let start = await getState(env, startKey);
  if (!start) await setState(env, startKey, (start = nowIso()));
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  const window = (d: string) => {
    const day = Date.parse(`${d.slice(0, 10)}T12:00:00Z`);
    return [new Date(day - 3 * 86_400_000).toISOString().slice(0, 10), new Date(day + 3 * 86_400_000).toISOString().slice(0, 10)];
  };

  // Non-armed records.
  let cursor = (await getState(env, sitKey)) ?? "";
  if (cursor !== "done") {
    type Row = { id: string; type: string; event_date: string; place: string | null; master_category: string | null; summary: string; lat: number; lon: number; precision: string; country_code: string; created_at: string; article_id: string };
    const rows = await all<Row>(
      env.DB,
      `SELECT id, type, event_date, place, master_category, summary, lat, lon, precision, country_code, created_at, article_id FROM situation_events
        WHERE event_date >= ? AND created_at > ? AND created_at < ? ORDER BY created_at LIMIT 200`,
      [since, cursor, start]
    );
    for (const r of rows) {
      if (out.checked >= budget) break;
      cursor = r.created_at;
      const [from, to] = window(r.event_date);
      const prior = await all<Row>(
        env.DB,
        `SELECT id, type, event_date, place, master_category, summary, lat, lon, precision, country_code, created_at, article_id FROM situation_events
          WHERE country_code = ? AND event_date BETWEEN ? AND ? AND created_at < ? AND article_id != ? ORDER BY created_at DESC LIMIT 60`,
        [r.country_code, from, to, r.created_at, r.article_id]
      );
      const seen = new Set<string>();
      const cands: DupCandidate[] = [];
      for (const x of prior) {
        const k = `${x.type}|${x.place ?? ""}|${x.lat.toFixed(2)},${x.lon.toFixed(2)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        // Already shown as one with this record: nothing to ask.
        if (x.type === r.type && (x.place ?? "") === (r.place ?? "") && Math.abs(x.lat - r.lat) < 0.05 && Math.abs(x.lon - r.lon) < 0.05) {
          cands.length = 0;
          break;
        }
        cands.push({ id: x.id, kind: "situation", date: x.event_date, place: x.place, category: x.master_category, description: x.summary, lat: x.lat, lon: x.lon, precision: x.precision, type: x.type });
      }
      const near = plausibleCandidates({ lat: r.lat, lon: r.lon, precision: r.precision }, cands);
      if (!near.length) continue;
      out.checked++;
      const hit = await sameIncident(env, { description: r.summary, date: r.event_date, place: r.place, category: r.master_category }, near);
      if (!hit) continue;
      await run(env.DB, `UPDATE situation_events SET type = ?, place = ?, lat = ?, lon = ?, precision = ? WHERE id = ? AND manual_at IS NULL`, [hit.type ?? r.type, hit.place, hit.lat, hit.lon, hit.precision, r.id]);
      out.merged++;
    }
    await setState(env, sitKey, rows.length < 200 && out.checked < budget ? "done" : cursor);
  }

  // Armed-conflict incidents.
  let incCursor = (await getState(env, incKey)) ?? "";
  if (incCursor !== "done" && out.checked < budget) {
    type Inc = { id: string; country_code: string; created_at: string };
    const incs = await all<Inc>(
      env.DB,
      `SELECT id, country_code, created_at FROM escalation_incidents WHERE status = 'active' AND created_at > ? AND created_at < ? AND created_at >= ? ORDER BY created_at LIMIT 200`,
      [incCursor, start, since]
    );
    const describe = async (id: string) =>
      (await all<{ event_date: string; place: string | null; master_category: string | null; what_happened: string; lat: number; lon: number; geo_precision: string }>(
        env.DB,
        `SELECT event_date, place, master_category, what_happened, lat, lon, geo_precision FROM escalation_reports WHERE incident_id = ? ORDER BY created_at LIMIT 1`,
        [id]
      ))[0];
    let finished = true;
    for (const inc of incs) {
      if (out.checked >= budget) {
        finished = false;
        break;
      }
      incCursor = inc.created_at;
      const me = await describe(inc.id);
      if (!me) continue;
      const [from, to] = window(me.event_date);
      const others = await all<{ id: string }>(
        env.DB,
        `SELECT DISTINCT i.id FROM escalation_incidents i JOIN escalation_reports r ON r.incident_id = i.id
          WHERE i.status = 'active' AND i.country_code = ? AND i.created_at < ? AND substr(r.event_date, 1, 10) BETWEEN ? AND ? LIMIT 30`,
        [inc.country_code, inc.created_at, from, to]
      );
      const cands: DupCandidate[] = [];
      for (const o of others) {
        const d = await describe(o.id);
        if (d) cands.push({ id: o.id, kind: "report", date: d.event_date.slice(0, 10), place: d.place, category: d.master_category, description: d.what_happened, lat: d.lat, lon: d.lon, precision: d.geo_precision });
      }
      const near = plausibleCandidates({ lat: me.lat, lon: me.lon, precision: me.geo_precision }, cands);
      if (!near.length) continue;
      out.checked++;
      const hit = await sameIncident(env, { description: me.what_happened, date: me.event_date.slice(0, 10), place: me.place, category: me.master_category }, near);
      if (!hit) continue;
      await run(env.DB, `UPDATE escalation_reports SET incident_id = ? WHERE incident_id = ?`, [hit.id, inc.id]);
      await run(env.DB, `UPDATE escalation_incidents SET status = 'dismissed', updated_at = ? WHERE id = ?`, [nowIso(), inc.id]);
      out.merged++;
    }
    await setState(env, incKey, finished && incs.length < 200 ? "done" : incCursor);
  }
  out.done = (await getState(env, sitKey)) === "done" && (await getState(env, incKey)) === "done";
  if (out.checked) console.log("[dedupe]", JSON.stringify(out));
  return out;
}

/** One-off (13 Dec 2026): records placed on the model's own guess for "Baidoa airport", "near Baidoa" and the like
 *  are moved onto the town (knownPlaceWithin), so reports of one incident sit together and the sweep folds them. */
async function snapQualifiedPlacesOnce(env: Env): Promise<{ events: number; reports: number }> {
  const key = "snap_qualified_places_2026_12_13";
  const out = { events: 0, reports: 0 };
  if ((await getState(env, key)) === "1") return out;
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  for (const r of await all<{ id: string; country_code: string; place: string | null }>(env.DB, `SELECT id, country_code, place FROM situation_events WHERE created_at >= ? AND precision = 'approximate' AND manual_at IS NULL`, [since])) {
    const k = knownPlaceWithin(r.country_code, r.place);
    if (!k) continue;
    await run(env.DB, `UPDATE situation_events SET lat = ?, lon = ?, precision = ? WHERE id = ?`, [k.lat, k.lon, k.precision, r.id]);
    out.events++;
  }
  for (const r of await all<{ id: string; country_code: string; place: string | null; geo_label: string | null }>(env.DB, `SELECT id, country_code, place, geo_label FROM escalation_reports WHERE created_at >= ? AND geo_precision = 'approximate'`, [since])) {
    const k = knownPlaceWithin(r.country_code, r.place ?? r.geo_label);
    if (!k) continue;
    await run(env.DB, `UPDATE escalation_reports SET lat = ?, lon = ?, geo_precision = ?, geo_method = ?, incident_id = NULL WHERE id = ?`, [k.lat, k.lon, k.precision, k.method, r.id]);
    out.reports++;
  }
  await setState(env, key, "1");
  console.log("[placing] snapped", JSON.stringify(out));
  return out;
}

// ── Re-checking stored placings (13 Dec 2026, "fighting in Baidoa logged in Mogadishu") ──────────

const SEAT_CITIES = new Set(
  ["mogadishu", "khartoum", "port sudan", "juba", "addis ababa", "kinshasa", "bamako", "niamey", "ouagadougou", "ndjamena", "n'djamena", "bangui", "abuja", "nairobi", "kampala", "kigali", "bujumbura", "dodoma", "dar es salaam", "maputo", "tripoli", "cairo", "asmara", "djibouti", "hargeisa", "garowe", "yaounde", "yaoundé", "nouakchott", "dakar", "conakry", "lome", "lomé", "cotonou", "accra", "lusaka", "lilongwe", "harare", "luanda", "brazzaville", "libreville", "sanaa", "aden"]
);
/** A stored placing worth a second look: placed only at a state, region or country, at a capital, or at a place the
 *  record's own description does not name. */
export function suspectPlacing(description: string, place: string | null, precision: string): boolean {
  if (precision !== "place") return true;
  const name = (place ?? "").split(",")[0].trim().toLowerCase();
  if (!name) return true;
  if (SEAT_CITIES.has(name)) return true;
  return !normalizeForMatch(description).includes(normalizeForMatch(name));
}

/**
 * Every record of the last 14 days stored before the AI placing check (or placed by an older rule) is looked at
 * again: one whose placing is suspect (suspectPlacing) has its article read again and the AI says where it happened;
 * a wrong placing is corrected (a report then finds its incident again). Reports that sit far from the incident they
 * were joined to — by a place rule or a duplicate match — are taken out of it to find the right one. Done a few
 * dozen at a time until all are checked; records moved by an analyst are left alone.
 */
export async function recheckPlacements(env: Env, budget = 30): Promise<{ checked: number; moved: number; detached: number }> {
  await ensureTables(env);
  await ensureSituationTable(env);
  const out = { checked: 0, moved: 0, detached: 0 };
  const startKey = "recheck_place_start_2026_12_13b";
  await snapQualifiedPlacesOnce(env).catch((err) => console.error("[placing] snapping failed", err));
  let start = await getState(env, startKey);
  if (!start) await setState(env, startKey, (start = nowIso()));
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const geo: GeocodeBudget = { remaining: 6 };
  const textOf = async (url: string | null, fallback: string, title: string | null) => {
    const a = url ? await readArticle(url).catch(() => null) : null;
    return { text: a?.text && a.text.length > 200 ? `${a.title ?? title ?? ""}\n${a.text}` : fallback, title: a?.title ?? title, publishedAt: a?.publishedAt ?? null };
  };

  // Reports far from their incident: out of it, to be placed in the right one.
  if ((await getState(env, "recheck_detach_2026_12_13")) !== "1") {
    const rows = await all<{ id: string; lat: number; lon: number; geo_precision: string; ilat: number; ilon: number; iprec: string }>(
      env.DB,
      `SELECT r.id, r.lat, r.lon, r.geo_precision, i.lat AS ilat, i.lon AS ilon, i.geo_precision AS iprec FROM escalation_reports r JOIN escalation_incidents i ON i.id = r.incident_id
        WHERE r.created_at >= ? AND i.status = 'active' AND i.manual_lat IS NULL`,
      [since]
    );
    for (const r of rows) {
      if (!isPointLevel(r.geo_precision as GeoPrecision) || !isPointLevel(r.iprec as GeoPrecision)) continue;
      if (distanceKm(r.lat, r.lon, r.ilat, r.ilon) <= CLUSTER_RADIUS_KM * 1.5) continue;
      await run(env.DB, "UPDATE escalation_reports SET incident_id = NULL WHERE id = ?", [r.id]);
      out.detached++;
    }
    await setState(env, "recheck_detach_2026_12_13", "1");
  }

  // Non-armed records.
  const sitKey = "recheck_sit_cursor_2026_12_13b";
  let cur = (await getState(env, sitKey)) ?? "";
  if (cur !== "done") {
    const rows = await all<{ id: string; url: string; title: string; type: string; country_code: string; place: string | null; lat: number; lon: number; precision: string; summary: string; quote: string; created_at: string; event_date: string }>(
      env.DB,
      `SELECT id, url, title, type, country_code, place, lat, lon, precision, summary, quote, created_at, event_date FROM situation_events
        WHERE created_at >= ? AND created_at > ? AND created_at < ? AND manual_at IS NULL ORDER BY created_at LIMIT 300`,
      [since, cur, start]
    );
    let finished = true;
    for (const r of rows) {
      if (out.checked >= budget) {
        finished = false;
        break;
      }
      cur = r.created_at;
      if (!suspectPlacing(r.summary, r.place, r.precision)) continue;
      out.checked++;
      const a = await textOf(r.url.startsWith("http") ? r.url : null, `${r.title}\n${r.summary}\n${r.quote}`, r.title);
      const fix = await aiCheckPlacement(env, { description: r.summary, title: a.title, text: a.text, publishedAt: a.publishedAt, at: { countryCode: r.country_code, place: r.place, admin1: null, label: r.place, lat: r.lat, lon: r.lon, precision: r.precision } }).catch(() => null);
      if (!fix) continue;
      const c = await placeChecked(env, { countryCode: fix.countryCode, place: fix.place, admin1: fix.admin1, modelLat: fix.lat, modelLon: fix.lon }, a.text, null, geo);
      if (c.notes.some((n) => n.startsWith("Location uncertain")) || (c.loc.precision === "country" && r.precision !== "country" && c.q.countryCode === r.country_code)) continue;
      await run(
        env.DB,
        `UPDATE situation_events SET country_code = ?, country_name = ?, place = ?, lat = ?, lon = ?, precision = ? WHERE id = ? AND manual_at IS NULL`,
        [c.q.countryCode, countryName(c.q.countryCode), c.loc.precision === "country" ? null : c.loc.label, c.loc.lat, c.loc.lon, c.loc.precision, r.id]
      );
      out.moved++;
    }
    await setState(env, sitKey, finished && rows.length < 300 ? "done" : cur);
  }

  // Armed-conflict reports.
  const repKey = "recheck_rep_cursor_2026_12_13b";
  let rcur = (await getState(env, repKey)) ?? "";
  if (rcur !== "done" && out.checked < budget) {
    const rows = await all<{ id: string; url: string; title: string | null; country_code: string; place: string | null; admin1: string | null; geo_label: string | null; lat: number; lon: number; geo_precision: string; what_happened: string; excerpt: string | null; created_at: string; pinned: number }>(
      env.DB,
      `SELECT r.id, a.url, a.title, r.country_code, r.place, r.admin1, r.geo_label, r.lat, r.lon, r.geo_precision, r.what_happened, r.excerpt, r.created_at,
              (SELECT COUNT(*) FROM escalation_incidents i WHERE i.id = r.incident_id AND i.manual_lat IS NOT NULL) AS pinned
         FROM escalation_reports r JOIN escalation_articles a ON a.id = r.article_id
        WHERE r.created_at >= ? AND r.created_at > ? AND r.created_at < ? ORDER BY r.created_at LIMIT 300`,
      [since, rcur, start]
    );
    let finished = true;
    for (const r of rows) {
      if (out.checked >= budget) {
        finished = false;
        break;
      }
      rcur = r.created_at;
      if (r.pinned || !suspectPlacing(r.what_happened, r.place ?? r.geo_label, r.geo_precision)) continue;
      out.checked++;
      const a = await textOf(r.url, `${r.title ?? ""}\n${r.what_happened}\n${r.excerpt ?? ""}`, r.title);
      const fix = await aiCheckPlacement(env, { description: r.what_happened, title: a.title, text: a.text, publishedAt: a.publishedAt, at: { countryCode: r.country_code, place: r.place, admin1: r.admin1, label: r.geo_label, lat: r.lat, lon: r.lon, precision: r.geo_precision } }).catch(() => null);
      if (!fix) continue;
      const c = await placeChecked(env, { countryCode: fix.countryCode, place: fix.place, admin1: fix.admin1, modelLat: fix.lat, modelLon: fix.lon }, a.text, null, geo);
      if (c.notes.some((n) => n.startsWith("Location uncertain")) || (c.loc.precision === "country" && r.geo_precision !== "country" && c.q.countryCode === r.country_code)) continue;
      await run(
        env.DB,
        `UPDATE escalation_reports SET country_code = ?, country_name = ?, place = ?, admin1 = ?, lat = ?, lon = ?, geo_precision = ?, geo_method = ?, geo_label = ?, incident_id = NULL WHERE id = ?`,
        [c.q.countryCode, countryName(c.q.countryCode), c.q.place, c.q.admin1, c.loc.lat, c.loc.lon, c.loc.precision, c.loc.method, c.loc.label, r.id]
      );
      out.moved++;
    }
    await setState(env, repKey, finished && rows.length < 300 ? "done" : rcur);
  }
  if (out.checked || out.detached) console.log("[placing re-check]", JSON.stringify(out));
  return out;
}

// ── The AI review of every record (23 Dec 2026, "a Saudi Arabia incident in Malawi") ──────────

/** Records reviewed by the AI per tick (one call each, with the article read again). */
const REVIEW_PER_TICK = 30;
/** How far back every record is reviewed; active markers are reviewed whatever their age. */
const REVIEW_DAYS = 45;
/** Coding changes a report may take: armed-conflict, crime, communal, political and protest records. */
const REPORT_MASTERS = new Set<MasterCode>(["NSAG", "STF", "CRM", "ICV", "POL", "PRO"]);
let reviewColumns = false;

/**
 * Every armed-conflict report and every other event on the map from the last 45 days, and every report behind an
 * active marker, is read again by the AI with its article (lib/recordReview.ts): placing and coding together. A wrong
 * country or place is corrected (and checked the same way as a new report: gazetteer, geocoder, country border, at
 * sea off the right coast); a wrong category or type is corrected under the codebook's rules. A moved report leaves
 * its marker to join the right one; a marker whose reports changed is written again. Records an analyst moved or
 * edited are left alone. Each record is reviewed once (ai_review); the obviously wrong (the point outside its
 * country, or its text naming another country) go first, then the newest.
 */
export async function reviewAllRecords(env: Env, budget = REVIEW_PER_TICK): Promise<{ reviewed: number; moved: number; recoded: number }> {
  await ensureTables(env);
  await ensureSituationTable(env);
  const out = { reviewed: 0, moved: 0, recoded: 0 };
  let noModel = false;
  if (!reviewColumns) {
    for (const tb of ["escalation_reports", "situation_events"]) {
      try {
        await env.DB.prepare(`ALTER TABLE ${tb} ADD COLUMN ai_review TEXT`).run();
      } catch {
        // already there
      }
    }
    reviewColumns = true;
  }
  const since = new Date(Date.now() - REVIEW_DAYS * 86_400_000).toISOString();
  // 23 Dec 2026: every record reviewed again with the AI placer (country, province and sea checked against the
  // boundaries); the first review only corrected what its own reading flagged.
  if ((await getState(env, "record_review_v2")) !== "1") {
    await run(env.DB, `UPDATE escalation_reports SET ai_review = NULL WHERE ai_review IS NOT NULL AND ai_review != 'pinned'`);
    await run(env.DB, `UPDATE situation_events SET ai_review = NULL WHERE ai_review IS NOT NULL`);
    await setState(env, "record_review_v2", "1");
  }
  const geo: GeocodeBudget = { remaining: 8 };
  const textOf = async (url: string | null, fallback: string, title: string | null) => {
    const post = !url || isXPostLink(url) || /^https?:\/\/t\.me\//i.test(url);
    const a = post ? null : await readArticle(url!).catch(() => null);
    return { text: a?.text && a.text.length > 200 ? `${a.title ?? title ?? ""}\n${a.text}` : fallback, title: a?.title ?? title, publishedAt: a?.publishedAt ?? null };
  };
  const suspect = (code: string, lat: number, lon: number, place: string | null, admin1: string | null, precision: string, text: string) =>
    reconcileCountry({ countryCode: code, place, admin1 }, text).changed ||
    !!placingProblem({ countryCode: code, province: admin1, place, lat, lon }, isShipAtSea(text)) ||
    !!pointMismatch({ countryCode: code, lat, lon, place, admin1, precision, atSea: isMaritime(text) });

  // Armed-conflict reports.
  const reps = await all<{ id: string; incident_id: string | null; url: string; title: string | null; published_at: string | null; country_code: string; place: string | null; admin1: string | null; geo_label: string | null; lat: number; lon: number; geo_precision: string; what_happened: string; excerpt: string | null; actors: string; master_category: string | null; incident_type: string | null; fatalities: number | null; notes: string; pinned: number }>(
    env.DB,
    `SELECT r.id, r.incident_id, a.url, a.title, a.published_at, r.country_code, r.place, r.admin1, r.geo_label, r.lat, r.lon, r.geo_precision, r.what_happened, r.excerpt, r.actors,
            r.master_category, r.incident_type, r.fatalities, r.notes, COALESCE(i.manual_lat IS NOT NULL, 0) AS pinned
       FROM escalation_reports r JOIN escalation_articles a ON a.id = r.article_id LEFT JOIN escalation_incidents i ON i.id = r.incident_id
      WHERE r.ai_review IS NULL AND (r.created_at >= ? OR i.status = 'active') ORDER BY r.created_at DESC LIMIT 400`,
    [since]
  );
  const repText = (r: (typeof reps)[number]) => [r.title, r.what_happened, r.excerpt].filter(Boolean).join("\n");
  const repOrder = [...reps.filter((r) => suspect(r.country_code, r.lat, r.lon, r.place, r.admin1, r.geo_precision, repText(r))), ...reps];
  const seen = new Set<string>();
  for (const r of repOrder) {
    if (out.reviewed >= budget) break;
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    if (r.pinned) {
      await run(env.DB, `UPDATE escalation_reports SET ai_review = 'pinned' WHERE id = ?`, [r.id]);
      continue;
    }
    out.reviewed++;
    const a = await textOf(r.url, repText(r), r.title);
    const atSea = isMaritime(`${r.what_happened}\n${a.text.slice(0, 3000)}`);
    let actors: string[] = [];
    try {
      actors = (JSON.parse(r.actors) as unknown[]).map((x) => (typeof x === "string" ? x : String((x as { name?: string })?.name ?? ""))).filter(Boolean);
    } catch {
      // none
    }
    const placed = await aiPlaceRecord(env, {
      description: r.what_happened, title: a.title, text: a.text, publishedAt: a.publishedAt ?? r.published_at, budget: geo,
      record: { countryCode: r.country_code, province: r.admin1, place: r.place, lat: r.lat, lon: r.lon },
    });
    if (!placed) {
      out.reviewed--;
      noModel = true; // no model answered: the rest wait for a later tick
      break;
    }
    const review = (await aiReviewRecord(env, {
      description: r.what_happened, title: a.title, text: a.text, publishedAt: a.publishedAt ?? r.published_at, atSea, actors,
      at: { countryCode: r.country_code, place: r.place, admin1: r.admin1, label: r.geo_label, lat: r.lat, lon: r.lon, precision: r.geo_precision },
      master: r.master_category, sub: r.incident_type,
    })) ?? { placing: null, coding: null, reason: "" };
    const notes = parseJson<string[]>(r.notes, []).filter((n) => !n.startsWith("Location uncertain"));
    const sets: string[] = ["ai_review = ?"];
    const vals: unknown[] = ["ok"];
    if (placed.changed && (placed.at.countryCode !== r.country_code || distanceKm(r.lat, r.lon, placed.at.lat, placed.at.lon) > 3)) {
      const p = placed.at;
      sets.push("country_code = ?", "country_name = ?", "place = ?", "admin1 = ?", "lat = ?", "lon = ?", "geo_precision = ?", "geo_method = ?", "geo_label = ?", "incident_id = NULL");
      vals.push(p.countryCode, countryName(p.countryCode), p.place, p.province, p.lat, p.lon, p.precision, "model-estimate", p.place ?? p.province ?? countryName(p.countryCode));
      notes.push(`Placing corrected by the AI, checked against the country and province boundaries: ${placed.reason}`.slice(0, 300));
      vals[0] = "moved";
      out.moved++;
    } else if (placed.uncertain) {
      notes.push(`Location uncertain: ${placed.reason}.`);
      vals[0] = "uncertain";
    }
    if (review.coding && REPORT_MASTERS.has(review.coding.master)) {
      const ruled = enforceCategoryRules(review.coding.master, review.coding.sub ?? guessSubcategory(r.what_happened, review.coding.master), r.what_happened, { deaths: r.fatalities });
      if (ruled && REPORT_MASTERS.has(ruled.master) && (ruled.master !== r.master_category || ruled.sub !== r.incident_type)) {
        sets.push("master_category = ?", "incident_type = ?", "taxonomy = ?");
        vals.push(ruled.master, ruled.sub, legacyOf(ruled.master, ruled.sub));
        notes.push(`Coding corrected by the AI review: ${MASTER_BY_CODE[ruled.master].label}${ruled.sub ? ` / ${subcategoryLabel(ruled.sub)}` : ""} (was ${r.master_category ?? "none"}${r.incident_type ? ` / ${subcategoryLabel(r.incident_type)}` : ""}). ${review.reason}`.slice(0, 300));
        if (vals[0] === "ok" || vals[0] === "uncertain") vals[0] = "recoded";
        out.recoded++;
      }
    }
    if (vals[0] !== "ok") {
      sets.push("notes = ?");
      vals.push(JSON.stringify(notes));
    }
    await run(env.DB, `UPDATE escalation_reports SET ${sets.join(", ")} WHERE id = ?`, [...vals, r.id]);
    if (vals[0] !== "ok" && r.incident_id) await run(env.DB, "UPDATE escalation_incidents SET state_hash = NULL WHERE id = ?", [r.incident_id]);
  }

  // Every other event on the map.
  if (!noModel && out.reviewed < budget) {
    const evs = await all<{ id: string; url: string; title: string; summary: string; quote: string; country_code: string; place: string | null; lat: number; lon: number; precision: string; created_at: string; master_category: string | null; incident_type: string | null }>(
      env.DB,
      `SELECT id, url, title, summary, quote, country_code, place, lat, lon, precision, created_at, master_category, incident_type FROM situation_events
        WHERE ai_review IS NULL AND manual_at IS NULL AND created_at >= ? ORDER BY created_at DESC LIMIT 400`,
      [since]
    );
    const evText = (e: (typeof evs)[number]) => `${e.title}\n${e.summary}\n${e.quote}`;
    const evOrder = [...evs.filter((e) => suspect(e.country_code, e.lat, e.lon, e.place, null, e.precision, evText(e))), ...evs];
    const evSeen = new Set<string>();
    for (const e of evOrder) {
      if (out.reviewed >= budget) break;
      if (evSeen.has(e.id)) continue;
      evSeen.add(e.id);
      out.reviewed++;
      const a = await textOf(e.url?.startsWith("http") ? e.url : null, evText(e), e.title);
      const atSea = isMaritime(`${e.summary}\n${a.text.slice(0, 3000)}`);
      const placed = await aiPlaceRecord(env, {
        description: e.summary, title: a.title, text: a.text, publishedAt: a.publishedAt ?? e.created_at, budget: geo,
        record: { countryCode: e.country_code, province: null, place: e.place, lat: e.lat, lon: e.lon },
      });
      if (!placed) {
        out.reviewed--;
        break;
      }
      const review = (await aiReviewRecord(env, {
        description: e.summary, title: a.title, text: a.text, publishedAt: a.publishedAt ?? e.created_at, atSea,
        at: { countryCode: e.country_code, place: e.place, admin1: null, label: e.place, lat: e.lat, lon: e.lon, precision: e.precision },
        master: e.master_category, sub: e.incident_type,
      })) ?? { placing: null, coding: null, reason: "" };
      const sets: string[] = ["ai_review = ?"];
      const vals: unknown[] = [placed.uncertain ? "uncertain" : "ok"];
      if (placed.changed && (placed.at.countryCode !== e.country_code || distanceKm(e.lat, e.lon, placed.at.lat, placed.at.lon) > 3)) {
        const p = placed.at;
        sets.push("country_code = ?", "country_name = ?", "place = ?", "lat = ?", "lon = ?", "precision = ?");
        vals.push(p.countryCode, countryName(p.countryCode), p.place ?? p.province, p.lat, p.lon, p.precision);
        vals[0] = "moved";
        out.moved++;
      }
      // An event keeps its category (moving it between the event and armed-conflict tables is not done here); its
      // type within that category is corrected.
      if (review.coding && review.coding.master === e.master_category && review.coding.sub && review.coding.sub !== e.incident_type) {
        sets.push("incident_type = ?", "taxonomy = ?");
        vals.push(review.coding.sub, legacyOf(review.coding.master, review.coding.sub));
        if (vals[0] === "ok") vals[0] = "recoded";
        out.recoded++;
      }
      await run(env.DB, `UPDATE situation_events SET ${sets.join(", ")} WHERE id = ?`, [...vals, e.id]);
    }
  }
  // A marker whose every report moved away is taken off the map (its reports now sit under the right marker).
  if (out.moved) await run(env.DB, `UPDATE escalation_incidents SET status = 'dismissed', updated_at = ? WHERE status = 'active' AND manual_lat IS NULL AND NOT EXISTS (SELECT 1 FROM escalation_reports r WHERE r.incident_id = escalation_incidents.id)`, [nowIso()]);
  if (out.reviewed) console.log("[record review]", JSON.stringify(out));
  return out;
}

// ── Following up thin records (lib/followUp.ts) ─────────────────────────

const FOLLOW_UP_PER_TICK = 8;
const FOLLOW_UP_HOURS = 72;
const FOLLOW_UP_EVERY_HOURS = 3;
const FOLLOW_UP_MAX = 8;
/** Marks a record as done with following up. */
const FOLLOW_UP_DONE = 99;

const urlKey = (u: string) => {
  let h = 0;
  for (let i = 0; i < u.length; i++) h = (Math.imul(h, 31) + u.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

/**
 * The standing rule (13 Dec 2026): a record stored without where, when, who or how it happened is searched for again
 * online, and kept under watch for three days — searched every three hours — and corrected as other publications
 * give the details. What they add is written into the record (a better place moves the pin); each publication found
 * is added as a source. Records an analyst has moved or edited are left alone.
 */
export async function followUpThinRecords(env: Env, budget = FOLLOW_UP_PER_TICK): Promise<{ checked: number; updated: number }> {
  await ensureTables(env);
  await ensureSituationTable(env);
  const out = { checked: 0, updated: 0 };
  const since = new Date(Date.now() - FOLLOW_UP_HOURS * 3_600_000).toISOString();
  const due = new Date(Date.now() - FOLLOW_UP_EVERY_HOURS * 3_600_000).toISOString();
  const geo: GeocodeBudget = { remaining: 4 };

  // Non-armed records: one per event (rows of one event share type, place and point).
  type Sit = { id: string; article_id: string; url: string; domain: string; title: string; type: string; category: string; severity: number; country_code: string; country_name: string; place: string | null; lat: number; lon: number; precision: string; event_date: string; deaths: number | null; affected: number | null; summary: string; quote: string; confidence: string; taxonomy: string | null; date_basis: string | null; incident_type: string | null; master_category: string | null };
  const sits = await all<Sit>(
    env.DB,
    `SELECT id, article_id, url, domain, title, type, category, severity, country_code, country_name, place, lat, lon, precision, event_date, deaths, affected, summary, quote, confidence, taxonomy, date_basis, incident_type, master_category
       FROM situation_events WHERE created_at >= ? AND manual_at IS NULL AND COALESCE(followup_n, 0) < ? AND (followup_at IS NULL OR followup_at < ?)
      ORDER BY COALESCE(followup_n, 0), created_at DESC LIMIT 80`,
    [since, FOLLOW_UP_MAX, due]
  ).catch(() => [] as Sit[]);
  const seen = new Set<string>();
  for (const r of sits) {
    if (out.checked >= budget) break;
    const key = `${r.type}|${r.place ?? ""}|${r.lat.toFixed(2)},${r.lon.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const same = `type = ? AND country_code = ? AND COALESCE(place, '') = ? AND abs(lat - ?) < 0.05 AND abs(lon - ?) < 0.05 AND manual_at IS NULL`;
    const sameArgs = [r.type, r.country_code, r.place ?? "", r.lat, r.lon];
    const rec = { description: r.summary, countryCode: r.country_code, place: r.place, admin1: null, precision: r.precision, eventDate: r.event_date, dateBasis: r.date_basis, actors: null, category: r.master_category };
    if (!missingDetails(rec).length) {
      await run(env.DB, `UPDATE situation_events SET followup_n = ? WHERE ${same}`, [FOLLOW_UP_DONE, ...sameArgs]);
      continue;
    }
    out.checked++;
    await run(env.DB, `UPDATE situation_events SET followup_n = COALESCE(followup_n, 0) + 1, followup_at = ? WHERE ${same}`, [nowIso(), ...sameArgs]);
    const known = (await all<{ url: string }>(env.DB, `SELECT url FROM situation_events WHERE ${same}`, sameArgs)).map((x) => x.url);
    const upd = await followUp(env, rec, known).catch(() => null);
    if (!upd) continue;
    out.updated++;
    let place = r.place, lat = r.lat, lon = r.lon, precision = r.precision, country = r.country_code;
    if (upd.place || upd.admin1) {
      const c = await placeChecked(env, { countryCode: upd.countryCode ?? r.country_code, place: upd.place, admin1: upd.admin1, modelLat: upd.lat, modelLon: upd.lon }, upd.description ?? r.summary, null, geo);
      if (!c.notes.some((n) => n.startsWith("Location uncertain")) && (PRECISION_SCORE[c.loc.precision] ?? 0) > (PRECISION_SCORE[r.precision] ?? 0)) {
        place = c.loc.precision === "country" ? null : c.loc.label;
        lat = c.loc.lat;
        lon = c.loc.lon;
        precision = c.loc.precision;
        country = c.q.countryCode;
      }
    }
    const date = upd.eventDate && r.date_basis !== "stated" ? upd.eventDate : r.event_date;
    const basis = upd.eventDate && r.date_basis !== "stated" ? "stated" : r.date_basis;
    const summary = upd.description && upd.description.length > r.summary.length ? upd.description : r.summary;
    const deaths = upd.deaths != null && upd.deaths > (r.deaths ?? 0) ? upd.deaths : r.deaths;
    const n = upd.missingAfter.length ? null : FOLLOW_UP_DONE;
    await run(
      env.DB,
      `UPDATE situation_events SET country_code = ?, country_name = ?, place = ?, lat = ?, lon = ?, precision = ?, event_date = ?, date_basis = ?, summary = ?, deaths = ?, followup_n = COALESCE(?, followup_n) WHERE ${same}`,
      [country, countryName(country), place, lat, lon, precision, date, basis, summary, deaths, n, ...sameArgs]
    );
    // Each other publication becomes a source of the same event.
    for (const f of upd.sources) {
      await run(
        env.DB,
        `INSERT OR IGNORE INTO situation_events (id, article_id, url, domain, title, type, category, severity, country_code, country_name, place, lat, lon, precision, event_date, deaths, affected, summary, quote, confidence, created_at, taxonomy, date_basis, incident_type, master_category, followup_n)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [`sit:fu:${urlKey(f.url)}`, `fu:${urlKey(f.url)}`, f.url, f.domain, f.title, r.type, r.category, r.severity, country, countryName(country), place, lat, lon, precision, date, deaths, r.affected, summary, "", "medium", nowIso(), r.taxonomy, basis, r.incident_type, r.master_category, FOLLOW_UP_DONE]
      );
    }
  }

  // Armed-conflict reports: one per incident.
  type Rep = { id: string; incident_id: string | null; country_code: string; place: string | null; admin1: string | null; lat: number; lon: number; geo_precision: string; event_date: string; date_basis: string; actors: string; what_happened: string; master_category: string | null; fatalities: number | null; notes: string; url: string };
  const reps = await all<Rep>(
    env.DB,
    `SELECT r.id, r.incident_id, r.country_code, r.place, r.admin1, r.lat, r.lon, r.geo_precision, r.event_date, r.date_basis, r.actors, r.what_happened, r.master_category, r.fatalities, r.notes, a.url
       FROM escalation_reports r JOIN escalation_articles a ON a.id = r.article_id
      WHERE r.created_at >= ? AND COALESCE(r.followup_n, 0) < ? AND (r.followup_at IS NULL OR r.followup_at < ?) AND COALESCE(r.incident_id, '') != 'stale'
        AND NOT EXISTS (SELECT 1 FROM escalation_incidents i WHERE i.id = r.incident_id AND i.manual_lat IS NOT NULL)
      ORDER BY COALESCE(r.followup_n, 0), r.created_at DESC LIMIT 80`,
    [since, FOLLOW_UP_MAX, due]
  ).catch(() => [] as Rep[]);
  const seenInc = new Set<string>();
  for (const r of reps) {
    if (out.checked >= budget * 2) break;
    const k = r.incident_id ?? r.id;
    if (seenInc.has(k)) continue;
    seenInc.add(k);
    let actors: string[] = [];
    try {
      actors = (JSON.parse(r.actors) as unknown[]).map((a) => (typeof a === "string" ? a : String((a as { name?: string })?.name ?? ""))).filter(Boolean);
    } catch {
      // none
    }
    const rec = { description: r.what_happened, countryCode: r.country_code, place: r.place, admin1: r.admin1, precision: r.geo_precision, eventDate: r.event_date.slice(0, 10), dateBasis: r.date_basis, actors, category: r.master_category };
    const scope = r.incident_id ? `incident_id = ?` : `id = ?`;
    if (!missingDetails(rec).length) {
      await run(env.DB, `UPDATE escalation_reports SET followup_n = ? WHERE ${scope}`, [FOLLOW_UP_DONE, k]);
      continue;
    }
    out.checked++;
    await run(env.DB, `UPDATE escalation_reports SET followup_n = COALESCE(followup_n, 0) + 1, followup_at = ? WHERE ${scope}`, [nowIso(), k]);
    const known = (await all<{ url: string }>(env.DB, `SELECT a.url FROM escalation_reports r JOIN escalation_articles a ON a.id = r.article_id WHERE r.${scope}`, [k])).map((x) => x.url);
    const upd = await followUp(env, rec, known).catch(() => null);
    if (!upd) continue;
    out.updated++;
    const note = `Followed up: ${upd.sources.map((f: FollowFound) => f.domain).join(", ")} added ${[upd.place && "the place", upd.eventDate && "the date", upd.actors && "who was involved", upd.description && "details"].filter(Boolean).join(", ") || "detail"}.`;
    const notes = (() => {
      try {
        return JSON.stringify([...(JSON.parse(r.notes) as string[]), note]);
      } catch {
        return JSON.stringify([note]);
      }
    })();
    await run(
      env.DB,
      `UPDATE escalation_reports SET what_happened = ?, actors = ?, fatalities = ?, event_date = ?, date_basis = ?, notes = ?, followup_n = COALESCE(?, followup_n) WHERE id = ?`,
      [
        upd.description && upd.description.length > r.what_happened.length ? upd.description : r.what_happened,
        upd.actors && !actors.length ? JSON.stringify(upd.actors) : r.actors,
        upd.deaths != null && upd.deaths > (r.fatalities ?? 0) ? upd.deaths : r.fatalities,
        upd.eventDate && r.date_basis !== "stated" ? upd.eventDate : r.event_date,
        upd.eventDate && r.date_basis !== "stated" ? "stated" : r.date_basis,
        notes,
        upd.missingAfter.length ? null : FOLLOW_UP_DONE,
        r.id,
      ]
    );
    if (upd.place || upd.admin1) {
      const c = await placeChecked(env, { countryCode: upd.countryCode ?? r.country_code, place: upd.place, admin1: upd.admin1, modelLat: upd.lat, modelLon: upd.lon }, upd.description ?? r.what_happened, null, geo);
      if (!c.notes.some((n) => n.startsWith("Location uncertain")) && (PRECISION_SCORE[c.loc.precision] ?? 0) > (PRECISION_SCORE[r.geo_precision] ?? 0)) {
        // The incident's vaguer reports move with it; they are placed into an incident again on the next pass.
        const better = Object.entries(PRECISION_SCORE).filter(([, v]) => v < (PRECISION_SCORE[c.loc.precision] ?? 0)).map(([p]) => p);
        await run(
          env.DB,
          `UPDATE escalation_reports SET country_code = ?, country_name = ?, place = ?, admin1 = ?, lat = ?, lon = ?, geo_precision = ?, geo_method = ?, geo_label = ?, incident_id = NULL
            WHERE ${scope} AND geo_precision IN (${better.map(() => "?").join(",")})`,
          [c.q.countryCode, countryName(c.q.countryCode), c.q.place, c.q.admin1, c.loc.lat, c.loc.lon, c.loc.precision, c.loc.method, c.loc.label, k, ...better]
        );
      }
    }
  }
  if (out.checked) console.log("[follow-up]", JSON.stringify(out));
  return out;
}

export async function dismissIncident(env: Env, id: string): Promise<boolean> {
  await ensureTables(env);
  const r = await env.DB.prepare("UPDATE escalation_incidents SET status = 'dismissed', updated_at = ? WHERE id = ? AND status != 'dismissed'").bind(nowIso(), id).run();
  return (r.meta?.changes ?? 0) > 0;
}

export async function getIncident(env: Env, id: string): Promise<IncidentView | null> {
  await ensureTables(env);
  const row = await first<IncidentDbRow>(env.DB, "SELECT * FROM escalation_incidents WHERE id = ?", [id]);
  return row ? toIncidentView(row) : null;
}

export interface AuditEntry {
  url: string;
  domain: string;
  title: string | null;
  origin: string;
  publishedAt: string | null;
  status: string;
  textBasis: string | null;
  rejectionReason: string | null;
  rejectionNote: string | null;
  processedAt: string;
  reports: { country: string; location: string | null; geoPrecision: string; geoMethod: string; eventDate: string; indicators: string[]; confidence: string; incidentId: string | null; notes: string[] }[];
}

/** What the pipeline decided about each article it read, newest first —
 *  the answer to "why is / isn't X flagged". `country` narrows to articles
 *  that produced a report in that country; `q` matches title or URL. */
export async function getAuditLog(env: Env, opts: { country?: string | null; q?: string | null; status?: string | null; limit?: number }): Promise<AuditEntry[]> {
  await ensureTables(env);
  const where: string[] = ["a.status != 'processing'"];
  const params: unknown[] = [];
  const code = opts.country ? resolveCountryCode(opts.country) : null;
  if (code) {
    // An article coded to the country, or one that names it in its headline or address: a rejected or unreadable
    // article has no coded report, and before this it never showed under its country, which made a country with
    // everything rejected look as if nothing had been read at all.
    const name = countryName(code);
    where.push("(EXISTS (SELECT 1 FROM escalation_reports r WHERE r.article_id = a.id AND r.country_code = ?) OR a.title LIKE ? OR a.url LIKE ?)");
    params.push(code, `%${name}%`, `%${name.toLowerCase().replace(/\s+/g, "-")}%`);
  }
  if (opts.q) {
    where.push("(a.title LIKE ? OR a.url LIKE ? OR a.rejection_note LIKE ?)");
    params.push(`%${opts.q}%`, `%${opts.q}%`, `%${opts.q}%`);
  }
  if (opts.status) {
    where.push("a.status = ?");
    params.push(opts.status);
  }
  params.push(Math.min(Math.max(opts.limit ?? 100, 1), 300));
  const articles = await all<{ id: string; url: string; domain: string; title: string | null; origin: string; published_at: string | null; status: string; text_basis: string | null; rejection_reason: string | null; rejection_note: string | null; processed_at: string }>(
    env.DB,
    `SELECT a.* FROM escalation_articles a WHERE ${where.join(" AND ")} ORDER BY a.processed_at DESC LIMIT ?`,
    params
  );
  if (articles.length === 0) return [];
  const reports: ReportDbRow[] = [];
  const ids = articles.filter((a) => a.status === "coded").map((a) => a.id);
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    reports.push(...(await all<ReportDbRow>(env.DB, `${REPORT_SELECT} WHERE r.article_id IN (${chunk.map(() => "?").join(",")})`, chunk)));
  }
  const byArticle = new Map<string, StoredReport[]>();
  for (const r of reports.map(toStoredReport)) {
    if (!byArticle.has(r.articleId)) byArticle.set(r.articleId, []);
    byArticle.get(r.articleId)!.push(r);
  }
  return articles.map((a) => ({
    url: a.url,
    domain: a.domain,
    title: a.title,
    origin: a.origin,
    publishedAt: a.published_at,
    status: a.status,
    textBasis: a.text_basis,
    rejectionReason: a.rejection_reason,
    rejectionNote: a.rejection_note,
    processedAt: a.processed_at,
    reports: (byArticle.get(a.id) ?? []).map((r) => ({
      country: countryName(r.countryCode),
      location: r.geoLabel ?? r.place,
      geoPrecision: r.geoPrecision,
      geoMethod: r.geoMethod,
      eventDate: r.eventDate,
      indicators: r.indicators.map((i) => i.label),
      confidence: r.confidence,
      incidentId: r.incidentId === "stale" ? null : r.incidentId,
      notes: r.notes,
    })),
  }));
}

export interface PipelineStatus {
  provider: ReturnType<typeof describeProvider>;
  enabled: boolean;
  /** Today's Workers AI use against the platform's own daily ceiling. */
  ai: AiUsage;
  /** Today's Claude calls and tokens against the daily call limit, and which providers are chosen (lib/aiSettings.ts). */
  claude: ClaudeUsage;
  aiProvider: "auto" | "claude" | "cloudflare";
  /** Whether a paid model key is configured, and whether translation is on —
   *  the two things, besides the ceiling being raised, that could cost money. */
  paidModelKeySet: boolean;
  translationEnabled: boolean;
  lastRun: Record<string, unknown> | null;
  /** Articles a model read, by outcome. Articles known only from the
   *  headline first pass are not in here — see headline24h. */
  last24h: { status: string; count: number }[];
  /** Reports picked up from headlines in the last 24 hours and not (yet) read in full. */
  headline24h: number;
  headlineTierEnabled: boolean;
  rejectionReasons24h: { reason: string; count: number }[];
  incidents: { level: string; count: number }[];
}

export async function getPipelineStatus(env: Env): Promise<PipelineStatus> {
  await ensureTables(env);
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const [ai, lastRun, byStatus, headline, byReason, byLevel] = await Promise.all([
    getAiUsage(env),
    getState(env, "last_run"),
    all<{ status: string; count: number }>(env.DB, "SELECT status, COUNT(*) AS count FROM escalation_articles WHERE processed_at >= ? AND COALESCE(model, '') <> ? GROUP BY status", [since, HEADLINE_CODER]),
    first<{ count: number }>(env.DB, "SELECT COUNT(*) AS count FROM escalation_articles WHERE processed_at >= ? AND model = ?", [since, HEADLINE_CODER]),
    all<{ reason: string; count: number }>(
      env.DB,
      "SELECT COALESCE(rejection_reason, 'unspecified') AS reason, COUNT(*) AS count FROM escalation_articles WHERE processed_at >= ? AND status IN ('rejected','unreadable','error') GROUP BY rejection_reason ORDER BY count DESC",
      [since]
    ),
    all<{ level: string; count: number }>(env.DB, "SELECT level, COUNT(*) AS count FROM escalation_incidents WHERE status = 'active' GROUP BY level"),
  ]);
  return {
    provider: describeProvider(env),
    enabled: (env.ESCALATION_PIPELINE_ENABLED ?? "true") !== "false",
    ai,
    paidModelKeySet: !!anthropicKey(env),
    claude: await getClaudeUsage(env),
    aiProvider: (await loadAiSettings(env)).provider,
    translationEnabled: (env.TRANSLATION_ENABLED ?? "false") === "true",
    lastRun: parseJson<Record<string, unknown> | null>(lastRun, null),
    last24h: byStatus,
    headline24h: headline?.count ?? 0,
    headlineTierEnabled: (env.ESCALATION_HEADLINE_TIER ?? "true") !== "false",
    rejectionReasons24h: byReason,
    incidents: byLevel,
  };
}


/**
 * What the Lens recorded within about 60 km of an incident in the 90 days before it (Dec 2026): other incidents'
 * reports and the non-armed security events, newest first, one line each, plus a count by month. Given to the
 * analyst so the assessment can say what is new, repeated or different here, instead of writing in general terms.
 */
export async function localContext(env: Env, incidentId: string, lat: number, lon: number, day: string): Promise<string | undefined> {
  const from = new Date(Date.parse(day.slice(0, 10)) - 90 * 86_400_000).toISOString().slice(0, 10);
  const dLat = 60 / 110.6;
  const dLon = 60 / (111.3 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const box = [lat - dLat, lat + dLat, lon - dLon, lon + dLon];
  const reps = await all<{ event_date: string; place: string | null; what_happened: string; actors: string; fatalities: number | null; incident_id: string | null }>(
    env.DB,
    `SELECT event_date, place, what_happened, actors, fatalities, incident_id FROM escalation_reports
      WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND substr(event_date, 1, 10) BETWEEN ? AND ? AND COALESCE(incident_id, '') != ?
      ORDER BY event_date DESC LIMIT 60`,
    [...box, from, day.slice(0, 10), incidentId]
  ).catch(() => []);
  const sits = await all<{ event_date: string; place: string | null; summary: string; deaths: number | null }>(
    env.DB,
    `SELECT event_date, place, summary, deaths FROM situation_events WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND event_date BETWEEN ? AND ? ORDER BY event_date DESC LIMIT 30`,
    [...box, from, day.slice(0, 10)]
  ).catch(() => []);
  const seen = new Set<string>();
  const lines: { d: string; text: string }[] = [];
  for (const r of reps) {
    const key = r.incident_id && r.incident_id !== "stale" ? r.incident_id : `${r.event_date.slice(0, 10)}|${r.place ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    let actors: string[] = [];
    try { actors = JSON.parse(r.actors); } catch { /* none */ }
    lines.push({ d: r.event_date.slice(0, 10), text: `${r.place ?? "nearby"}${actors.length ? ` · ${actors.slice(0, 3).join(", ")}` : ""}${r.fatalities ? ` · ${r.fatalities} killed` : ""}: ${r.what_happened.replace(/\s+/g, " ").slice(0, 220)}` });
  }
  for (const s of sits) lines.push({ d: s.event_date.slice(0, 10), text: `${s.place ?? "nearby"}${s.deaths ? ` · ${s.deaths} killed` : ""}: ${s.summary.replace(/\s+/g, " ").slice(0, 200)}` });
  if (!lines.length) return "No other incident recorded by the Lens within about 60 km in the previous 90 days (reporting may be incomplete).";
  lines.sort((a, b) => b.d.localeCompare(a.d));
  const byMonth = new Map<string, number>();
  for (const l of lines) byMonth.set(l.d.slice(0, 7), (byMonth.get(l.d.slice(0, 7)) ?? 0) + 1);
  return `${lines.length} other incident(s) recorded within about 60 km in the previous 90 days (by month: ${[...byMonth].sort().map(([m, n]) => `${m} ${n}`).join(", ")}). Most recent:\n${lines.slice(0, 12).map((l) => `- ${l.d} ${l.text}`).join("\n")}`;
}
