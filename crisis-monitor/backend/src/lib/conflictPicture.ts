import type { Env } from "../bindings";
import { SITUATION_BY_ID } from "./situationEvents";
import { classifyText } from "./incidentTaxonomy";
import { MASTER_BY_CODE, MASTER_CATEGORIES, asMasterCode, masterOf, subcategoryLabel, type MasterCode } from "./incidentTypes";
import { INCIDENT_DAY_SQL } from "./incidentDaySql";
import { AFRICA_GEO_COUNTRIES, countryAt, isInOrNearCountry, kmFromCountry, lookupKnownPlace, resolveCountryCode } from "./africaGeo";
import { AT_SEA_KM, isShipAtSea } from "./aiPlacement";
import { GLOBAL_CODES } from "./globalCoverage";
import { provinceAt } from "./conflictZones";
import { reconcileCountry } from "./locationAudit";
import { similarity } from "./incidentSimilarity";

/** The conflict monitor's indicators as tactics. */
const INDICATOR_TACTIC: Record<string, string> = {
  air_or_drone_strike: "Air or drone strike", heavy_weapons: "Shelling / heavy weapons", armed_clash: "Armed clash", offensive_or_advance: "Offensive",
  territorial_change: "Territorial change", major_territorial_change: "Territorial change", siege_or_blockade: "Siege or blockade", attack_on_civilians: "Attack on civilians",
  attack_on_security_forces: "Attack on security forces", ied_or_bombing: "IED / bombing", terrorist_attack: "Terrorist attack", major_terror_attack: "Terrorist attack",
  intercommunal_violence: "Intercommunal violence", mass_atrocity: "Mass atrocity", coup_or_mutiny: "Coup or mutiny", interstate_hostilities: "Interstate hostilities",
  ceasefire_violation: "Ceasefire violation", ceasefire_collapse: "Ceasefire collapse", mobilisation_or_reinforcement: "Mobilisation", armed_opposition: "Armed opposition activity",
  mass_displacement: "Mass displacement", emergency_measures: "Emergency measures",
};

/**
 * The day's conflict picture for a digest, from the Lens's own conflict monitoring, not from the news: the incident
 * database (verified incidents, plus the day's online incidents still awaiting review, shown as such) and the
 * escalations the Lens flagged. It compares the day with the 7 and 30 days before it, finds the places where
 * violence clusters or appears for the first time, and turns what it measures into short spotlights.
 *
 * Every spotlight is a measurement with its basis, never a forecast. A quiet day in the data is said to be a quiet
 * day in the data, not a quiet day on the ground: reporting may lag or be missing.
 */

/** Text kept whole: never cut in the middle of a word or sentence. Over `max` characters, it ends at the last full
 * sentence that fits (14 Dec 2026: summaries in the digest were cut off mid-word). */
