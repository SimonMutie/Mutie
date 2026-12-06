import { describe, it, expect, beforeAll } from "vitest";
import { dutyOfCareRouter } from "../src/routes/dutyOfCare";
import { syncDutyOfCare, fieldIncidentRow, distanceKm } from "../src/lib/dutyOfCare";
import { createSessionToken } from "../src/auth";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

/** A stand-in for the Vigilens Worker behind the VIGILENS service binding. */
function fakeVigilens() {
  const seen: { path: string; method: string; auth: string | null; user: Record<string, unknown> | null; body: string }[] = [];
  let urgentCalls = 0;
  const fetcher = {
    async fetch(input: string, init: RequestInit = {}) {
      const url = new URL(input);
      const h = new Headers(init.headers);
      const raw = h.get("X-Lens-User");
      seen.push({ path: url.pathname + url.search, method: init.method || "GET", auth: h.get("Authorization"), user: raw ? JSON.parse(decodeURIComponent(escape(atob(raw)))) : null, body: String(init.body ?? "") });
      const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
      if (url.pathname === "/api/ops/overview")
        return j({
          staff: [
            { id: 1, name: "Abdi Hassan", base: "Mandera", status: "ok", lat: 3.94, lon: 41.86, lastSentAt: 1, active: true },
            { id: 2, name: "Wanjiru Kamau", base: "Nairobi", status: "ok", lat: -1.29, lon: 36.82, lastSentAt: 1, active: true },
            { id: 3, name: "No Fix", base: "Garissa", status: "awaiting", lat: null, lon: null, lastSentAt: null, active: true },
          ],
        });
      if (url.pathname === "/api/ops/staff") return j({ id: 9, enrollCode: "ABCD-2345" });
      if (url.pathname === "/api/lens/incidents")
        return j({
          incidents: Number(url.searchParams.get("after")) >= 7 ? [] : [
            { id: 7, occurred_at: Date.UTC(2026, 11, 6, 6, 30), received_at: Date.UTC(2026, 11, 6, 6, 40), lat: 3.9366, lon: 41.867, tactic_code: "AOG-01-07", actor: "al-Shabaab",
              killed: 2, injured: 5, kidnapped: null, details: "Mortar rounds near Mandera market", channels: "mesh,sms", reporter: "Abdi Hassan", base: "Mandera", org: "Client One", lens_client_id: "c1",
              coded: { tactic: "Mortar", operation: "Direct Fire", sector: "AOG / Terrorism", sectorCode: "AOG", opCode: "AOG-01" } },
          ],
        });
      if (url.pathname === "/api/lens/urgent") {
        urgentCalls++;
        return j(urgentCalls === 1 ? { events: [], latest: 40 } : { events: [{ id: 41, kind: "sos", detail: "Abdi Hassan: SOS via Mesh + satellite", created_at: 1, lens_client_id: "c1", org: "Client One" }], latest: 41 });
      }
      return j({ error: "Not found" }, 404);
    },
  };
  return { fetcher, seen };
}

let env: Env;
let d1: ReturnType<typeof fakeD1>;
let vg: ReturnType<typeof fakeVigilens>;
let admin: Record<string, string>, client: Record<string, string>, viewer: Record<string, string>;

beforeAll(async () => {
  d1 = fakeD1();
  d1.db.exec(`
    CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, display_name TEXT, role TEXT, client_id TEXT, is_client_admin INTEGER DEFAULT 0, read_only INTEGER DEFAULT 0, disabled INTEGER DEFAULT 0, tokens_valid_after INTEGER DEFAULT 0);
    CREATE TABLE client_country_access (client_id TEXT, country TEXT);
    CREATE TABLE escalation_incidents (id TEXT PRIMARY KEY, country_name TEXT, location_label TEXT, lat REAL, lon REAL, level TEXT, status TEXT, headline TEXT, last_event_date TEXT);
    INSERT INTO clients VALUES ('c1', 'Client One');
    INSERT INTO users (id, username, display_name, role, client_id, is_client_admin, read_only) VALUES
      ('a', 'admin', 'Simon Mutie', 'admin', NULL, 0, 0), ('u1', 'ann', 'Ann Officer', 'client', 'c1', 1, 0), ('v1', 'vic', 'Vic Viewer', 'client', 'c1', 0, 1);
    INSERT INTO client_country_access VALUES ('c1', 'Kenya');
    INSERT INTO escalation_incidents VALUES
      ('e1', 'Kenya', 'Mandera town', 3.93, 41.85, 'critical', 'active', 'Mortar attack on Mandera market', '2026-12-06'),
      ('e2', 'Somalia', 'Bula Hawo', 3.95, 41.92, 'elevated', 'active', 'Clashes in Bula Hawo', '2026-12-06'),
      ('e3', 'Kenya', 'Lamu', -2.27, 40.9, 'watch', 'active', 'Far from everyone', '2026-12-06');
  `);
  vg = fakeVigilens();
  env = { DB: d1.DB, SESSION_SECRET: "s", VIGILENS: vg.fetcher, VIGILENS_LINK_KEY: "link-key" } as unknown as Env;
  admin = { Authorization: `Bearer ${await createSessionToken("a", "admin", "s")}`, "Content-Type": "application/json" };
  client = { Authorization: `Bearer ${await createSessionToken("u1", "client", "s")}`, "Content-Type": "application/json" };
  viewer = { Authorization: `Bearer ${await createSessionToken("v1", "client", "s")}`, "Content-Type": "application/json" };
});

