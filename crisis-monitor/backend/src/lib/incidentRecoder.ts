import type { Env } from "../bindings";
import { all, first } from "../db";
import { codeIncidentRow, CODE_COLUMNS, CODEBOOK_VERSION } from "./incidentCodebook";

/**
 * Brings every incident in the database into the current Afrilens codebook: rows never coded, coded under an older
 * codebook version, or edited since (an edit clears codebook_version) are coded again from their Sector / Operation /
 * Tactic / Actor text. Rule-based (lib/incidentCodebook.ts), so it costs nothing but database writes; runs a little
 * on every main cron tick and on demand from the admin's Incident codebook card.
 */

let indexed = new WeakSet<object>();
export function resetRecoderIndexCheck(): void {
  indexed = new WeakSet();
}
async function ensureIndexes(env: Env): Promise<void> {
  if (indexed.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_incidents_codebook_version ON incidents (codebook_version)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_incidents_sector_code ON incidents (sector_code)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_incidents_tactic_code ON incidents (tactic_code)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_incidents_actor_code ON incidents (actor_code)`),
  ]);
  indexed.add(env.DB);
}

const STALE = `(codebook_version IS NULL OR codebook_version <> ?)`;

/** Codes up to `limit` incidents that are not on the current codebook. */
export async function recodeIncidents(env: Env, opts: { limit?: number } = {}): Promise<{ recoded: number; remaining: number }> {
  await ensureIndexes(env);
  const limit = Math.max(1, Math.min(opts.limit ?? 500, 5000));
  let recoded = 0;
  while (recoded < limit) {
    const rows = await all<{ id: string; sector: string | null; operation: string | null; tactic: string | null; actor: string | null }>(
      env.DB,
      `SELECT id, sector, operation, tactic, actor FROM incidents WHERE ${STALE} LIMIT ?`,
      [CODEBOOK_VERSION, Math.min(250, limit - recoded)]
    );
    if (!rows.length) break;
    const sets = CODE_COLUMNS.map((c) => `${c} = ?`).join(", ");
    await env.DB.batch(
      rows.map((r) => {
        const codes = codeIncidentRow(r);
        return env.DB.prepare(`UPDATE incidents SET ${sets} WHERE id = ?`).bind(...CODE_COLUMNS.map((c) => codes[c]), r.id);
      })
    );
    recoded += rows.length;
  }
  const remaining = (await first<{ n: number }>(env.DB, `SELECT COUNT(*) AS n FROM incidents WHERE ${STALE}`, [CODEBOOK_VERSION]))?.n ?? 0;
  return { recoded, remaining };
}

/** How far the database is coded, and what the coding found. */
export async function codingStatus(env: Env) {
  await ensureIndexes(env);
  const totals = await first<{ total: number; current: number; coded: number; review: number }>(
    env.DB,
    `SELECT COUNT(*) AS total,
            SUM(codebook_version = ?) AS current,
            SUM(codebook_version = ? AND tactic_code IS NOT NULL) AS coded,
            SUM(codebook_version = ? AND coding_note LIKE '%check%') AS review
       FROM incidents`,
    [CODEBOOK_VERSION, CODEBOOK_VERSION, CODEBOOK_VERSION]
  );
  const bySector = await all<{ sector_code: string | null; n: number }>(
    env.DB,
    `SELECT sector_code, COUNT(*) AS n FROM incidents WHERE codebook_version = ? GROUP BY sector_code ORDER BY n DESC`,
    [CODEBOOK_VERSION]
  );
  return {
    version: CODEBOOK_VERSION,
    total: totals?.total ?? 0,
    onCurrentVersion: totals?.current ?? 0,
    withTactic: totals?.coded ?? 0,
    needsReview: totals?.review ?? 0,
    remaining: (totals?.total ?? 0) - (totals?.current ?? 0),
    bySector,
  };
}

/** Codes the given incidents now (after an edit), keeping any codes the editor chose that the codebook accepts. */
export async function recodeIncidentIds(env: Env, ids: string[]): Promise<void> {
  for (let k = 0; k < ids.length; k += 90) {
    const part = ids.slice(k, k + 90);
    const rows = await all<{ id: string; sector: string | null; operation: string | null; tactic: string | null; actor: string | null; tactic_code: string | null; actor_code: string | null; actor_size: string | null; attribution_confidence: string | null; territorial_change_direction: string | null }>(
      env.DB,
      `SELECT id, sector, operation, tactic, actor, tactic_code, actor_code, actor_size, attribution_confidence, territorial_change_direction FROM incidents WHERE id IN (${part.map(() => "?").join(",")})`,
      part
    );
    if (!rows.length) continue;
    const sets = CODE_COLUMNS.map((c) => `${c} = ?`).join(", ");
    await env.DB.batch(rows.map((r) => {
      const codes = codeIncidentRow(r);
      return env.DB.prepare(`UPDATE incidents SET ${sets} WHERE id = ?`).bind(...CODE_COLUMNS.map((c) => codes[c]), r.id);
    }));
  }
}
