import type { Env } from "../bindings";
import { all, first, nowIso, run } from "../db";
import { newId } from "../ids";
import { getMapIncidents, getSituationEvents, liveReportsByIncident, type IncidentView } from "../escalationIncidents";
import { evaluateProfile, readProfile, type EscalationProfile, type ProfileDecision, type ProfileSubject } from "./escalationProfile";
import { isFreshEvent } from "./freshness";

/**
 * Each client's own escalation (14 Dec 2026). A client with a stored profile (lib/escalationProfile.ts) gets its own
 * alerts — raised, upgraded and resolved by its profile every cycle, delivered only to its own users — and sees the
 * map's escalation levels by its profile. A client with no profile sees the platform's alerts and levels, as before.
 * Afrilens admins always see the platform's.
 */

const ready = new WeakSet<object>();
export async function ensureProfileTables(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS escalation_profiles (client_id TEXT PRIMARY KEY, profile TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT)`
  ).run();
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS client_alert_state (client_id TEXT NOT NULL, subject_key TEXT NOT NULL, level TEXT NOT NULL, alert_id TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (client_id, subject_key))`
  ).run();
  try {
    await env.DB.prepare(`ALTER TABLE alerts ADD COLUMN client_id TEXT`).run();
  } catch {
    /* already there */
  }
  ready.add(env.DB);
}

export async function getStoredProfile(env: Env, clientId: string): Promise<EscalationProfile | null> {
  await ensureProfileTables(env);
  const row = await first<{ profile: string }>(env.DB, `SELECT profile FROM escalation_profiles WHERE client_id = ?`, [clientId]);
  return row ? readProfile(row.profile) : null;
}

