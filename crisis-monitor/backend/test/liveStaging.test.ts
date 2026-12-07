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
