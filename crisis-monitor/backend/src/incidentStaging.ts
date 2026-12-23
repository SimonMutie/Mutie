import { all, first, run, nowIso } from "./db";
import { newId } from "./ids";
import { MASTER_BY_CODE, SUBCATEGORY_BY_CODE, masterOf, subcategoryLabel } from "./lib/incidentTypes";
import type { Env } from "./bindings";
import { collectionDay } from "./lib/collectionDay";

/**
 * The daily review queue. The escalation pipeline (escalationIncidents.ts) already reads online reporting,
 * codes it and locates it; this turns what it found into rows laid out like the analyst's incident
 * spreadsheet and parks them in `incident_staging` as "pending". Nothing reaches the incidents table until a
 * person has checked it (routes/incidentStaging.ts), so unreviewed machine output never mixes into the data.
 *
 * Only fields the reporting actually supports are filled (date, place, coordinates, actor, tactic, details,
 * a fatality count in the details), plus the sector and operation the coder gave (who did it: NSAG, Security
 * Forces or Criminal; what they did: lib/incidentTypes.ts). Everything else in the spreadsheet — casualty
 * breakdowns, kidnapping columns — is left blank for the analyst, not guessed.
 */

export interface StagedRow {
  date: string | null;
  time: string | null;
  country: string | null;
  province: string | null;
  county: string | null;
  district: string | null;
  city: string | null;
  suburb: string | null;
  precise_location: string | null;
  latitude: number | null;
  longitude: number | null;
  sector: string | null;
  actor: string | null;
  operation: string | null;
  tactic: string | null;
  severity: string | null;
  details: string | null;
  target: string | null;
  interest_group: string | null;
  actual_main_victim: string | null;
  intended_primary_target: string | null;
  civilian_death_child: number | null;
  civilian_death_female: number | null;
  civilian_death_male: number | null;
  civilian_death_unknown: number | null;
  civilian_injury_female: number | null;
  civilian_injury_male: number | null;
  civilian_injury_unknown: number | null;
  kidnappings_ngo: number | null;
  /** The fuller columns the daily review's own collector fills (lib/reviewCollector.ts). Absent on rows staged from
   *  the escalation pipeline. They travel to the incident database inside raw_row when a row is pushed. */
  category?: string | null;
  sub_category?: string | null;
  other_categories?: string | null;
  perpetrator_type?: string | null;
  weapon?: string | null;
  civilian_injury_child?: number | null;
  civilian_death_foreign?: number | null;
  civilian_injury_foreign?: number | null;
  foreign_nationality?: string | null;
  total_killed?: number | null;
  total_injured?: number | null;
  security_killed?: number | null;
  security_injured?: number | null;
  armed_group_killed?: number | null;
  armed_group_injured?: number | null;
  combatant_detail?: string | null;
  arrests?: number | null;
  kidnappings_civilian?: number | null;
  kidnappings_official?: number | null;
  kidnappings_security?: number | null;
  kidnappings_political?: number | null;
  kidnap_nationality?: string | null;
  kidnap_status?: string | null;
  kidnap_duration_days?: number | null;
  other_death_diplomatic?: number | null;
  other_death_politician?: number | null;
  other_death_un?: number | null;
  displaced?: number | null;
  infrastructure_affected?: string | null;
  infrastructure_detail?: string | null;
  aid_workers_killed?: number | null;
  aid_workers_injured?: number | null;
  aid_workers_detained?: number | null;
  aid_organisations?: string | null;
  aid_staff_type?: string | null;
  access_constraints?: string | null;
  humanitarian_impact?: string | null;
  source_claims?: string | null;
  reliability?: string | null;
  reliability_code?: string | null;
  source_type?: string | null;
  source_count?: number | null;
  corroborating_sources?: string | null;
}

let ready = new WeakSet<object>();
/** For tests: forget which databases have the table. */
export function resetStagingTableCheck(): void {
  ready = new WeakSet();
}
export async function ensureStagingTable(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS incident_staging (
      id TEXT PRIMARY KEY,
      batch_date TEXT NOT NULL,
      dedupe_key TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending',
      row_json TEXT NOT NULL,
      source_url TEXT,
      source_title TEXT,
      source_domain TEXT,
      confidence TEXT,
      geo_precision TEXT,
      quote TEXT,
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      reviewed_by TEXT,
      pushed_at TEXT
    )`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_incident_staging_batch ON incident_staging (batch_date, status)`),
  ]);
  ready.add(env.DB);
}

