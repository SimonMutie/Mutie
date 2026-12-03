import { codeIncidentRow, CODE_COLUMNS, CODE_FILTER_FIELDS, codeEditSets, touchesCodedFields } from "../lib/incidentCodebook";
import { recodeIncidentIds } from "../lib/incidentRecoder";
import { checkStock } from "../lib/quota";
import { Hono, type Context } from "hono";
import { backfillOccurredAt, INCIDENT_DAY_SQL } from "../lib/incidentDaySql";
import { incidentDay } from "../lib/incidentDate";
import { z } from "zod";
import { all, first, batchRun, nowIso } from "../db";
import { newId } from "../ids";
import { requireAuth, type AuthedVariables } from "../middleware";
import { incidentReadCache } from "../lib/incidentCache";
import { incidentTable } from "../lib/incidentFacts";
import type { Env } from "../bindings";

export const incidentsRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();

incidentsRouter.use("*", requireAuth);
// Dashboard answers are remembered until the incident data changes (lib/incidentCache.ts).
for (const path of ["/stats", "/breakdown", "/crosstab", "/filters", "/monthly-groups", "/victim-groups", "/grid"]) incidentsRouter.use(path, incidentReadCache);

// Loose on purpose: real-world spreadsheet exports are messy (blank cells, stray
// whitespace, numbers-as-strings). Everything is optional except that a row with
// truly nothing in it is rejected client-side before it ever gets here.
const incidentRowSchema = z.object({
  date: z.string().nullish(),
  time: z.string().nullish(),
  country: z.string().nullish(),
  province: z.string().nullish(),
  county: z.string().nullish(),
  district: z.string().nullish(),
  city: z.string().nullish(),
  suburb: z.string().nullish(),
  precise_location: z.string().nullish(),
  latitude: z.number().nullish(),
  longitude: z.number().nullish(),
  sector: z.string().nullish(),
  actor: z.string().nullish(),
  operation: z.string().nullish(),
  tactic: z.string().nullish(),
  severity: z.string().nullish(),
  details: z.string().nullish(),
  target: z.string().nullish(),
  interest_group: z.string().nullish(),
  actual_main_victim: z.string().nullish(),
  intended_primary_target: z.string().nullish(),
  civilian_death_child: z.number().nullish(),
  civilian_death_female: z.number().nullish(),
  civilian_death_male: z.number().nullish(),
  civilian_death_unknown: z.number().nullish(),
  civilian_injury_female: z.number().nullish(),
  civilian_injury_male: z.number().nullish(),
  civilian_injury_unknown: z.number().nullish(),
  kidnappings_ngo: z.number().nullish(),
  // Codebook codes chosen upstream (the AI review coder); validated on insert, worked out from the text when absent.
  sector_code: z.string().nullish(),
  operation_code: z.string().nullish(),
  tactic_code: z.string().nullish(),
  actor_code: z.string().nullish(),
  actor_size: z.string().nullish(),
  attribution_confidence: z.string().nullish(),
  territorial_change_direction: z.string().nullish(),
  raw: z.record(z.unknown()).default({}),
});

const bulkUploadSchema = z.object({
  rows: z.array(incidentRowSchema).min(1).max(2000),
  batch_label: z.string().optional(),
  // Client-supplied and reused across every chunk of one upload, so a >500-row
  // file (sent as several bulk-insert calls) still shares one identity end to
  // end — without this, each chunk would get its own random batch, and a
  // large file could never be deleted as a single unit.
  batch_id: z.string().optional(),
});

/** Best-effort combine of the spreadsheet's separate Date/Time text into one ISO
 *  timestamp for sorting/charting. Tries a handful of common export formats and
 *  gives up cleanly (returns null) rather than guessing wrong — a null just means
 *  the row won't count towards the time-series chart, it's still stored and
 *  shown on the map/table either way. */
function combineDateTime(date: string | null | undefined, time: string | null | undefined): string | null {
  if (!date) return null;
  // The day read as the region writes it (30/11/2026 is 30 November), not as a US browser would.
  const datePart = incidentDay(null, date) ?? date.trim();
  const timePart = (time ?? "").trim();
  const candidates = [`${datePart}T${timePart || "00:00:00"}`, `${datePart} ${timePart}`.trim(), datePart];
  for (const candidate of candidates) {
    const parsed = new Date(candidate);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return null;
}

export type IncidentRowInput = z.infer<typeof incidentRowSchema>;

/** The INSERT for one incident row — shared by the bulk upload and by the daily-review queue's push. */
export function incidentInsertStatement(row: IncidentRowInput, ownerId: string, batchId: string, now: string): { sql: string; params: unknown[] } {
  const occurredAt = combineDateTime(row.date, row.time);
  // Every incident is coded in the Afrilens codebook as it goes in (rule-based, no AI cost): lib/incidentCodebook.ts.
  const codes = codeIncidentRow(row);
  return {
    sql: `INSERT INTO incidents (
      id, owner_id, occurred_date, occurred_time, occurred_at,
      country, province, county, district, city, suburb, precise_location, latitude, longitude,
      sector, actor, operation, tactic, severity, details, target, interest_group,
      actual_main_victim, intended_primary_target,
      civilian_death_child, civilian_death_female, civilian_death_male, civilian_death_unknown,
      civilian_injury_female, civilian_injury_male, civilian_injury_unknown, kidnappings_ngo,
      raw_row, upload_batch_id, created_at,
      ${CODE_COLUMNS.join(", ")}
    ) VALUES (?,?,?,?,?, ?,?,?,?,?,?,?,?,?, ?,?,?,?,?,?,?,?, ?,?, ?,?,?,?, ?,?,?,?, ?,?,?, ${CODE_COLUMNS.map(() => "?").join(",")})`,
    params: [
      newId(),
      ownerId,
      row.date ?? null,
      row.time ?? null,
      occurredAt,
      row.country ?? null,
      row.province ?? null,
      row.county ?? null,
      row.district ?? null,
      row.city ?? null,
      row.suburb ?? null,
      row.precise_location ?? null,
      row.latitude ?? null,
      row.longitude ?? null,
      row.sector ?? null,
      row.actor ?? null,
      row.operation ?? null,
      row.tactic ?? null,
      row.severity ?? null,
      row.details ?? null,
      row.target ?? null,
      row.interest_group ?? null,
      row.actual_main_victim ?? null,
      row.intended_primary_target ?? null,
      row.civilian_death_child ?? null,
      row.civilian_death_female ?? null,
      row.civilian_death_male ?? null,
      row.civilian_death_unknown ?? null,
      row.civilian_injury_female ?? null,
      row.civilian_injury_male ?? null,
      row.civilian_injury_unknown ?? null,
      row.kidnappings_ngo ?? null,
      JSON.stringify(row.raw ?? {}),
      batchId,
      now,
      ...CODE_COLUMNS.map((k) => codes[k]),
    ],
  };
}

incidentsRouter.post("/bulk", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = bulkUploadSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.flatten() }, 400);
  }

  const ownerId = c.get("userId");

  if (c.get("role") !== "admin") {
    const held = await first<{ n: number }>(c.env.DB, `SELECT COUNT(*) AS n FROM incidents WHERE owner_id IN (SELECT id FROM users WHERE client_id = (SELECT client_id FROM users WHERE id = ?) OR id = ?)`, [ownerId, ownerId]);
    const over = await checkStock(c, "incidents", held?.n ?? 0, parsed.data.rows.length);
    if (over) return over;
  }

  // A country-restricted client (see effectiveCountryScope) can only ever
  // upload incidents for countries they're actually allowed — checked
  // against every row before inserting any of them, so a batch either goes
  // in entirely or is rejected with a clear reason, never partially
  // inserted with some rows silently dropped. A missing country on a
  // restricted client's row is rejected too — an incident with no country
  // at all can't be verified as compliant, and letting it through would
  // undermine the whole point of the restriction.
  const allowedCountries = await effectiveCountryScope(c.env.DB, c.get("role"), ownerId);
  if (allowedCountries) {
    const allowedLower = new Set(allowedCountries.map((s) => s.toLowerCase()));
    const disallowed = new Set<string>();
    for (const row of parsed.data.rows) {
      const country = row.country?.trim();
      if (!country || !allowedLower.has(country.toLowerCase())) disallowed.add(country || "(no country specified)");
    }
    if (disallowed.size > 0) {
      return c.json(
        {
          error: `Your account is restricted to: ${allowedCountries.join(", ")}. This upload includes rows outside that: ${Array.from(disallowed).join(", ")}. Remove those rows, or fix their country field, and try again.`,
        },
        403
      );
    }
  }

  const batchId = parsed.data.batch_id ?? newId();
  const now = nowIso();

  const statements = parsed.data.rows.map((row) => incidentInsertStatement(row, ownerId, batchId, now));

  // A single D1 batch() call is atomic (all statements succeed or none do);
  // *separate* batch() calls are not atomic with each other — if this were
  // split into several batch() calls and a later one failed, the earlier
  // ones' rows would already be committed. Sending the whole request as one
  // batch means a failed request is guaranteed to have inserted nothing,
  // which is what makes the frontend's retry-the-same-chunk-on-failure logic
  // safe from creating duplicates. D1 comfortably supports batches well
  // above the 500-statement chunks the frontend sends.
  await batchRun(c.env.DB, statements);

  // Track this as an "upload" the user can later see and delete as one unit —
  // except single-row manual entries, which would otherwise clutter that list
  // with one entry per incident someone typed in by hand. Upsert so repeated
  // chunk calls sharing the same batch_id accumulate row_count on one row
  // instead of creating duplicates (created_at/label stay from the first chunk).
  if (parsed.data.batch_label !== "Manual entry") {
    await c.env.DB.prepare(
      `INSERT INTO incident_uploads (id, owner_id, label, row_count, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET row_count = row_count + excluded.row_count`
    )
      .bind(batchId, ownerId, parsed.data.batch_label ?? "Untitled upload", statements.length, now)
      .run();
  }

  return c.json({ inserted: statements.length, batch_id: batchId, batch_label: parsed.data.batch_label ?? null });
});

