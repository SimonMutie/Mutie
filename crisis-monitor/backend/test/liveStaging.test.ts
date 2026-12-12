import { describe, expect, it } from "vitest";
import { fakeD1 } from "./fakeD1";
import { stageLiveCollection } from "../src/incidentStaging";
import type { Env } from "../src/bindings";

describe("the live collection feeds the daily review", () => {
  it("stages read reports and non-armed incidents once, with sector, source and date", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    d1.db.exec(`CREATE TABLE escalation_articles (id TEXT, url TEXT, title TEXT, domain TEXT, text_basis TEXT);
      CREATE TABLE escalation_reports (id TEXT, article_id TEXT, country_name TEXT, place TEXT, admin1 TEXT, lat REAL, lon REAL, geo_precision TEXT, event_date TEXT,
        actors TEXT, indicators TEXT, fatalities INTEGER, what_happened TEXT, confidence TEXT, excerpt TEXT, created_at TEXT, taxonomy TEXT);
      CREATE TABLE situation_events (id TEXT, url TEXT, domain TEXT, title TEXT, type TEXT, taxonomy TEXT, country_name TEXT, place TEXT, lat REAL, lon REAL, precision TEXT,
        event_date TEXT, deaths INTEGER, summary TEXT, quote TEXT, confidence TEXT, created_at TEXT);`);
    d1.db.prepare(`INSERT INTO escalation_articles VALUES ('a1','https://x.example/1','ADF attack','x.example','full_text'), ('a2','https://y.example/2','Headline only','y.example','headline')`).run();
    d1.db.prepare(`INSERT INTO escalation_reports VALUES ('r1','a1','Uganda','Kasese',NULL,0.18,30.08,'place',?, '["ADF"]','[]',3,'ADF attacked Kasese.','high',NULL,?,'TER'),
      ('r2','a2','Uganda','Kampala',NULL,0.3,32.5,'place',?, '[]','[]',NULL,'Unread.','low',NULL,?,'CON')`).run(today, now, today, now);
    d1.db.prepare(`INSERT INTO situation_events VALUES ('s1','https://z.example/3','z.example','Robbers kill trader','violent_crime','CRI','Tanzania','Arusha',-3.37,36.68,'place',?,1,'Robbers killed a trader in Arusha.','killed a trader','medium',?)`).run(today, now);

    expect(await stageLiveCollection(env)).toBe(2);
    expect(await stageLiveCollection(env)).toBe(0);
    const rows = d1.db.prepare(`SELECT row_json, source_url FROM incident_staging ORDER BY source_url`).all() as { row_json: string; source_url: string }[];
    expect(rows.map((r) => r.source_url)).toEqual(["https://x.example/1", "https://z.example/3"]);
    const [ug, tz] = rows.map((r) => JSON.parse(r.row_json));
    expect(ug).toMatchObject({ country: "Uganda", city: "Kasese", date: today, sector: "Non-State Armed Group (NSAG)" });
    expect(tz).toMatchObject({ country: "Tanzania", city: "Arusha", sector: "Criminal", civilian_death_unknown: 1 });
  });
});

