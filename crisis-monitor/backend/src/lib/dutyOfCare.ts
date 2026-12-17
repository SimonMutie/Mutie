import type { Env } from "../bindings";
import { all, first, run, nowIso } from "../db";
import { newId } from "../ids";
import { ensureStagingTable } from "../incidentStaging";
import { notify } from "./notifications";
import { addRemoteMedia } from "./incidentMedia";

/**
 * The link between The Lens and Vigilens, the duty of care service (repo folder `vigilens/`, its own Worker and its
 * own D1 database, so staff names, positions and SOS history never sit in the Lens database or behind any
 * published link).
 *
 * The Lens is the duty officers' console: it signs people in, then calls Vigilens's console routes with the shared
 * key and the signed-in person (who Vigilens maps to their organisation). Every five minutes it also collects:
 *  - field incident reports, into the incident review queue (incident_staging) as pending rows, so an analyst
 *    checks them exactly like machine-collected incidents before anything reaches the incident database;
 *  - urgent events (SOS, help requests, missed check-ins, field reports), into the notification bell of the
 *    Lens admins and of the logins of the organisation concerned. Duty officers also get these by SMS from
 *    Vigilens straight away; the bell is the record in The Lens.
 *
 * Configured by VIGILENS_LINK_KEY plus either the VIGILENS service binding or VIGILENS_URL. Unconfigured, every
 * Duty of Care route answers that it isn't connected, and the collection does nothing.
 */

export function vigilensConfigured(env: Env): boolean {
  return !!env.VIGILENS_LINK_KEY && !!(env.VIGILENS || env.VIGILENS_URL);
}

export interface LensUserHeader {
  id: string; name: string; role: "admin" | "client"; clientId: string | null; clientName: string | null; clientAdmin: boolean; readOnly: boolean;
}

/** The signed-in person as Vigilens needs them, base64 (UTF-8 safe) for the X-Lens-User header. */
export function encodeLensUser(u: LensUserHeader): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(u))));
}

export async function vigilensFetch(env: Env, path: string, init: RequestInit & { lensUser?: LensUserHeader } = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${(env.VIGILENS_LINK_KEY || "").trim()}`);
  if (init.lensUser) headers.set("X-Lens-User", encodeLensUser(init.lensUser));
  const req = { ...init, headers };
  delete (req as { lensUser?: unknown }).lensUser;
  if (env.VIGILENS) return env.VIGILENS.fetch(`https://vigilens${path}`, req);
  return fetch(`${env.VIGILENS_URL!.replace(/\/$/, "")}${path}`, req);
}

async function getState(env: Env, key: string): Promise<string | null> {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS lens_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)`).run();
  return (await first<{ value: string }>(env.DB, `SELECT value FROM lens_state WHERE key = ?`, [key]))?.value ?? null;
}
async function setState(env: Env, key: string, value: string): Promise<void> {
  await run(env.DB, `INSERT INTO lens_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [key, value]);
}

interface FieldIncident {
  id: number; occurred_at: number; received_at: number; lat: number | null; lon: number | null; tactic_code: string; actor: string;
  killed: number | null; injured: number | null; kidnapped: number | null; details: string; channels: string; reporter: string; base: string;
  org: string; lens_client_id: string | null;
  coded: { tactic: string; operation: string; sector: string; sectorCode: string; opCode: string } | null;
}

const CHANNEL: Record<string, string> = { internet: "internet", sms: "SMS", sat: "satellite", mesh: "mesh radio + satellite", email: "satellite messenger", voice: "voice/radio relay", "sms-plain": "SMS", p2p: "phone mesh" };