const MAX_LIST_LIMIT = 250000; // effectively uncapped for any realistic dataset size here — was 5000, which silently truncated real exports

/**
 * The WHERE of the incident list from its query: the caller's scope, the location and category filters (case and
 * spaces ignored, so "Kenya" finds "KENYA " too), the codebook, the dates (read however they were written) and a map
 * box. Without dates for the check of why a search found nothing.
 */
async function listWhere(c: Context<{ Bindings: Env; Variables: AuthedVariables }>, withDates = true): Promise<{ whereSql: string; params: unknown[] }> {
  const { ownerIds: scopeOwnerId, countries: scopeCountries } = await effectiveScope(c.env.DB, c.get("role"), c.get("userId"));
  const from = c.req.query("from");
  const to = c.req.query("to");
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (scopeOwnerId && scopeOwnerId.length > 0) {
    conditions.push(`owner_id IN (${scopeOwnerId.map(() => "?").join(",")})`);
    params.push(...scopeOwnerId);
  }
  // A country-restricted client's own chosen ?country= filter (if any) is
  // ANDed with their allowed-countries restriction below, not replaced by
  // it — asking for a country outside their access just correctly returns
  // nothing, rather than either silently ignoring their restriction or
  // ignoring their filter.
  if (scopeCountries && scopeCountries.length > 0) {
    conditions.push(`LOWER(country) IN (${scopeCountries.map(() => "LOWER(?)").join(",")})`);
    params.push(...scopeCountries);
  }
  // All 15 categorical fields, not a hand-picked subset — same allowlist
  // (PIVOTABLE_FIELDS) already relied on elsewhere in this file to keep
  // column-name interpolation safe from injection, since these field names
  // end up directly in the SQL text rather than as bound parameters.
  for (const field of PIVOTABLE_FIELDS) {
    const value = c.req.query(field);
    if (value) {
      conditions.push(`LOWER(TRIM(${field})) = LOWER(TRIM(?))`);
      params.push(value);
    }
  }
  // Codebook filters (allowlisted column names, bound values).
  for (const field of CODE_FILTER_FIELDS) {
    const value = c.req.query(field);
    if (value) {
      conditions.push(`${field} = ?`);
      params.push(value);
    }
  }
  if (from && withDates) {
    // Day-level comparison, so an end date includes that whole day.
    conditions.push(`${INCIDENT_DAY_SQL} >= ?`);
    params.push(from.slice(0, 10));
  }
  if (to && withDates) {
    conditions.push(`${INCIDENT_DAY_SQL} <= ?`);
    params.push(to.slice(0, 10));
  }
  // A box on the map (for searches along a route or round a place): only incidents placed inside it.
  const box = ["min_lat", "max_lat", "min_lng", "max_lng"].map((k) => c.req.query(k));
  if (box.every((v) => v != null && v !== "" && Number.isFinite(Number(v)))) {
    const [minLat, maxLat, minLng, maxLng] = box.map(Number);
    conditions.push("latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?");
    params.push(minLat, maxLat, minLng, maxLng);
  }

  return { whereSql: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "", params };
}