describe("duplicates in the review", () => {
  it("folds a second report of the same incident into one row, and keeps other places apart", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    d1.db.exec(`CREATE TABLE escalation_articles (id TEXT, url TEXT, title TEXT, domain TEXT, text_basis TEXT);
      CREATE TABLE escalation_reports (id TEXT, article_id TEXT, country_name TEXT, place TEXT, admin1 TEXT, lat REAL, lon REAL, geo_precision TEXT, event_date TEXT,
        actors TEXT, indicators TEXT, fatalities INTEGER, what_happened TEXT, confidence TEXT, excerpt TEXT, created_at TEXT, taxonomy TEXT);`);
    d1.db.prepare(`INSERT INTO escalation_articles VALUES ('a1','https://x.example/1','t','x.example','full_text'), ('a2','https://y.example/2','t','y.example','full_text'), ('a3','https://z.example/3','t','z.example','full_text')`).run();
    const ins = d1.db.prepare(`INSERT INTO escalation_reports VALUES (?,?,'Somalia',?,NULL,?,?,'place',?,'[]','[]',?,'Al-Shabaab attack.','high',NULL,?,'TER')`);
    ins.run("r1", "a1", "Baidoa", 3.11, 43.65, today, 3, now);
    ins.run("r2", "a2", "Baidoa", 3.11, 43.65, today, 5, now); // the same attack, another outlet, a higher toll
    ins.run("r3", "a3", "Bardale", 3.0, 43.4, today, 1, now); // another place: its own incident
    expect(await stageLiveCollection(env)).toBe(2);
    const rows = (d1.db.prepare(`SELECT row_json FROM incident_staging`).all() as { row_json: string }[]).map((r) => JSON.parse(r.row_json));
    const baidoa = rows.find((r) => r.city === "Baidoa");
    expect(rows).toHaveLength(2);
    expect(baidoa._sources.map((x: { url: string }) => x.url)).toEqual(["https://x.example/1", "https://y.example/2"]);
    expect(baidoa.details).toBeTruthy();
  });

  it("weeds out duplicates already in the review", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await stageLiveCollection(env); // makes the table
    const today = new Date().toISOString().slice(0, 10);
    const row = (url: string, city: string) => JSON.stringify({ country: "Kenya", date: today, city, sector: "Criminal", latitude: -1.28, longitude: 36.8, details: "Robbery" });
    const add = d1.db.prepare(`INSERT INTO incident_staging (id, batch_date, dedupe_key, status, row_json, source_url, created_at) VALUES (?,?,?,?,?,?,?)`);
    add.run("k1", today, "k1", "pending", row("https://a.example", "Eastleigh"), "https://a.example", new Date().toISOString());
    add.run("k2", today, "k2", "pending", row("https://b.example", "Eastleigh"), "https://b.example", new Date().toISOString());
    add.run("k3", today, "k3", "pending", row("https://c.example", "Kibera"), "https://c.example", new Date().toISOString());
    await stageLiveCollection(env);
    const left = d1.db.prepare(`SELECT id, row_json FROM incident_staging ORDER BY id`).all() as { id: string; row_json: string }[];
    expect(left.map((r) => r.id)).toEqual(["k1", "k3"]);
    expect(JSON.parse(left[0].row_json)._sources.map((x: { url: string }) => x.url)).toEqual(["https://a.example", "https://b.example"]);
  });
});

describe("escalation triangles", () => {
  it("show for 36 hours from the newest report, then give way to pins", async () => {
    const { triangleIncidentIds } = await import("../src/escalationIncidents");
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await triangleIncidentIds(env); // makes the tables
    d1.db.prepare(`INSERT INTO escalation_articles (id, url, domain, title, text_basis, status, origin, processed_at) VALUES ('a', 'https://x.example', 'x.example', 't', 'full_text', 'coded', 'test', ?)`).run(new Date().toISOString());
    const now = Date.now();
    const iso = (h: number) => new Date(now - h * 3600_000).toISOString();
    const inc = d1.db.prepare(`INSERT INTO escalation_incidents (id, country_code, country_name, lat, lon, geo_precision, level, status, headline, created_at, updated_at) VALUES (?, 'SD', 'Sudan', 13, 25, 'place', 'elevated', 'active', 'h', ?, ?)`);
    inc.run("fresh", iso(30), iso(1));
    inc.run("old", iso(30), iso(1));
    const rep = d1.db.prepare(`INSERT INTO escalation_reports (id, article_id, incident_id, country_code, country_name, lat, lon, geo_precision, geo_method, event_date, date_basis, trajectory, what_happened, confidence, created_at) VALUES (?, 'a', ?, 'SD', 'Sudan', 13, 25, 'place', 'curated', '2026-12-07', 'stated', 'unclear', 'x', 'high', ?)`);
    rep.run("r1", "fresh", iso(50));
    rep.run("r2", "fresh", iso(3)); // a new report keeps it a triangle
    rep.run("r3", "old", iso(37));
    expect([...(await triangleIncidentIds(env, now))]).toEqual(["fresh"]);
  });
});
