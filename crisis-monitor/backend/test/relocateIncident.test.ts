import { describe, expect, it } from "vitest";
import { getIncident, getMapIncidents, keepIncident, recentlyExpired, relocateIncident, resetIncidentLocation, restoreMovedIncidentsOnce } from "../src/escalationIncidents";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

describe("moving an escalation incident by hand", () => {
  it("moves it, keeps the move through a refresh, carries the alert, and can be undone", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    expect(await getIncident(env, "x")).toBeNull(); // creates the tables
    d1.db.exec(`CREATE TABLE IF NOT EXISTS alerts (id TEXT PRIMARY KEY, geo_lat REAL, geo_lng REAL, geo_label TEXT); INSERT INTO alerts (id) VALUES ('al1');`);
    // Placed at Nairobi (the dateline) though it happened in Mandera.
    d1.db.prepare(`INSERT INTO escalation_incidents (id, country_code, country_name, region_key, location_label, admin1, lat, lon, geo_precision, level, status, headline, detail, alert_id, created_at, updated_at)
      VALUES ('i1','KE','Kenya','ke:nairobi','Nairobi','Nairobi',-1.2864,36.8172,'place','elevated','active','Attack on police post','{}','al1','2026-11-29','2026-11-29')`).run();

    const moved = await relocateIncident(env, "i1", { lat: 3.937, lon: 41.856, userId: "admin" });
    expect(moved).toMatchObject({ lat: 3.937, lon: 41.856, countryCode: "KE", movedByAnalyst: true, geoMethod: "moved by an analyst", geoPrecision: "place" });
    expect(moved!.locationLabel).toMatch(/Mandera/);
    expect(d1.db.prepare("SELECT geo_lat, geo_label FROM alerts WHERE id = 'al1'").get()).toMatchObject({ geo_lat: 3.937 });

    // The pipeline's refresh writes the reporting's position; the hand-set one stands.
    d1.db.prepare(`UPDATE escalation_incidents SET location_label = COALESCE(manual_label, ?), admin1 = COALESCE(manual_admin1, ?), lat = COALESCE(manual_lat, ?), lon = COALESCE(manual_lon, ?),
      geo_precision = CASE WHEN manual_lat IS NOT NULL THEN 'place' ELSE ? END WHERE id = 'i1'`).run("Nairobi", "Nairobi", -1.2864, 36.8172, "place");
    expect(await getIncident(env, "i1")).toMatchObject({ lat: 3.937, lon: 41.856 });

    expect(await resetIncidentLocation(env, "i1")).toBe(true);
    expect((await getIncident(env, "i1"))?.movedByAnalyst).toBe(false);
    expect(await resetIncidentLocation(env, "i1")).toBe(false);
    expect(await relocateIncident(env, "missing", { lat: 0, lon: 0, userId: "admin" })).toBeNull();

    // A move across a disputed border (Aksum to Badme) keeps the incident in its country and names the spot.
    d1.db.prepare(`INSERT INTO escalation_incidents (id, country_code, country_name, region_key, location_label, admin1, lat, lon, geo_precision, level, status, headline, detail, created_at, updated_at)
      VALUES ('i2','ET','Ethiopia','et:tigray','Aksum','Tigray',14.12,38.72,'place','elevated','expired','Clashes','{}','2026-11-29','2026-11-29')`).run();
    const badme = await relocateIncident(env, "i2", { lat: 14.73, lon: 37.8, userId: "admin" });
    expect(badme).toMatchObject({ countryCode: "ET", active: false });
    expect(badme!.locationLabel).toMatch(/^Badme/);

    // Brought back and kept on the map for a week.
    expect((await recentlyExpired(env)).map((i) => i.id)).toContain("i2");
    const kept = await keepIncident(env, "i2", 7);
    expect(kept?.keptUntil).toBeTruthy();
    expect((await getMapIncidents(env)).map((i) => i.id)).toContain("i2");
  });

  it("restores, once, an incident that was moved and then left the map (filed under Eritrea by the first version)", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await getIncident(env, "x");
    d1.db.exec(`CREATE TABLE IF NOT EXISTS alerts (id TEXT PRIMARY KEY, geo_lat REAL, geo_lng REAL, geo_label TEXT, resolved_at TEXT); INSERT INTO alerts (id, resolved_at) VALUES ('al9', '2026-11-30');`);
    d1.db.prepare(`INSERT INTO escalation_incidents (id, country_code, country_name, region_key, location_label, admin1, lat, lon, geo_precision, level, status, headline, detail, alert_id, manual_lat, manual_lon, manual_label, manual_at, created_at, updated_at)
      VALUES ('ax','ER','Eritrea','et:tigray','Gash Barka','Gash Barka',14.73,37.8,'place','elevated','expired','Clashes near Axum','{}','al9',14.73,37.8,'Gash Barka','2026-11-30T06:30:00Z','2026-11-29','2026-11-30')`).run();
    expect(await restoreMovedIncidentsOnce(env)).toBe(1);
    const back = (await getMapIncidents(env)).find((i) => i.id === "ax");
    expect(back).toMatchObject({ countryCode: "ET", lat: 14.73 });
    expect(back!.locationLabel).toMatch(/^Badme/);
    expect(back!.keptUntil).toBeTruthy();
    expect(d1.db.prepare("SELECT resolved_at FROM alerts WHERE id = 'al9'").get()).toMatchObject({ resolved_at: null });
    expect(await restoreMovedIncidentsOnce(env)).toBe(0);
  });
});
