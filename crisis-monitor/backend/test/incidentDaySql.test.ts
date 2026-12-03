import { describe, expect, it } from "vitest";
import { fakeD1 } from "./fakeD1";
import { backfillOccurredAt, INCIDENT_DAY_SQL } from "../src/lib/incidentDaySql";
import { incidentDay } from "../src/lib/incidentDate";
import { incidentsRouter } from "../src/routes/incidents";
import { createSessionToken } from "../src/auth";
import type { Env } from "../src/bindings";

describe("incident dates", () => {
  it("reads every way a date is written", () => {
    const cases: [string, string | null][] = [
      ["2026-11-30", "2026-11-30"], ["2026/1/5", "2026-01-05"], ["30/11/2026", "2026-11-30"], ["5/1/2024", "2024-01-05"], ["05-01-24", "2024-01-05"],
      ["30.11.2026 14:20", "2026-11-30"], ["11/30/2026", "2026-11-30"], ["45197", "2023-09-28"], ["45197.5", "2023-09-28"],
      ["28-Sep-2026", "2026-09-28"], ["28 Sep 2026", "2026-09-28"], ["Sep 28, 2026", "2026-09-28"], ["28 September 2026", "2026-09-28"], ["3-Nov-26", "2026-11-03"],
      ["2026-11-30 14:00:00", "2026-11-30"], ["31/02/2026", null], ["13/13/2026", null], ["yesterday", null],
    ];
    for (const [s, want] of cases) expect(incidentDay(null, s), s).toBe(want);
  });

  it("keeps the SQL short enough for D1 (statements over 100 KB are refused)", () => {
    expect(INCIDENT_DAY_SQL.length).toBeLessThan(400);
  });

  it("finds incidents in a date range whatever way their dates were written, once their timestamps are set", async () => {
    const d1 = fakeD1();
    d1.db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, client_id TEXT, read_only INTEGER DEFAULT 0, disabled INTEGER DEFAULT 0, tokens_valid_after INTEGER DEFAULT 0);
      INSERT INTO users (id, username) VALUES ('a', 'admin');
      CREATE TABLE incidents (id TEXT PRIMARY KEY, owner_id TEXT, occurred_at TEXT, occurred_date TEXT, occurred_time TEXT, country TEXT, latitude REAL, longitude REAL, raw_row TEXT, created_at TEXT);
      INSERT INTO incidents (id, occurred_at, occurred_date, occurred_time, country) VALUES
        ('iso', '2025-03-01T10:00:00.000Z', '2025-03-01', NULL, 'Kenya'),
        ('yearfirst', NULL, '2025-04-01', NULL, 'Kenya'),
        ('dayfirst', NULL, '28/09/2025', '16:00', 'KENYA '),
        ('named', NULL, '3-Nov-26', '9:30', 'Kenya'),
        ('serial', NULL, '45197', NULL, 'Kenya'),
        ('after', NULL, '18/09/2026', NULL, 'Kenya'),
        ('uganda', NULL, '01/06/2025', NULL, 'Uganda'),
        ('junk', NULL, 'unknown', NULL, 'Kenya');`);
    const env = { DB: d1.DB, SESSION_SECRET: "s" } as unknown as Env;
    const headers = { Authorization: `Bearer ${await createSessionToken("a", "admin", "s")}` };
    const ids = async () => ((await (await incidentsRouter.request("/?country=Kenya&from=2024-01-01&to=2026-09-17&lean=1&limit=5000&offset=0", { headers }, env)).json()) as { id: string }[]).map((r) => r.id).sort();
    // Before the repair: the ISO and year-first dates.
    expect(await ids()).toEqual(["iso", "yearfirst"]);
    expect(await backfillOccurredAt(env)).toEqual({ scanned: 7, set: 6 });
    const at = (id: string) => (d1.db.prepare("SELECT occurred_at FROM incidents WHERE id = ?").get(id) as { occurred_at: string | null }).occurred_at;
    expect(at("dayfirst")).toBe("2025-09-28T16:00:00.000Z");
    expect(at("named")).toBe("2026-11-03T09:30:00.000Z");
    expect(at("serial")).toBe("2023-09-28T00:00:00.000Z");
    expect(at("junk")).toBeNull();
    // The unreadable one is not tried again.
    expect(await backfillOccurredAt(env)).toEqual({ scanned: 0, set: 0 });
    expect(await ids()).toEqual(["dayfirst", "iso", "yearfirst"]);
    const check = await (await incidentsRouter.request("/match-check?country=Kenya&from=2026-11-01&to=2026-11-30", { headers }, env)).json();
    expect(check).toMatchObject({ matchingWithoutDates: 7, withReadableDate: 6, inDates: 1, inDatesOnMap: 0, unreadableExamples: ["unknown"] });
  });
});
