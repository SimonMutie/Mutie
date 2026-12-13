import type { Env } from "../bindings";
import { countryAt, countryName } from "./africaGeo";
import { MASTER_BY_CODE, SUBCATEGORY_CODES, asMasterCode, masterOfSub, subcategoryLabel } from "./incidentTypes";
import { dismissIncident, editSituation, getIncident, getSituationEvent, relocateIncident, relocateSituation, removeSituation } from "../escalationIncidents";

/**
 * Editing any teardrop pin on the map (13 Dec 2026). A pin carries a reference to the record it is drawn from:
 *   sit:<row>       a non-armed event (situation_events)
 *   inc:<incident>  an armed-conflict incident (escalation_incidents and its reports)
 *   db:<id>         a verified incident in the incident database
 *   stg:<id>        an incident awaiting review (incident_staging)
 * Moving, correcting or deleting it changes that record, and nothing automatic changes it back.
 */
export interface PinEdit {
  masterCategory?: string | null;
  incidentType?: string | null;
  summary?: string | null;
  eventDate?: string | null;
}
export interface PinInfo {
  countryCode: string;
  countryName: string;
  place: string | null;
  summary: string | null;
}

const split = (ref: string): [string, string] => {
  const i = ref.indexOf(":");
  return i < 0 ? ["", ref] : [ref.slice(0, i), ref.slice(i + 1)];
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const nowIso = () => new Date().toISOString();

async function hasColumn(env: Env, table: string, col: string): Promise<boolean> {
  return !!(await env.DB.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name = ?`).bind(col).first().catch(() => null));
}

/** What a pin stands for: its country and place (for the place lookup and training), or null if it is gone. */
export async function pinInfo(env: Env, ref: string): Promise<PinInfo | null> {
  const [kind, id] = split(ref);
  if (kind === "sit") {
    const e = await getSituationEvent(env, id);
    return e ? { countryCode: e.countryCode, countryName: e.countryName, place: e.place, summary: e.summary } : null;
  }
  if (kind === "inc") {
    const i = await getIncident(env, id);
    return i ? { countryCode: i.countryCode, countryName: i.countryName, place: i.locationLabel, summary: i.headline } : null;
  }
  if (kind === "db") {
    const r = await env.DB.prepare(`SELECT country, latitude, longitude, COALESCE(precise_location, city) AS place, details FROM incidents WHERE id = ?`).bind(id).first<{ country: string | null; latitude: number | null; longitude: number | null; place: string | null; details: string | null }>();
    if (!r) return null;
    const code = (r.latitude != null && r.longitude != null ? countryAt(r.latitude, r.longitude) : null) ?? (r.country ?? "").toUpperCase().slice(0, 2);
    return { countryCode: code, countryName: countryName(code), place: r.place, summary: r.details };
  }
  if (kind === "stg") {
    const r = await env.DB.prepare(`SELECT row_json FROM incident_staging WHERE id = ?`).bind(id).first<{ row_json: string }>();
    if (!r) return null;
    const s = JSON.parse(r.row_json) as Record<string, unknown>;
    const lat = Number(s.latitude), lon = Number(s.longitude);
    const code = (Number.isFinite(lat) && Number.isFinite(lon) ? countryAt(lat, lon) : null) ?? String(s.country ?? "").toUpperCase().slice(0, 2);
    return { countryCode: code, countryName: countryName(code), place: (s.precise_location as string) ?? (s.city as string) ?? null, summary: (s.details as string) ?? null };
  }
  return null;
}

export async function movePin(env: Env, ref: string, to: { lat: number; lon: number; label: string | null; userId: string }): Promise<boolean> {
  await patchStagedFor(env, ref, { latitude: to.lat, longitude: to.lon, ...(to.label ? { precise_location: to.label } : {}) }).catch(() => 0);
  const [kind, id] = split(ref);
  if (kind === "sit") return !!(await relocateSituation(env, id, to));
  if (kind === "inc") return !!(await relocateIncident(env, id, to));
  if (kind === "db") {
    const r = await env.DB.prepare(`UPDATE incidents SET latitude = ?, longitude = ?, precise_location = COALESCE(?, precise_location) WHERE id = ?`).bind(to.lat, to.lon, to.label, id).run();
    return (r.meta?.changes ?? 0) > 0;
  }
  if (kind === "stg") return patchStaged(env, id, (s) => ({ ...s, latitude: to.lat, longitude: to.lon, ...(to.label ? { precise_location: to.label } : {}) }));
  return false;
}

async function patchStaged(env: Env, id: string, f: (s: Record<string, unknown>) => Record<string, unknown>): Promise<boolean> {
  const r = await env.DB.prepare(`SELECT row_json FROM incident_staging WHERE id = ?`).bind(id).first<{ row_json: string }>();
  if (!r) return false;
  const next = f(JSON.parse(r.row_json) as Record<string, unknown>);
  await env.DB.prepare(`UPDATE incident_staging SET row_json = ? WHERE id = ?`).bind(JSON.stringify(next), id).run();
  return true;
}

/** The incident database's sector and tactic for a category and subcategory. */
function sectorFields(edit: PinEdit): Record<string, string> {
  const sub = edit.incidentType && SUBCATEGORY_CODES.includes(edit.incidentType) ? edit.incidentType : null;
  const m = asMasterCode(edit.masterCategory) ?? masterOfSub(sub);
  const out: Record<string, string> = {};
  if (m) {
    out.sector = MASTER_BY_CODE[m].sectorName;
    out.sector_code = MASTER_BY_CODE[m].sector;
  }
  if (sub) {
    out.tactic = subcategoryLabel(sub) ?? sub;
    out.sub_category = subcategoryLabel(sub) ?? sub;
  }
  return out;
}

export async function editPin(env: Env, ref: string, edit: PinEdit, userId: string): Promise<boolean> {
  {
    const f = sectorFields(edit);
    const d = edit.eventDate && DATE.test(edit.eventDate) ? { date: edit.eventDate } : {};
    const t = edit.summary?.trim() ? { details: edit.summary.trim() } : {};
    await patchStagedFor(env, ref, { ...f, ...d, ...t }).catch(() => 0);
  }
  const [kind, id] = split(ref);
  if (kind === "sit") return !!(await editSituation(env, id, { ...edit, userId }));
  const date = edit.eventDate && DATE.test(edit.eventDate) ? edit.eventDate : null;
  const summary = edit.summary?.trim() ? edit.summary.trim().slice(0, 4000) : null;
  if (kind === "inc") {
    const sub = edit.incidentType && SUBCATEGORY_CODES.includes(edit.incidentType) ? edit.incidentType : null;
    const m = asMasterCode(edit.masterCategory) ?? masterOfSub(sub);
    const sets: string[] = [];
    const args: unknown[] = [];
    if (m) (sets.push("master_category = ?"), args.push(m));
    if (sub) (sets.push("incident_type = ?"), args.push(sub));
    if (date) (sets.push("event_date = ?, date_basis = 'stated'"), args.push(date));
    if (summary) (sets.push("what_happened = ?"), args.push(summary));
    if (!sets.length) return true;
    const r = await env.DB.prepare(`UPDATE escalation_reports SET ${sets.join(", ")} WHERE incident_id = ?`).bind(...args, id).run();
    // Written again from the corrected reports on the next pass.
    await env.DB.prepare(`UPDATE escalation_incidents SET state_hash = NULL, updated_at = ? WHERE id = ?`).bind(nowIso(), id).run();
    return (r.meta?.changes ?? 0) > 0;
  }
  const fields: Record<string, string> = { ...sectorFields(edit), ...(summary ? { details: summary } : {}), ...(date ? { occurred_date: date, occurred_at: date } : {}) };
  if (kind === "db") {
    const cols: string[] = [];
    const args: unknown[] = [];
    for (const [k, v] of Object.entries(fields)) {
      if (!(await hasColumn(env, "incidents", k))) continue;
      cols.push(`${k} = ?`);
      args.push(v);
    }
    if (!cols.length) return true;
    const r = await env.DB.prepare(`UPDATE incidents SET ${cols.join(", ")} WHERE id = ?`).bind(...args, id).run();
    return (r.meta?.changes ?? 0) > 0;
  }
  if (kind === "stg") {
    const { occurred_date, occurred_at, ...rest } = fields;
    void occurred_at;
    return patchStaged(env, id, (s) => ({ ...s, ...rest, ...(occurred_date ? { date: occurred_date } : {}) }));
  }
  return false;
}

export async function deletePin(env: Env, ref: string): Promise<boolean> {
  await rejectStagedFor(env, ref).catch(() => 0);
  const [kind, id] = split(ref);
  if (kind === "sit") return !!(await removeSituation(env, id));
  if (kind === "inc") return dismissIncident(env, id);
  if (kind === "db") {
    const r = await env.DB.prepare(`DELETE FROM incidents WHERE id = ?`).bind(id).run();
    return (r.meta?.changes ?? 0) > 0;
  }
  if (kind === "stg") {
    const r = await env.DB.prepare(`UPDATE incident_staging SET status = 'rejected' WHERE id = ?`).bind(id).run();
    return (r.meta?.changes ?? 0) > 0;
  }
  return false;
}

/**
 * The review queue follows the map (13 Dec 2026): what is deleted or folded into another record on the map is
 * rejected from review, and a move or correction is written into its review rows still waiting, so the daily and
 * weekly spreadsheets match what is on the map.
 */
async function stagedKeysFor(env: Env, ref: string): Promise<string[]> {
  const [kind, id] = split(ref);
  if (kind === "sit") {
    const e = await getSituationEvent(env, id).catch(() => null);
    return (e?.ids ?? [id]).map((x) => `sit|${x}`);
  }
  if (kind === "inc") {
    const rows = await env.DB.prepare(`SELECT DISTINCT article_id FROM escalation_reports WHERE incident_id = ?`).bind(id).all<{ article_id: string }>().catch(() => null);
    return (rows?.results ?? []).map((r) => `${r.article_id}|`);
  }
  return [];
}
async function stagedIdsFor(env: Env, ref: string): Promise<string[]> {
  const [kind, id] = split(ref);
  if (kind === "stg") return [id];
  const keys = await stagedKeysFor(env, ref);
  const out: string[] = [];
  for (const k of keys) {
    const rows = await env.DB.prepare(k.endsWith("|") ? `SELECT id FROM incident_staging WHERE status = 'pending' AND dedupe_key LIKE ?` : `SELECT id FROM incident_staging WHERE status = 'pending' AND dedupe_key = ?`)
      .bind(k.endsWith("|") ? `${k}%` : k)
      .all<{ id: string }>()
      .catch(() => null);
    out.push(...(rows?.results ?? []).map((r) => r.id));
  }
  return out;
}
export async function rejectStagedFor(env: Env, ref: string): Promise<number> {
  const ids = await stagedIdsFor(env, ref);
  for (const id of ids) await env.DB.prepare(`UPDATE incident_staging SET status = 'rejected' WHERE id = ? AND status = 'pending'`).bind(id).run().catch(() => null);
  return ids.length;
}
export async function patchStagedFor(env: Env, ref: string, patch: Record<string, unknown>): Promise<number> {
  const [kind] = split(ref);
  if (kind === "stg") return 0;
  const ids = await stagedIdsFor(env, ref);
  for (const id of ids) await patchStaged(env, id, (s) => ({ ...s, ...patch })).catch(() => false);
  return ids.length;
}