incidentsRouter.get("/", async (c) => {
  const limit = Math.min(Number(c.req.query("limit") ?? 2000) || 2000, MAX_LIST_LIMIT);
  // ?offset= pages through a large result (the Live map asks for a few thousand at a time), in a fixed order.
  const offset = Math.max(0, Math.floor(Number(c.req.query("offset") ?? 0)) || 0);
  // A date search also moves the repair of old, unread dates along (the schedule does the rest).
  if ((c.req.query("from") || c.req.query("to")) && offset === 0) {
    try {
      c.executionCtx.waitUntil(backfillOccurredAt(c.env).catch(() => undefined));
    } catch {
      /* no execution context (tests) */
    }
  }
  const { whereSql, params } = await listWhere(c);
  params.push(limit, offset);

  const rows = await all(
    c.env.DB,
    `SELECT * FROM incidents ${whereSql} ORDER BY occurred_at DESC NULLS LAST, id LIMIT ? OFFSET ?`,
    params
  );
  // ?lean=1 (the map): the original upload is cut to its death and injury figures, the only part the map uses (the
  // heatmap's fallback), which can make the answer several times smaller.
  const lean = c.req.query("lean") === "1";
  const keep = /fatalit|death|killed|injur|wounded/i;
  return c.json(
    rows.map((row) => {
      let raw: Record<string, unknown> = {};
      try {
        raw = JSON.parse(String(row.raw_row ?? "{}")) as Record<string, unknown>;
      } catch {
        raw = {};
      }
      return { ...row, raw_row: lean ? Object.fromEntries(Object.entries(raw).filter(([k]) => keep.test(k))) : raw };
    })
  );
});

/**
 * Why a search found what it found: with every filter but the dates, how many incidents match, how many have a date
 * that can be read, the earliest and latest of those days, and, within the dates, how many there are and how many
 * have a position on the map. The map's search shows it when a search comes back empty.
 */
incidentsRouter.get("/match-check", async (c) => {
  const all_ = await listWhere(c, false);
  const dated = await listWhere(c, true);
  const and = (w: string, extra: string) => (w ? `${w} AND ${extra}` : `WHERE ${extra}`);
  const [r1, r2] = await Promise.all([
    first<{ n: number; readable: number; first_day: string | null; last_day: string | null; uploaded_last: string | null }>(
      c.env.DB,
      `SELECT COUNT(*) AS n, COUNT(${INCIDENT_DAY_SQL}) AS readable, MIN(${INCIDENT_DAY_SQL}) AS first_day, MAX(${INCIDENT_DAY_SQL}) AS last_day, MAX(created_at) AS uploaded_last FROM incidents ${all_.whereSql}`,
      all_.params
    ),
    first<{ n: number; mapped: number }>(
      c.env.DB,
      `SELECT COUNT(*) AS n, COUNT(CASE WHEN latitude IS NOT NULL AND longitude IS NOT NULL THEN 1 END) AS mapped FROM incidents ${dated.whereSql}`,
      dated.params
    ),
  ]);
  // Dates that could not be read, as written, so the analyst sees what went wrong.
  const unreadable = await all<{ occurred_date: string | null }>(
    c.env.DB,
    `SELECT DISTINCT occurred_date FROM incidents ${and(all_.whereSql, `${INCIDENT_DAY_SQL} IS NULL`)} LIMIT 5`,
    all_.params
  );
  return c.json({
    matchingWithoutDates: r1?.n ?? 0,
    withReadableDate: r1?.readable ?? 0,
    firstDay: r1?.first_day ?? null,
    lastDay: r1?.last_day ?? null,
    lastUploaded: r1?.uploaded_last ?? null,
    inDates: r2?.n ?? 0,
    inDatesOnMap: r2?.mapped ?? 0,
    unreadableExamples: unreadable.map((u) => u.occurred_date ?? "(no date)"),
  });
});

/** The columns the spreadsheet grid shows. No raw_row (the bulky original upload) and no sorting: the grid reads the
 *  whole table quickly, page by page, and does its own sorting and filtering. */
const GRID_COLUMNS = [
  "occurred_date", "occurred_time", "country", "province", "county", "district", "city", "suburb", "precise_location", "latitude", "longitude",
  "sector", "actor", "operation", "tactic", "severity", "target", "interest_group", "actual_main_victim", "intended_primary_target",
  "civilian_death_male", "civilian_death_female", "civilian_death_child", "civilian_death_unknown",
  "civilian_injury_male", "civilian_injury_female", "civilian_injury_unknown", "kidnappings_ngo", "details",
] as const;

/** GET /grid?after=<rowid>&limit=<n> — the next page of incidents as compact arrays (columns once, then one array per
 *  row), in table order. The first page also says how many there are in all. */
incidentsRouter.get("/grid", async (c) => {
  const { ownerIds, countries } = await effectiveScope(c.env.DB, c.get("role"), c.get("userId"));
  const after = Number(c.req.query("after") ?? 0) || 0;
  const limit = Math.min(Math.max(Number(c.req.query("limit")) || 5000, 1), 20000);
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (ownerIds && ownerIds.length > 0) {
    conditions.push(`owner_id IN (${ownerIds.map(() => "?").join(",")})`);
    params.push(...ownerIds);
  }
  if (countries && countries.length > 0) {
    conditions.push(`LOWER(country) IN (${countries.map(() => "LOWER(?)").join(",")})`);
    params.push(...countries);
  }
  // Optional narrowing, so one country's rows can be read without the rest of the table.
  const country = c.req.query("country");
  if (country) {
    conditions.push("LOWER(country) = LOWER(?)");
    params.push(country);
  }
  const from = c.req.query("from");
  const to = c.req.query("to");
  if (from) {
    conditions.push(`${INCIDENT_DAY_SQL} >= ?`);
    params.push(from.slice(0, 10));
  }
  if (to) {
    conditions.push(`${INCIDENT_DAY_SQL} <= ?`);
    params.push(to.slice(0, 10));
  }
  // The dashboard's category filters (actor = …, sector = …) and "only rows that can be put on a map".
  for (const [field, value] of Object.entries(parsePivotableFilters(c))) {
    if (value && field !== "country") {
      conditions.push(`${field} = ?`);
      params.push(value);
    }
  }
  if (c.req.query("located")) conditions.push("latitude IS NOT NULL AND longitude IS NOT NULL");
  const scope = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const pageWhere = `WHERE ${[...conditions, "rowid > ?"].join(" AND ")}`;
  const [rows, total] = await Promise.all([
    all<Record<string, unknown>>(c.env.DB, `SELECT rowid AS _r, id, ${GRID_COLUMNS.join(", ")} FROM incidents ${pageWhere} ORDER BY rowid LIMIT ?`, [...params, after, limit]),
    after === 0 ? first<{ n: number }>(c.env.DB, `SELECT COUNT(*) AS n FROM incidents ${scope}`, params) : Promise.resolve(null),
  ]);
  const columns = ["id", ...GRID_COLUMNS];
  return c.json({
    columns,
    rows: rows.map((r) => columns.map((k) => r[k] ?? null)),
    next: rows.length === limit ? Number(rows[rows.length - 1]._r) : null,
    total: total?.n ?? null,
  });
});

/** One incident with everything stored, for the full edit form. */
incidentsRouter.get("/one/:id", async (c) => {
  const { ownerIds, countries } = await effectiveScope(c.env.DB, c.get("role"), c.get("userId"));
  const row = await first<Record<string, unknown>>(c.env.DB, `SELECT * FROM incidents WHERE id = ?`, [c.req.param("id")]);
  if (!row) return c.json({ error: "Not found" }, 404);
  if (ownerIds && ownerIds.length > 0 && !ownerIds.includes(String(row.owner_id))) return c.json({ error: "Not found" }, 404);
  if (countries && countries.length > 0 && !countries.some((x) => x.toLowerCase() === String(row.country ?? "").toLowerCase())) return c.json({ error: "Not found" }, 404);
  return c.json({ ...row, raw_row: JSON.parse(String(row.raw_row ?? "{}")) });
});

