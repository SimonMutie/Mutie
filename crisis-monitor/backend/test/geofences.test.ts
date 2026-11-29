import { describe, expect, it } from "vitest";
import { geofencesRouter } from "../src/routes/geofences";
import { alertSubscriptionsRouter } from "../src/routes/alertSubscriptions";
import { createSessionToken } from "../src/auth";
import { boxAround, buildGeofenceNotification, compassFrom, distanceKm, fenceHits, resetGeofenceTableCache, type Geofence } from "../src/lib/geofences";
import { detectFenceChanges, resetAlertTableCheck } from "../src/lib/alertDelivery";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

const today = new Date().toISOString().slice(0, 10);

function setup() {
  resetGeofenceTableCache();
  resetAlertTableCheck();
  const d1 = fakeD1();
  d1.db.exec(`CREATE TABLE escalation_incidents (id TEXT PRIMARY KEY, country_code TEXT, country_name TEXT, location_label TEXT, lat REAL, lon REAL, geo_precision TEXT, level TEXT, status TEXT, headline TEXT, summary TEXT, assessment TEXT, outlook TEXT, caveats TEXT, detail TEXT, synthesis_model TEXT, first_event_date TEXT, last_event_date TEXT, updated_at TEXT);
    CREATE TABLE hybrid_events (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, link TEXT, source TEXT, place TEXT, lat REAL NOT NULL, lon REAL NOT NULL, date TEXT NOT NULL, created_at TEXT NOT NULL);`);
  const ins = d1.db.prepare(`INSERT INTO escalation_incidents (id, country_code, country_name, location_label, lat, lon, geo_precision, level, status, headline, summary, detail, last_event_date, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const detail = JSON.stringify({ reportCount: 2, sources: [{ url: "https://news.example/a", domain: "news.example", title: "Clashes" }] });
  // Around Nairobi (-1.2864, 36.8172): Thika is about 40 km north-east, Nakuru about 120 km north-west.
  ins.run("thika", "KE", "Kenya", "Thika", -1.0333, 37.0693, "place", "watch", "active", "Clashes in Thika", "Two killed.", detail, today, today);
  ins.run("nakuru", "KE", "Kenya", "Nakuru", -0.3031, 36.08, "place", "critical", "active", "Riots in Nakuru", "", detail, today, today);
  ins.run("country", "KE", "Kenya", null, -1.29, 36.82, "country", "critical", "active", "Unrest across Kenya", "", detail, today, today);
  ins.run("old", "KE", "Kenya", "Westlands", -1.26, 36.8, "place", "critical", "expired", "Old", "", detail, today, today);
  d1.db.prepare(`INSERT INTO hybrid_events VALUES (?,?,?,?,?,?,?,?,?,?)`).run("j1", "drones", "Drones seen over JKIA", "https://x", "Wire", "Embakasi", -1.32, 36.92, today, today);
  const env = { DB: d1.DB, SESSION_SECRET: "s" } as unknown as Env;
  return { d1, env };
}
const auth = async (id: string, role: "admin" | "client" = "client") => ({ Authorization: `Bearer ${await createSessionToken(id, role, "s")}`, "Content-Type": "application/json" });
const fence: Geofence = { id: "f", owner_id: "u", name: "Nairobi office", lat: -1.2864, lng: 36.8172, radius_km: 60, created_at: "", updated_at: "" };

describe("geofences", () => {
  it("measures distance and direction", () => {
    expect(distanceKm(-1.2864, 36.8172, -4.0435, 39.6682)).toBeGreaterThan(430);
    expect(distanceKm(-1.2864, 36.8172, -4.0435, 39.6682)).toBeLessThan(450);
    expect(compassFrom(-1.2864, 36.8172, -1.0333, 37.0693)).toBe("NE");
    const b = boxAround(0, 0, 111.32);
    expect(b.maxLat).toBeCloseTo(1, 3);
  });

  it("finds what is inside the circle, nearest first, leaving out country-level points and cleared incidents", async () => {
    const { env } = setup();
    const hits = await fenceHits(env, fence);
    expect(hits.map((h) => h.key)).toEqual(["h:j1", "i:thika"]);
    expect((await fenceHits(env, { ...fence, radius_km: 150 })).map((h) => h.key)).toEqual(["h:j1", "i:thika", "i:nakuru"]);
  });

  it("announces only what is new or raised, and hybrid reports only to those who asked for everything", async () => {
    const { env } = setup();
    const hits = await fenceHits(env, { ...fence, radius_km: 150 });
    expect(detectFenceChanges(hits, new Map(), "any").length).toBe(3);
    expect(detectFenceChanges(hits, new Map(), "elevated").map((c) => c.hit.key)).toEqual(["i:nakuru"]);
    const seen = new Map([["h:j1", { level: "watch", report_count: 0 }], ["i:thika", { level: "watch", report_count: 2 }], ["i:nakuru", { level: "elevated", report_count: 2 }]]);
    expect(detectFenceChanges(hits, seen, "any")).toMatchObject([{ kind: "escalated", prevLevel: "elevated" }]);
    const n = buildGeofenceNotification(fence, detectFenceChanges(hits, new Map(), "any"));
    expect(n.subject).toBe("[CRITICAL] Geofence Nairobi office: 3 incidents within 60 km");
    expect(n.sections[0].heading).toContain("Nakuru");
    expect(n.sections.find((s) => s.incidentId === "thika")?.changed).toMatch(/^New watch incident, \d+ km NE of Nairobi office\./);
  });

  it("keeps each person's fences to themselves and lets them watch only their own", async () => {
    const { env } = setup();
    const me = await auth("u1");
    const res = await geofencesRouter.request("/", { method: "POST", headers: me, body: JSON.stringify({ name: "Nairobi office", lat: -1.2864, lng: 36.8172, radius_km: 60 }) }, env);
    expect(res.status).toBe(201);
    const f = (await res.json()) as { id: string };
    expect(((await (await geofencesRouter.request("/", { headers: await auth("u2") }, env)).json()) as { geofences: unknown[] }).geofences).toEqual([]);
    expect((await geofencesRouter.request(`/${f.id}/hits`, { headers: await auth("u2") }, env)).status).toBe(404);
    const hits = (await (await geofencesRouter.request(`/${f.id}/hits`, { headers: me }, env)).json()) as { hits: { id: string; direction: string }[] };
    expect(hits.hits.map((h) => h.id)).toEqual(["j1", "thika"]);
    expect((await geofencesRouter.request("/", { method: "POST", headers: me, body: JSON.stringify({ name: "x", lat: 0, lng: 0, radius_km: 5000 }) }, env)).status).toBe(400);

    const sub = { scope: "geofence", query_id: f.id, channel: "email", destination: "ops@example.org", min_level: "any" };
    const meAdmin = await auth("u1", "admin");
    expect((await alertSubscriptionsRouter.request("/", { method: "POST", headers: await auth("u2", "admin"), body: JSON.stringify(sub) }, env)).status).toBe(404);
    const made = await alertSubscriptionsRouter.request("/", { method: "POST", headers: meAdmin, body: JSON.stringify(sub) }, env);
    expect(made.status).toBe(201);
    // What is inside now is the baseline, so the first alert is about what happens next.
    const seen = (await env.DB.prepare("SELECT incident_id FROM alert_subscription_seen ORDER BY incident_id").all<{ incident_id: string }>()).results.map((r) => r.incident_id);
    expect(seen).toEqual(["h:j1", "i:thika"]);

    expect((await geofencesRouter.request(`/${f.id}`, { method: "DELETE", headers: me }, env)).status).toBe(204);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM alert_subscriptions").first<{ n: number }>())!.n).toBe(0);
  });
});
