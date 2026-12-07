import { describe, expect, it } from "vitest";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";
import { assignIncident, dismissIncident, getIncident, restoreTsoronaOnce, relocateIncident, separateIrobOnce } from "../src/escalationIncidents";

describe("bringing back the Tsorona alert removed by mistake", () => {
  it("restores it, with its alert, and only once", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await relocateIncident(env, "nope", { lat: 0, lon: 0, userId: "x" }); // creates the tables
    const now = new Date().toISOString();
    d1.db.exec(`INSERT INTO escalation_incidents (id, country_code, country_name, region_key, location_label, admin1, lat, lon, geo_precision, level, status, headline, created_at, updated_at)
      VALUES ('t1','ET','Ethiopia','ET|tigray','Tsorona front','Tigray',14.6,39.2,'place','elevated','active','Fighting in and around Tsorona','${now}','${now}'),
             ('o1','ET','Ethiopia','ET|tigray','Mekelle','Tigray',13.5,39.5,'place','elevated','active','Strike on Mekelle','${now}','${now}')`);
    await dismissIncident(env, "t1");
    await dismissIncident(env, "o1");
    expect(await restoreTsoronaOnce(env)).toBe(1);
    expect((await d1.db.prepare("SELECT status FROM escalation_incidents WHERE id = 't1'").get() as { status: string }).status).toBe("active");
    expect((await d1.db.prepare("SELECT status FROM escalation_incidents WHERE id = 'o1'").get() as { status: string }).status).toBe("dismissed");
    expect((await getIncident(env, "t1"))?.keptUntil).toBeTruthy();
    expect(await restoreTsoronaOnce(env)).toBe(0);
  });
});

describe("Tsorona and Irob are two incidents", () => {
  it("a report at Irob does not join the incident at Tsorona, 45 km away", () => {
    const tsorona = { id: "t", countryCode: "ET", regionKey: "x", lat: 14.62, lon: 39.22, geoPrecision: "place" as const, reportCount: 3, label: "Tsorona" };
    expect(assignIncident({ countryCode: "ET", admin1: "Tigray", lat: 14.45, lon: 39.6, geoPrecision: "place", geoLabel: "Irob" }, [tsorona])).toBeNull();
    // A report at Tsorona itself, or an unnamed spot nearby, still joins.
    expect(assignIncident({ countryCode: "ET", admin1: "Tigray", lat: 14.6, lon: 39.25, geoPrecision: "place", geoLabel: "Tsorona" }, [tsorona])).toBe("t");
  });

  it("gives the Irob reports their own incident again, kept on the map", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await relocateIncident(env, "nope", { lat: 0, lon: 0, userId: "x" });
    const now = new Date().toISOString();
    d1.db.exec(`INSERT INTO escalation_incidents (id, country_code, country_name, region_key, location_label, admin1, lat, lon, geo_precision, level, status, headline, created_at, updated_at)
      VALUES ('t1','ET','Ethiopia','ET|tigray','Tsorona','Tigray',14.6,39.2,'place','elevated','active','Fighting in and around Tsorona','${now}','${now}');
      INSERT INTO escalation_articles (id, url, title, domain, origin, status, processed_at) VALUES ('a1','https://x/1','Fighting at Irob','x','wire','coded','${now}'), ('a2','https://x/2','Fighting at Tsorona','x','wire','coded','${now}');`);
    const ins = d1.db.prepare("INSERT INTO escalation_reports (id, article_id, incident_id, country_code, country_name, place, admin1, lat, lon, geo_precision, geo_method, geo_label, event_date, date_basis, actors, indicators, fatalities, trajectory, what_happened, confidence, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    ins.run("r1", "a1", "t1", "ET", "Ethiopia", "Irob", "Tigray", 14.45, 39.6, "place", "curated", "Irob", "2026-12-05", "stated", "[]", "[]", null, "escalation", "x", "high", now);
    ins.run("r2", "a2", "t1", "ET", "Ethiopia", "Tsorona", "Tigray", 14.6, 39.2, "place", "curated", "Tsorona", "2026-12-05", "stated", "[]", "[]", null, "escalation", "x", "high", now);
    expect(await separateIrobOnce(env)).toBe(1);
    const r1 = d1.db.prepare("SELECT incident_id FROM escalation_reports WHERE id = 'r1'").get() as { incident_id: string };
    const r2 = d1.db.prepare("SELECT incident_id FROM escalation_reports WHERE id = 'r2'").get() as { incident_id: string };
    expect(r2.incident_id).toBe("t1");
    expect(r1.incident_id).not.toBe("t1");
    const irob = await getIncident(env, r1.incident_id);
    expect(irob?.locationLabel).toBe("Irob");
    expect(irob?.keptUntil).toBeTruthy();
    expect(await separateIrobOnce(env)).toBe(0);
  });
});

