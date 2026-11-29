import { all, first, run, nowIso } from "../db";
import { newId } from "../ids";
import type { Env } from "../bindings";
import { getIncidentsInBox, type IncidentView } from "../escalationIncidents";
import { getHybridEvents } from "./hybridWarfare";
import type { Notification, NotificationSection } from "./notify";

/**
 * Geofences: a point and a distance someone wants watched. Any incident that happens inside the circle, and any
 * located hybrid-warfare report (cable cuts, jamming, drones, sabotage...), is announced on the person's alert
 * channels, with how far from the point and in which direction it happened.
 */

export interface Geofence {
  id: string;
  owner_id: string;
  name: string;
  lat: number;
  lng: number;
  radius_km: number;
  created_at: string;
  updated_at: string;
}

export const MAX_FENCES = 25;
export const MIN_RADIUS_KM = 0.1;
export const MAX_RADIUS_KM = 1000;
/** Hybrid-warfare reports older than this are not news to anyone, so they never trigger an alert. */
const HYBRID_DAYS = 7;
const MAX_SECTIONS = 6;

let ready = new WeakSet<object>();
export function resetGeofenceTableCache(): void {
  ready = new WeakSet();
}
export async function ensureGeofenceTable(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS geofences (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      name TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      radius_km REAL NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  ).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_geofences_owner ON geofences (owner_id)`).run();
  ready.add(env.DB);
}

// ── Geometry ─────────────────────────────────────────────────────────────

const R = 6371.0088;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
/** The compass direction from the first point to the second ("NE"). */
export function compassFrom(aLat: number, aLng: number, bLat: number, bLng: number): string {
  const y = Math.sin(rad(bLng - aLng)) * Math.cos(rad(bLat));
  const x = Math.cos(rad(aLat)) * Math.sin(rad(bLat)) - Math.sin(rad(aLat)) * Math.cos(rad(bLat)) * Math.cos(rad(bLng - aLng));
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return COMPASS[Math.round(deg / 22.5) % 16];
}

/** A box that holds the whole circle, for a quick first cut in the database. */
export function boxAround(lat: number, lng: number, km: number) {
  const dLat = km / 111.32;
  const cos = Math.max(0.01, Math.cos(rad(Math.min(89, Math.abs(lat) + dLat))));
  const dLng = Math.min(180, km / (111.32 * cos));
  return { minLat: Math.max(-90, lat - dLat), maxLat: Math.min(90, lat + dLat), minLon: lng - dLng, maxLon: lng + dLng };
}

export const formatKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);

// ── Storage ──────────────────────────────────────────────────────────────

export async function listGeofences(env: Env, ownerId: string): Promise<Geofence[]> {
  await ensureGeofenceTable(env);
  return all<Geofence>(env.DB, "SELECT * FROM geofences WHERE owner_id = ? ORDER BY created_at", [ownerId]);
}

export async function getGeofence(env: Env, id: string): Promise<Geofence | null> {
  await ensureGeofenceTable(env);
  return first<Geofence>(env.DB, "SELECT * FROM geofences WHERE id = ?", [id]);
}

export async function createGeofence(env: Env, ownerId: string, f: { name: string; lat: number; lng: number; radius_km: number }): Promise<Geofence> {
  await ensureGeofenceTable(env);
  const id = newId();
  const now = nowIso();
  await run(env.DB, "INSERT INTO geofences (id, owner_id, name, lat, lng, radius_km, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)", [id, ownerId, f.name, f.lat, f.lng, f.radius_km, now, now]);
  return (await getGeofence(env, id))!;
}

export async function updateGeofence(env: Env, id: string, patch: Partial<Pick<Geofence, "name" | "lat" | "lng" | "radius_km">>): Promise<Geofence | null> {
  const cur = await getGeofence(env, id);
  if (!cur) return null;
  const next = { ...cur, ...patch };
  await run(env.DB, "UPDATE geofences SET name = ?, lat = ?, lng = ?, radius_km = ?, updated_at = ? WHERE id = ?", [next.name, next.lat, next.lng, next.radius_km, nowIso(), id]);
  return getGeofence(env, id);
}

/** Removes the fence and every alert that watched it. */
export async function deleteGeofence(env: Env, id: string): Promise<void> {
  await ensureGeofenceTable(env);
  try {
    await run(env.DB, "DELETE FROM alert_subscription_seen WHERE subscription_id IN (SELECT id FROM alert_subscriptions WHERE scope = 'geofence' AND query_id = ?)", [id]);
    await run(env.DB, "DELETE FROM alert_subscriptions WHERE scope = 'geofence' AND query_id = ?", [id]);
  } catch {
    // The alert tables may not exist yet; there is then nothing to remove.
  }
  await run(env.DB, "DELETE FROM geofences WHERE id = ?", [id]);
}

// ── What is inside ───────────────────────────────────────────────────────

export interface FenceIncidentHit {
  kind: "incident";
  key: string;
  incident: IncidentView;
  distanceKm: number;
  direction: string;
}
export interface FenceHybridHit {
  kind: "hybrid";
  key: string;
  id: string;
  type: string;
  title: string;
  link: string | null;
  source: string | null;
  place: string | null;
  date: string;
  lat: number;
  lng: number;
  distanceKm: number;
  direction: string;
}
export type FenceHit = FenceIncidentHit | FenceHybridHit;

const HYBRID_LABEL: Record<string, string> = { cables: "Subsea cable or infrastructure", jamming: "GPS jamming or spoofing", cyber: "Cyber attack", influence: "Influence operation", drones: "Drone activity", sabotage: "Sabotage" };

/** Everything currently inside the fence, nearest first. */
export async function fenceHits(env: Env, fence: Pick<Geofence, "lat" | "lng" | "radius_km">): Promise<FenceHit[]> {
  const box = boxAround(fence.lat, fence.lng, fence.radius_km);
  const out: FenceHit[] = [];
  for (const incident of await getIncidentsInBox(env, box)) {
    const d = distanceKm(fence.lat, fence.lng, incident.lat, incident.lon);
    if (d <= fence.radius_km) out.push({ kind: "incident", key: `i:${incident.id}`, incident, distanceKm: d, direction: compassFrom(fence.lat, fence.lng, incident.lat, incident.lon) });
  }
  try {
    const since = new Date(Date.now() - HYBRID_DAYS * 86_400_000).toISOString().slice(0, 10);
    for (const e of await getHybridEvents(env, since)) {
      const d = distanceKm(fence.lat, fence.lng, e.lat, e.lon);
      if (d > fence.radius_km) continue;
      out.push({ kind: "hybrid", key: `h:${e.id}`, id: e.id, type: e.kind, title: e.title, link: e.link, source: e.source, place: e.place, date: e.date, lat: e.lat, lng: e.lon, distanceKm: d, direction: compassFrom(fence.lat, fence.lng, e.lat, e.lon) });
    }
  } catch (err) {
    console.error("[geofence] hybrid events unavailable", err);
  }
  return out.sort((a, b) => a.distanceKm - b.distanceKm);
}

// ── The message ──────────────────────────────────────────────────────────

export type FenceChangeKind = "new" | "escalated";
export interface FenceChange {
  hit: FenceHit;
  kind: FenceChangeKind;
  prevLevel?: string;
}

const RANK: Record<string, number> = { watch: 0, elevated: 1, critical: 2 };
export const hitLevel = (h: FenceHit) => (h.kind === "incident" ? h.incident.level : "watch");

function section(fence: Geofence, c: FenceChange): NotificationSection {
  const where = `${formatKm(c.hit.distanceKm)} ${c.hit.direction} of ${fence.name}`;
  if (c.hit.kind === "incident") {
    const i = c.hit.incident;
    const place = i.locationLabel ? `${i.locationLabel}, ${i.countryName}` : i.countryName;
    const lead = c.kind === "escalated" ? `Raised from ${c.prevLevel} to ${i.level}` : `New ${i.level} incident`;
    const approx = i.geoPrecision === "region" ? " Located only to the region, so the distance is approximate." : "";
    return {
      heading: `${i.level.toUpperCase()} · ${place} · ${where}`,
      changed: `${lead}, ${where}. ${i.headline.replace(/\.$/, "")}.${i.summary ? ` ${i.summary}` : ""}${approx}`.replace(/\s+/g, " ").trim(),
      analysis: [i.assessment, i.outlook ? `Outlook: ${i.outlook}` : ""].filter(Boolean).join(" ").replace(/\s*\[\d+\]/g, "").trim(),
      links: i.sources.slice(0, 4).map((s) => ({ title: s.title ?? s.domain, url: s.url, source: s.domain })),
      incidentId: i.id,
    };
  }
  const h = c.hit;
  return {
    heading: `${(HYBRID_LABEL[h.type] ?? "Hybrid activity").toUpperCase()} · ${h.place ?? where}`,
    changed: `${HYBRID_LABEL[h.type] ?? "Hybrid activity"} reported ${where}${h.date ? ` on ${h.date.slice(0, 10)}` : ""}: ${h.title}`,
    analysis: "",
    links: h.link ? [{ title: h.title, url: h.link, source: h.source }] : [],
  };
}

export function buildGeofenceNotification(fence: Geofence, changes: FenceChange[], testing = false): Notification {
  const sorted = [...changes].sort((a, b) => RANK[hitLevel(b.hit)] - RANK[hitLevel(a.hit)] || a.hit.distanceKm - b.hit.distanceKm);
  const shown = sorted.slice(0, MAX_SECTIONS);
  const more = sorted.length - shown.length;
  const top = sorted[0];
  const topLevel = hitLevel(top.hit);
  const nearest = Math.min(...sorted.map((c) => c.hit.distanceKm));
  return {
    subject: `${testing ? "[Test] " : ""}[${topLevel.toUpperCase()}] Geofence ${fence.name}: ${sorted.length === 1 ? "1 incident" : `${sorted.length} incidents`} within ${formatKm(fence.radius_km)}`,
    overview: `${sorted.length === 1 ? "Something has happened" : `${sorted.length} things have happened`} inside your geofence "${fence.name}" (${formatKm(fence.radius_km)} around ${fence.lat.toFixed(4)}, ${fence.lng.toFixed(4)}). The nearest is ${formatKm(nearest)} from the centre.${more > 0 ? ` The ${shown.length} most serious are below; ${more} more are on the map.` : ""}`,
    sections: shown.map((c) => section(fence, c)),
    links: [],
    footer: "The Lens · Afrilens Consulting. Manage geofences in the map's Draw tools.",
  };
}
