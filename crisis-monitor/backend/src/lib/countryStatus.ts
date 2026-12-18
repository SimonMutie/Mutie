import type { Env } from "../bindings";
import { classifyText } from "./incidentTaxonomy";
import { asMasterCode, masterOf, type MasterCode } from "./incidentTypes";
import { isTerrorism } from "./terrorism";
import { getHybridEvents, hybridKind, type HybridKind } from "./hybridWarfare";
import { dataStatus, getAssessments, type CountryAssessment } from "./countryAssessment";

/**
 * Country conflict status: the Afrilens editorial rating of each country (Africa and the Middle East first; the rest
 * of the world since Dec 2026), with a
 * trend for countries in active conflict taken from the Lens's own escalation incidents.
 *
 *  - status: "active" (armed conflict under way), "risk-high" / "risk-low" (at risk of armed conflict breaking out
 *    or reigniting), or "none". It moves with the situation: an analyst's own rating (country_status_overrides)
 *    wins; otherwise the latest written country assessment's judgement (lib/countryAssessment.ts, if under ten
 *    days old); otherwise what the numbers say against the editorial baseline below (dataStatus).
 *  - trend (active countries): "worsening", "steady" or "improving", from the incidents of the last 30 days against
 *    the 30 before (weighted by level: watch 1, elevated 2, critical 3). An admin can set it by hand instead.
 */

export type CountryStatus = "active" | "risk-high" | "risk-low" | "none";
export type CountryTrend = "worsening" | "steady" | "improving";
export const COUNTRY_STATUSES: CountryStatus[] = ["active", "risk-high", "risk-low", "none"];
export const COUNTRY_TRENDS: CountryTrend[] = ["worsening", "steady", "improving"];