export async function saveProfile(env: Env, clientId: string, profile: EscalationProfile, userId: string): Promise<void> {
  await ensureProfileTables(env);
  await run(
    env.DB,
    `INSERT INTO escalation_profiles (client_id, profile, updated_at, updated_by) VALUES (?,?,?,?)
     ON CONFLICT(client_id) DO UPDATE SET profile = excluded.profile, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    [clientId, JSON.stringify(profile), nowIso(), userId]
  );
}

/** Back to the platform's rules: the profile and the client's own alerts go. */
export async function clearProfile(env: Env, clientId: string): Promise<void> {
  await ensureProfileTables(env);
  await run(env.DB, `DELETE FROM escalation_profiles WHERE client_id = ?`, [clientId]);
  await run(env.DB, `UPDATE alerts SET resolved_at = ? WHERE client_id = ? AND resolved_at IS NULL`, [nowIso(), clientId]);
  await run(env.DB, `DELETE FROM client_alert_state WHERE client_id = ?`, [clientId]);
}

/** The client a login belongs to (null for Afrilens admins and logins outside any client). */
export async function clientOfUser(env: Env, userId: string, role: string): Promise<string | null> {
  if (role === "admin") return null;
  const row = await first<{ client_id: string | null }>(env.DB, `SELECT client_id FROM users WHERE id = ?`, [userId]).catch(() => null);
  return row?.client_id ?? null;
}

/** The profile a login sees the map and alerts by: its client's stored one, or null (the platform's rules). */
export async function profileForUser(env: Env, userId: string, role: string): Promise<{ clientId: string; profile: EscalationProfile } | null> {
  const clientId = await clientOfUser(env, userId, role);
  if (!clientId) return null;
  const profile = await getStoredProfile(env, clientId);
  return profile ? { clientId, profile } : null;
}

/** An incident as the profile reads it. */
function incidentSubject(i: IncidentView, reports: Awaited<ReturnType<typeof liveReportsByIncident>> extends Map<string, infer R> ? R : never): ProfileSubject {
  return {
    countryCode: i.countryCode,
    lat: i.lat,
    lon: i.lon,
    reports: reports.map((r) => ({
      sourceKey: r.domain,
      indicators: r.indicators.map((x) => x.id),
      fatalities: r.fatalities,
      trajectory: r.trajectory,
      confidence: r.confidence,
      masterCategory: r.masterCategory ?? null,
      incidentType: r.incidentType ?? null,
      text: [r.whatHappened, r.actors.join("; ")].join("\n"),
    })),
  };
}

const LEVEL_RANK: Record<string, number> = { none: 0, watch: 1, elevated: 2, critical: 3 };

/** The map's incidents with the levels a client's profile gives them (an incident that does not reach Watch is left
 *  at Watch: it is still a real event). */
export async function relevelIncidents(env: Env, incidents: IncidentView[], profile: EscalationProfile): Promise<(IncidentView & { aidWorkers?: boolean; abduction?: boolean; sound?: string })[]> {
  const reports = await liveReportsByIncident(env, incidents.map((i) => i.id));
  return incidents.map((i) => {
    const list = reports.get(i.id) ?? [];
    if (!list.length) return i;
    const d = evaluateProfile(profile, incidentSubject(i, list));
    const level = (d.level === "none" ? "watch" : d.level) as IncidentView["level"];
    return { ...i, level, criteriaMet: d.criteriaMet.length ? d.criteriaMet : i.criteriaMet, aidWorkers: d.aidWorkers, abduction: d.abduction, sound: d.sound };
  });
}

async function liveFeed(env: Env, ownerIds: string[], payload: unknown): Promise<void> {
  const id = env.LIVE_FEED.idFromName("global");
  await env.LIVE_FEED.get(id).fetch("http://live-feed/broadcast", { method: "POST", body: JSON.stringify({ type: "alert", payload, ownerIds }) });
}

interface Subject {
  key: string;
  decision: ProfileDecision;
  fresh: boolean;
  title: string;
  description: string;
  geoLabel: string;
  lat: number;
  lon: number;
  snapshot: Record<string, unknown>;
}

/** Every cycle: each client's alerts by its own profile. */
export async function runClientAlerts(env: Env): Promise<{ clients: number; raised: number; resolved: number }> {
  await ensureProfileTables(env);
  const out = { clients: 0, raised: 0, resolved: 0 };
  const profiles = await all<{ client_id: string; profile: string }>(env.DB, `SELECT client_id, profile FROM escalation_profiles`);
  if (!profiles.length) return out;

  const incidents = await getMapIncidents(env);
  const reports = await liveReportsByIncident(env, incidents.map((i) => i.id));
  const events = await getSituationEvents(env, 3);

  for (const p of profiles) {
    out.clients++;
    const profile = readProfile(p.profile);
    const users = (await all<{ id: string }>(env.DB, `SELECT id FROM users WHERE client_id = ? AND COALESCE(disabled, 0) = 0`, [p.client_id]).catch(() => [])).map((u) => u.id);
    const subjects: Subject[] = [];
    for (const i of incidents) {
      const list = reports.get(i.id);
      if (!list?.length) continue;
      const d = evaluateProfile(profile, incidentSubject(i, list));
      subjects.push({
        key: `inc:${i.id}`,
        decision: d,
        fresh: isFreshEvent(i.lastEventDate ?? ""),
        title: i.headline,
        description: [i.summary, d.criteriaMet.length ? `Flagged for you because: ${d.criteriaMet.join(" ")}` : ""].filter(Boolean).join("\n\n"),
        geoLabel: i.locationLabel ? `${i.locationLabel}, ${i.countryName}` : `${i.countryName} (location not specified in reporting)`,
        lat: i.lat,
        lon: i.lon,
        snapshot: { incidentId: i.id, sourceCount: i.sources.length, fatalitiesMax: i.fatalitiesMax, geoPrecision: i.geoPrecision },
      });
    }
    for (const e of events) {
      const d = evaluateProfile(profile, {
        countryCode: e.countryCode,
        lat: e.lat,
        lon: e.lon,
        reports: e.sources.map((s) => ({
          sourceKey: s.domain,
          indicators: [],
          fatalities: e.deaths,
          trajectory: "unclear" as const,
          confidence: "medium" as const,
          masterCategory: e.masterCategory ?? null,
          incidentType: e.incidentType ?? null,
          text: e.summary,
        })),
      });
      const lead = [...e.ids].sort()[0];
      subjects.push({
        key: `sit:${lead}`,
        decision: d,
        fresh: isFreshEvent(e.lastDate),
        title: e.summary.split(/(?<=[.!?])\s/)[0].slice(0, 160),
        description: [e.summary, d.criteriaMet.length ? `Flagged for you because: ${d.criteriaMet.join(" ")}` : ""].filter(Boolean).join("\n\n"),
        geoLabel: e.place ? `${e.place}, ${e.countryName}` : `${e.countryName} (location not specified in reporting)`,
        lat: e.lat,
        lon: e.lon,
        snapshot: { situationId: `sit:${lead}`, sourceCount: e.outlets, fatalitiesMax: e.deaths },
      });
    }

    const state = new Map(
      (await all<{ subject_key: string; level: string; alert_id: string | null }>(env.DB, `SELECT subject_key, level, alert_id FROM client_alert_state WHERE client_id = ?`, [p.client_id])).map((r) => [r.subject_key, r])
    );
    const seen = new Set<string>();
    for (const s of subjects) {
      seen.add(s.key);
      const was = state.get(s.key);
      const level = s.decision.level;
      if (level === "elevated" || level === "critical") {
        if (was && LEVEL_RANK[was.level] >= LEVEL_RANK[level]) continue;
        if (!s.fresh && !was) continue; // only today's events raise a new alert, as on the platform
        if (was?.alert_id) await run(env.DB, `UPDATE alerts SET resolved_at = ? WHERE id = ? AND resolved_at IS NULL`, [nowIso(), was.alert_id]);
        const label = level === "critical" ? "Critical" : "Elevated";
        const title = `${label}${s.decision.aidWorkers ? " · Aid workers" : ""}: ${s.title}`.slice(0, 300);
        const snapshot = {
          ...s.snapshot,
          clientId: p.client_id,
          criteriaMet: s.decision.criteriaMet,
          matched: s.decision.matched,
          aidWorkers: s.decision.aidWorkers || s.decision.sound === "aid",
          abduction: s.decision.abduction,
          sound: s.decision.sound,
        };
        const id = newId();
        const rows = await all<Record<string, unknown>>(
          env.DB,
          `INSERT INTO alerts (id, query_id, level, title, description, metric_snapshot, geo_label, geo_lat, geo_lng, created_at, client_id) VALUES (?,NULL,?,?,?,?,?,?,?,?,?) RETURNING *`,
          [id, level, title, s.description.slice(0, 4000), JSON.stringify(snapshot), s.geoLabel, s.lat, s.lon, nowIso(), p.client_id]
        ).catch(() => []);
        await run(
          env.DB,
          `INSERT INTO client_alert_state (client_id, subject_key, level, alert_id, updated_at) VALUES (?,?,?,?,?)
           ON CONFLICT(client_id, subject_key) DO UPDATE SET level = excluded.level, alert_id = excluded.alert_id, updated_at = excluded.updated_at`,
          [p.client_id, s.key, level, id, nowIso()]
        );
        out.raised++;
        if (rows[0] && users.length) await liveFeed(env, users, { ...rows[0], metric_snapshot: snapshot }).catch(() => null);
      } else if (was) {
        if (was.alert_id) await run(env.DB, `UPDATE alerts SET resolved_at = ? WHERE id = ? AND resolved_at IS NULL`, [nowIso(), was.alert_id]);
        await run(env.DB, `DELETE FROM client_alert_state WHERE client_id = ? AND subject_key = ?`, [p.client_id, s.key]);
        out.resolved++;
      }
    }
    // Incidents gone from the map (lapsed, merged, deleted): their alerts close.
    for (const [key, was] of state) {
      if (seen.has(key)) continue;
      if (was.alert_id) await run(env.DB, `UPDATE alerts SET resolved_at = ? WHERE id = ? AND resolved_at IS NULL`, [nowIso(), was.alert_id]);
      await run(env.DB, `DELETE FROM client_alert_state WHERE client_id = ? AND subject_key = ?`, [p.client_id, key]);
      out.resolved++;
    }
  }
  if (out.raised || out.resolved) console.log("[client alerts]", JSON.stringify(out));
  return out;
}

/** The incidents a client's profile flags (Elevated or Critical), for its email and push subscriptions. */
export async function clientFlaggedIncidents(env: Env, profile: EscalationProfile): Promise<IncidentView[]> {
  const relevelled = await relevelIncidents(env, await getMapIncidents(env), profile);
  return relevelled.filter((i) => i.level === "elevated" || i.level === "critical");
}

/** Which alerts a login's escalation feed shows: its client's own, when it has a profile; else the platform's. */
export async function alertScopeFor(env: Env, userId: string, role: string): Promise<{ sql: string; params: unknown[] }> {
  await ensureProfileTables(env);
  if (role === "admin") return { sql: "a.client_id IS NULL", params: [] };
  const mine = await profileForUser(env, userId, role);
  return mine ? { sql: "a.client_id = ?", params: [mine.clientId] } : { sql: "a.client_id IS NULL", params: [] };
}

export { LEVEL_RANK };
