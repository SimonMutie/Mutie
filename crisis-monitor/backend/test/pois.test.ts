import { describe, expect, it } from "vitest";
import { poisRouter } from "../src/routes/pois";
import { createSessionToken } from "../src/auth";
import { cleanRings, poiIncidents, resetPoiTableCache } from "../src/lib/pois";
import { resetGeofenceTableCache } from "../src/lib/geofences";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

const today = new Date().toISOString().slice(0, 10);
// Nairobi CBD (-1.2864, 36.8172). Westlands ~3.5 km NW, Eastleigh ~3 km NE, Kibera ~5.5 km SW, Ruiru ~19 km NE.
function setup() {
  resetPoiTableCache();
  resetGeofenceTableCache();
  const d1 = fakeD1();
  d1.db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT, client_id TEXT);
    CREATE TABLE clients (id TEXT PRIMARY KEY, can_view_all_incidents INTEGER);
    INSERT INTO users VALUES ('me','client',NULL), ('other','client',NULL);
    CREATE TABLE incidents (id TEXT PRIMARY KEY, owner_id TEXT, occurred_date TEXT, occurred_time TEXT, latitude REAL, longitude REAL, country TEXT, province TEXT, city TEXT, suburb TEXT, precise_location TEXT, sector TEXT, tactic TEXT, actor TEXT, severity TEXT, details TEXT, raw_row TEXT,
      civilian_death_child INTEGER, civilian_death_female INTEGER, civilian_death_male INTEGER, civilian_death_unknown INTEGER, civilian_injury_female INTEGER, civilian_injury_male INTEGER, civilian_injury_unknown INTEGER, kidnappings_ngo INTEGER);
    CREATE TABLE escalation_incidents (id TEXT PRIMARY KEY, country_code TEXT, country_name TEXT, location_label TEXT, lat REAL, lon REAL, geo_precision TEXT, level TEXT, status TEXT, headline TEXT, summary TEXT, assessment TEXT, outlook TEXT, caveats TEXT, detail TEXT, synthesis_model TEXT, first_event_date TEXT, last_event_date TEXT, updated_at TEXT);`);
  const inc = d1.db.prepare(`INSERT INTO incidents (id, owner_id, occurred_date, latitude, longitude, country, city, sector, tactic, details, raw_row, civilian_death_male, civilian_injury_male) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  inc.run("rob", "me", today, -1.2676, 36.8108, "Kenya", "Westlands", "Crime", "Armed robbery", "Armed robbery at a bank", null, 1, 2);
  inc.run("arrest", "me", today, -1.2733, 36.8434, "Kenya", "Eastleigh", "Security", "Arrest operation", "Police raid", JSON.stringify({ "Combatant death - state security": 2 }), 0, 0);
  inc.run("far", "me", today, -1.1452, 36.9615, "Kenya", "Ruiru", "Crime", "Homicide", "Far away", null, 1, 0);
  inc.run("theirs", "other", today, -1.287, 36.818, "Kenya", "CBD", "Crime", "Theft", "Someone else's", null, 0, 0);
  d1.db.prepare(`INSERT INTO escalation_incidents (id, country_code, country_name, location_label, lat, lon, geo_precision, level, status, headline, summary, detail, last_event_date, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run("kib", "KE", "Kenya", "Kibera", -1.3133, 36.7876, "place", "elevated", "active", "IED attack near Kibera", "Explosive device.", JSON.stringify({ reportCount: 1, sources: [], fatalitiesMax: 3 }), today, today);
  return { env: { DB: d1.DB, SESSION_SECRET: "s" } as unknown as Env };
}
const auth = async (id: string) => ({ Authorization: `Bearer ${await createSessionToken(id, "client", "s")}`, "Content-Type": "application/json" });

describe("points of interest", () => {
  it("keeps rings sorted, distinct and within limits", () => {
    expect(cleanRings([10, 2, 5, 5, -1, 999])).toEqual([2, 5, 10]);
    expect(cleanRings([])).toEqual([2, 5, 10]);
  });

  it("finds incidents of every kind around a point, by ring, with direction, kind and toll, from the asker's data and the Lens", async () => {
    const { env } = setup();
    const hits = await poiIncidents(env, "me", { lat: -1.2864, lng: 36.8172, rings: [2, 5, 10] });
    const byId = Object.fromEntries(hits.map((h) => [h.id, h]));
    expect(Object.keys(byId).sort()).toEqual(["arrest", "lens:kib", "rob"]); // Ruiru is beyond 10 km; the other user's theft is not theirs
    expect(byId.rob).toMatchObject({ ring: 1, direction: "NNW", cls: "crime", deaths: 1, injured: 2 });
    expect(byId.arrest).toMatchObject({ cls: "security_ops", deaths: 2 });
    expect(byId["lens:kib"]).toMatchObject({ source: "lens", ring: 1, cls: "terrorism" });
  });

  it("creates, lists and deletes a point, and keeps an alert geofence in step", async () => {
    const { env } = setup();
    const h = await auth("me");
    const res = await poisRouter.request("/", { method: "POST", headers: h, body: JSON.stringify({ name: "Nairobi office", category: "Office", lat: -1.2864, lng: 36.8172, rings: [5, 2], alert_km: 5 }) }, env);
    expect(res.status).toBe(201);
    const p = (await res.json()) as { id: string; rings: number[] };
    expect(p.rings).toEqual([2, 5]);
    const fences = await (env.DB as unknown as { prepare: (s: string) => { all: () => Promise<{ results: { name: string; radius_km: number }[] }> } }).prepare("SELECT name, radius_km FROM geofences").all();
    expect(fences.results).toEqual([{ name: "Nairobi office (point of interest)", radius_km: 5 }]);
    const inc = (await (await poisRouter.request(`/${p.id}/incidents?rings=2,5,10`, { headers: h }, env)).json()) as { incidents: unknown[]; rings: number[] };
    expect(inc.rings).toEqual([2, 5, 10]);
    expect(inc.incidents).toHaveLength(3);
    expect((await poisRouter.request(`/${p.id}/incidents`, { headers: await auth("other") }, env)).status).toBe(404);
    await poisRouter.request(`/${p.id}`, { method: "PATCH", headers: h, body: JSON.stringify({ alert_km: null }) }, env);
    const after = await (env.DB as unknown as { prepare: (s: string) => { all: () => Promise<{ results: unknown[] }> } }).prepare("SELECT * FROM geofences").all();
    expect(after.results).toHaveLength(0);
    expect((await poisRouter.request(`/${p.id}`, { method: "DELETE", headers: h }, env)).status).toBe(204);
    const list = (await (await poisRouter.request("/", { headers: h }, env)).json()) as { pois: unknown[] };
    expect(list.pois).toHaveLength(0);
  });
});