/** The starting rating, by ISO 3166 alpha-2 code. Countries not listed are "none". */
export const DEFAULT_COUNTRY_STATUS: Record<string, { status: CountryStatus; note?: string }> = {
  // Africa: active armed conflict
  SD: { status: "active", note: "SAF–RSF war; fighting in Darfur, Kordofan and the centre." },
  SS: { status: "active", note: "SSPDF–SPLA-IO fighting and communal violence across several states." },
  CD: { status: "active", note: "M23/AFC in the Kivus; ADF and CODECO in Ituri and North Kivu." },
  SO: { status: "active", note: "Al-Shabaab insurgency; ISIS-Somalia in Puntland; clan conflict." },
  ET: { status: "active", note: "Fano insurgency in Amhara; OLA in Oromia; Tigray tensions." },
  ML: { status: "active", note: "JNIM and IS Sahel insurgency; fuel blockade and attacks on supply routes." },
  BF: { status: "active", note: "JNIM and IS Sahel insurgency across most regions." },
  NE: { status: "active", note: "IS Sahel in Tillabéri and Tahoua; JNIM; ISWAP in Diffa." },
  NG: { status: "active", note: "ISWAP and JAS in the north-east; bandit violence in the north-west; Middle Belt violence." },
  CM: { status: "active", note: "Anglophone separatist conflict; Boko Haram and ISWAP in the Far North." },
  CF: { status: "active", note: "Armed groups against government and allied forces; Sudan border spillover." },
  MZ: { status: "active", note: "IS Mozambique insurgency in Cabo Delgado and Niassa." },
  BJ: { status: "active", note: "JNIM attacks in the north, near Burkina Faso and Niger." },
  // Africa: at risk
  TD: { status: "risk-high", note: "Lake Chad jihadist attacks; Sudan war spillover in the east; political tension." },
  LY: { status: "risk-high", note: "Rival governments and armed groups; clashes in Tripoli." },
  ER: { status: "risk-high", note: "Tension with Ethiopia over Red Sea access and Tigray." },
  TG: { status: "risk-high", note: "JNIM attacks in the Savanes region." },
  BI: { status: "risk-high", note: "Troops in eastern DRC against M23; spillover risk." },
  RW: { status: "risk-high", note: "Backing for M23 in eastern DRC; risk of direct confrontation." },
  KE: { status: "risk-low", note: "Al-Shabaab attacks in the north-east and Lamu." },
  UG: { status: "risk-low", note: "ADF; operations in eastern DRC." },
  CI: { status: "risk-low", note: "Sahel spillover in the north." },
  GH: { status: "risk-low", note: "Bawku conflict; Sahel spillover risk in the north." },
  EG: { status: "risk-low", note: "Residual insurgency in North Sinai; Gaza and Sudan border pressure." },
  TZ: { status: "risk-low", note: "Political unrest; Cabo Delgado spillover in Mtwara." },
  MG: { status: "risk-low", note: "Unrest after the 2025 change of government." },
  GW: { status: "risk-low", note: "Repeated coups and political instability." },
  GN: { status: "risk-low", note: "Military rule and political tension." },
  MR: { status: "risk-low", note: "Sahel spillover along the Mali border." },
  DJ: { status: "risk-low", note: "Red Sea security pressure." },
  CG: { status: "risk-low" },
  EH: { status: "risk-low", note: "Low-intensity Morocco–Polisario hostilities." },
  // Middle East
  PS: { status: "active", note: "Gaza war and its aftermath; West Bank violence." },
  IL: { status: "active", note: "Gaza, Lebanon, Syria and Yemen fronts." },
  YE: { status: "active", note: "Houthi–government front lines; Houthi attacks at sea and on Israel." },
  SY: { status: "active", note: "Fighting on the coast, in Sweida and in the north-east; Israeli strikes." },
  LB: { status: "active", note: "Israeli strikes on Hezbollah despite the ceasefire." },
  IQ: { status: "risk-high", note: "IS remnants; militia attacks; regional escalation risk." },
  IR: { status: "risk-high", note: "Risk of renewed conflict with Israel and the United States." },
  SA: { status: "risk-low", note: "Houthi missile and drone risk." },
  JO: { status: "risk-low" },
  TR: { status: "risk-low", note: "PKK disarmament process; operations in Syria and Iraq." },
  // The rest of the world (lib/globalCoverage.ts, Dec 2026): active armed conflict or severe organised violence
  UA: { status: "active", note: "Russia's full-scale war: front lines in the east and south; missile and drone strikes nationwide." },
  RU: { status: "active", note: "War on Ukraine; Ukrainian drone strikes and cross-border attacks in western regions; North Caucasus militancy." },
  MM: { status: "active", note: "Civil war: resistance forces and ethnic armies against the junta; junta airstrikes." },
  HT: { status: "active", note: "Gang coalitions control most of Port-au-Prince and are spreading; mass displacement." },
  PK: { status: "active", note: "TTP insurgency in Khyber Pakhtunkhwa; Baloch insurgency; sectarian violence in Kurram." },
  CO: { status: "active", note: "ELN, FARC dissident factions and the Clan del Golfo; Catatumbo and Cauca violence." },
  MX: { status: "active", note: "Cartel wars, disappearances and attacks on security forces, worst in Sinaloa, Michoacán and Guerrero." },
  EC: { status: "active", note: "Gang war declared an internal armed conflict; prison massacres; Guayaquil violence." },
  // Elevated risk
  AF: { status: "risk-high", note: "IS-Khorasan attacks; armed resistance to the Taliban; border clashes with Pakistan." },
  IN: { status: "risk-high", note: "Ethnic violence in Manipur; militancy in Jammu and Kashmir; Maoist insurgency." },
  BD: { status: "risk-high", note: "Political violence and mob attacks; Chittagong Hill Tracts; Rohingya camps." },
  VE: { status: "risk-high", note: "Repression and political crisis; armed groups on the Colombian border." },
  PH: { status: "risk-high", note: "Islamist militants and the NPA in Mindanao; clan violence." },
  PG: { status: "risk-high", note: "Tribal warfare in the Highlands (Enga, Hela); urban crime." },
  AZ: { status: "risk-low", note: "Armenia–Azerbaijan peace process; border incidents." },
  AM: { status: "risk-low", note: "Border tension with Azerbaijan; political unrest." },
  GE: { status: "risk-low", note: "Political crisis and protests." },
  HN: { status: "risk-low", note: "Gang violence; state of exception." },
  GT: { status: "risk-low", note: "Gang violence and drug trafficking." },
  BR: { status: "risk-low", note: "Police and gang violence in Rio de Janeiro and the north-east." },
  PE: { status: "risk-low", note: "Political crisis; crime wave in Lima; VRAEM armed remnants." },
  BO: { status: "risk-low", note: "Political crisis, road blockades and unrest." },
  NI: { status: "risk-low", note: "Repression of the opposition and the church." },
  CU: { status: "risk-low", note: "Economic collapse, blackouts and protests." },
  TH: { status: "risk-low", note: "Deep-south insurgency; Cambodia border tension." },
  KH: { status: "risk-low", note: "Thailand border tension." },
  ID: { status: "risk-low", note: "Papua insurgency; protest waves." },
  BY: { status: "risk-low", note: "Repression; Russian forces and the Ukraine border." },
  MD: { status: "risk-low", note: "Transnistria and Russian hybrid pressure." },
  RS: { status: "risk-low", note: "Mass protests; Kosovo tension." },
  XK: { status: "risk-low", note: "Serb-majority north tensions." },
  KP: { status: "risk-low", note: "Missile tests; troops sent to Russia." },
  TW: { status: "risk-low", note: "Chinese military pressure." },
  NP: { status: "risk-low", note: "Political unrest after the 2025 youth protests." },
};