/** Distinct values for each filterable field, so the frontend can populate filter
 *  dropdowns from real data rather than a hardcoded guess at what values exist. */
incidentsRouter.get("/filters", async (c) => {
  const T = await incidentTable(c.env.DB);
  const { ownerIds: scopeOwnerId, countries: scopeCountries } = await effectiveScope(c.env.DB, c.get("role"), c.get("userId"));
  const { whereClause, andClause, params: scopeParams } = buildScopeClause(scopeOwnerId, undefined, undefined, scopeCountries);

  // The full set of categorical fields, not just a hand-picked subset — this
  // used to be a hardcoded 6-field list that quietly fell out of sync with
  // PIVOTABLE_FIELDS below (which already covers 15). Referencing that
  // constant here is safe even though it's declared later in this file:
  // this handler doesn't run until an actual request comes in, well after
  // the whole module has finished loading top to bottom.
  const fields = PIVOTABLE_FIELDS;
  // All fifteen lists in one round trip to the database, not fifteen in turn.
  const answers = await c.env.DB.batch(
    fields.map((field) =>
      c.env.DB.prepare(`SELECT DISTINCT ${field} AS value FROM ${T} ${whereClause} ${whereClause ? "AND" : "WHERE"} ${field} IS NOT NULL AND ${field} != '' ORDER BY ${field}`).bind(...scopeParams)
    )
  );
  const results: Record<string, string[]> = {};
  fields.forEach((field, i) => {
    results[field] = ((answers[i]?.results ?? []) as { value: string }[]).map((r) => r.value);
  });
  return c.json(results);
});

// Only ever interpolated into SQL after being checked against this allowlist
// — column names can't be bound parameters, so a strict allowlist (not just
// "looks like an identifier") is what keeps this safe from injection.
// Deliberately excludes `details` (long free-text description) — grouping by
// it would produce near-100%-unique buckets, not a usable category breakdown.
export const PIVOTABLE_FIELDS = [
  "sector",
  "actor",
  "tactic",
  "province",
  "country",
  "severity",
  "county",
  "district",
  "city",
  "suburb",
  "operation",
  "target",
  "interest_group",
  "actual_main_victim",
  "intended_primary_target",
] as const;
export type PivotableField = (typeof PIVOTABLE_FIELDS)[number];
/** Builds consistent owner + date-range conditions once, for every incidents
 *  query that needs them — a dashboard-wide date filter touches roughly a
 *  dozen separate queries across /stats, /breakdown, and /crosstab (plus
 *  their public-route equivalents in customDashboards.ts), and building this
 *  by hand in each one is exactly how they'd quietly drift apart over time.
 *  `andClause` is for queries that already have their own WHERE (e.g.
 *  `sector IS NOT NULL`); `whereClause` is for ones that don't. */
/** Every owner_id whose data the caller should see as "their own" — their
 *  own login, plus any teammates sharing the same client organization. A
 *  client with 3 logins is meant to work as one shared team, not 3 people
 *  silently siloed from each other's uploads; without this, "each client
 *  sees the data they've uploaded" would only be true for a client with
 *  exactly one login. Standalone accounts (no client_id) just get their
 *  own single id back, unchanged from the original single-owner behavior. */
export async function teamOwnerIds(db: D1Database, userId: string): Promise<string[]> {
  const caller = await first<{ client_id: string | null }>(db, `SELECT client_id FROM users WHERE id = ?`, [userId]);
  if (!caller?.client_id) return [userId];
  const teammates = await all<{ id: string }>(db, `SELECT id FROM users WHERE client_id = ?`, [caller.client_id]);
  return teammates.map((t) => t.id);
}

/** The owner_ids to scope a READ query by — null means "see everything",
 *  same convention as the existing isAdmin checks throughout this file; an
 *  array means "any of these" (see teamOwnerIds above). Used ONLY by this
 *  file's GET endpoints (list, stats, breakdown, crosstab, uploads) — never
 *  by anything that writes or deletes. A client granted visibility into the
 *  shared incidents pool, or into their own teammates' uploads, must still
 *  only be able to edit or delete their *own* individual incidents;
 *  conflating "can view" with "can modify" here would be a genuine
 *  access-control bug, not just a UX inconsistency, so this is deliberately
 *  not a drop-in replacement for every isAdmin/ownerId check in this file —
 *  only the read ones. */
export async function effectiveReadScope(db: D1Database, role: string, userId: string): Promise<string[] | null> {
  if (role === "admin") return null;
  const row = await first<{ client_id: string | null; can_view_all_incidents: number | null }>(
    db,
    `SELECT u.client_id AS client_id, c.can_view_all_incidents AS can_view_all_incidents
     FROM users u LEFT JOIN clients c ON u.client_id = c.id
     WHERE u.id = ?`,
    [userId]
  );
  if (row?.client_id && row.can_view_all_incidents) return null;
  return teamOwnerIds(db, userId);
}

/** The countries a client-scoped caller is restricted to, for BOTH reading
 *  and writing incidents — null means unrestricted (admin, a standalone
 *  account with no client, or a client the platform admin hasn't opted
 *  into this at all). A client with zero configured countries is
 *  deliberately unrestricted rather than locked out of everything, so
 *  turning this on is opt-in per client — existing clients keep working
 *  exactly as before until the admin explicitly adds countries for them.
 *  Matched case-insensitively (see buildScopeClause and the upload
 *  validation below) since incident data is free-text, uploaded from
 *  spreadsheets with no fixed casing convention. */
export async function effectiveCountryScope(db: D1Database, role: string, userId: string): Promise<string[] | null> {
  if (role === "admin") return null;
  const caller = await first<{ client_id: string | null }>(db, `SELECT client_id FROM users WHERE id = ?`, [userId]);
  if (!caller?.client_id) return null;
  const rows = await all<{ country: string }>(db, `SELECT country FROM client_country_access WHERE client_id = ?`, [caller.client_id]);
  if (rows.length === 0) return null;
  return rows.map((r) => r.country);
}

/** Fetches both scoping dimensions together — one extra query beyond just
 *  calling effectiveReadScope alone, but every endpoint that needs one of
 *  these needs the other too, so bundling them avoids repeating the same
 *  two-call pattern at every call site. */
export async function effectiveScope(db: D1Database, role: string, userId: string): Promise<{ ownerIds: string[] | null; countries: string[] | null }> {
  const [ownerIds, countries] = await Promise.all([effectiveReadScope(db, role, userId), effectiveCountryScope(db, role, userId)]);
  return { ownerIds, countries };
}

