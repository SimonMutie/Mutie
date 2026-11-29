import { describe, expect, it, vi } from "vitest";

// A straight-ish road from Nairobi north-east to Mandera.
const ROAD: [number, number][] = [[36.8172, -1.2864], [37.07, -1.03], [37.65, 0.05], [38.6, 1.2], [39.57, 1.75], [40.07, 2.74], [41.0, 3.3], [41.86, 3.94]];

vi.mock("../src/lib/routing", () => ({
  roadRoute: vi.fn(async () => ({ coordinates: ROAD, distanceMeters: 1_010_000, durationSeconds: 15 * 3600, provider: "OpenStreetMap routing (OSRM)" })),
}));
vi.mock("../src/lib/llm", async (orig) => ({
  ...(await orig<typeof import("../src/lib/llm")>()),
  callStructured: vi.fn(async () => ({ provider: "anthropic", model: "t", data: { labels: [{ n: 1, label: "3 Nov 2026, Elwak area: IED on a police vehicle, 4 killed" }], assessment: "Risk concentrates in the north-east, beyond Wajir." } })),
}));

import { createTask, getTask, getTaskSvg, haversineKm, indexRoute, locate, measure, resetTaskTable, runTask, specFrom } from "../src/lib/afrIntelTasks";
import { listNotifications, resetNotificationTable } from "../src/lib/notifications";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

const recent = new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);
const old = new Date(Date.now() - 900 * 86_400_000).toISOString().slice(0, 10);