describe("incidents already grouped are split", () => {
  it("lets go the reports at other places, keeps those at the incident's own", async () => {
    const { ungroupIncidentsOnce } = await import("../src/escalationIncidents");
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await relocateIncident(env, "nope", { lat: 0, lon: 0, userId: "x" });
    const now = new Date().toISOString();
    d1.db.exec(`INSERT INTO escalation_incidents (id, country_code, country_name, region_key, location_label, admin1, lat, lon, geo_precision, level, status, created_at, updated_at)
      VALUES ('m','ET','Ethiopia','ET|tigray','Mekelle','Tigray',13.4967,39.4753,'place','elevated','active','${now}','${now}');
      INSERT INTO escalation_articles (id, url, title, domain, origin, status, processed_at) VALUES ('a','https://x/a','t','x','wire','coded','${now}');`);
    const ins = d1.db.prepare("INSERT INTO escalation_reports (id, article_id, incident_id, country_code, country_name, place, admin1, lat, lon, geo_precision, geo_method, geo_label, event_date, date_basis, actors, indicators, fatalities, trajectory, what_happened, confidence, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    ins.run("k", "a", "m", "ET", "Ethiopia", "Mekelle", "Tigray", 13.5, 39.47, "place", "curated", "Mekelle", "2026-12-06", "stated", "[]", "[]", null, "escalation", "x", "high", now);
    ins.run("q", "a", "m", "ET", "Ethiopia", "Quiha", "Tigray", 13.43, 39.57, "place", "curated", "Quiha", "2026-12-06", "stated", "[]", "[]", null, "escalation", "x", "high", now);
    ins.run("t", "a", "m", "ET", "Ethiopia", null, "Tigray", 13.9, 39.0, "region", "admin1", "Tigray", "2026-12-06", "stated", "[]", "[]", null, "escalation", "x", "high", now);
    expect(await ungroupIncidentsOnce(env)).toBe(2);
    const ids = (d1.db.prepare("SELECT id, incident_id FROM escalation_reports ORDER BY id").all() as { id: string; incident_id: string | null }[]).map((r) => `${r.id}:${r.incident_id}`);
    expect(ids).toEqual(["k:m", "q:null", "t:null"]);
  });
});

describe("second attempt: gathering every report that names the front", () => {
  it("brings Tsorona back from a removed incident and builds Irob from reports held elsewhere", async () => {
    const { restoreFrontOnce, TSORONA, IROB } = await import("../src/escalationIncidents");
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await relocateIncident(env, "nope", { lat: 0, lon: 0, userId: "x" });
    const now = new Date().toISOString();
    d1.db.exec(`INSERT INTO escalation_incidents (id, country_code, country_name, region_key, location_label, admin1, lat, lon, geo_precision, level, status, headline, created_at, updated_at)
      VALUES ('z','ET','Ethiopia','ET|tigray','Zalambessa','Tigray',14.5,39.38,'place','elevated','dismissed','Fighting in and around Tsorona','${now}','${now}');
      INSERT INTO escalation_articles (id, url, title, domain, origin, status, processed_at) VALUES ('a1','https://x/1','Heavy fighting near Tsorona','x','wire','coded','${now}'), ('a2','https://x/2','Shelling reported in Irob','x','wire','coded','${now}');`);
    const ins = d1.db.prepare("INSERT INTO escalation_reports (id, article_id, incident_id, country_code, country_name, place, admin1, lat, lon, geo_precision, geo_method, geo_label, event_date, date_basis, actors, indicators, fatalities, trajectory, what_happened, confidence, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    ins.run("t", "a1", "z", "ET", "Ethiopia", null, "Tigray", 14.5, 39.38, "place", "curated", "Zalambessa", "2026-12-05", "stated", "[]", "[]", null, "escalation", "x", "high", now);
    ins.run("i", "a2", "z", "ET", "Ethiopia", null, "Tigray", 14.5, 39.38, "place", "curated", "Zalambessa", "2026-12-05", "stated", "[]", "[]", null, "escalation", "x", "high", now);
    expect(await restoreFrontOnce(env, TSORONA)).toBe(1);
    expect((d1.db.prepare("SELECT status, keep_until FROM escalation_incidents WHERE id = 'z'").get() as { status: string; keep_until: string }).status).toBe("active");
    expect(await restoreFrontOnce(env, IROB)).toBe(1);
    const irob = d1.db.prepare("SELECT i.location_label, i.status, i.keep_until FROM escalation_reports r JOIN escalation_incidents i ON i.id = r.incident_id WHERE r.id = 'i'").get() as { location_label: string; status: string; keep_until: string | null };
    expect(irob).toMatchObject({ location_label: "Irob", status: "active" });
    expect(irob.keep_until).toBeTruthy();
    expect(await restoreFrontOnce(env, IROB)).toBe(0);
  });
});

describe("one report naming several places", () => {
  it("becomes one report per place, the toll kept once", async () => {
    const { splitByPlace } = await import("../src/escalationIncidents");
    const r = { countryCode: "ET", countryName: "Ethiopia", place: "Irob", admin1: "Tigray", modelLat: null, modelLon: null, fatalities: 4, notes: [] as string[],
      whatHappened: "Residents reported ongoing air and drone strikes near the Ethiopia–Eritrea border, around Irob, Badme and Sheraro in northern and northwestern Tigray." };
    const parts = splitByPlace(r);
    expect(parts.map((p) => p.place)).toEqual(["Irob", "Badme", "Sheraro"]);
    expect(parts.map((p) => p.fatalities)).toEqual([4, null, null]);
    expect(parts[1].notes.join(" ")).toMatch(/kept with Irob/);
    // One place, or two names for the same spot: unchanged.
    expect(splitByPlace({ ...r, whatHappened: "Drone strike on Irob" })).toHaveLength(1);
  });
});