export function buildScopeClause(
  ownerIds: string[] | null,
  dateFrom?: string,
  dateTo?: string,
  countries?: string[] | null,
  fieldFilters?: Partial<Record<PivotableField, string>>
): { whereClause: string; andClause: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (ownerIds && ownerIds.length > 0) {
    conditions.push(`owner_id IN (${ownerIds.map(() => "?").join(",")})`);
    params.push(...ownerIds);
  }
  // By the day, however the date was written (lib/incidentDaySql.ts).
  if (dateFrom) {
    conditions.push(`${INCIDENT_DAY_SQL} >= ?`);
    params.push(dateFrom.slice(0, 10));
  }
  if (dateTo) {
    conditions.push(`${INCIDENT_DAY_SQL} <= ?`);
    params.push(dateTo.slice(0, 10));
  }
  if (countries && countries.length > 0) {
    conditions.push(`LOWER(country) IN (${countries.map(() => "LOWER(?)").join(",")})`);
    params.push(...countries);
  }
  // A dashboard-wide (or map search) filter on any of the 15 categorical
  // fields — e.g. sector = 'Criminal'. Keys are only ever populated from
  // PIVOTABLE_FIELDS by callers (see parsePivotableFilters below), the same
  // allowlist already relied on elsewhere in this file, so interpolating
  // them directly as column names here is safe.
  if (fieldFilters) {
    for (const [field, value] of Object.entries(fieldFilters)) {
      if (value) {
        conditions.push(`${field} = ?`);
        params.push(value);
      }
    }
  }
  return {
    whereClause: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "",
    andClause: conditions.length ? `AND ${conditions.join(" AND ")}` : "",
    params,
  };
}

/** Reads every PIVOTABLE_FIELDS query param present on this request into a
 *  single filter object — the shared way /stats, /breakdown, and /crosstab
 *  all pick up a dashboard-wide (or map search) category filter without
 *  each one re-implementing the same validate-and-collect loop. */
export function parsePivotableFilters(c: { req: { query: (key: string) => string | undefined } }): Partial<Record<PivotableField, string>> {
  const result: Partial<Record<PivotableField, string>> = {};
  for (const field of PIVOTABLE_FIELDS) {
    const value = c.req.query(field);
    if (value) result[field] = value;
  }
  return result;
}

export function isPivotable(v: string | undefined): v is PivotableField {
  return !!v && (PIVOTABLE_FIELDS as readonly string[]).includes(v);
}

/** Single-field version of /crosstab — a plain category breakdown for any of
 *  the (now much larger) pivotable field list, on demand rather than
 *  precomputed. The five original fields (sector/actor/tactic/province/
 *  country) still also exist as always-precomputed by_X fields on /stats for
 *  backward compatibility; this covers those five too plus the newer ones,
 *  through one general mechanism instead of a hardcoded query per field. */
/** Reusable, already-validated single-field breakdown for any pivotable
 *  field, scoped to a specific owner (not the calling admin/user — the
 *  public dashboard route needs the *dashboard's* owner's data, not the
 *  anonymous viewer's, since there isn't one). Exported so that route and
 *  the authed /breakdown endpoint below share one query path instead of two
 *  that could quietly drift apart. */
export async function fetchIncidentsBreakdown(
  db: D1Database,
  ownerIds: string[] | null,
  field: string | undefined,
  dateFrom?: string,
  dateTo?: string,
  countries?: string[] | null,
  fieldFilters?: Partial<Record<PivotableField, string>>
): Promise<{ value: string; count: number }[]> {
  const T = await incidentTable(db);
  if (!isPivotable(field)) return [];
  const { andClause, params } = buildScopeClause(ownerIds, dateFrom, dateTo, countries, fieldFilters);
  return all<{ value: string; count: number }>(
    db,
    `SELECT ${field} AS value, COUNT(*) AS count FROM ${T} WHERE ${field} IS NOT NULL AND ${field} != '' ${andClause} GROUP BY ${field} ORDER BY count DESC LIMIT 30`,
    params
  );
}

export async function fetchIncidentsCrosstab(
  db: D1Database,
  ownerIds: string[] | null,
  primary: string | undefined,
  secondary: string | undefined,
  dateFrom?: string,
  dateTo?: string,
  countries?: string[] | null,
  fieldFilters?: Partial<Record<PivotableField, string>>
): Promise<{ primary_value: string; secondary_value: string; count: number }[]> {
  const T = await incidentTable(db);
  if (!isPivotable(primary) || !isPivotable(secondary)) return [];
  const { andClause, params } = buildScopeClause(ownerIds, dateFrom, dateTo, countries, fieldFilters);
  return all<{ primary_value: string; secondary_value: string; count: number }>(
    db,
    `SELECT ${primary} AS primary_value, ${secondary} AS secondary_value, COUNT(*) AS count
     FROM ${T}
     WHERE ${primary} IS NOT NULL AND ${primary} != '' AND ${secondary} IS NOT NULL AND ${secondary} != '' ${andClause}
     GROUP BY ${primary}, ${secondary}
     ORDER BY count DESC
     LIMIT 300`,
    params
  );
}

/** Who was killed, counted by the columns that say who was involved. The page works out the group (criminal, security
 *  forces…) from these, so a "women, men and children killed by …" chart needs only a few hundred rows however many
 *  incidents there are. */
export async function fetchVictimGroups(
  db: D1Database,
  ownerIds: string[] | null,
  dateFrom?: string,
  dateTo?: string,
  countries?: string[] | null,
  fieldFilters?: Partial<Record<PivotableField, string>>
): Promise<{ actor: string | null; interest_group: string | null; sector: string | null; operation: string | null; target: string | null; tactic: string | null; incidents: number; women: number; men: number; children: number; unknown: number }[]> {
  const T = await incidentTable(db);
  const { whereClause, params } = buildScopeClause(ownerIds, dateFrom, dateTo, countries, fieldFilters);
  return all(
    db,
    `SELECT actor, interest_group, sector, operation, target, tactic, COUNT(*) AS incidents,
            COALESCE(SUM(civilian_death_female), 0) AS women, COALESCE(SUM(civilian_death_male), 0) AS men,
            COALESCE(SUM(civilian_death_child), 0) AS children, COALESCE(SUM(civilian_death_unknown), 0) AS unknown
     FROM ${T} ${whereClause}
     GROUP BY actor, interest_group, sector, operation, target, tactic
     ORDER BY incidents DESC
     LIMIT 3000`,
    params
  );
}

/** Incidents per month, split by the columns that say who was involved, so a calendar can count only one kind of actor
 *  (terrorism, say) and say what happened in each month. Covers the whole history, or the chosen period. */