export function wholeSentences(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (end > max * 0.4) return cut.slice(0, end + 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:]$/, "")}…`;
}

export type ActorGroup = "Non-State Armed Group (NSAG)" | "Security Forces" | "Criminal" | "Tribal" | "Militia" | "Other";
export const ACTOR_COLOR: Record<ActorGroup, string> = {
  "Non-State Armed Group (NSAG)": "#dc2626",
  "Security Forces": "#166534",
  Criminal: "#2563eb",
  Tribal: "#eab308",
  Militia: "#7c3aed",
  Other: "#64748b",
};
const SECTOR_GROUP: Record<string, ActorGroup> = { AOG: "Non-State Armed Group (NSAG)", SF: "Security Forces", CRM: "Criminal", COM: "Tribal" };
const ACTOR_RULES: [RegExp, ActorGroup][] = [
  [/\b(aog|armed opposition|non-?state|rebels?|insurgen\w*|separatists?|m23|rsf|rapid support|adf|spla-?\s?io|splm-?\s?io|white army|al-?shabaa?b|boko haram|iswap|jnim|isis|isil|daesh|islamic state|aqim|al-?qaeda|ansar\w*|jihadis\w*|terroris\w*|extremis\w*|islamists?|fano|ola\b|tplf|houthis?)\b/i, "Non-State Armed Group (NSAG)"],
  [/\b(tribal|tribe|clans?|intercommunal|inter-?communal|communal|inter-?ethnic|ethnic\w*|farmer-?herder|pastoralist|cattle|herders?)\b/i, "Tribal"],
  [/\b(criminal\w*|crime|gang\w*|bandit\w*|robber\w*|thie(?:f|ves)|carjack\w*|kidnap\w*|smuggl\w*|traffick\w*|unknown gunmen|gunmen)\b/i, "Criminal"],
  [/\b(security forces?|police|military|army|soldiers?|state forces?|sspdf|spla\b|nss|kdf|fardc|saf\b|upd?f|troops|gendarm\w*|navy|air force)\b/i, "Security Forces"],
  [/\b(militia|self-?defen[cs]e|vigilante|civil defen[cs]e|home guards?)\b/i, "Militia"],
];
const GROUP_MASTER: Record<ActorGroup, MasterCode | null> = {
  "Non-State Armed Group (NSAG)": "NSAG", "Security Forces": "STF", Criminal: "CRM", Tribal: "ICV", Militia: "ICV", Other: null,
};
/** A row's master category: as given, else from its codebook sector (code or name), else from its actor group. */
const GDELT_TOP_UP = false;

export function rowCategory(r: { category?: MasterCode | null; sector_code?: string | null; sector?: string | null; actor?: string | null; interest_group?: string | null }): MasterCode | null {
  if (r.category) return r.category;
  const bySector = (r.sector_code && asMasterCode(r.sector_code)) || MASTER_CATEGORIES.find((c) => c.sectorName.toLowerCase() === (r.sector ?? "").trim().toLowerCase())?.code;
  if (bySector) return bySector;
  if (/\b(political|election|party supporters|opposition supporters)\b/i.test(`${r.sector ?? ""} ${r.interest_group ?? ""}`)) return "POL";
  const byGroup = GROUP_MASTER[actorGroup(r)];
  if (byGroup) return byGroup;
  // An analyst's row with no sector or recognisable actor: the category its own words point to.
  const text = `${r.sector ?? ""} ${(r as { tactic?: string | null }).tactic ?? ""} ${(r as { details?: string | null }).details ?? ""}`;
  for (const code of classifyText(text).codes) {
    const m = masterOf(code, null);
    if (m) return m;
  }
  return null;
}

export function actorGroup(r: { sector_code?: string | null; actor?: string | null; sector?: string | null; interest_group?: string | null }): ActorGroup {
  const s = r.sector_code ? SECTOR_GROUP[r.sector_code] : undefined;
  if (s) return s;
  for (const v of [r.actor, r.sector, r.interest_group]) {
    if (!v) continue;
    for (const [re, g] of ACTOR_RULES) if (re.test(v)) return g;
  }
  return "Other";
}

export interface PictureIncident {
  lat: number;
  lon: number;
  place: string;
  country: string;
  actor: ActorGroup;
  /** Master taxonomy primary category (lib/incidentTypes.ts): the marker's colour and symbol. */
  category: MasterCode | null;
  tactic: string;
  details: string;
  deaths: number;
  reviewed: boolean;
  /** Who, as the row names them ("al-Shabaab", "KDF"), when it does. */
  actorName?: string;
  /** The source report, when known. */
  url?: string | null;
  /** The escalation incident it belongs to (a Lens report), when it does. */
  incidentId?: string | null;
  /** The record behind the pin, for editing it on the map (lib/pinEdits.ts): sit:, inc:, db: or stg:. */
  ref?: string | null;
  /** Other sources reporting the same incident, and where they disagree. */
  alsoUrls?: string[];
  differs?: string | null;
  /** Days before the digest's day (0 = the day itself). */
  age?: number;
  day?: string;
}
export interface PictureEscalation {
  id: string;
  level: string;
  headline: string;
  summary: string;
  place: string;
  country: string;
  lat: number;
  lon: number;
  /** Its master category (lib/incidentTypes.ts), when coded: POL and PRO are political events and protests. */
  category?: string | null;
}
export interface Spotlight {
  kind: "surge" | "lethality" | "new-area" | "spread" | "persistent" | "actor-shift" | "tactic" | "escalation" | "quiet" | "week-up" | "week-down" | "rising-area";
  severity: "high" | "medium" | "info";
  title: string;
  detail: string;
  basis: string;
}
export interface ConflictPicture {
  day: string;
  scope: string;
  /** Incidents per day, the 30 days to the day included (oldest first). */
  series: { day: string; n: number; deaths: number }[];
  today: { incidents: number; deaths: number; kidnapped: number; places: number; awaitingReview: number };
  /** Where the 30 days' events came from: the incident database, the monitor's coded reports, a quick GDELT top-up. */
  sources?: { database: number; awaitingReview: number; monitor: number; gdelt: number };
  avg7: { incidents: number; deaths: number; places: number };
  avg30: { incidents: number; deaths: number };
  actors: { group: ActorGroup; today: number; share30: number; color: string }[];
  tactics: { tactic: string; today: number; prior7: number }[];
  hotspots: { place: string; country: string; today: number; prior30: number; days3: number }[];
  escalations: PictureEscalation[];
  /** The past 7 days' located incidents (for the map), with their age. */
  incidents: PictureIncident[];
  spotlights: Spotlight[];
  /** The located incidents of the week before (for travel-risk trends). */
  lastWeekPoints?: { lat: number; lon: number; tactic: string }[];
  /** Two weeks: the last 14 days by day and actor; this week (the 7 days to the day) against the week before. */
  fortnight?: {
    days: { day: string; n: number; deaths: number; byActor: Partial<Record<ActorGroup, number>> }[];
    week: { incidents: number; deaths: number; areas: number; kidnapped: number };
    lastWeek: { incidents: number; deaths: number; areas: number; kidnapped: number };
    actors: { group: ActorGroup; week: number; lastWeek: number; color: string }[];
    tactics: { tactic: string; week: number; lastWeek: number }[];
    /** The busiest areas of the two weeks, with their incidents day by day. */
    areas: { place: string; country: string; days: number[]; week: number; lastWeek: number; isNew: boolean }[];
  };
}

export interface Row {
  d: string;
  country: string | null;
  province: string | null;
  county: string | null;
  city: string | null;
  precise_location: string | null;
  latitude: number | null;
  longitude: number | null;
  /** The report behind it, when known. */
  url?: string | null;
  /** The escalation incident a Lens report belongs to. */
  incidentId?: string | null;
  /** The record behind it (lib/pinEdits.ts). */
  ref?: string | null;
  sector: string | null;
  sector_code?: string | null;
  /** Master taxonomy primary category (lib/incidentTypes.ts), when the source gives it. */
  category?: MasterCode | null;
  actor: string | null;
  interest_group: string | null;
  tactic: string | null;
  details: string | null;
  deaths: number | null;
  kidnapped: number | null;
  reviewed: number;
  /** 1: incident database, 0: awaiting review, 2: the Lens conflict monitor, 3: GDELT. */
  origin?: number;
  /** Other sources' records of the same incident, folded into this one (collapseDuplicateRows). */
  alsoUrls?: string[];
  /** The tolls the sources give, when they differ. */
  deathsRange?: [number, number] | null;
  alsoActors?: string[];
}

const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const round1 = (n: number) => Math.round(n * 10) / 10;
const tacticName = (t: string | null) => {
  const s = clean(t).replace(/^[A-Z]{2,4}-\d{2}-\d{2}\s*[-–:]?\s*/, "");
  return s ? s[0].toUpperCase() + s.slice(1) : "Unspecified";
};

/** Country codes and names a scope covers: one country, or every African country for the continent. */
function scopeOf(scope: string): { codes: string[]; names: string[] } {
  // The continent is Africa (and the Middle East, as before): the rest of the world added in Dec 2026 stays out of it.
  const codes = scope === "AFR" ? Object.keys(AFRICA_GEO_COUNTRIES).filter((c) => !GLOBAL_CODES.has(c)) : [scope];
  const names = codes.flatMap((c) => [AFRICA_GEO_COUNTRIES[c]?.name ?? c, ...(AFRICA_GEO_COUNTRIES[c]?.aliases ?? [])]).map((n) => n.toLowerCase());
  return { codes, names };
}

export async function conflictPicture(env: Env, scope: string, day: string): Promise<ConflictPicture> {
  const { rows, escalations, awaiting, sources } = await conflictRows(env, scope, shift(day, -29), day);
  const picture = summarise(scope, day, rows, escalations, awaiting);
  picture.sources = sources;
  return picture;
}

/**
 * Every incident the Lens holds for a scope between two days (the incident database, the day's rows awaiting
 * review, the conflict monitor and the non-armed security events, each counted once), and the escalations with
 * events from `escFrom` (the last week by default) to `day`. Used by the digest's picture and by the weekly and
 * monthly reports (lib/periodicReport.ts).
 */
export async function conflictRows(env: Env, scope: string, from: string, day: string, escFrom = shift(day, -6)) {
  const { codes, names } = scopeOf(scope);
  const rows: Row[] = [];
  // Written into the query rather than bound: the continent's list is longer than D1's 100 bound values.
  const lit = (v: string) => `'${v.replace(/'/g, "''")}'`;
  const countryCond = `(UPPER(TRIM(country)) IN (${codes.map(lit).join(",")}) OR LOWER(TRIM(country)) IN (${names.map(lit).join(",")}))`;
  const deaths = "COALESCE(civilian_death_child,0)+COALESCE(civilian_death_female,0)+COALESCE(civilian_death_male,0)+COALESCE(civilian_death_unknown,0)";

  // Verified incidents (the incident database).
  try {
    const hasCode = await env.DB.prepare("SELECT 1 FROM pragma_table_info('incidents') WHERE name = 'sector_code'").first().catch(() => null);
    const hasRaw = await env.DB.prepare("SELECT 1 FROM pragma_table_info('incidents') WHERE name = 'raw_row'").first().catch(() => null);
    const r = await env.DB.prepare(
      `SELECT 'db:' || id AS ref, ${INCIDENT_DAY_SQL} AS d, country, province, county, city, precise_location, latitude, longitude, sector, ${hasCode ? "sector_code" : "NULL AS sector_code"},
              actor, interest_group, tactic, details, ${deaths} AS deaths, COALESCE(kidnappings_ngo,0) AS kidnapped, 1 AS reviewed,
              ${hasRaw ? `CASE WHEN json_valid(raw_row) THEN COALESCE(json_extract(raw_row, '$.source_url'), json_extract(raw_row, '$.url'), json_extract(raw_row, '$.link'),
                json_extract(raw_row, '$.Link'), json_extract(raw_row, '$.Source URL'), json_extract(raw_row, '$.Source')) END` : "NULL"} AS url
         FROM incidents WHERE ${INCIDENT_DAY_SQL} BETWEEN ? AND ? AND ${countryCond} LIMIT 20000`
    ).bind(from, day).all<Row>();
    rows.push(...(r.results ?? []));
  } catch (err) {
    console.warn("[digest] incident database not read", err);
  }

  // The day's online incidents still awaiting review (not yet pushed into the database).
  let awaiting = 0;
  try {
    const r = await env.DB.prepare(
      `SELECT id, row_json, source_url FROM incident_staging WHERE status != 'rejected' AND pushed_at IS NULL AND batch_date BETWEEN ? AND ? LIMIT 3000`
    ).bind(shift(day, -1), shift(day, 1)).all<{ id: string; row_json: string; source_url: string | null }>();
    for (const { id: stagedId, row_json, source_url } of r.results ?? []) {
      let s: Record<string, unknown>;
      try { s = JSON.parse(row_json); } catch { continue; }
      const d = String(s.date ?? "").slice(0, 10);
      const c = String(s.country ?? "").trim();
      if (d !== day || !(codes.includes(c.toUpperCase()) || names.includes(c.toLowerCase()))) continue;
      const num = (k: string) => Number(s[k]) || 0;
      const sLat = Number(s.latitude), sLon = Number(s.longitude);
      // Already in the incident database (pushed under another row, or entered by hand): counted once.
      if (Number.isFinite(sLat) && Number.isFinite(sLon) && rows.some((x) => x.reviewed && near(x, sLat, sLon, d, (s.precise_location as string) ?? (s.city as string) ?? null))) continue;
      rows.push({
        d, country: c, province: (s.province as string) ?? null, county: (s.county as string) ?? null, city: (s.city as string) ?? null,
        precise_location: (s.precise_location as string) ?? null, latitude: (s.latitude as number) ?? null, longitude: (s.longitude as number) ?? null,
        sector: (s.sector as string) ?? null, sector_code: (s.sector_code as string) ?? null, actor: (s.actor as string) ?? null, interest_group: (s.interest_group as string) ?? null,
        tactic: (s.tactic as string) ?? null, details: (s.details as string) ?? null,
        deaths: num("civilian_death_child") + num("civilian_death_female") + num("civilian_death_male") + num("civilian_death_unknown"),
        kidnapped: num("kidnappings_ngo"), reviewed: 0, url: source_url, ref: `stg:${stagedId}`,
      });
      awaiting++;
    }
  } catch {
    /* no staging table yet */
  }

  // Filling the picture: when the incident database is thin for the period (incidents are entered after review),
  // the Lens conflict monitor's coded reports for the same 30 days are added, without the ones the database already
  // has (same day, within 15 km); if the picture is still thin, a quick top-up from GDELT's located reports of
  // killings, injuries and kidnappings.
  // The same incident: same day, within 5 km, and not at two differently named places (two villages 4 km apart are
  // two incidents, never one).
  const placeName = (x: string | null | undefined) => (x ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "");
  const near = (a: Row, lat: number, lon: number, d: string, place?: string | null) => {
    if (a.d !== d || a.latitude == null || a.longitude == null) return false;
    const pa = placeName(a.precise_location ?? a.city), pb = placeName(place);
    if (pa && pb && pa !== pb) return false;
    return Math.hypot((a.latitude - lat) * 110.6, (a.longitude - lon) * 111.3 * Math.cos((lat * Math.PI) / 180)) < 5;
  };
  let monitorCount = 0;
  const hasArticles = await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'escalation_articles'").first().catch(() => null);
  const hasMaster = await env.DB.prepare("SELECT 1 FROM pragma_table_info('escalation_reports') WHERE name = 'master_category'").first().catch(() => null);
  // A deleted or merged incident's reports are not drawn (13 Dec 2026).
  const hasIncidents = await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'escalation_incidents'").first().catch(() => null);
  try {
    const r = await env.DB.prepare(
      `SELECT incident_id, event_date, place, admin1, country_name, lat, lon, actors, indicators, fatalities, what_happened, ${hasMaster ? "master_category, taxonomy, incident_type" : "NULL AS master_category, NULL AS taxonomy, NULL AS incident_type"},
              ${hasArticles ? "(SELECT url FROM escalation_articles a WHERE a.id = escalation_reports.article_id)" : "NULL"} AS url
         FROM escalation_reports WHERE country_code IN (${codes.map(lit).join(",")}) AND substr(event_date,1,10) BETWEEN ? AND ?
           ${hasArticles ? "AND COALESCE((SELECT text_basis FROM escalation_articles a WHERE a.id = escalation_reports.article_id), '') != 'headline'" : ""}
           ${hasIncidents ? "AND (incident_id IS NULL OR incident_id = 'stale' OR NOT EXISTS (SELECT 1 FROM escalation_incidents i WHERE i.id = escalation_reports.incident_id AND i.status = 'dismissed'))" : ""}
         ORDER BY event_date DESC LIMIT 5000`
    ).bind(from, day).all<{ incident_id: string | null; event_date: string; place: string | null; admin1: string | null; country_name: string; lat: number; lon: number; actors: string; indicators: string; fatalities: number | null; what_happened: string; master_category: string | null; taxonomy: string | null; incident_type: string | null; url: string | null }>();
    const seen = new Set<string>();
    for (const e of r.results ?? []) {
      const d = e.event_date.slice(0, 10);
      // One pin per incident (13 Dec 2026): its reports on different days are one incident, not one pin a day.
      const k = e.incident_id && e.incident_id !== "stale" ? `i:${e.incident_id}` : `${d}|${Math.round(e.lat * 10)}|${Math.round(e.lon * 10)}`;
      if (seen.has(k) || rows.some((x) => near(x, e.lat, e.lon, d, e.place))) continue;
      seen.add(k);
      let actors: string[] = [];
      let indicators: { id: string }[] = [];
      try { actors = JSON.parse(e.actors); } catch { /* none */ }
      try { indicators = JSON.parse(e.indicators); } catch { /* none */ }
      const ind = indicators.map((i) => i.id).find((id) => INDICATOR_TACTIC[id]) ?? indicators[0]?.id ?? "";
      rows.push({
        d, country: e.country_name, province: e.admin1, county: null, city: null, precise_location: e.place, latitude: e.lat, longitude: e.lon,
        sector: null, sector_code: null, category: asMasterCode(e.master_category) ?? masterOf(e.taxonomy, e.incident_type), actor: actors.join(", ") || null, interest_group: null, tactic: subcategoryLabel(e.incident_type) ?? INDICATOR_TACTIC[ind] ?? (ind ? ind.replace(/_/g, " ") : null),
        details: e.what_happened, deaths: e.fatalities ?? 0, kidnapped: 0, reviewed: 0, origin: 2, url: e.url, incidentId: e.incident_id, ref: e.incident_id && e.incident_id !== "stale" ? `inc:${e.incident_id}` : null,
      });
      monitorCount++;
    }
  } catch {
    /* no monitor tables yet */
  }
  // Non-armed security incidents the Lens recorded (crime, kidnapping, unrest, communal, maritime, border:
  // lib/situationEvents.ts), so countries whose news is mostly crime (Uganda, Tanzania) show on the map too.
  try {
    const r = await env.DB.prepare(
      `SELECT * FROM situation_events
        WHERE country_code IN (${codes.map(lit).join(",")}) AND event_date BETWEEN ? AND ? AND precision != 'country'
          AND id IN (SELECT MIN(id) FROM situation_events GROUP BY type, country_code, COALESCE(place, ''), round(lat, 2), round(lon, 2))
          AND type IN ('violent_crime', 'property_crime', 'organised_crime', 'kidnapping', 'protest_or_unrest', 'arrest_or_crackdown', 'maritime', 'border', 'rights_restriction', 'disease_outbreak', 'health_emergency', 'accident', 'fire_or_collapse', 'disaster') LIMIT 3000`
    ).bind(from, day).all<{ id: string; event_date: string; place: string | null; country_name: string; lat: number; lon: number; type: string; taxonomy: string | null; incident_type?: string | null; master_category?: string | null; deaths: number | null; summary: string; url: string }>();
    for (const e of r.results ?? []) {
      const d = e.event_date.slice(0, 10);
      if (rows.some((x) => near(x, e.lat, e.lon, d, e.place))) continue;
      const m = asMasterCode(e.master_category) ?? masterOf(e.taxonomy, e.incident_type ?? null);
      const sector = m === "STF" ? "Security Forces" : m === "NSAG" ? "Non-State Armed Group (NSAG)" : m === "ICV" ? "Tribal" : m === "POL" ? "Political unrest" : m === "PRO" ? "Protests" : m === "CRM" || !m ? "Criminal" : MASTER_BY_CODE[m].sectorName;
      const typed = subcategoryLabel(e.incident_type);
      rows.push({
        d, country: e.country_name, province: null, county: null, city: e.place, precise_location: e.place, latitude: e.lat, longitude: e.lon,
        sector, category: m, sector_code: m && m !== "PRO" ? MASTER_BY_CODE[m].sector : m === "PRO" ? null : "CRM", actor: null, interest_group: null,
        tactic: typed ?? (e.type === "kidnapping" ? "Kidnapping" : e.type === "protest_or_unrest" ? "Protest / unrest" : e.type === "maritime" ? "Maritime incident" : e.type === "border" ? "Border incident" : e.type === "property_crime" ? "Burglary, theft or looting" : SITUATION_BY_ID[e.type]?.label ?? "Violent crime"),
        details: e.summary, deaths: e.deaths ?? 0, kidnapped: 0, reviewed: 0, origin: 4, url: e.url, ref: `sit:${e.id}`,
      });
      monitorCount++;
    }
  } catch {
    /* no event table yet */
  }
  let gdeltCount = 0;
  // GDELT's machine-coded events are no longer used to fill the picture: every incident on it is read and coded by the
  // AI (or entered by an analyst). The block stays for the digest's counts, switched off.
  if (GDELT_TOP_UP && rows.filter((r) => r.d >= shift(day, -13)).length < 15) {
    try {
      const r = await env.DB.prepare(
        `SELECT date_added, lat, lon, place_name, source_name, document_url, impact_type, impact_count FROM gdelt_gkg_events
          WHERE substr(date_added,1,10) BETWEEN ? AND ? AND impact_type IN ('KILL','WOUND','KIDNAP') LIMIT 4000`
      ).bind(shift(day, -13), day).all<{ date_added: string; lat: number; lon: number; place_name: string | null; source_name: string | null; document_url: string | null; impact_type: string; impact_count: number | null }>();
      for (const g of r.results ?? []) {
        const p = provinceAt(g.lat, g.lon);
        if (!p || !codes.includes(p.country)) continue;
        // GDELT's place name ends with its country ("Maiduguri, Borno, Nigeria"): a point in another country is
        // GDELT's own geocoding gone wrong, and is left off.
        const named = resolveCountryCode(g.place_name?.split(",").pop()?.trim() ?? null);
        if (named && named !== p.country) continue;
        const d = g.date_added.slice(0, 10);
        if (rows.some((x) => near(x, g.lat, g.lon, d, g.place_name?.split(",")[0] ?? null))) continue;
        rows.push({
          d, country: AFRICA_GEO_COUNTRIES[p.country]?.name ?? p.country, province: p.name, county: null, city: null, precise_location: g.place_name?.split(",")[0] ?? null,
          latitude: g.lat, longitude: g.lon, sector: null, sector_code: null, actor: null, interest_group: null,
          tactic: g.impact_type === "KIDNAP" ? "Kidnapping" : g.impact_type === "WOUND" ? "Attack (injuries reported)" : "Attack (deaths reported)",
          details: `Reported by ${g.source_name ?? "the news"}${g.place_name ? ` near ${g.place_name}` : ""}.`, deaths: g.impact_type === "KILL" ? Math.min(g.impact_count ?? 0, 200) : 0,
          kidnapped: g.impact_type === "KIDNAP" ? g.impact_count ?? 0 : 0, reviewed: 0, origin: 3, url: g.document_url,
        });
        gdeltCount++;
      }
    } catch {
      /* no GDELT table */
    }
  }
  const dbCount = rows.filter((r) => r.origin === undefined && r.reviewed).length;

  // Escalations the Lens flagged with events in the past week.
  let escalations: PictureEscalation[] = [];
  try {
    const r = await env.DB.prepare(
      `SELECT id, level, headline, summary, location_label, admin1, country_name, lat, lon, master_category FROM escalation_incidents
        WHERE country_code IN (${codes.map(lit).join(",")}) AND status != 'dismissed'
          AND ((last_event_date BETWEEN ? AND ?) OR (first_event_date <= ? AND last_event_date >= ?) OR substr(updated_at,1,10) BETWEEN ? AND ?)
        ORDER BY CASE level WHEN 'critical' THEN 0 WHEN 'elevated' THEN 1 ELSE 2 END, last_event_date DESC LIMIT 80`
    ).bind(escFrom, day, day, escFrom, escFrom, day).all<{ id: string; level: string; headline: string | null; summary: string | null; location_label: string | null; admin1: string | null; country_name: string; lat: number; lon: number; master_category: string | null }>();
    escalations = (r.results ?? []).map((e) => ({
      id: e.id, level: e.level, headline: clean(e.headline) || "Escalation", summary: wholeSentences(clean(e.summary), 1400),
      place: [e.location_label, e.admin1].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(", "), country: e.country_name, lat: e.lat, lon: e.lon, category: e.master_category,
    }));
  } catch {
    /* no escalation tables yet */
  }

  checkRowPoints(rows);
  collapseDuplicateRows(rows);
  return { rows, escalations, awaiting, sources: { database: dbCount, awaitingReview: awaiting, monitor: monitorCount, gdelt: gdeltCount } };
}