export interface CountryStatusRow {
  code: string;
  status: CountryStatus;
  /** Who set the status: an analyst, the written assessment, or the numbers. */
  statusSource: "analyst" | "assessment" | "data";
  /** The editorial starting rating, and what the numbers alone say. */
  baseline: CountryStatus;
  statusData: CountryStatus;
  /** Critical incidents and reported deaths in the last 30 days; incidents in 90. */
  critical30: number;
  deaths30: number;
  n90: number;
  /** The latest written assessment's headline points, when there is one. */
  assessment: { bottomLine: string; confidence: CountryAssessment["confidence"]; outlookLikelihood: CountryAssessment["outlookLikelihood"]; generatedAt: string } | null;
  /** Set for active countries: the admin's trend if set, otherwise the one from the data. */
  trend: CountryTrend | null;
  /** The trend from the data, whatever the admin set. */
  trendAuto: CountryTrend | null;
  /** Weighted incidents in the last 30 days, and the 30 before. */
  recent: number;
  prior: number;
  /** Incidents in the last 30 days, and how many of them were terrorist attacks. */
  incidents30: number;
  terror30: number;
  note: string | null;
  /** True when an admin has changed this country from the default. */
  edited: boolean;
}

interface OverrideRow {
  code: string;
  status: string | null;
  trend: string | null;
  note: string | null;
}

const ready = new WeakSet<D1Database>();
export async function ensureCountryStatusTable(db: D1Database) {
  if (ready.has(db)) return;
  await db
    .prepare(`CREATE TABLE IF NOT EXISTS country_status_overrides (code TEXT PRIMARY KEY, status TEXT, trend TEXT, note TEXT, updated_by TEXT, updated_at TEXT NOT NULL)`)
    .run();
  ready.add(db);
}

/** Worsening when the last 30 days are clearly heavier than the 30 before, improving when clearly lighter. */
export function trendFrom(recent: number, prior: number): CountryTrend {
  if (recent + prior < 3) return "steady";
  const ratio = (recent + 1) / (prior + 1);
  if (ratio >= 1.3 && recent - prior >= 2) return "worsening";
  if (ratio <= 0.77 && prior - recent >= 2) return "improving";
  return "steady";
}

const WEIGHT = `CASE level WHEN 'critical' THEN 3 WHEN 'elevated' THEN 2 ELSE 1 END`;
const WHEN = `COALESCE(last_event_date, first_event_date, substr(updated_at, 1, 10))`;

/** Every country with a rating other than "none", an admin's change, or incidents in the last 60 days. */
type Counts = { code: string; recent: number; prior: number; n30: number; crit30: number; deaths30: number; n90: number };
/** A written assessment's judgement stands this long before the numbers take over again. */
const ASSESSMENT_STANDS_MS = 10 * 86_400_000;