export async function fetchMonthlyGroups(
  db: D1Database,
  ownerIds: string[] | null,
  dateFrom?: string,
  dateTo?: string,
  countries?: string[] | null,
  fieldFilters?: Partial<Record<PivotableField, string>>
): Promise<{ month: string; actor: string | null; interest_group: string | null; sector: string | null; operation: string | null; target: string | null; tactic: string | null; incidents: number }[]> {
  const T = await incidentTable(db);
  const { whereClause, params } = buildScopeClause(ownerIds, dateFrom, dateTo, countries, fieldFilters);
  const lead = whereClause ? `${whereClause} AND` : "WHERE";
  return all(
    db,
    `SELECT substr(occurred_at, 1, 7) AS month, actor, interest_group, sector, operation, target, tactic, COUNT(*) AS incidents
     FROM ${T} ${lead} occurred_at IS NOT NULL
     GROUP BY month, actor, interest_group, sector, operation, target, tactic
     ORDER BY month DESC
     LIMIT 60000`,
    params
  );
}

incidentsRouter.get("/monthly-groups", async (c) => {
  const { ownerIds, countries } = await effectiveScope(c.env.DB, c.get("role"), c.get("userId"));
  return c.json(await fetchMonthlyGroups(c.env.DB, ownerIds, c.req.query("from"), c.req.query("to"), countries, parsePivotableFilters(c)));
});

incidentsRouter.get("/victim-groups", async (c) => {
  const { ownerIds, countries } = await effectiveScope(c.env.DB, c.get("role"), c.get("userId"));
  return c.json(await fetchVictimGroups(c.env.DB, ownerIds, c.req.query("from"), c.req.query("to"), countries, parsePivotableFilters(c)));
});

incidentsRouter.get("/breakdown", async (c) => {
  const field = c.req.query("field");
  if (!isPivotable(field)) {
    return c.json({ error: "field must be one of: " + PIVOTABLE_FIELDS.join(", ") }, 400);
  }
  const { ownerIds: scopeOwnerId, countries: scopeCountries } = await effectiveScope(c.env.DB, c.get("role"), c.get("userId"));
  return c.json(
    await fetchIncidentsBreakdown(c.env.DB, scopeOwnerId, field, c.req.query("from"), c.req.query("to"), scopeCountries, parsePivotableFilters(c))
  );
});

/** Genuine joint counts for any two of the pivotable fields — the general
 *  version of the one-off actor×tactic cross-tab already computed for
 *  Sankey/network widgets, now usable for any pair a chart actually needs. */
incidentsRouter.get("/crosstab", async (c) => {
  const primary = c.req.query("primary");
  const secondary = c.req.query("secondary");
  if (!isPivotable(primary) || !isPivotable(secondary)) {
    return c.json({ error: "primary and secondary must each be one of: " + PIVOTABLE_FIELDS.join(", ") }, 400);
  }
  const { ownerIds: scopeOwnerId, countries: scopeCountries } = await effectiveScope(c.env.DB, c.get("role"), c.get("userId"));
  return c.json(
    await fetchIncidentsCrosstab(c.env.DB, scopeOwnerId, primary, secondary, c.req.query("from"), c.req.query("to"), scopeCountries, parsePivotableFilters(c))
  );
});

incidentsRouter.get("/stats", async (c) => {
  const T = await incidentTable(c.env.DB);
  const dateFrom = c.req.query("from");
  const dateTo = c.req.query("to");
  const { ownerIds: scopeOwnerId, countries: scopeCountries } = await effectiveScope(c.env.DB, c.get("role"), c.get("userId"));
  const { whereClause, andClause, params: scopeParams } = buildScopeClause(scopeOwnerId, dateFrom, dateTo, scopeCountries, parsePivotableFilters(c));

  const [total, bySector, byActor, byTactic, bySeverity, byProvince, byCountry, timeSeries, daily, actorTactic, casualties] = await Promise.all([
    first<{ count: number }>(c.env.DB, `SELECT COUNT(*) AS count FROM ${T} ${whereClause}`, scopeParams),
    all<{ value: string; count: number }>(
      c.env.DB,
      `SELECT sector AS value, COUNT(*) AS count FROM ${T} WHERE sector IS NOT NULL AND sector != '' ${andClause} GROUP BY sector ORDER BY count DESC LIMIT 12`,
      scopeParams
    ),
    all<{ value: string; count: number }>(
      c.env.DB,
      `SELECT actor AS value, COUNT(*) AS count FROM ${T} WHERE actor IS NOT NULL AND actor != '' ${andClause} GROUP BY actor ORDER BY count DESC LIMIT 12`,
      scopeParams
    ),
    all<{ value: string; count: number }>(
      c.env.DB,
      `SELECT tactic AS value, COUNT(*) AS count FROM ${T} WHERE tactic IS NOT NULL AND tactic != '' ${andClause} GROUP BY tactic ORDER BY count DESC LIMIT 12`,
      scopeParams
    ),
    all<{ value: string; count: number }>(
      c.env.DB,
      `SELECT severity AS value, COUNT(*) AS count FROM ${T} WHERE severity IS NOT NULL AND severity != '' ${andClause} GROUP BY severity ORDER BY count DESC LIMIT 12`,
      scopeParams
    ),
    all<{ value: string; count: number }>(
      c.env.DB,
      `SELECT province AS value, COUNT(*) AS count FROM ${T} WHERE province IS NOT NULL AND province != '' ${andClause} GROUP BY province ORDER BY count DESC LIMIT 20`,
      scopeParams
    ),
    all<{ value: string; count: number }>(
      c.env.DB,
      `SELECT country AS value, COUNT(*) AS count FROM ${T} WHERE country IS NOT NULL AND country != '' ${andClause} GROUP BY country ORDER BY count DESC LIMIT 20`,
      scopeParams
    ),
    all<{ bucket: string; count: number }>(
      c.env.DB,
      `SELECT substr(occurred_at, 1, 7) AS bucket, COUNT(*) AS count FROM ${T} WHERE occurred_at IS NOT NULL ${andClause} GROUP BY bucket ORDER BY bucket ASC`,
      scopeParams
    ),
    // Day-level granularity. When a dashboard-wide date range is set, that
    // range drives the calendar directly (it's what was explicitly asked
    // for); otherwise this stays bounded to the last ~13 months, since a
    // calendar heatmap over a whole dataset's unfiltered history would be an
    // enormous, mostly-empty grid.
    dateFrom || dateTo
      ? all<{ date: string; count: number }>(
          c.env.DB,
          `SELECT substr(occurred_at, 1, 10) AS date, COUNT(*) AS count FROM ${T} WHERE occurred_at IS NOT NULL ${andClause} GROUP BY date ORDER BY date ASC`,
          scopeParams
        )
      : all<{ date: string; count: number }>(
          c.env.DB,
          `SELECT substr(occurred_at, 1, 10) AS date, COUNT(*) AS count FROM ${T} WHERE occurred_at IS NOT NULL AND occurred_at >= date((SELECT MAX(occurred_at) FROM ${T} WHERE occurred_at IS NOT NULL ${andClause}), '-400 days') ${andClause} GROUP BY date ORDER BY date ASC`,
          [...scopeParams, ...scopeParams]
        ),
    // Genuine joint counts (not independent marginals like the by_X fields
    // above) — how often each actor/tactic combination actually co-occurs in
    // the same incident. Powers Sankey and network/relationship widgets with
    // real data, not an invented "who's connected to whom" narrative.
    all<{ actor: string; tactic: string; count: number }>(
      c.env.DB,
      `SELECT actor, tactic, COUNT(*) AS count FROM ${T} WHERE actor IS NOT NULL AND actor != '' AND tactic IS NOT NULL AND tactic != '' ${andClause} GROUP BY actor, tactic ORDER BY count DESC LIMIT 30`,
      scopeParams
    ),
    first<Record<string, number>>(
      c.env.DB,
      `SELECT
         COALESCE(SUM(civilian_death_child), 0) AS deaths_child,
         COALESCE(SUM(civilian_death_female), 0) AS deaths_female,
         COALESCE(SUM(civilian_death_male), 0) AS deaths_male,
         COALESCE(SUM(civilian_death_unknown), 0) AS deaths_unknown,
         COALESCE(SUM(civilian_injury_female), 0) AS injuries_female,
         COALESCE(SUM(civilian_injury_male), 0) AS injuries_male,
         COALESCE(SUM(civilian_injury_unknown), 0) AS injuries_unknown,
         COALESCE(SUM(kidnappings_ngo), 0) AS kidnappings_ngo
       FROM ${T} ${whereClause}`,
      scopeParams
    ),
  ]);

  return c.json({
    total: total?.count ?? 0,
    by_sector: bySector,
    by_actor: byActor,
    by_tactic: byTactic,
    by_severity: bySeverity,
    by_province: byProvince,
    by_country: byCountry,
    time_series: timeSeries,
    daily,
    actor_tactic: actorTactic,
    casualties: casualties ?? {},
  });
});

