import type { Env } from './lib';

/**
 * The database creates itself on first use, the same way The Lens's tables do, so a deploy through Cloudflare's
 * Git-connected Workers Builds needs no separate migration step. Every statement is idempotent.
 * All times are ms since epoch.
 */
const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS orgs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    lens_client_id TEXT UNIQUE,                     -- the Lens client organisation this is; 'house' = Afrilens itself
    duty_phones TEXT NOT NULL DEFAULT '',           -- E.164 numbers SMSed on SOS, help, missed check-ins, serious field incidents
    board_key TEXT,
    board_sms INTEGER NOT NULL DEFAULT 1,           -- 0 off, 1 staff without the app, 2 everyone
    created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS staff (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    org_id INTEGER NOT NULL REFERENCES orgs(id),
    name TEXT NOT NULL, role TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', sat_imei TEXT NOT NULL DEFAULT '',
    base TEXT NOT NULL DEFAULT '', kit TEXT NOT NULL DEFAULT '', checkin_interval_min INTEGER NOT NULL DEFAULT 240,
    active INTEGER NOT NULL DEFAULT 1,
    device_id INTEGER UNIQUE, device_secret TEXT, device_token TEXT UNIQUE, enroll_code TEXT UNIQUE,
    last_seq INTEGER, last_status TEXT, last_contact_at INTEGER, last_sent_at INTEGER, last_lat REAL, last_lon REAL,
    last_channel TEXT, sos_acked_at INTEGER, overdue_flagged_at INTEGER, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS staff_org ON staff(org_id)`,
  `CREATE INDEX IF NOT EXISTS staff_phone ON staff(phone)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, seq INTEGER NOT NULL, type TEXT NOT NULL,
    lat REAL, lon REAL, sent_at INTEGER NOT NULL, received_at INTEGER NOT NULL, channels TEXT NOT NULL, UNIQUE (staff_id, seq))`,
  `CREATE INDEX IF NOT EXISTS messages_org_time ON messages(org_id, received_at)`,
  `CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, kind TEXT NOT NULL, staff_id INTEGER, body TEXT NOT NULL,
    created_by TEXT, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS alerts_org ON alerts(org_id, id)`,
  // The area an HQ alert is about (optional): shown on the phone's alert map, carried in the alert's mesh code too.
  `CREATE TABLE IF NOT EXISTS alert_places (
    alert_id INTEGER PRIMARY KEY, lat REAL NOT NULL, lon REAL NOT NULL, radius_km REAL NOT NULL, label TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, alert_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, channel TEXT NOT NULL,
    status TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS deliveries_alert ON deliveries(alert_id)`,
  `CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, staff_id INTEGER, kind TEXT NOT NULL, detail TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS events_org ON events(org_id, id)`,
  `CREATE TABLE IF NOT EXISTS board_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, device_id INTEGER NOT NULL, staff_id INTEGER, author TEXT NOT NULL,
    body TEXT NOT NULL, seq INTEGER NOT NULL, sent_at INTEGER NOT NULL, received_at INTEGER NOT NULL, packet TEXT NOT NULL,
    channels TEXT NOT NULL, source_imei TEXT NOT NULL DEFAULT '', UNIQUE (org_id, device_id, seq, sent_at))`,
  `CREATE INDEX IF NOT EXISTS board_org ON board_notes(org_id, id)`,
  `CREATE TABLE IF NOT EXISTS field_incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, seq INTEGER NOT NULL,
    occurred_at INTEGER NOT NULL, received_at INTEGER NOT NULL, lat REAL, lon REAL,
    tactic_code TEXT NOT NULL DEFAULT '', actor TEXT NOT NULL DEFAULT '', killed INTEGER, injured INTEGER, kidnapped INTEGER,
    details TEXT NOT NULL DEFAULT '', channels TEXT NOT NULL, packet TEXT NOT NULL, UNIQUE (staff_id, seq, occurred_at))`,
  `CREATE INDEX IF NOT EXISTS field_incidents_org ON field_incidents(org_id, id)`,
  `CREATE TABLE IF NOT EXISTS push_vapid (id INTEGER PRIMARY KEY CHECK (id = 1), public_key TEXT NOT NULL, private_key TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  // SOS escalation matrix: per organisation, the ladder of who is told after how long without an acknowledgement.
  `CREATE TABLE IF NOT EXISTS escalation_matrix (
    org_id INTEGER NOT NULL, level INTEGER NOT NULL, after_min INTEGER NOT NULL, title TEXT NOT NULL, who TEXT NOT NULL DEFAULT '',
    phones TEXT NOT NULL DEFAULT '', actions TEXT NOT NULL DEFAULT '', for_help INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (org_id, level))`,
  // One open alarm (SOS or help) per person: when it started and how far up the ladder it has gone.
  `CREATE TABLE IF NOT EXISTS alarm_state (
    staff_id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, kind TEXT NOT NULL, started_at INTEGER NOT NULL, level INTEGER NOT NULL DEFAULT 1,
    notified_at INTEGER, acked_at INTEGER)`,
  // Photos, videos and voice notes for field reports, uploaded by the phone when it has internet (see media.ts).
  `CREATE TABLE IF NOT EXISTS field_media (
    id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, seq INTEGER NOT NULL, occurred_at INTEGER NOT NULL,
    kind TEXT NOT NULL, mime TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL, created_at INTEGER NOT NULL,
    incident_id INTEGER, linked_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS field_media_report ON field_media(staff_id, seq, occurred_at)`,
  `CREATE INDEX IF NOT EXISTS field_media_incident ON field_media(incident_id)`,
  `CREATE INDEX IF NOT EXISTS field_media_linked ON field_media(linked_at, id)`,
  `CREATE TABLE IF NOT EXISTS field_media_chunks (media_id INTEGER NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (media_id, n))`,
  `CREATE TABLE IF NOT EXISTS push_subs (staff_id INTEGER PRIMARY KEY, sub TEXT NOT NULL, updated_at INTEGER NOT NULL)`,
];

let ready: Promise<void> | null = null;
export function ensureSchema(env: Env): Promise<void> {
  if (!ready) {
    ready = env.DB.batch(STATEMENTS.map((s) => env.DB.prepare(s))).then(() => undefined).catch((e) => { ready = null; throw e; });
  }
  return ready;
}