const call = (e: Env, path: string, method: string, headers: Record<string, string>, body?: unknown) =>
  dutyOfCareRouter.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, e);

describe("Duty of Care link to Vigilens", () => {
  it("says it is not connected until the link is configured", async () => {
    const bare = { DB: d1.DB, SESSION_SECRET: "s" } as unknown as Env;
    expect(await (await call(bare, "/status", "GET", admin)).json()).toEqual({ connected: false });
    const r = await call(bare, "/ops/overview", "GET", admin);
    expect(r.status).toBe(503);
    expect(((await r.json()) as { notConnected: boolean }).notConnected).toBe(true);
    await syncDutyOfCare(bare); // does nothing, never throws
  });

  it("refuses anyone not signed in", async () => {
    expect((await call(env, "/ops/overview", "GET", {})).status).toBe(401);
  });

  it("passes console calls to Vigilens with the link key and the signed-in person", async () => {
    const r = await call(env, "/ops/staff?x=1", "POST", client, { name: "New Person" });
    expect(r.status).toBe(200);
    const last = vg.seen.at(-1)!;
    expect(last.path).toBe("/api/ops/staff?x=1");
    expect(last.auth).toBe("Bearer link-key");
    expect(last.user).toMatchObject({ id: "u1", name: "Ann Officer", role: "client", clientId: "c1", clientName: "Client One", clientAdmin: true, readOnly: false });
    expect(JSON.parse(last.body)).toEqual({ name: "New Person" });
    await call(env, "/ops/overview", "GET", admin);
    expect(vg.seen.at(-1)!.user).toMatchObject({ role: "admin", clientId: null });
  });

  it("stops a viewer login from changing anything", async () => {
    expect((await call(env, "/ops/alerts", "POST", viewer, { kind: "rollcall" })).status).toBe(403);
    await call(env, "/ops/overview", "GET", viewer);
    expect(vg.seen.at(-1)!.user).toMatchObject({ readOnly: true });
  });

  it("finds staff near active escalations, within the client's countries", async () => {
    const a = (await (await call(env, "/exposure?radiusKm=30", "GET", admin)).json()) as { exposures: { escalation: { id: string }; staff: { name: string; km: number }[] }[] };
    expect(a.exposures.map((x) => x.escalation.id)).toEqual(["e1", "e2"]); // critical first; Lamu has nobody near
    expect(a.exposures[0].staff.map((s) => s.name)).toEqual(["Abdi Hassan"]);
    expect(a.exposures[0].staff[0].km).toBeLessThan(3);
    const cl = (await (await call(env, "/exposure?radiusKm=30", "GET", client)).json()) as { exposures: { escalation: { id: string } }[] };
    expect(cl.exposures.map((x) => x.escalation.id)).toEqual(["e1"]); // Somalia is outside the client's access
  });

  it("stages field reports for review and rings the bell for SOS", async () => {
    await syncDutyOfCare(env); // first run: stages the report, baselines the urgent feed without notifying
    const staged = d1.db.prepare("SELECT * FROM incident_staging").all() as { dedupe_key: string; status: string; row_json: string; source_domain: string }[];
    expect(staged).toHaveLength(1);
    expect(staged[0]).toMatchObject({ dedupe_key: "vigilens|7", status: "pending", source_domain: "Vigilens field report" });
    const row = JSON.parse(staged[0].row_json);
    expect(row).toMatchObject({ date: "2026-12-06", time: "09:30", sector: "AOG / Terrorism", operation: "Direct Fire", tactic: "Mortar", tactic_code: "AOG-01-07", total_killed: 2, total_injured: 5, latitude: 3.9366 });
    expect(row.details).toContain("Field report, sent by mesh radio + satellite, SMS");
    expect(row.details).not.toContain("Abdi Hassan"); // never in text other clients may see
    expect(row.details).not.toContain("Client One");
    expect(d1.db.prepare("SELECT source_title FROM incident_staging").get()).toEqual({ source_title: "Field report — Abdi Hassan (Client One)" }); // admin's review row only
    expect(d1.db.prepare("SELECT name FROM sqlite_master WHERE name = 'notifications'").all()).toHaveLength(0); // nobody notified

    await syncDutyOfCare(env); // second run: no new reports, one SOS
    expect(d1.db.prepare("SELECT COUNT(*) AS n FROM incident_staging").get()).toEqual({ n: 1 });
    const bells = d1.db.prepare("SELECT user_id, title FROM notifications ORDER BY user_id").all() as { user_id: string; title: string }[];
    expect(bells.map((b) => b.user_id)).toEqual(["a", "u1", "v1"]); // the admin and the client's own logins
    expect(bells[0].title).toBe("SOS — Duty of Care");
  });

  it("works out distances and a report row with no GPS", () => {
    expect(Math.round(distanceKm(-1.2864, 36.8172, -4.0435, 39.6682))).toBe(441); // Nairobi–Mombasa
    const r = fieldIncidentRow({ id: 1, occurred_at: 0, received_at: 0, lat: null, lon: null, tactic_code: "X", actor: "", killed: null, injured: null, kidnapped: null, details: "At the bridge", channels: "voice", reporter: "R", base: "", org: "O", lens_client_id: null, coded: null });
    expect(r.sector).toBeNull();
    expect(r.tactic_code).toBeNull();
    expect(String(r.details)).toContain("No GPS position");
  });
});