/** East Africa Time (UTC+3, no daylight saving): the day and time a field report gives. */
function eat(ms: number): { date: string; time: string } {
  const iso = new Date(ms + 3 * 3_600_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** A field report as a row of the analyst's incident sheet. Only what the reporter gave is filled; the rest is left for review. */
export function fieldIncidentRow(f: FieldIncident): Record<string, unknown> {
  const { date, time } = eat(f.occurred_at);
  const via = f.channels.split(",").map((c) => CHANNEL[c] || c).join(", ");
  return {
    date, time, country: null, province: null, county: null, district: null, city: f.base || null, suburb: null, precise_location: null,
    latitude: f.lat, longitude: f.lon,
    sector: f.coded?.sector ?? null, actor: f.actor || null, operation: f.coded?.operation ?? null, tactic: f.coded?.tactic ?? null,
    tactic_code: f.coded ? f.tactic_code : null,
    severity: null, target: null, interest_group: null, actual_main_victim: null, intended_primary_target: null,
    // The incident text can end up in the shared incident database, seen by every client: it never names the
    // reporter or their organisation. Those are on the review row's source title, which only Lens admins see.
    details: `${f.details}${f.details ? " " : ""}(Field report, sent by ${via}.${f.lat == null ? " No GPS position: the place is in the report." : ""})`,
    total_killed: f.killed, total_injured: f.injured, kidnappings_civilian: f.kidnapped,
    civilian_death_child: null, civilian_death_female: null, civilian_death_male: null, civilian_death_unknown: null,
    civilian_injury_female: null, civilian_injury_male: null, civilian_injury_unknown: null, kidnappings_ngo: null,
    source_type: "Field report (Vigilens)", reliability: "Eyewitness / staff report",
  };
}

async function collectIncidents(env: Env): Promise<number> {
  const cursor = Number((await getState(env, "vigilens_incident_cursor")) || 0);
  const res = await vigilensFetch(env, `/api/lens/incidents?after=${cursor}`);
  if (!res.ok) throw new Error(`Vigilens answered ${res.status}`);
  const { incidents } = (await res.json()) as { incidents: FieldIncident[] };
  if (!incidents.length) return 0;
  await ensureStagingTable(env);
  const now = nowIso();
  for (const f of incidents) {
    const row = fieldIncidentRow(f);
    await run(
      env.DB,
      `INSERT OR IGNORE INTO incident_staging (id, batch_date, dedupe_key, status, row_json, source_url, source_title, source_domain, confidence, geo_precision, quote, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [newId(), now.slice(0, 10), `vigilens|${f.id}`, "pending", JSON.stringify(row), null, `Field report — ${f.reporter} (${f.org})`, "Vigilens field report",
        "field report", f.lat != null ? "gps" : "none", f.details || null, now]
    );
  }
  await setState(env, "vigilens_incident_cursor", String(Math.max(...incidents.map((f) => f.id))));
  return incidents.length;
}

/** Photos, videos and voice notes on field reports: listed against the report's review row (the files stay in Vigilens). */
async function collectMedia(env: Env): Promise<number> {
  const [since, after] = ((await getState(env, "vigilens_media_cursor")) || "0:0").split(":").map(Number);
  const res = await vigilensFetch(env, `/api/lens/media?since=${since}&after=${after}`);
  if (!res.ok) throw new Error(`Vigilens answered ${res.status}`);
  const { media } = (await res.json()) as { media: { id: number; kind: string; mime: string; name: string; size: number; incidentId: number; linkedAt: number }[] };
  if (!media.length) return 0;
  let n = 0;
  for (const m of media) {
    const stg = await first<{ id: string }>(env.DB, `SELECT id FROM incident_staging WHERE dedupe_key = ?`, [`vigilens|${m.incidentId}`]);
    if (!stg) continue;
    await addRemoteMedia(env, `stg:${stg.id}`, `vg:${m.id}`, m);
    n++;
  }
  const last = media[media.length - 1];
  await setState(env, "vigilens_media_cursor", `${last.linkedAt}:${last.id}`);
  return n;
}

interface UrgentEvent { id: number; kind: string; detail: string; created_at: number; lens_client_id: string | null; org: string }
const TITLE: Record<string, string> = {
  sos: "SOS — Duty of Care", help: "Help requested — Duty of Care", missed: "Missed check-in — Duty of Care",
  "sos-reminder": "SOS still unacknowledged — Duty of Care", incident: "Field incident report",
};

async function collectUrgent(env: Env): Promise<number> {
  const saved = await getState(env, "vigilens_urgent_cursor");
  const res = await vigilensFetch(env, `/api/lens/urgent?after=${saved ?? 0}`);
  if (!res.ok) throw new Error(`Vigilens answered ${res.status}`);
  const { events, latest } = (await res.json()) as { events: UrgentEvent[]; latest: number };
  // First connection: start from now rather than ringing every bell with history.
  if (saved === null) {
    await setState(env, "vigilens_urgent_cursor", String(latest));
    return 0;
  }
  if (!events.length) return 0;
  const admins = await all<{ id: string }>(env.DB, `SELECT id FROM users WHERE role = 'admin' AND (disabled IS NULL OR disabled = 0)`);
  for (const e of events) {
    const members = e.lens_client_id && e.lens_client_id !== "house"
      ? await all<{ id: string }>(env.DB, `SELECT id FROM users WHERE client_id = ? AND (disabled IS NULL OR disabled = 0)`, [e.lens_client_id])
      : [];
    const to = new Set([...admins, ...members].map((u) => u.id));
    for (const userId of to) {
      await notify(env, userId, { kind: "duty_of_care", title: TITLE[e.kind] || "Duty of Care", body: `${e.org}: ${e.detail}`.slice(0, 600), linkKind: "duty-of-care", linkId: String(e.id) });
    }
  }
  await setState(env, "vigilens_urgent_cursor", String(Math.max(...events.map((e) => e.id))));
  return events.length;
}

/** Run from the five-minute cron. Never throws: a Vigilens outage must not disturb the rest of the tick. */
export async function syncDutyOfCare(env: Env): Promise<void> {
  if (!vigilensConfigured(env)) return;
  try {
    const n = await collectIncidents(env);
    if (n) console.log(`[duty-of-care] staged ${n} field reports for review`);
  } catch (err) {
    console.error("[duty-of-care] field report collection failed", err);
  }
  try {
    await collectMedia(env);
  } catch (err) {
    console.error("[duty-of-care] field report media collection failed", err);
  }
  try {
    await collectUrgent(env);
  } catch (err) {
    console.error("[duty-of-care] urgent event collection failed", err);
  }
  // Share the Lens's MapTiler key, so the alert maps on staff phones use the same basemaps.
  try {
    const row = await env.DB.prepare("SELECT api_key FROM map_provider_keys WHERE provider = 'maptiler'").first<{ api_key: string | null }>().catch(() => null);
    const key = env.MAPTILER_KEY || row?.api_key;
    if (key) await vigilensFetch(env, "/api/lens/map-key", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ maptiler: key }) });
  } catch (err) {
    console.error("[duty-of-care] sharing the map key failed", err);
  }
}

/** Great-circle distance in km. */
export function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(bLat - aLat), dLon = r(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
