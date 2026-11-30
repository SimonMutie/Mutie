import { describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/osintFeed", async (orig) => ({
  ...(await orig<typeof import("../src/lib/osintFeed")>()),
  fetchTelegramPostItems: vi.fn(async () => [
    { title: "Tigrai TV", text: "ኣብ መቐለ ውግእ ተጀሚሩ", link: "https://t.me/Tigrai_Ttv/1", published: new Date().toISOString(), channel: "Tigrai Television", english: false, regional: true },
    { title: "Tigray Horizon", text: "Meeting of the interim administration in Mekelle today", link: "https://t.me/TigrayHorizon/9", published: new Date().toISOString(), channel: "Tigray Horizon", english: true, regional: true },
  ]),
}));

import { coverageCheck, getIncident, getMapIncidents, restoreRemovedAxumOnce } from "../src/escalationIncidents";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

describe("Tigray", () => {
  it("brings back the Axum incident that was removed by hand", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await getIncident(env, "x");
    d1.db.prepare(`INSERT INTO escalation_incidents (id, country_code, country_name, region_key, location_label, admin1, lat, lon, geo_precision, level, status, headline, detail, created_at, updated_at)
      VALUES ('ax','ET','Ethiopia','tigray','Axum','Tigray',14.12,38.72,'place','elevated','dismissed','Clashes near Axum','{}','2026-11-29','2026-11-30T06:40:00Z'),
             ('ng','NG','Nigeria','borno','Maiduguri','Borno',11.8,13.1,'place','elevated','dismissed','Attack','{}','2026-11-29','2026-11-30T06:40:00Z')`).run();
    expect(await restoreRemovedAxumOnce(env)).toBe(1);
    const map = await getMapIncidents(env);
    expect(map.map((i) => i.id)).toEqual(["ax"]);
    expect(map[0].keptUntil).toBeTruthy();
    expect(await restoreRemovedAxumOnce(env)).toBe(0);
  });

  it("explains what became of Tigray's reporting", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await getIncident(env, "x");
    const now = new Date().toISOString();
    const ins = d1.db.prepare("INSERT INTO escalation_articles (id, url, domain, title, origin, status, rejection_reason, report_count, processed_at) VALUES (?,?,?,?,?,?,?,?,?)");
    ins.run("a1", "https://addisstandard.com/a", "addisstandard.com", "Clashes reported near Alamata, southern Tigray", "rss", "coded", null, 1, now);
    ins.run("a2", "https://addisstandard.com/b", "addisstandard.com", "TPLF factions trade accusations in Mekelle", "rss", "rejected", "diplomatic_or_political_only", 0, now);
    ins.run("a3", "https://example.com/c", "example.com", "Floods in Somalia", "rss", "rejected", "humanitarian_only", 0, now);
    const r = (await coverageCheck(env, "Tigray", 72))!;
    expect(r.articles.total).toBe(2);
    expect(r.articles.byOutcome).toEqual({ "became an incident report": 1, "set aside: diplomatic_or_political_only": 1 });
    expect(r.telegram.matching).toBe(2);
    expect(r.telegram.passedFilter).toBe(1); // the Tigrinya post goes straight to reading; the English one has no conflict words
    expect(r.telegram.neverRead).toBe(1);
  });
});
