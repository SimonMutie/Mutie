import { describe, expect, it } from "vitest";
import { fakeD1 } from "./fakeD1";
import { backfillOccurredAt, INCIDENT_DAY_SQL } from "../src/lib/incidentDaySql";
import { incidentsRouter } from "../src/routes/incidents";
import { createSessionToken } from "../src/auth";
import type { Env } from "../src/bindings";
import { incidentDay } from "../src/lib/incidentDate";

describe("the incident day in SQL", () => {
  it("reads every way a date is written, as incidentDay does", () => {
    const d1 = fakeD1();
    d1.db.exec(`CREATE TABLE incidents (id TEXT, occurred_at TEXT, occurred_date TEXT)`);
    const cases: [string | null, string | null, string | null][] = [
      ["2026-11-30T10:00:00.000Z", "30/11/2026", "2026-11-30"],
      [null, "2026-11-30", "2026-11-30"],
      [null, "2026/1/5", "2026-01-05"],
      [null, "30/11/2026", "2026-11-30"],
      [null, "5/1/2024", "2024-01-05"],
      [null, "05-01-24", "2024-01-05"],
      [null, "30.11.2026 14:20", "2026-11-30"],
      [null, "11/30/2026", "2026-11-30"], // month first: 30 cannot be a month
      [null, "45197", "2023-09-28"], // Excel serial
      [null, "45197.5", "2023-09-28"],
      [null, "31/02/2026", null], // no such day
      [null, "13/13/2026", null],
      [null, "yesterday", null],
      [null, null, null],
    ];
    const ins = d1.db.prepare("INSERT INTO incidents VALUES (?, ?, ?)");
    cases.forEach(([at, date], i) => ins.run(String(i), at, date));
    const rows = d1.db.prepare(`SELECT id, ${INCIDENT_DAY_SQL} AS day FROM incidents ORDER BY CAST(id AS INTEGER)`).all() as { id: string; day: string | null }[];
    rows.forEach((r, i) => {
      expect(r.day, `case ${i}: ${cases[i][1]}`).toBe(cases[i][2]);
      if (cases[i][2]) expect(incidentDay(cases[i][0], cases[i][1])).toBe(cases[i][2]);
    });
  });

  it("finds Kenya's incidents in a date range whatever way their dates were written, and gives them timestamps", async () => {
    const d1 = fakeD1();
    d1.db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, client_id TEXT, read_only INTEGER DEFAULT 0, disabled INTEGER DEFAULT 0, tokens_valid_after INTEGER DEFAULT 0);
      INSERT INTO users (id, username) VALUES ('a', 'admin');
      CREATE TABLE incidents (id TEXT PRIMARY KEY, owner_id TEXT, occurred_at TEXT, occurred_date TEXT, occurred_time TEXT, country TEXT, latitude REAL, longitude REAL, raw_row TEXT);
      INSERT INTO incidents (id, occurred_at, occurred_date, occurred_time, country) VALUES
        ('iso', '2025-03-01T10:00:00.000Z', '2025-03-01', NULL, 'Kenya'),
        ('dayfirst', NULL, '28/09/2025', '16:00', 'Kenya'),
        ('short', NULL, '5/1/2024', '9:30', 'Kenya'),
        ('serial', NULL, '45197', NULL, 'Kenya'),
        ('before', NULL, '30/12/2023', NULL, 'Kenya'),
        ('after', NULL, '18/09/2026', NULL, 'Kenya'),
        ('uganda', NULL, '01/06/2025', NULL, 'Uganda'),
        ('junk', NULL, 'unknown', NULL, 'Kenya');`);
    const env = { DB: d1.DB, SESSION_SECRET: "s" } as unknown as Env;
    const headers = { Authorization: `Bearer ${await createSessionToken("a", "admin", "s")}` };
    const ids = async () => ((await (await incidentsRouter.request("/?country=Kenya&from=2024-01-01&to=2026-09-17&lean=1", { headers }, env)).json()) as { id: string }[]).map((r) => r.id).sort();
    // 45197 is 28 Sep 2023: before the range.
    expect(await ids()).toEqual(["dayfirst", "iso", "short"]);
    expect(await backfillOccurredAt(env)).toBe(6); // all but the unreadable one
    const at = (id: string) => (d1.db.prepare("SELECT occurred_at FROM incidents WHERE id = ?").get(id) as { occurred_at: string | null }).occurred_at;
    expect(at("dayfirst")).toBe("2025-09-28T16:00:00.000Z");
    expect(at("short")).toBe("2024-01-05T09:30:00.000Z");
    expect(at("serial")).toBe("2023-09-28T00:00:00.000Z");
    expect(at("junk")).toBeNull();
    expect(await backfillOccurredAt(env)).toBe(0);
    expect(await ids()).toEqual(["dayfirst", "iso", "short"]);
  });
});
