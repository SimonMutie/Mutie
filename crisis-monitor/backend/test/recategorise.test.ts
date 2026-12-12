import { describe, expect, it } from "vitest";
import { fakeD1 } from "./fakeD1";
import type { Env } from "../src/bindings";
import { getSituationEvents, recategoriseOnce } from "../src/escalationIncidents";

describe("recategorising past records (12 Dec 2026)", () => {
  it("turns arrests filed as protests into State Security Forces events and removes health response efforts", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await getSituationEvents(env); // makes the table
    const today = new Date().toISOString().slice(0, 10);
    const ins = d1.db.prepare(`INSERT INTO situation_events (id, article_id, url, domain, title, type, category, severity, country_code, country_name, place, lat, lon, precision, event_date, deaths, affected, summary, quote, confidence, created_at, taxonomy, master_category, incident_type)
      VALUES (?, ?, 'https://x.example', 'x.example', 't', ?, 'political', 2, 'TZ', 'Tanzania', 'Arusha', -3.37, 36.68, 'place', ?, NULL, NULL, ?, 'q', 'high', ?, ?, ?, NULL)`);
    ins.run("s1", "a1", "protest_or_unrest", today, "Police arrested 30 opposition supporters in Arusha.", today, "PRO", "PRO");
    ins.run("s2", "a2", "disease_outbreak", today, "The ministry launched a cholera vaccination campaign in Kigoma.", today, "HEA", "HLT");
    ins.run("s3", "a3", "disease_outbreak", today, "Cholera outbreak: 40 new cases and 3 deaths in Kigoma.", today, "HEA", "HLT");
    const r = await recategoriseOnce(env);
    expect(r).toMatchObject({ events: 2, removed: 1 }); // s3 gains its subcategory
    const rows = d1.db.prepare(`SELECT id, type, master_category, incident_type FROM situation_events ORDER BY id`).all() as { id: string; type: string; master_category: string; incident_type: string }[];
    expect(rows).toEqual([
      { id: "s1", type: "arrest_or_crackdown", master_category: "STF", incident_type: "STF-07" },
      { id: "s3", type: "disease_outbreak", master_category: "HLT", incident_type: "HLT-03" },
    ]);
    expect(await recategoriseOnce(env)).toMatchObject({ events: 0, removed: 0 }); // once only
  });
});