interface ReportRow {
  id: string;
  article_id: string;
  country_name: string;
  place: string | null;
  admin1: string | null;
  lat: number;
  lon: number;
  geo_precision: string;
  event_date: string;
  actors: string;
  indicators: string;
  fatalities: number | null;
  what_happened: string;
  confidence: string;
  excerpt: string | null;
  created_at: string;
  url: string | null;
  title: string | null;
  domain: string | null;
}

function parseJson<T>(s: string | null | undefined, fallback: T): T {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function reportToStagedRow(r: ReportRow): StagedRow {
  const actors = parseJson<string[]>(r.actors, []).filter(Boolean);
  const indicators = parseJson<{ label?: string }[]>(r.indicators, []);
  const tactic = Array.from(new Set(indicators.map((i) => i.label).filter(Boolean) as string[])).join("; ") || null;
  const details = [r.what_happened.trim(), r.fatalities != null ? `Reported fatalities: ${r.fatalities}.` : ""].filter(Boolean).join(" ");
  return {
    date: r.event_date || null,
    time: null,
    country: r.country_name || null,
    province: r.admin1,
    county: null,
    district: null,
    city: r.place,
    suburb: null,
    precise_location: r.geo_precision === "place" || r.geo_precision === "approximate" ? r.place : null,
    latitude: Number.isFinite(r.lat) ? Math.round(r.lat * 1e5) / 1e5 : null,
    longitude: Number.isFinite(r.lon) ? Math.round(r.lon * 1e5) / 1e5 : null,
    sector: null,
    actor: actors.join("; ") || null,
    operation: null,
    tactic,
    severity: null,
    details,
    target: null,
    interest_group: null,
    actual_main_victim: null,
    intended_primary_target: null,
    civilian_death_child: null,
    civilian_death_female: null,
    civilian_death_male: null,
    civilian_death_unknown: null,
    civilian_injury_female: null,
    civilian_injury_male: null,
    civilian_injury_unknown: null,
    kidnappings_ngo: null,
  };
}

/** Stages every located, coded report created in [sinceIso, now) that is not staged yet.
 *  `batchDate` (the collection day, 16:00 to 16:00 Nairobi) is the label the review queue and the daily Excel file group by. */
export async function stageIncidents(env: Env, opts: { sinceIso?: string; batchDate?: string } = {}): Promise<{ staged: number; batchDate: string }> {
  await ensureStagingTable(env);
  const batchDate = opts.batchDate ?? collectionDay();
  const since = opts.sinceIso ?? new Date(Date.now() - 24 * 3600_000).toISOString();
  let reports: ReportRow[] = [];
  try {
    reports = await all<ReportRow>(
      env.DB,
      `SELECT r.id, r.article_id, r.country_name, r.place, r.admin1, r.lat, r.lon, r.geo_precision, r.event_date, r.actors, r.indicators,
              r.fatalities, r.what_happened, r.confidence, r.excerpt, r.created_at, a.url, a.title, a.domain
         FROM escalation_reports r LEFT JOIN escalation_articles a ON a.id = r.article_id
        WHERE r.created_at >= ? ORDER BY r.created_at`,
      [since]
    );
  } catch {
    return { staged: 0, batchDate }; // the escalation tables do not exist yet
  }
  let staged = 0;
  const now = nowIso();
  for (const r of reports) {
    const key = `${r.article_id}|${(r.place ?? "").toLowerCase()}|${r.event_date}`;
    const exists = await first(env.DB, `SELECT 1 AS x FROM incident_staging WHERE dedupe_key = ?`, [key]);
    if (exists) continue;
    const row = reportToStagedRow(r);
    await run(
      env.DB,
      `INSERT OR IGNORE INTO incident_staging (id, batch_date, dedupe_key, status, row_json, source_url, source_title, source_domain, confidence, geo_precision, quote, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [newId(), batchDate, key, "pending", JSON.stringify(row), r.url, r.title, r.domain, r.confidence, r.geo_precision, r.excerpt, now]
    );
    staged++;
  }
  return { staged, batchDate };
}

type AnyRow = StagedRow & { _sources?: { url: string; domain: string; title: string | null; kind: string; name: string; grade: string; via: string; published: string | null }[] } & Record<string, unknown>;
export function safeRow(json: string): AnyRow {
  try {
    return JSON.parse(json) as AnyRow;
  } catch {
    return {} as AnyRow;
  }
}
const placeWord = (x: unknown) =>
  String(x ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\b(town|city|village|camp|district|county|locality|state|region|province|area)\b/g, "")
    .replace(/[^a-z\u0600-\u06ff]/g, "");

/**
 * Two review rows are the same incident when they are in the same country, a day apart at most, at the same named
 * place (or, when neither names one, within 2 km), and not of plainly different kinds. Never across places.
 */
export function sameIncidentRow(a: Partial<AnyRow>, b: Partial<AnyRow>): boolean {
  if (!a.country || a.country !== b.country || !a.date || !b.date) return false;
  if (Math.abs(Date.parse(String(a.date)) - Date.parse(String(b.date))) > 86_400_000) return false;
  if (a.sector && b.sector && a.sector !== b.sector) return false;
  const pa = [a.precise_location, a.city, a.suburb].map(placeWord).filter(Boolean);
  const pb = [b.precise_location, b.city, b.suburb].map(placeWord).filter(Boolean);
  if (pa.length && pb.length) return pa.some((p) => pb.includes(p));
  if (pa.length || pb.length) return false;
  if (a.latitude == null || a.longitude == null || b.latitude == null || b.longitude == null) return false;
  const dLat = (Number(a.latitude) - Number(b.latitude)) * 110.6;
  const dLon = (Number(a.longitude) - Number(b.longitude)) * 111.3 * Math.cos((Number(a.latitude) * Math.PI) / 180);
  return Math.hypot(dLat, dLon) <= 2;
}

/** A row with its own source in its source list (the list the review shows and grades). */
function addSource(row: Record<string, unknown>, url: string | null, title: string | null, domain: string | null): AnyRow {
  const r = { ...row } as AnyRow;
  const list = Array.isArray(r._sources) ? [...r._sources] : [];
  if (url && !list.some((x) => x.url === url)) list.push({ url, domain: domain ?? "", title, kind: url.includes("t.me/") ? "telegram" : "news", name: domain ?? url, grade: "F", via: "coded", published: null });
  r._sources = list;
  return r;
}

/** Folds a further report into a row: its sources added, the highest figures stated, blanks filled, the fuller account. */
export function mergeIncidentRows(base: AnyRow, add: AnyRow): AnyRow {
  const out = { ...base } as AnyRow;
  const o = out as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(add)) {
    if (k.startsWith("_") || v == null || v === "") continue;
    const cur = o[k];
    if (typeof v === "number" && (typeof cur === "number" || cur == null)) o[k] = Math.max(Number(cur ?? 0), v);
    else if (k === "details") o[k] = String(v).length > String(cur ?? "").length ? v : cur;
    else if (cur == null || cur === "") o[k] = v;
  }
  const seen = new Set((base._sources ?? []).map((x) => x.url));
  out._sources = [...(base._sources ?? []), ...(add._sources ?? []).filter((x) => !seen.has(x.url))];
  return out;
}

/** A subcategory (lib/incidentTypes.ts) → the codebook operation it falls under, where one fits. */
const operationOf = (code: string | null | undefined) => (code && SUBCATEGORY_BY_CODE[code]?.operation) || null;
/** The master category (else the collection group) → the codebook's sector name. */
const sectorOf = (master: string | null | undefined, taxonomy: string | null | undefined, sub: string | null | undefined) => {
  const m = (master && MASTER_BY_CODE[master as keyof typeof MASTER_BY_CODE]?.code) || masterOf(taxonomy, sub);
  return (m && MASTER_BY_CODE[m].sectorName) || (taxonomy && SECTOR_OF_TAXONOMY[taxonomy]) || null;
};

/** The incident taxonomy's category (lib/incidentTaxonomy.ts) → the codebook's sector name. */
const SECTOR_OF_TAXONOMY: Record<string, string> = {
  CON: "Non-State Armed Group (NSAG)", TER: "Non-State Armed Group (NSAG)", SEC: "Security Forces", CRI: "Criminal", KID: "Criminal", COM: "Communal / Tribal",
  PRO: "Political & Civil Unrest", POL: "Political & Civil Unrest", ACC: "Accidents & Man-made Hazards", INF: "Accidents & Man-made Hazards", DIS: "Natural Hazards", HEA: "Health",
};

/**
 * The live collection into the daily review, every five minutes: every report the Lens has read in full and every
 * non-armed incident it recorded (crime, kidnapping, accidents, disasters, outbreaks, unrest…) in the last two days,
 * for every country, lands in the review as a pending row with its source, date and place. A row already in the review
 * for the same country, day and place (from the review's own searches) is not added twice. Nothing reaches the
 * incident database until someone approves it.
 */
export async function stageLiveCollection(env: Env): Promise<number> {
  await ensureStagingTable(env);
  const since = new Date(Date.now() - 48 * 3600_000).toISOString();
  const batchDate = collectionDay(); // 16:00 to 16:00 Nairobi (lib/collectionDay.ts)
  const now = nowIso();
  let staged = 0;
  // What the review already holds, read once. Each new incident is checked against it and against what this run has
  // added: a further report of an incident already there adds its source to that row (deaths and other figures take
  // the highest stated) rather than making a second row. Only the same place, on the same or the next day, counts as
  // the same incident: different places are never folded together.
  const held = (
    await all<{ id: string; dedupe_key: string; status: string; row_json: string; source_url: string | null; source_title: string | null; source_domain: string | null }>(
      env.DB,
      `SELECT id, dedupe_key, status, row_json, source_url, source_title, source_domain FROM incident_staging WHERE created_at >= ? AND status IN ('pending', 'approved')`,
      [new Date(Date.now() - 4 * 86_400_000).toISOString()]
    )
  ).map((h) => ({ ...h, row: safeRow(h.row_json), changed: false, fresh: false }));
  const keys = new Set(held.map((h) => h.dedupe_key));
  type Held = (typeof held)[number];
  const inserts: D1PreparedStatement[] = [];
  const fresh: Held[] = [];
  const insert = (key: string, row: StagedRow, url: string | null, title: string | null, domain: string | null, confidence: string, precision: string, quote: string | null) => {
    keys.add(key);
    const withSource = addSource(row as unknown as Record<string, unknown>, url, title, domain);
    const twin = [...held, ...fresh].find((h) => sameIncidentRow(h.row, withSource));
    if (twin) {
      twin.row = mergeIncidentRows(addSource(twin.row, twin.source_url, twin.source_title, twin.source_domain), withSource);
      if (!twin.fresh) twin.changed = true;
      return;
    }
    fresh.push({ id: newId(), dedupe_key: key, status: "pending", row_json: "", source_url: url, source_title: title, source_domain: domain, row: withSource, changed: false, fresh: true, confidence, precision, quote } as Held & { confidence: string; precision: string; quote: string | null });
    staged++;
  };
  const known = (key: string) => keys.has(key);

  let reports: (ReportRow & { taxonomy: string | null; incident_type?: string | null; master_category?: string | null; text_basis: string | null })[] = [];
  // incident_type and master_category came in on 12 December 2026; a table made before it (or a test's) is read without it.
  const reportSql = (typed: boolean) =>
    `SELECT r.id, r.article_id, r.country_name, r.place, r.admin1, r.lat, r.lon, r.geo_precision, r.event_date, r.actors, r.indicators,
              r.fatalities, r.what_happened, r.confidence, r.excerpt, r.created_at, r.taxonomy${typed ? ", r.incident_type, r.master_category" : ""}, a.url, a.title, a.domain, a.text_basis
         FROM escalation_reports r LEFT JOIN escalation_articles a ON a.id = r.article_id
        WHERE r.created_at >= ? AND COALESCE(a.text_basis, '') != 'headline' ORDER BY r.created_at DESC LIMIT 3000`;
  for (const typed of [true, false]) {
    try {
      reports = await all(env.DB, reportSql(typed), [since]);
      break;
    } catch {
      reports = [];
    }
  }
  for (const r of reports) {
    const key = `${r.article_id}|${(r.place ?? "").toLowerCase()}|${r.event_date}`;
    if (known(key)) continue;
    insert(key, { ...reportToStagedRow(r), sector: sectorOf(r.master_category, r.taxonomy, r.incident_type), operation: operationOf(r.incident_type) }, r.url, r.title, r.domain, r.confidence, r.geo_precision, r.excerpt);
  }

  let events: { id: string; url: string; domain: string; title: string; type: string; taxonomy: string | null; incident_type?: string | null; master_category?: string | null; country_name: string; place: string | null; lat: number; lon: number; precision: string; event_date: string; deaths: number | null; summary: string; quote: string; confidence: string }[] = [];
  try {
    events = await all(
      env.DB,
      `SELECT *, id, url, domain, title, type, taxonomy, country_name, place, lat, lon, precision, event_date, deaths, summary, quote, confidence FROM situation_events
        WHERE created_at >= ? AND type NOT IN ('election', 'government_change', 'diplomatic_rupture', 'peace_process') ORDER BY created_at DESC LIMIT 3000`,
      [since]
    );
  } catch {
    events = [];
  }
  for (const e of events) {
    const key = `sit|${e.id}`;
    if (known(key)) continue;
    const located = e.precision === "place" || e.precision === "approximate";
    const row: StagedRow = {
      date: e.event_date, time: null, country: e.country_name, province: null, county: null, district: null, city: e.place, suburb: null,
      precise_location: located ? e.place : null, latitude: Math.round(e.lat * 1e5) / 1e5, longitude: Math.round(e.lon * 1e5) / 1e5,
      sector: sectorOf(e.master_category, e.taxonomy, e.incident_type), actor: null, operation: operationOf(e.incident_type), tactic: subcategoryLabel(e.incident_type) || e.type.replace(/_/g, " "), severity: null,
      details: [e.summary, e.deaths ? `Reported deaths: ${e.deaths}.` : ""].filter(Boolean).join(" "), target: null, interest_group: null, actual_main_victim: null,
      intended_primary_target: null, civilian_death_child: null, civilian_death_female: null, civilian_death_male: null, civilian_death_unknown: e.deaths ?? null,
      civilian_injury_female: null, civilian_injury_male: null, civilian_injury_unknown: null, kidnappings_ngo: null,
    };
    insert(key, row, e.url, e.title, e.domain, e.confidence, e.precision, e.quote);
  }
  for (const f of fresh as (Held & { confidence: string; precision: string; quote: string | null })[]) {
    inserts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO incident_staging (id, batch_date, dedupe_key, status, row_json, source_url, source_title, source_domain, confidence, geo_precision, quote, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(f.id, batchDate, f.dedupe_key, "pending", JSON.stringify(f.row), f.source_url, f.source_title, f.source_domain, f.confidence, f.precision, f.quote, now)
    );
  }
  // Duplicates already in the review (from before, or one from the live feed and one from the review's own search):
  // the later is folded into the earlier and removed, as long as it is still pending.
  const gone = new Set<string>();
  const byDay = new Map<string, Held[]>();
  for (const h of held) {
    const k = `${h.row.country ?? ""}`;
    (byDay.get(k) ?? byDay.set(k, []).get(k)!).push(h);
  }
  for (const list of byDay.values()) {
    for (let a = 0; a < list.length; a++) {
      if (gone.has(list[a].id)) continue;
      for (let b = a + 1; b < list.length; b++) {
        const [keep, drop] = list[b].status === "approved" && list[a].status !== "approved" ? [list[b], list[a]] : [list[a], list[b]];
        if (gone.has(drop.id) || gone.has(keep.id) || drop.status !== "pending" || !sameIncidentRow(keep.row, drop.row)) continue;
        keep.row = mergeIncidentRows(addSource(keep.row, keep.source_url, keep.source_title, keep.source_domain), addSource(drop.row as Record<string, unknown>, drop.source_url, drop.source_title, drop.source_domain));
        keep.changed = true;
        gone.add(drop.id);
        if (keep === list[b]) break;
      }
    }
  }
  for (const h of held) if (h.changed && !gone.has(h.id)) inserts.push(env.DB.prepare(`UPDATE incident_staging SET row_json = ? WHERE id = ?`).bind(JSON.stringify(h.row), h.id));
  for (const id of gone) inserts.push(env.DB.prepare(`DELETE FROM incident_staging WHERE id = ? AND status = 'pending'`).bind(id));
  for (let i = 0; i < inserts.length; i += 50) await env.DB.batch(inserts.slice(i, i + 50));
  if (gone.size) console.log(`[review] ${gone.size} duplicate row(s) folded into the incident they repeat`);
  return staged;
}

/** Once per UTC day (the first cron tick after 03:00), collects the previous 24 hours into that day's batch. */
export async function stageDailyIfDue(env: Env, scheduledTime: number): Promise<void> {
  const d = new Date(scheduledTime);
  if (d.getUTCHours() !== 3 || d.getUTCMinutes() >= 5) return;
  await stageIncidents(env, { batchDate: collectionDay(scheduledTime) });
}