export async function getCountryStatus(env: Env, now = new Date()): Promise<CountryStatusRow[]> {
  await ensureCountryStatusTable(env.DB);
  const day = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString().slice(0, 10);
  const [d30, d60] = [day(30), day(60)];
  const countsWith = (accidentsOut: string) =>
    env.DB.prepare(
    `SELECT country_code AS code,
            SUM(CASE WHEN ${WHEN} > ? THEN ${WEIGHT} ELSE 0 END) AS recent,
            SUM(CASE WHEN ${WHEN} <= ? THEN ${WEIGHT} ELSE 0 END) AS prior,
            SUM(CASE WHEN ${WHEN} > ? THEN 1 ELSE 0 END) AS n30,
            SUM(CASE WHEN ${WHEN} > ? AND level = 'critical' THEN 1 ELSE 0 END) AS crit30,
            SUM(CASE WHEN ${WHEN} > ? THEN COALESCE(json_extract(detail, '$.fatalitiesMax'), 0) ELSE 0 END) AS deaths30,
            COUNT(*) AS n90
       FROM escalation_incidents
      WHERE status != 'dismissed' AND headline IS NOT NULL AND ${WHEN} > ?
${accidentsOut}
      GROUP BY country_code`
  )
    .bind(d30, d30, d30, d30, d30, day(90))
    .all<Counts>()
    .then((r) => r.results ?? []);
  // Accidents left out (an older database without the reports table falls back to every incident).
  const counts = await countsWith(`AND NOT (EXISTS (SELECT 1 FROM escalation_reports r WHERE r.incident_id = escalation_incidents.id)
             AND NOT EXISTS (SELECT 1 FROM escalation_reports r WHERE r.incident_id = escalation_incidents.id AND COALESCE(r.master_category, '') != 'ACC'))`)
    .catch(() => countsWith(""))
    .catch(() => [] as Counts[]);
  const assessed = await getAssessments(env).catch(() => new Map());
  const terror = await terrorCounts(env, d30);
  const overrides = await env.DB.prepare(`SELECT code, status, trend, note FROM country_status_overrides`)
    .all<OverrideRow>()
    .then((r) => r.results ?? []);
  const byCount = new Map(counts.map((c) => [c.code.toUpperCase(), c]));
  const byOverride = new Map(overrides.map((o) => [o.code.toUpperCase(), o]));
  const codes = new Set([...Object.keys(DEFAULT_COUNTRY_STATUS), ...byCount.keys(), ...byOverride.keys(), ...assessed.keys()]);
  const rows: CountryStatusRow[] = [];
  for (const code of codes) {
    const d = DEFAULT_COUNTRY_STATUS[code];
    const o = byOverride.get(code);
    const c = byCount.get(code);
    const baseline = d?.status ?? "none";
    const recent = Number(c?.recent ?? 0), prior = Number(c?.prior ?? 0);
    const critical30 = Number(c?.crit30 ?? 0), deaths30 = Number(c?.deaths30 ?? 0), n90 = Number(c?.n90 ?? 0);
    const statusData = dataStatus({ w30: recent, deaths30, critical30, n90 }, baseline);
    const a = assessed.get(code);
    const aFresh = a && now.getTime() - Date.parse(a.generatedAt) < ASSESSMENT_STANDS_MS ? a : null;
    const manualStatus = o?.status && COUNTRY_STATUSES.includes(o.status as CountryStatus) ? (o.status as CountryStatus) : null;
    const status: CountryStatus = manualStatus ?? aFresh?.status ?? statusData;
    const statusSource = manualStatus ? "analyst" : aFresh ? "assessment" : "data";
    const trendAuto = status === "active" ? trendFrom(recent, prior) : null;
    const manual = o?.trend && COUNTRY_TRENDS.includes(o.trend as CountryTrend) ? (o.trend as CountryTrend) : null;
    rows.push({
      code,
      status,
      statusSource,
      baseline,
      statusData,
      critical30,
      deaths30,
      n90,
      assessment: a ? { bottomLine: a.body.bottomLine, confidence: a.body.confidence, outlookLikelihood: a.body.outlookLikelihood, generatedAt: a.generatedAt } : null,
      trend: status === "active" ? (manual ?? (aFresh?.status === "active" ? aFresh.trend : null) ?? trendAuto) : null,
      trendAuto,
      recent,
      prior,
      incidents30: Number(c?.n30 ?? 0),
      terror30: terror.get(code) ?? 0,
      note: o?.note ?? d?.note ?? null,
      edited: !!o,
    });
  }
  return rows.sort((a, b) => a.code.localeCompare(b.code));
}

/** Terrorist attacks per country since `since`, by the same test as the incident markers (lib/terrorism.ts). */
async function terrorCounts(env: Env, since: string): Promise<Map<string, number>> {
  const rows = await env.DB.prepare(
    `SELECT country_code AS code, json_extract(detail, '$.actors') AS actors,
            (SELECT json_group_array(json_extract(value, '$.id')) FROM json_each(detail, '$.indicators')) AS ind,
            json_extract(detail, '$.masterCategory') AS mc, json_extract(detail, '$.categories[0]') AS c0, json_extract(detail, '$.incidentTypes[0]') AS t0,
            (SELECT COUNT(*) FROM json_each(detail, '$.sources') WHERE COALESCE(json_extract(value, '$.textBasis'), '') != 'headline') AS read_n,
            (SELECT COUNT(*) FROM json_each(detail, '$.sources')) AS src_n
       FROM escalation_incidents WHERE status != 'dismissed' AND headline IS NOT NULL AND ${WHEN} > ?`
  )
    .bind(since)
    .all<{ code: string; actors: string | null; ind: string | null }>()
    .then((r) => r.results ?? [])
    .catch(() => [] as { code: string; actors: string | null; ind: string | null }[]);
  const m = new Map<string, number>();
  for (const r of rows) {
    if (isTerrorism(parseList(r.ind), parseList(r.actors)).terrorism) m.set(r.code.toUpperCase(), (m.get(r.code.toUpperCase()) ?? 0) + 1);
  }
  return m;
}