function setup() {
  resetTaskTable();
  resetNotificationTable();
  const d1 = fakeD1();
  d1.db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT, client_id TEXT);
    CREATE TABLE clients (id TEXT PRIMARY KEY, can_view_all_incidents INTEGER);
    CREATE TABLE incidents (id TEXT PRIMARY KEY, owner_id TEXT, occurred_date TEXT, latitude REAL, longitude REAL, country TEXT, province TEXT, county TEXT, city TEXT, suburb TEXT, precise_location TEXT,
      sector TEXT, tactic TEXT, actor TEXT, severity TEXT, details TEXT, civilian_death_child INTEGER, civilian_death_female INTEGER, civilian_death_male INTEGER, civilian_death_unknown INTEGER,
      civilian_injury_female INTEGER, civilian_injury_male INTEGER, civilian_injury_unknown INTEGER, kidnappings_ngo INTEGER);
    CREATE TABLE escalation_incidents (id TEXT PRIMARY KEY, country_code TEXT, country_name TEXT, location_label TEXT, lat REAL, lon REAL, geo_precision TEXT, level TEXT, status TEXT, headline TEXT, summary TEXT, assessment TEXT, outlook TEXT, caveats TEXT, detail TEXT, synthesis_model TEXT, first_event_date TEXT, last_event_date TEXT, updated_at TEXT);
    INSERT INTO users VALUES ('me', 'client', NULL), ('other', 'client', NULL);`);
  const ins = d1.db.prepare("INSERT INTO incidents (id, owner_id, occurred_date, latitude, longitude, country, city, tactic, severity, details, civilian_death_unknown) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
  // On the road near Elwak (critical), 2 km off the road near Wajir, 20 km off the road, someone else's, and an old one.
  ins.run("near1", "me", recent, 3.30 + 0.005, 41.0, "Kenya", "Elwak", "IED", "Critical", "IED struck a police vehicle", 4);
  ins.run("near2", "me", recent, 1.75 + 0.018, 39.57, "Kenya", "Wajir", "Shooting", null, "Gunmen shot a trader", 1);
  ins.run("far", "me", recent, 1.2 + 0.18, 38.6, "Kenya", "Off-road", "Raid", "High", "Far from the road", 0);
  ins.run("theirs", "other", recent, 2.74, 40.07, "Kenya", "Wajir", "Raid", "High", "Another client's incident", 2);
  ins.run("old", "me", old, 3.94, 41.86, "Kenya", "Mandera", "Raid", "High", "Long ago", 0);
  d1.db.prepare("INSERT INTO escalation_incidents (id, country_code, country_name, location_label, lat, lon, geo_precision, level, status, headline, summary, detail, last_event_date, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("lens1", "KE", "Kenya", "Mandera", 3.93, 41.85, "place", "elevated", "expired", "Al-Shabaab attack on Mandera outpost", "Militants attacked an outpost.", JSON.stringify({ fatalitiesMax: 3, sources: [] }), recent, recent);
  return { env: { DB: d1.DB } as unknown as Env };
}

describe("measuring along a road", () => {
  it("finds distance, side and how far along", () => {
    const ix = indexRoute([[36, 0], [37, 0]], 5);
    const north = measure(ix, 0.02, 36.5)!;
    expect(north.distanceKm).toBeCloseTo(2.2, 1);
    expect(north.chainageKm).toBeCloseTo(55.6, 0);
    expect(north.side).toBe("left");
    expect(measure(ix, -0.02, 36.5)!.side).toBe("right");
    expect(measure(ix, 1, 36.5)).toBeNull();
  });
  it("finds places by name, then by the model's coordinates", () => {
    const n = locate({ name: "Mandera", country: "KE", lat: null, lng: null });
    expect(haversineKm(n.lat, n.lon, 3.94, 41.86)).toBeLessThan(5);
    expect(locate({ name: "Nowhereville", country: "KE", lat: 1, lng: 37 })).toMatchObject({ lat: 1, lon: 37 });
    expect(() => locate({ name: "Nowhereville", country: "KE", lat: null, lng: null })).toThrow(/Could not find/);
  });
  it("reads Assist's task", () => {
    expect(specFrom({ kind: "route_corridor", title: null, from: { name: "Nairobi", country: "ke", lat: null, lng: null }, to: { name: "Mandera", country: "KE", lat: 3.9, lng: 41.8 }, via: [], center: null, buffer_km: 3, radius_km: 25, days: null, annotate: 10 })).toMatchObject({ bufferKm: 3, days: null, from: { country: "KE" } });
    expect(specFrom({ kind: "route_corridor", from: null })).toBeNull();
  });
});

describe("AfrIntel route task", () => {
  it("maps the incidents within 3 km of the road, numbers the major ones, and sends the map to the bell", async () => {
    const { env } = setup();
    const spec = specFrom({ kind: "route_corridor", title: null, from: { name: "Nairobi", country: "KE", lat: null, lng: null }, to: { name: "Mandera", country: "KE", lat: null, lng: null }, via: [], center: null, buffer_km: 3, radius_km: 25, days: 365, annotate: 10 })!;
    const t = await createTask(env, "me", "Create a route from Nairobi to Mandera and populate incidents within 3 km", spec);
    const done = await runTask(env, t.id);
    expect(done?.status).toBe("done");
    const r = done!.result!;
    expect(r.incidents.map((i) => i.id).sort()).toEqual(["lens1", "near1", "near2"]);
    expect(r.counts).toMatchObject({ total: 3, database: 2, lens: 1 });
    const elwak = r.incidents.find((i) => i.id === "near1")!;
    expect(elwak.distanceKm).toBeLessThan(1);
    expect(elwak.n).not.toBeNull();
    expect(r.title).toBe("Security incidents within 3 km of the Nairobi–Mandera road");
    const svg = (await getTaskSvg(env, t.id, "me"))!;
    expect(svg).toContain("Security incidents within 3 km of the Nairobi–Mandera road");
    for (const bit of [">N</text>", "LEGEND", "MAJOR INCIDENTS", "IED on a police vehicle", "Corridor, 3 km each side of the road", "km</text>", "ASSESSMENT"]) expect(svg).toContain(bit);
    expect(await getTaskSvg(env, t.id, "other")).toBeNull();
    expect(await getTask(env, t.id, "other")).toBeNull();
    const { notifications, unread } = await listNotifications(env, "me");
    expect(unread).toBe(1);
    expect(notifications[0]).toMatchObject({ link_kind: "afrintel_task", link_id: t.id, title: r.title });
    // Running again does nothing: it is claimed once.
    await runTask(env, t.id);
    expect((await listNotifications(env, "me")).notifications).toHaveLength(1);
  });
});
