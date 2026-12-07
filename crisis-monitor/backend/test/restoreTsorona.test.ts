import { describe, expect, it } from "vitest";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";
import { dismissIncident, getIncident, restoreTsoronaOnce, relocateIncident } from "../src/escalationIncidents";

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