const bulkDeleteSchema = z.object({ ids: z.array(z.string()).min(1).max(2000) });

/** POST, not DELETE-with-body — sending a body on a DELETE request is
 *  inconsistently supported across HTTP clients/proxies, so a dedicated bulk
 *  action route is more reliable than fighting that. */
incidentsRouter.post("/bulk-delete", async (c) => {
  const isAdmin = c.get("role") === "admin";
  const ownerId = c.get("userId");
  const body = await c.req.json().catch(() => null);
  const parsed = bulkDeleteSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  // Chunked (rather than one giant IN clause) to stay safely under D1's bound
  // parameter limit per statement even for a large selection.
  const CHUNK = 100;
  const statements: { sql: string; params: unknown[] }[] = [];
  for (let i = 0; i < parsed.data.ids.length; i += CHUNK) {
    const chunk = parsed.data.ids.slice(i, i + CHUNK);
    const placeholders = chunk.map(() => "?").join(",");
    statements.push(
      isAdmin
        ? { sql: `DELETE FROM incidents WHERE id IN (${placeholders})`, params: chunk }
        : { sql: `DELETE FROM incidents WHERE id IN (${placeholders}) AND owner_id = ?`, params: [...chunk, ownerId] }
    );
  }
  await batchRun(c.env.DB, statements);
  return c.json({ ok: true, deleted: parsed.data.ids.length });
});

export const SIMPLE_INCIDENT_FIELDS = [
  "country",
  "province",
  "county",
  "district",
  "city",
  "suburb",
  "precise_location",
  "latitude",
  "longitude",
  "sector",
  "actor",
  "operation",
  "tactic",
  "severity",
  "details",
  "target",
  "interest_group",
  "actual_main_victim",
  "intended_primary_target",
  "civilian_death_child",
  "civilian_death_female",
  "civilian_death_male",
  "civilian_death_unknown",
  "civilian_injury_female",
  "civilian_injury_male",
  "civilian_injury_unknown",
  "kidnappings_ngo",
] as const;

const updateIncidentSchema = z.object({
  date: z.string().nullish(),
  time: z.string().nullish(),
  country: z.string().nullish(),
  province: z.string().nullish(),
  county: z.string().nullish(),
  district: z.string().nullish(),
  city: z.string().nullish(),
  suburb: z.string().nullish(),
  precise_location: z.string().nullish(),
  latitude: z.number().nullish(),
  longitude: z.number().nullish(),
  sector: z.string().nullish(),
  actor: z.string().nullish(),
  operation: z.string().nullish(),
  tactic: z.string().nullish(),
  severity: z.string().nullish(),
  details: z.string().nullish(),
  target: z.string().nullish(),
  interest_group: z.string().nullish(),
  actual_main_victim: z.string().nullish(),
  intended_primary_target: z.string().nullish(),
  civilian_death_child: z.number().nullish(),
  civilian_death_female: z.number().nullish(),
  civilian_death_male: z.number().nullish(),
  civilian_death_unknown: z.number().nullish(),
  civilian_injury_female: z.number().nullish(),
  civilian_injury_male: z.number().nullish(),
  civilian_injury_unknown: z.number().nullish(),
  kidnappings_ngo: z.number().nullish(),
  // Codebook choices from the editor (checked against the codebook when the row is recoded).
  tactic_code: z.string().nullish(),
  actor_code: z.string().nullish(),
  actor_size: z.string().nullish(),
  attribution_confidence: z.string().nullish(),
  territorial_change_direction: z.string().nullish(),
});