/**
 * Every point must lie in the country its row names. One that does not is moved to the place, county or state the row
 * names, where that is known in its country; otherwise it keeps counting but gets no dot (a dot in the wrong country
 * is worse than none). The incident database itself is not changed.
 */
export function checkRowPoints(rows: Row[]): number {
  let fixed = 0;
  for (const r of rows) {
    if (r.latitude == null || r.longitude == null) continue;
    let code = resolveCountryCode(r.country);
    // The Lens's own coded reports and GDELT's (not the incident database): the places a row names decide its country,
    // so a report filed under Chad that names Borno goes to Nigeria, at Borno.
    if (code && r.origin) {
      const rc = reconcileCountry({ countryCode: code, place: r.precise_location ?? r.city, admin1: r.province }, r.details ?? "");
      if (rc.changed) {
        const at = [r.precise_location, r.city, r.province].map((n) => lookupKnownPlace(rc.countryCode, n)).find(Boolean);
        if (at) {
          code = rc.countryCode;
          r.country = AFRICA_GEO_COUNTRIES[code]?.name ?? r.country;
          r.latitude = at.lat;
          r.longitude = at.lon;
          fixed++;
          continue;
        }
      }
    }
    if (!code || isInOrNearCountry(code, r.latitude, r.longitude)) continue;
    // A ship struck at sea stays at sea, off its country's coast.
    if (isShipAtSea(r.details ?? "") && countryAt(r.latitude, r.longitude) == null && (kmFromCountry(code, r.latitude, r.longitude) ?? Infinity) <= AT_SEA_KM) continue;
    const known = [r.precise_location, r.city, r.county, r.province].map((n) => lookupKnownPlace(code, n)).find(Boolean);
    if (known) {
      r.latitude = known.lat;
      r.longitude = known.lon;
    } else {
      r.latitude = null;
      r.longitude = null;
    }
    fixed++;
  }
  return fixed;
}

