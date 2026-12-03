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
      [null, "28-Sep-2026", "2026-09-28"],
      [null, "28 Sep 2026", "2026-09-28"],
      [null, "Sep 28, 2026", "2026-09-28"],
      [null, "28 September 2026", "2026-09-28"],
      [null, "3-Nov-26", "2026-11-03"],
      [null, "2026-11-30 14:00:00", "2026-11-30"],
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
      if (cases[i][2] && !/[a-z]/i.test(cases[i][1] ?? "")) expect(incidentDay(cases[i][0], cases[i][1])).toBe(cases[i][2]);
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

  it("says why a search found nothing, and matches a country whatever its case or spaces", async () => {
    const d1 = fakeD1();
    d1.db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, client_id TEXT, read_only INTEGER DEFAULT 0, disabled INTEGER DEFAULT 0, tokens_valid_after INTEGER DEFAULT 0);
      INSERT INTO users (id, username) VALUES ('a', 'admin');
      CREATE TABLE incidents (id TEXT PRIMARY KEY, owner_id TEXT, occurred_at TEXT, occurred_date TEXT, occurred_time TEXT, country TEXT, latitude REAL, longitude REAL, raw_row TEXT, created_at TEXT);
      INSERT INTO incidents (id, occurred_date, country, latitude, longitude, created_at) VALUES
        ('a', '2026-11-02', 'KENYA ', NULL, NULL, '2026-12-02'), ('b', '01/11/2026', 'Kenya', -1.2, 36.8, '2026-12-02'),
        ('c', 'last Tuesday', 'Kenya', -1.2, 36.8, '2026-12-02'), ('d', '2023-05-01', 'Kenya', 0.5, 35.2, '2024-01-01');`);
    const env = { DB: d1.DB, SESSION_SECRET: "s" } as unknown as Env;
    const headers = { Authorization: `Bearer ${await createSessionToken("a", "admin", "s")}` };
    const check = await (await incidentsRouter.request("/match-check?country=Kenya&from=2026-11-01&to=2026-11-30", { headers }, env)).json();
    expect(check).toMatchObject({ matchingWithoutDates: 4, withReadableDate: 3, firstDay: "2023-05-01", lastDay: "2026-11-02", inDates: 2, inDatesOnMap: 1, unreadableExamples: ["last Tuesday"] });
  });

  it("works out the day for 93,000 incidents quickly once their timestamps are filled in", async () => {
    const d1 = fakeD1();
    d1.db.exec(`CREATE TABLE incidents (id INTEGER, occurred_at TEXT, occurred_date TEXT, occurred_time TEXT)`);
    const ins = d1.db.prepare("INSERT INTO incidents VALUES (?, ?, ?, NULL)");
    const forms = ["2025-03-01T10:00:00.000Z", null, null, null];
    const dates = ["2025-03-01", "28/09/2025", "5-Nov-2026", "45197"];
    d1.db.exec("BEGIN");
    for (let i = 0; i < 93_000; i++) ins.run(i, forms[i % 4], dates[i % 4]);
    d1.db.exec("COMMIT");
    const env = { DB: d1.DB } as unknown as Env;
    while ((await backfillOccurredAt(env, 20_000)) > 0);
    const t = Date.now();
    const r = d1.db.prepare(`SELECT COUNT(*) AS n FROM incidents WHERE ${INCIDENT_DAY_SQL} BETWEEN '2024-01-01' AND '2026-12-31'`).get() as { n: number };
    expect(r.n).toBe(69_750);
    console.log("93,000 incidents read in", Date.now() - t, "ms");
    expect(Date.now() - t).toBeLessThan(1000);
  });
});
