/**
 * The day an incident happened, as YYYY-MM-DD, worked out inside a SQL query: the same rules as incidentDay()
 * (lib/incidentDate.ts), so date filters find every incident whatever way its date was written. occurred_at when it
 * holds an ISO timestamp; otherwise occurred_date read as year first ("2026-11-30", "2026/11/30"), day first
 * ("30/11/2026", "30-11-26", "30.11.2026"; month first only when the second number cannot be a month) or an Excel
 * date serial ("46356", from a spreadsheet read without its date formatting). Anything else, or an impossible date,
 * gives NULL. Comparing occurred_date as text, as the filters did, dropped every incident not written year first.
 */

/** The date text with "." and "-" as "/", for reading the numbers. */
const D = "trim(replace(replace(occurred_date, '.', '/'), '-', '/'))";
/** The same for dates written with a month name ("28 Sep 2026", "28-Sep-26", "Sep 28, 2026", "28 September 2026"):
 *  the month as its number, spaces and commas as "/". Only worked out for dates that contain letters. */
const MONTHS: [string, number][] = [
  ["january", 1], ["february", 2], ["march", 3], ["april", 4], ["june", 6], ["july", 7], ["august", 8], ["september", 9], ["october", 10], ["november", 11], ["december", 12],
  ["sept", 9], ["jan", 1], ["feb", 2], ["mar", 3], ["apr", 4], ["may", 5], ["jun", 6], ["jul", 7], ["aug", 8], ["sep", 9], ["oct", 10], ["nov", 11], ["dec", 12],
];
const named = (() => {
  let e = "lower(trim(occurred_date))";
  for (const [name, n] of MONTHS) e = `replace(${e}, '${name}', '${n}')`;
  for (const ch of [",", "."]) e = `replace(${e}, '${ch}', ' ')`;
  e = `replace(${e}, '-', ' ')`;
  // Runs of spaces to one, then spaces to "/".
  e = `replace(replace(replace(trim(${e}), '   ', ' '), '  ', ' '), ' ', '/')`;
  return e;
})();
/** A YYYY-MM-DD value, or NULL when it is not a real day. */
const valid = (expr: string) => `(CASE WHEN date(${expr}) = ${expr} THEN ${expr} END)`;
const ymd = (y: string, m: string, d: string) => `printf('%04d-%02d-%02d', ${y}, ${m}, ${d})`;

const yearFirstOf = (S: string) => {
  const rest = `substr(${S}, 6)`;
  const y = `CAST(substr(${S}, 1, 4) AS INTEGER)`;
  const m = `CAST(substr(${rest}, 1, instr(${rest}, '/') - 1) AS INTEGER)`;
  const d = `CAST(substr(${rest}, instr(${rest}, '/') + 1) AS INTEGER)`;
  return `CASE WHEN ${S} GLOB '[0-9][0-9][0-9][0-9]/[0-9]*/[0-9]*' THEN ${valid(ymd(y, m, d))} END`;
};
const dayFirstOf = (S: string) => {
  const a = `CAST(substr(${S}, 1, instr(${S}, '/') - 1) AS INTEGER)`;
  const rest = `substr(${S}, instr(${S}, '/') + 1)`;
  const b = `CAST(substr(${rest}, 1, instr(${rest}, '/') - 1) AS INTEGER)`;
  const y0 = `CAST(substr(${rest}, instr(${rest}, '/') + 1) AS INTEGER)`;
  const y = `(CASE WHEN ${y0} < 100 THEN ${y0} + 2000 ELSE ${y0} END)`;
  const swap = `(${b} > 12 AND ${a} <= 12)`;
  const day = `(CASE WHEN ${swap} THEN ${b} ELSE ${a} END)`;
  const mon = `(CASE WHEN ${swap} THEN ${a} ELSE ${b} END)`;
  return `CASE WHEN ${S} GLOB '[0-9]*/[0-9]*/[0-9][0-9]*' AND NOT ${S} GLOB '[0-9][0-9][0-9][0-9]/*' THEN ${valid(ymd(y, mon, day))} END`;
};
const yearFirst = yearFirstOf(D);
const dayFirst = dayFirstOf(D);
const withNames = `CASE WHEN occurred_date GLOB '*[A-Za-z]*' THEN COALESCE(${yearFirstOf(named)}, ${dayFirstOf(named)}) END`;

const serial = `CASE WHEN trim(occurred_date) GLOB '[1-9][0-9][0-9][0-9][0-9]' OR trim(occurred_date) GLOB '[1-9][0-9][0-9][0-9][0-9].[0-9]*' THEN date('1899-12-30', '+' || CAST(trim(occurred_date) AS INTEGER) || ' days') END`;

export const INCIDENT_DAY_SQL = `COALESCE(CASE WHEN occurred_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' THEN substr(occurred_at, 1, 10) END, ${yearFirst}, ${dayFirst}, ${serial}, ${withNames})`;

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