/**
 * One incident, one pin, whatever held it (23 Dec 2026, "the attack in Largu, Ituri shown several times"): the
 * incident database, the review's rows, the Lens's reports and events each hold their own record of an incident
 * several outlets reported. Rows the comparison rules call the same incident (lib/incidentSimilarity.ts: date,
 * place, type, actors, toll, words) are folded into one: the reviewed or best-placed row is kept, the others' links
 * and tolls and actors travel with it, so its pin lists every source and shows where they disagree. Returns how
 * many rows were folded away.
 */
export function collapseDuplicateRows(rows: Row[]): number {
  const rank = (r: Row) => (r.reviewed ? 0 : r.origin === 0 ? 1 : r.origin === 2 ? 2 : r.origin === 4 ? 3 : 4);
  const order = rows.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.r.d.localeCompare(b.r.d));
  const kept: Row[] = [];
  const drop = new Set<Row>();
  const day = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00Z`) / 86_400_000;
  const rec = (r: Row) => ({
    date: r.d, lat: r.latitude, lon: r.longitude, precision: r.precise_location || r.city ? "place" : "region", category: r.category ?? null,
    tactic: r.tactic, deaths: r.deaths, actors: r.actor, place: r.precise_location ?? r.city, admin1: r.province, description: r.details ?? "",
  });
  for (const { r } of order) {
    if (r.latitude == null || r.longitude == null || !r.details) {
      kept.push(r);
      continue;
    }
    const twin = kept.find(
      (k) =>
        // Two rows of the incident database are verified records, each its own incident.
        !(k.reviewed && r.reviewed) &&
        k.latitude != null && k.longitude != null && Math.abs(day(k.d) - day(r.d)) <= 2 &&
        Math.abs(k.latitude - r.latitude!) <= 1.5 && Math.abs(k.longitude - r.longitude!) <= 1.5 &&
        similarity(rec(k), rec(r)).verdict === "same"
    );
    if (!twin) {
      kept.push(r);
      continue;
    }
    drop.add(r);
    const urls = [r.url, ...(r.alsoUrls ?? [])].filter((u): u is string => !!u && /^https?:\/\//.test(u) && u !== twin.url);
    twin.alsoUrls = [...new Set([...(twin.alsoUrls ?? []), ...urls])];
    const tolls = [twin.deaths ?? 0, r.deaths ?? 0, ...(twin.deathsRange ?? [])].filter((n) => n > 0);
    if (tolls.length) twin.deathsRange = [Math.min(...tolls), Math.max(...tolls)];
    if (r.actor && clean(r.actor) !== clean(twin.actor)) twin.alsoActors = [...new Set([...(twin.alsoActors ?? []), clean(r.actor)])];
  }
  if (!drop.size) return 0;
  const left = rows.filter((r) => !drop.has(r));
  rows.length = 0;
  rows.push(...left);
  return drop.size;
}

/** Where the sources folded into a pin disagree, in one line, or null. */
function differences(r: Row): string | null {
  const parts: string[] = [];
  if (r.deathsRange && r.deathsRange[0] !== r.deathsRange[1]) parts.push(`tolls reported range from ${r.deathsRange[0]} to ${r.deathsRange[1]} killed`);
  if (r.alsoActors?.length) parts.push(`also attributed to ${r.alsoActors.slice(0, 3).join("; ")}`);
  return parts.length ? `Sources differ: ${parts.join("; ")}.` : null;
}

/** Pure: turns the rows into the picture and its spotlights (tested on its own). */
/** Categories drawn on the map that never raise the risk picture. */
export const NOT_RISK = new Set<string>(["ACC"]);

export function summarise(scope: string, day: string, allRows: Row[], escalations: PictureEscalation[], awaiting: number): ConflictPicture {
  // Accidents are drawn but do not count towards the risk picture: its tallies, trends, hotspots and spotlights
  // (13 Dec 2026). A helicopter crash is not violence.
  const rows = allRows.filter((r) => !NOT_RISK.has(rowCategory(r) ?? ""));
  const days = Array.from({ length: 30 }, (_, i) => shift(day, i - 29));
  const placeOf = (r: Row) => clean(r.province) || clean(r.county) || clean(r.city) || "Unspecified area";
  const byDay = new Map(days.map((d) => [d, { n: 0, deaths: 0, places: new Set<string>() }]));
  for (const r of rows) {
    const b = byDay.get(r.d);
    if (!b) continue;
    b.n++;
    b.deaths += r.deaths ?? 0;
    b.places.add(placeOf(r));
  }
  const series = days.map((d) => ({ day: d, n: byDay.get(d)!.n, deaths: byDay.get(d)!.deaths }));
  const todayRows = rows.filter((r) => r.d === day);
  const prior7 = days.slice(22, 29);
  const prior30 = days.slice(0, 29);
  const mean = (list: string[], f: (b: { n: number; deaths: number; places: Set<string> }) => number) => list.reduce((s, d) => s + f(byDay.get(d)!), 0) / list.length;
  const today = {
    incidents: todayRows.length,
    deaths: todayRows.reduce((s, r) => s + (r.deaths ?? 0), 0),
    kidnapped: todayRows.reduce((s, r) => s + (r.kidnapped ?? 0), 0),
    places: new Set(todayRows.map(placeOf)).size,
    awaitingReview: awaiting,
  };
  const avg7 = { incidents: round1(mean(prior7, (b) => b.n)), deaths: round1(mean(prior7, (b) => b.deaths)), places: round1(mean(prior7, (b) => b.places.size)) };
  const avg30 = { incidents: round1(mean(prior30, (b) => b.n)), deaths: round1(mean(prior30, (b) => b.deaths)) };

  // Who: the day's incidents by actor, against the 30-day share.
  const groups = Object.keys(ACTOR_COLOR) as ActorGroup[];
  const priorRows = rows.filter((r) => r.d !== day);
  const actors = groups
    .map((g) => ({
      group: g,
      today: todayRows.filter((r) => actorGroup(r) === g).length,
      share30: priorRows.length ? round1((priorRows.filter((r) => actorGroup(r) === g).length / priorRows.length) * 100) : 0,
      color: ACTOR_COLOR[g],
    }))
    .filter((a) => a.today > 0 || a.share30 > 0);

  // How: tactics of the day, against the 7 days before.
  const tCount = (list: Row[]) => {
    const m = new Map<string, number>();
    for (const r of list) m.set(tacticName(r.tactic), (m.get(tacticName(r.tactic)) ?? 0) + 1);
    return m;
  };
  const tToday = tCount(todayRows);
  const tPrior = tCount(rows.filter((r) => prior7.includes(r.d)));
  const tEver = tCount(priorRows);
  const tactics = [...tToday].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([tactic, n]) => ({ tactic, today: n, prior7: tPrior.get(tactic) ?? 0 }));

  // Where: places of the day, against the 30 days before, and how many of the last 3 days they saw violence.
  const pKey = (r: Row) => `${placeOf(r)}|${clean(r.country)}`;
  const pToday = new Map<string, number>();
  for (const r of todayRows) pToday.set(pKey(r), (pToday.get(pKey(r)) ?? 0) + 1);
  const hotspots = [...pToday]
    .map(([k, n]) => {
      const [place, country] = k.split("|");
      const prior = priorRows.filter((r) => pKey(r) === k);
      const days3 = new Set([day, ...rows.filter((r) => pKey(r) === k && (r.d === shift(day, -1) || r.d === shift(day, -2))).map((r) => r.d)]).size;
      return { place, country, today: n, prior30: prior.length, days3 };
    })
    .sort((a, b) => b.today - a.today || a.prior30 - b.prior30)
    .slice(0, 8);

  const week = days.slice(23); // the 7 days to the day
  const lastWeek = days.slice(16, 23);
  const ageOf = (d: string) => days.length - 1 - days.indexOf(d);
  const incidents: PictureIncident[] = allRows
    .filter((r) => week.includes(r.d) && r.latitude !== null && r.longitude !== null && Number.isFinite(r.latitude) && Number.isFinite(r.longitude) && !(r.latitude === 0 && r.longitude === 0))
    .sort((a, b) => ageOf(a.d) - ageOf(b.d))
    .slice(0, 600)
    .map((r) => ({
      lat: r.latitude!, lon: r.longitude!,
      place: [clean(r.precise_location) || clean(r.city), placeOf(r)].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(", "),
      country: clean(r.country), actor: actorGroup(r), category: rowCategory(r), actorName: clean(r.actor).slice(0, 80) || undefined, url: /^https?:\/\//.test(String(r.url ?? "")) ? String(r.url) : null, incidentId: r.incidentId ?? null, tactic: tacticName(r.tactic), details: clean(r.details).slice(0, 700), deaths: r.deaths ?? 0, reviewed: !!r.reviewed,
      age: ageOf(r.d), day: r.d, ref: r.ref ?? null,
      alsoUrls: r.alsoUrls?.length ? r.alsoUrls.slice(0, 8) : undefined,
      differs: differences(r),
    }));

  // Two weeks.
  const in14 = days.slice(16);
  const sumOf = (list: string[]) => {
    const rs = rows.filter((r) => list.includes(r.d));
    return { incidents: rs.length, deaths: rs.reduce((t, r) => t + (r.deaths ?? 0), 0), areas: new Set(rs.map(placeOf)).size, kidnapped: rs.reduce((t, r) => t + (r.kidnapped ?? 0), 0) };
  };
  const wk = rows.filter((r) => week.includes(r.d));
  const lwk = rows.filter((r) => lastWeek.includes(r.d));
  const tW = tCount(wk);
  const tL = tCount(lwk);
  const areaKeys = new Map<string, number>();
  for (const r of rows.filter((x) => in14.includes(x.d))) areaKeys.set(pKey(r), (areaKeys.get(pKey(r)) ?? 0) + 1);
  const fortnight: ConflictPicture["fortnight"] = {
    days: in14.map((d) => {
      const rs = rows.filter((r) => r.d === d);
      const byActor: Partial<Record<ActorGroup, number>> = {};
      for (const r of rs) byActor[actorGroup(r)] = (byActor[actorGroup(r)] ?? 0) + 1;
      return { day: d, n: rs.length, deaths: rs.reduce((t, r) => t + (r.deaths ?? 0), 0), byActor };
    }),
    week: sumOf(week),
    lastWeek: sumOf(lastWeek),
    actors: groups
      .map((g) => ({ group: g, week: wk.filter((r) => actorGroup(r) === g).length, lastWeek: lwk.filter((r) => actorGroup(r) === g).length, color: ACTOR_COLOR[g] }))
      .filter((a) => a.week || a.lastWeek),
    tactics: [...new Set([...tW.keys(), ...tL.keys()])]
      .map((t) => ({ tactic: t, week: tW.get(t) ?? 0, lastWeek: tL.get(t) ?? 0 }))
      .sort((a, b) => b.week - a.week || b.lastWeek - a.lastWeek)
      .slice(0, 7),
    areas: [...areaKeys]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 9)
      .map(([k]) => {
        const [place, country] = k.split("|");
        const mine = rows.filter((r) => pKey(r) === k);
        return {
          place, country,
          days: in14.map((d) => mine.filter((r) => r.d === d).length),
          week: mine.filter((r) => week.includes(r.d)).length,
          lastWeek: mine.filter((r) => lastWeek.includes(r.d)).length,
          isNew: !mine.some((r) => days.indexOf(r.d) < 16),
        };
      }),
  };

  // Spotlights: what the numbers show, each with its basis.
  const spotlights: Spotlight[] = [];
  const nMon = rows.filter((r) => r.origin === 2).length, nG = rows.filter((r) => r.origin === 3).length;
  const basis = `${rows.length} incidents over 30 days from the Lens incident database${awaiting ? ` (${awaiting} of the day awaiting review)` : ""}${nMon ? `, the Lens conflict monitor (${nMon})` : ""}${nG ? ` and a GDELT top-up (${nG})` : ""}`;
  if (today.incidents >= 3 && avg7.incidents > 0 && today.incidents >= avg7.incidents * 1.5)
    spotlights.push({ kind: "surge", severity: today.incidents >= avg7.incidents * 2.5 ? "high" : "medium", title: `Incidents ${today.incidents >= avg7.incidents * 2 ? "more than doubled" : "rose sharply"}`,
      detail: `${today.incidents} incidents recorded, against a daily average of ${avg7.incidents} over the previous 7 days and ${avg30.incidents} over 30 days.`, basis });
  if (today.deaths >= 5 && today.deaths >= Math.max(1, avg7.deaths) * 2)
    spotlights.push({ kind: "lethality", severity: today.deaths >= 20 ? "high" : "medium", title: "Deadlier than usual",
      detail: `${today.deaths} civilian deaths recorded, against a daily average of ${avg7.deaths} over the previous 7 days.`, basis });
  const fresh = hotspots.filter((h) => h.prior30 === 0 && h.place !== "Unspecified area");
  if (fresh.length)
    spotlights.push({ kind: "new-area", severity: fresh.length >= 2 ? "high" : "medium", title: fresh.length === 1 ? `Violence in a new area: ${fresh[0].place}` : `Violence in ${fresh.length} new areas`,
      detail: `${fresh.map((h) => `${h.place}${h.country ? ` (${h.country})` : ""}`).join(", ")} recorded incidents on the day and none in the previous 30 days: a possible geographic expansion to watch.`, basis });
  if (today.places >= 3 && avg7.places > 0 && today.places >= avg7.places * 1.5)
    spotlights.push({ kind: "spread", severity: "medium", title: "Violence more widely spread",
      detail: `Incidents in ${today.places} areas, against ${avg7.places} areas a day on average over the previous 7 days.`, basis });
  const steady = hotspots.filter((h) => h.days3 === 3);
  if (steady.length)
    spotlights.push({ kind: "persistent", severity: "medium", title: steady.length === 1 ? `Sustained violence in ${steady[0].place}` : "Sustained violence in several areas",
      detail: `${steady.map((h) => h.place).join(", ")}: incidents on each of the last three days.`, basis });
  const aog = actors.find((a) => a.group === "Non-State Armed Group (NSAG)");
  if (aog && today.incidents >= 4) {
    const share = Math.round((aog.today / today.incidents) * 100);
    if (share >= aog.share30 + 20)
      spotlights.push({ kind: "actor-shift", severity: "medium", title: "Armed groups more active",
        detail: `Armed opposition and terrorist groups were behind ${share}% of the day's incidents, against ${aog.share30}% over the previous 30 days.`, basis });
  }
  const newTactics = tactics.filter((t) => !tEver.has(t.tactic) && t.tactic !== "Unspecified");
  if (newTactics.length)
    spotlights.push({ kind: "tactic", severity: "medium", title: `New tactic recorded: ${newTactics[0].tactic}`,
      detail: `${newTactics.map((t) => t.tactic).join(", ")} appeared on the day and not in the previous 30 days.`, basis });
  const flagged = escalations.filter((e) => e.level === "critical" || e.level === "elevated");
  if (flagged.length)
    spotlights.push({ kind: "escalation", severity: flagged.some((e) => e.level === "critical") ? "high" : "medium",
      title: `${flagged.length} escalation${flagged.length === 1 ? "" : "s"} flagged by the Lens`,
      detail: flagged.slice(0, 3).map((e) => `${e.headline}${e.place ? ` (${e.place})` : ""}`).join("; ") + ".", basis: "The Lens conflict escalation monitor" });
  if (!today.incidents && avg7.incidents >= 1)
    spotlights.push({ kind: "quiet", severity: "info", title: "No incidents recorded yet for the day",
      detail: `The incident database has none for the day, against ${avg7.incidents} a day over the previous week. This may mean incidents are not yet entered, not that none happened.`, basis });

  // The week against the week before.
  const W = fortnight.week, L = fortnight.lastWeek;
  const pct = (a: number, b: number) => Math.round(((a - b) / Math.max(1, b)) * 100);
  const basis14 = `${rows.filter((r) => in14.includes(r.d)).length} incidents over the past 14 days from the Lens incident database and conflict monitor`;
  if (W.incidents >= 5 && W.incidents >= L.incidents * 1.3)
    spotlights.push({ kind: "week-up", severity: W.incidents >= L.incidents * 2 ? "high" : "medium", title: `Violence up ${pct(W.incidents, L.incidents)}% on the week`,
      detail: `${W.incidents} incidents and ${W.deaths} civilian deaths in the past 7 days, against ${L.incidents} incidents and ${L.deaths} deaths the week before.`, basis: basis14 });
  else if (L.incidents >= 5 && W.incidents <= L.incidents * 0.7)
    spotlights.push({ kind: "week-down", severity: "info", title: `Recorded violence down ${Math.abs(pct(W.incidents, L.incidents))}% on the week`,
      detail: `${W.incidents} incidents in the past 7 days against ${L.incidents} the week before. Part of the fall may be incidents not yet entered.`, basis: basis14 });
  const rising = fortnight.areas.filter((a) => a.week >= 3 && a.week >= a.lastWeek * 2).slice(0, 3);
  if (rising.length)
    spotlights.push({ kind: "rising-area", severity: "medium", title: rising.length === 1 ? `${rising[0].place} heating up` : "Violence concentrating in new hotspots",
      detail: rising.map((a) => `${a.place}: ${a.week} incidents this week, ${a.lastWeek} the week before`).join("; ") + ".", basis: basis14 });
  const weekActorShift = fortnight.actors.find((a) => a.group === "Non-State Armed Group (NSAG)");
  if (weekActorShift && W.incidents >= 6) {
    const sw = Math.round((weekActorShift.week / W.incidents) * 100), sl = Math.round((weekActorShift.lastWeek / Math.max(1, L.incidents)) * 100);
    if (sw >= sl + 15 && !spotlights.some((x) => x.kind === "actor-shift"))
      spotlights.push({ kind: "actor-shift", severity: "medium", title: "Armed groups behind more of the violence", detail: `${sw}% of this week's incidents, against ${sl}% the week before.`, basis: basis14 });
  }

  const rank = { high: 0, medium: 1, info: 2 };
  spotlights.sort((a, b) => rank[a.severity] - rank[b.severity]);
  const lastWeekPoints = lwk
    .filter((r) => r.latitude !== null && r.longitude !== null && Number.isFinite(r.latitude) && !(r.latitude === 0 && r.longitude === 0))
    .slice(0, 600)
    .map((r) => ({ lat: r.latitude!, lon: r.longitude!, tactic: tacticName(r.tactic) }));
  return { day, scope, series, today, avg7, avg30, actors, tactics, hotspots, escalations, incidents, spotlights, fortnight, lastWeekPoints };
}