incidentsRouter.patch("/:id", async (c) => {
  const isAdmin = c.get("role") === "admin";
  const ownerId = c.get("userId");
  const id = c.req.param("id");
  const existing = await first<{ owner_id: string | null; occurred_date: string | null; occurred_time: string | null }>(
    c.env.DB,
    `SELECT owner_id, occurred_date, occurred_time FROM incidents WHERE id = ?`,
    [id]
  );
  if (!existing) return c.json({ error: "Not found" }, 404);
  if (!isAdmin && existing.owner_id !== ownerId) return c.json({ error: "Not found" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = updateIncidentSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  // Same restriction as uploading — a country-restricted client can't move
  // an incident to a country outside their access by editing it either.
  if ("country" in parsed.data) {
    const allowedCountries = await effectiveCountryScope(c.env.DB, c.get("role"), ownerId);
    if (allowedCountries) {
      const newCountry = (parsed.data as { country?: string | null }).country?.trim();
      const allowedLower = new Set(allowedCountries.map((s) => s.toLowerCase()));
      if (!newCountry || !allowedLower.has(newCountry.toLowerCase())) {
        return c.json({ error: `Your account is restricted to: ${allowedCountries.join(", ")}.` }, 403);
      }
    }
  }

  const updates: string[] = [];
  const params: unknown[] = [];
  const data = parsed.data as Record<string, unknown>;

  for (const field of SIMPLE_INCIDENT_FIELDS) {
    if (data[field] !== undefined) {
      updates.push(`${field} = ?`);
      params.push(data[field]);
    }
  }

  // date/time map to differently-named columns and jointly recompute
  // occurred_at, so they're handled separately from the simple 1:1 fields above.
  if (parsed.data.date !== undefined || parsed.data.time !== undefined) {
    const newDate = parsed.data.date !== undefined ? parsed.data.date : existing.occurred_date;
    const newTime = parsed.data.time !== undefined ? parsed.data.time : existing.occurred_time;
    if (parsed.data.date !== undefined) {
      updates.push("occurred_date = ?");
      params.push(parsed.data.date);
    }
    if (parsed.data.time !== undefined) {
      updates.push("occurred_time = ?");
      params.push(parsed.data.time);
    }
    updates.push("occurred_at = ?");
    params.push(combineDateTime(newDate, newTime));
  }

  const codeEdit = codeEditSets(data);
  updates.push(...codeEdit.sets);
  params.push(...codeEdit.params);

  if (updates.length > 0) {
    params.push(id);
    await c.env.DB.prepare(`UPDATE incidents SET ${updates.join(", ")} WHERE id = ?`).bind(...params).run();
  }
  if (touchesCodedFields(data)) await recodeIncidentIds(c.env, [id]); // the saved row says what its codes are at once

  const row = await first<Record<string, unknown>>(c.env.DB, `SELECT * FROM incidents WHERE id = ?`, [id]);
  return c.json({ ...row, raw_row: JSON.parse(String(row?.raw_row ?? "{}")) });
});

/** Many cell edits at once (a fill-down, a paste): one request, applied in database batches. */
const bulkUpdateSchema = z.object({
  updates: z.array(z.object({ id: z.string() }).passthrough()).min(1).max(5000),
});
incidentsRouter.post("/bulk-update", async (c) => {
  const isAdmin = c.get("role") === "admin";
  const ownerId = c.get("userId");
  const parsedBody = bulkUpdateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsedBody.success) return c.json({ error: parsedBody.error.flatten() }, 400);

  const items: { id: string; data: Record<string, unknown> }[] = [];
  for (const u of parsedBody.data.updates) {
    const { id, ...rest } = u as Record<string, unknown> & { id: string };
    const parsed = updateIncidentSchema.safeParse(rest);
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
    items.push({ id, data: parsed.data as Record<string, unknown> });
  }

  const countryEdit = items.some((i) => "country" in i.data);
  if (countryEdit) {
    const allowed = await effectiveCountryScope(c.env.DB, c.get("role"), ownerId);
    if (allowed) {
      const ok = new Set(allowed.map((x) => x.toLowerCase()));
      for (const i of items) {
        if (!("country" in i.data)) continue;
        const v = String(i.data.country ?? "").trim().toLowerCase();
        if (!v || !ok.has(v)) return c.json({ error: `Your account is restricted to: ${allowed.join(", ")}.` }, 403);
      }
    }
  }

  // A date or time edit recomputes occurred_at from both parts, so the untouched part is read first.
  const existing = new Map<string, { occurred_date: string | null; occurred_time: string | null }>();
  const needDt = items.filter((i) => i.data.date !== undefined || i.data.time !== undefined).map((i) => i.id);
  for (let k = 0; k < needDt.length; k += 90) {
    const part = needDt.slice(k, k + 90);
    const found = await all<{ id: string; occurred_date: string | null; occurred_time: string | null }>(
      c.env.DB,
      `SELECT id, occurred_date, occurred_time FROM incidents WHERE id IN (${part.map(() => "?").join(",")})`,
      part
    );
    for (const f of found) existing.set(f.id, f);
  }

  const statements: { sql: string; params: unknown[] }[] = [];
  const recodeIds: string[] = [];
  for (const { id, data } of items) {
    const sets: string[] = [];
    const ps: unknown[] = [];
    for (const f of SIMPLE_INCIDENT_FIELDS) if (data[f] !== undefined) { sets.push(`${f} = ?`); ps.push(data[f]); }
    if (data.date !== undefined || data.time !== undefined) {
      const ex = existing.get(id);
      const d = data.date !== undefined ? (data.date as string | null) : ex?.occurred_date;
      const t = data.time !== undefined ? (data.time as string | null) : ex?.occurred_time;
      if (data.date !== undefined) { sets.push("occurred_date = ?"); ps.push(data.date); }
      if (data.time !== undefined) { sets.push("occurred_time = ?"); ps.push(data.time); }
      sets.push("occurred_at = ?");
      ps.push(combineDateTime(d, t));
    }
    const codeEdit = codeEditSets(data);
    sets.push(...codeEdit.sets);
    ps.push(...codeEdit.params);
    if (!sets.length) continue;
    if (touchesCodedFields(data)) recodeIds.push(id);
    ps.push(id);
    let sql = `UPDATE incidents SET ${sets.join(", ")} WHERE id = ?`;
    if (!isAdmin) { sql += " AND owner_id = ?"; ps.push(ownerId); }
    statements.push({ sql, params: ps });
  }
  for (let k = 0; k < statements.length; k += 500) await batchRun(c.env.DB, statements.slice(k, k + 500));
  if (recodeIds.length) await recodeIncidentIds(c.env, recodeIds);
  return c.json({ ok: true, updated: statements.length });
});

/** Lists past uploads (real files, not manual single-row entries) so the user
 *  can see and delete a whole file in one click, regardless of how many rows
 *  it contained or how many chunk calls it took to insert. */
incidentsRouter.get("/uploads", async (c) => {
  const scopeOwnerId = await effectiveReadScope(c.env.DB, c.get("role"), c.get("userId"));
  const rows =
    scopeOwnerId && scopeOwnerId.length > 0
      ? await all(c.env.DB, `SELECT * FROM incident_uploads WHERE owner_id IN (${scopeOwnerId.map(() => "?").join(",")}) ORDER BY created_at DESC`, scopeOwnerId)
      : await all(c.env.DB, `SELECT * FROM incident_uploads ORDER BY created_at DESC`);
  return c.json(rows);
});

incidentsRouter.delete("/batch/:batchId", async (c) => {
  const isAdmin = c.get("role") === "admin";
  const ownerId = c.get("userId");
  const batchId = c.req.param("batchId");
  if (isAdmin) {
    await c.env.DB.prepare(`DELETE FROM incidents WHERE upload_batch_id = ?`).bind(batchId).run();
    await c.env.DB.prepare(`DELETE FROM incident_uploads WHERE id = ?`).bind(batchId).run();
  } else {
    await c.env.DB.prepare(`DELETE FROM incidents WHERE upload_batch_id = ? AND owner_id = ?`).bind(batchId, ownerId).run();
    await c.env.DB.prepare(`DELETE FROM incident_uploads WHERE id = ? AND owner_id = ?`).bind(batchId, ownerId).run();
  }
  return c.json({ ok: true });
});

incidentsRouter.delete("/:id", async (c) => {
  const isAdmin = c.get("role") === "admin";
  const ownerId = c.get("userId");
  const id = c.req.param("id");
  const row = await first<{ owner_id: string | null }>(c.env.DB, `SELECT owner_id FROM incidents WHERE id = ?`, [id]);
  if (!row) return c.json({ error: "Not found" }, 404);
  if (!isAdmin && row.owner_id !== ownerId) return c.json({ error: "Not found" }, 404);
  await c.env.DB.prepare(`DELETE FROM incidents WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});
