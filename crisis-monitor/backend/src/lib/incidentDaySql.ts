/**
 * The day an incident happened, as YYYY-MM-DD, worked out inside a SQL query: the same rules as incidentDay()
 * (lib/incidentDate.ts), so date filters find every incident whatever way its date was written. occurred_at when it
 * holds an ISO timestamp; otherwise occurred_date read as year first ("2026-11-30", "2026/11/30"), day first
 * ("30/11/2026", "30-11-26", "30.11.2026"; month first only when the second number cannot be a month) or an Excel
 * date serial ("46356", from a spreadsheet read without its date formatting). Anything else, or an impossible date,
 * gives NULL. Comparing occurred_date as text, as the filters did, dropped every incident not written year first.
 */

const D = "trim(replace(replace(occurred_date, '.', '/'), '-', '/'))";
/** A YYYY-MM-DD value, or NULL when it is not a real day. */
const valid = (expr: string) => `(CASE WHEN date(${expr}) = ${expr} THEN ${expr} END)`;
const ymd = (y: string, m: string, d: string) => `printf('%04d-%02d-%02d', ${y}, ${m}, ${d})`;

const yearFirst = (() => {
  const rest = `substr(${D}, 6)`;
  const y = `CAST(substr(${D}, 1, 4) AS INTEGER)`;
  const m = `CAST(substr(${rest}, 1, instr(${rest}, '/') - 1) AS INTEGER)`;
  const d = `CAST(substr(${rest}, instr(${rest}, '/') + 1) AS INTEGER)`;
  return `CASE WHEN ${D} GLOB '[0-9][0-9][0-9][0-9]/[0-9]*/[0-9]*' THEN ${valid(ymd(y, m, d))} END`;
})();

const dayFirst = (() => {
  const a = `CAST(substr(${D}, 1, instr(${D}, '/') - 1) AS INTEGER)`;
  const rest = `substr(${D}, instr(${D}, '/') + 1)`;
  const b = `CAST(substr(${rest}, 1, instr(${rest}, '/') - 1) AS INTEGER)`;
  const y0 = `CAST(substr(${rest}, instr(${rest}, '/') + 1) AS INTEGER)`;
  const y = `(CASE WHEN ${y0} < 100 THEN ${y0} + 2000 ELSE ${y0} END)`;
  const swap = `(${b} > 12 AND ${a} <= 12)`;
  const day = `(CASE WHEN ${swap} THEN ${b} ELSE ${a} END)`;
  const mon = `(CASE WHEN ${swap} THEN ${a} ELSE ${b} END)`;
  return `CASE WHEN ${D} GLOB '[0-9]*/[0-9]*/[0-9][0-9]*' AND NOT ${D} GLOB '[0-9][0-9][0-9][0-9]/*' THEN ${valid(ymd(y, mon, day))} END`;
})();

const serial = `CASE WHEN trim(occurred_date) GLOB '[1-9][0-9][0-9][0-9][0-9]' OR trim(occurred_date) GLOB '[1-9][0-9][0-9][0-9][0-9].[0-9]*' THEN date('1899-12-30', '+' || CAST(trim(occurred_date) AS INTEGER) || ' days') END`;

export const INCIDENT_DAY_SQL = `COALESCE(CASE WHEN occurred_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' THEN substr(occurred_at, 1, 10) END, ${yearFirst}, ${dayFirst}, ${serial})`;

/**
 * Gives incidents uploaded with a date the old code could not read (no occurred_at) their timestamp, from the day
 * above and the time when one was recorded, so charts, dashboards and analyses that work on occurred_at count them.
 * A few thousand at a time; returns how many were set. Rows whose date cannot be read at all are left as they are.
 */
export async function backfillOccurredAt(env: { DB: D1Database }, batch = 4000): Promise<number> {
  const time = `CASE WHEN trim(occurred_time) GLOB '[0-9]:[0-5][0-9]*' THEN '0' || substr(trim(occurred_time), 1, 4) WHEN trim(occurred_time) GLOB '[0-2][0-9]:[0-5][0-9]*' THEN substr(trim(occurred_time), 1, 5) ELSE '00:00' END`;
  const r = await env.DB.prepare(
    `UPDATE incidents SET occurred_at = ${INCIDENT_DAY_SQL} || 'T' || ${time} || ':00.000Z'
      WHERE id IN (SELECT id FROM incidents WHERE occurred_at IS NULL AND occurred_date IS NOT NULL AND ${INCIDENT_DAY_SQL} IS NOT NULL LIMIT ?)`
  ).bind(batch).run();
  return r.meta?.changes ?? 0;
}
