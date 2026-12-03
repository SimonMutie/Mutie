import { incidentDay } from "./incidentDate";

/**
 * The day an incident happened, as YYYY-MM-DD, inside a SQL query: from occurred_at (an ISO timestamp), else from
 * occurred_date when it is written year first. Kept short on purpose: D1 refuses statements over 100 KB, and a SQL
 * reader of every date format was larger than that. Dates written any other way ("28/09/2025", "28-Sep-2026", an
 * Excel serial) are read once, in code, by backfillOccurredAt below, which gives those incidents their occurred_at:
 * after that every date filter finds them through this expression.
 */
export const INCIDENT_DAY_SQL = `COALESCE(CASE WHEN occurred_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' THEN substr(occurred_at, 1, 10) END, CASE WHEN occurred_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' THEN substr(occurred_date, 1, 10) END)`;

const CURSOR = "incident_occurred_at_backfill";

/** HH:MM from a recorded time ("16:00", "9:30", "16:00:00"), else midnight. */
function timeOf(t: string | null): string {
  const m = /^(\d{1,2}):(\d{2})/.exec((t ?? "").trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return "00:00";
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

/**
 * Gives incidents uploaded with a date the old code could not read (no occurred_at) their timestamp, from their
 * date as written, read in code (lib/incidentDate.ts: day first, month first, year first, month names, Excel
 * serials) and the time when one was recorded, so searches, charts, dashboards and analyses count them. Works
 * through the table in order, `batch` rows at a time, remembering where it got to so a date that cannot be read is
 * not tried again. Returns how many rows it looked at and how many it set.
 */
export async function backfillOccurredAt(env: { DB: D1Database }, batch = 2000): Promise<{ scanned: number; set: number }> {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS lens_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)`).run();
  const cur = await env.DB.prepare(`SELECT value FROM lens_state WHERE key = ?`).bind(CURSOR).first<{ value: string }>();
  const after = Number(cur?.value ?? 0) || 0;
  const { results } = await env.DB.prepare(
    `SELECT rowid AS rid, id, occurred_date, occurred_time FROM incidents WHERE occurred_at IS NULL AND occurred_date IS NOT NULL AND rowid > ? ORDER BY rowid LIMIT ?`
  ).bind(after, batch).all<{ rid: number; id: string; occurred_date: string; occurred_time: string | null }>();
  const rows = results ?? [];
  if (!rows.length) return { scanned: 0, set: 0 };
  const updates: D1PreparedStatement[] = [];
  for (const r of rows) {
    const day = incidentDay(null, r.occurred_date);
    if (day) updates.push(env.DB.prepare(`UPDATE incidents SET occurred_at = ? WHERE id = ? AND occurred_at IS NULL`).bind(`${day}T${timeOf(r.occurred_time)}:00.000Z`, r.id));
  }
  for (let i = 0; i < updates.length; i += 400) await env.DB.batch(updates.slice(i, i + 400));
  await env.DB.prepare(`INSERT INTO lens_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(CURSOR, String(rows[rows.length - 1].rid)).run();
  return { scanned: rows.length, set: updates.length };
}