export function parseList(s: string | null): string[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** One incident in the history: enough to place, size, colour and date it on the map. */
export interface IncidentHistoryPoint {
  id: string;
  cc: string;
  country: string;
  place: string | null;
  lat: number;
  lon: number;
  date: string;
  level: "watch" | "elevated" | "critical";
  terror: boolean;
  /** Hybrid warfare (lib/hybridWarfare.ts), and its kind. */
  hybrid?: HybridKind | null;
  deaths: number | null;
  headline: string;
  /** Master taxonomy primary category (lib/incidentTypes.ts): the pin's colour and symbol. */
  category?: MasterCode | null;
  /** For reports from the feeds: the article. */
  link?: string | null;
  source?: string | null;
}

const HYBRID_CATEGORY: Record<string, MasterCode> = { sabotage: "NSAG", jamming: "STF", drones: "STF", cyber: "CRM", influence: "POL", cables: "ACC" };

/** The category a headline's words point to, when the incident carries none. */
function textCategory(text: string): MasterCode | null {
  for (const code of classifyText(text).codes) {
    const m = masterOf(code, null);
    if (m) return m;
  }
  return null;
}

/** Every located escalation incident since `since` (not only the ones still active), newest first. */
export async function getIncidentHistory(env: Env, since: string, limit = 30000): Promise<IncidentHistoryPoint[]> {
  const rows = await env.DB.prepare(
    `SELECT id, country_code AS cc, country_name AS country, location_label AS place, lat, lon, ${WHEN} AS date, level, headline, summary,
            json_extract(detail, '$.actors') AS actors, json_extract(detail, '$.fatalitiesMax') AS deaths,
            (SELECT json_group_array(json_extract(value, '$.id')) FROM json_each(detail, '$.indicators')) AS ind
       FROM escalation_incidents
      WHERE status != 'dismissed' AND headline IS NOT NULL AND lat IS NOT NULL AND lon IS NOT NULL AND ${WHEN} >= ?
      ORDER BY ${WHEN} DESC LIMIT ?`
  )
    .bind(since, limit)
    .all<{ id: string; cc: string; country: string; place: string | null; lat: number; lon: number; date: string; level: IncidentHistoryPoint["level"]; headline: string; summary: string | null; actors: string | null; deaths: number | null; ind: string | null; mc: string | null; c0: string | null; t0: string | null; read_n: number | null; src_n: number | null }>()
    .then((r) => r.results ?? [])
    .catch(() => []);
  // Only incidents the AI has read an article for, each in one of the nine categories.
  const incidents: IncidentHistoryPoint[] = rows.filter((r) => !Number(r.src_n ?? 0) || Number(r.read_n ?? 0) > 0).map((r) => ({
    id: r.id,
    cc: r.cc,
    country: r.country,
    place: r.place,
    lat: r.lat,
    lon: r.lon,
    date: r.date,
    level: r.level,
    terror: isTerrorism(parseList(r.ind), parseList(r.actors)).terrorism,
    hybrid: hybridKind(`${r.headline}. ${r.summary ?? ""}`),
    deaths: r.deaths == null ? null : Number(r.deaths),
    headline: r.headline,
    // An escalation incident is an armed event by construction (the codebook's): NSAG when nothing else is known.
    category: asMasterCode(r.mc) ?? masterOf(r.c0, r.t0) ?? textCategory(`${r.headline}. ${r.summary ?? ""}`) ?? "NSAG",
  })).filter((p) => !!p.category);
  // Located hybrid-warfare reports saved from the feeds.
  const hybrid = await getHybridEvents(env, since).catch(() => []);
  const fromFeeds: IncidentHistoryPoint[] = hybrid.map((h): IncidentHistoryPoint => ({
    id: `hybrid:${h.id}`,
    cc: "",
    country: "",
    place: h.place,
    lat: h.lat,
    lon: h.lon,
    date: h.date,
    level: "watch",
    terror: false,
    hybrid: h.kind,
    deaths: null,
    headline: h.title,
    link: h.link,
    source: h.source,
    // Hybrid warfare by kind when its words name no category: sabotage by armed groups, jamming and drone incursions
    // by state forces, cyberattacks as crime, influence operations as political, cable damage as an accident.
    category: textCategory(h.title) ?? HYBRID_CATEGORY[h.kind] ?? null,
  })).filter((p) => !!p.category);
  return [...incidents, ...fromFeeds].sort((a, b) => b.date.localeCompare(a.date));
}
