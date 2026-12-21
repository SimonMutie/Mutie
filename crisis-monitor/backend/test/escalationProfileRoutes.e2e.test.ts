import { describe, it, expect, beforeAll } from "vitest";
import { clientsRouter } from "../src/routes/clients";
import { createSessionToken } from "../src/auth";
import { forgetGate } from "../src/middleware";
import { alertScopeFor } from "../src/lib/clientEscalation";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

let env: Env;
const h: Record<string, Record<string, string>> = {};
const call = (who: string, path: string, method = "GET", body?: unknown) =>
  clientsRouter.request(path, { method, headers: h[who], body: body === undefined ? undefined : JSON.stringify(body) }, env);

beforeAll(async () => {
  const d1 = fakeD1();
  d1.db.exec(`
    CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT, paused INTEGER NOT NULL DEFAULT 0, can_live_osint INTEGER NOT NULL DEFAULT 1, can_trends INTEGER NOT NULL DEFAULT 1, can_afrintel INTEGER NOT NULL DEFAULT 1, no_x_data INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, role TEXT, client_id TEXT, is_client_admin INTEGER DEFAULT 0, read_only INTEGER DEFAULT 0, disabled INTEGER DEFAULT 0, tokens_valid_after INTEGER DEFAULT 0);
    CREATE TABLE alerts (id TEXT PRIMARY KEY, query_id TEXT, level TEXT, title TEXT, description TEXT, metric_snapshot TEXT, geo_label TEXT, geo_lat REAL, geo_lng REAL, created_at TEXT, resolved_at TEXT);
    INSERT INTO clients (id, name) VALUES ('acme', 'Acme'), ('other', 'Other');
    INSERT INTO users (id, username, role, client_id, is_client_admin, read_only) VALUES
      ('a', 'admin', 'admin', NULL, 0, 0), ('boss', 'boss', 'client', 'acme', 1, 0), ('m', 'mary', 'client', 'acme', 0, 0), ('x', 'xavier', 'client', 'other', 1, 0);
  `);
  env = { DB: d1.DB, SESSION_SECRET: "s" } as unknown as Env;
  for (const [id, role] of [["a", "admin"], ["boss", "client"], ["m", "client"], ["x", "client"]] as const)
    h[id] = { Authorization: `Bearer ${await createSessionToken(id, role, "s")}`, "Content-Type": "application/json" };
  forgetGate();
});

describe("a client's escalation profile, by route", () => {
  it("starts as the platform's rules", async () => {
    const r = (await (await call("a", "/acme/escalation-profile")).json()) as { custom: boolean; profile: { categories: string[] } };
    expect(r.custom).toBe(false);
    expect(r.profile.categories).toEqual(["NSAG", "STF", "ICV", "POL"]);
  });

  it("can be set by Afrilens and adjusted by the client's own admin, not by its other logins or other clients", async () => {
    expect((await call("a", "/acme/escalation-profile", "PUT", { areas: { countries: ["CF"] } })).status).toBe(200);
    const r = await call("boss", "/acme/escalation-profile", "PUT", { areas: { countries: ["CF", "TD"] }, categories: ["NSAG", "PRO"] });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { profile: { categories: string[] } }).profile.categories).toEqual(["NSAG", "PRO"]);
    expect((await call("m", "/acme/escalation-profile", "PUT", { categories: ["CRM"] })).status).toBe(404);
    expect((await call("x", "/acme/escalation-profile")).status).toBe(404);
  });

  it("refuses a profile that does not make sense", async () => {
    const r = await call("a", "/acme/escalation-profile", "PUT", { categories: ["NOPE"] });
    expect(r.status).toBe(400);
  });

  it("gives the client's logins its own alerts, others and Afrilens the platform's, and can go back", async () => {
    expect(await alertScopeFor(env, "m", "client")).toEqual({ sql: "a.client_id = ?", params: ["acme"] });
    expect(await alertScopeFor(env, "x", "client")).toEqual({ sql: "a.client_id IS NULL", params: [] });
    expect(await alertScopeFor(env, "a", "admin")).toEqual({ sql: "a.client_id IS NULL", params: [] });
    expect((await call("boss", "/acme/escalation-profile", "DELETE")).status).toBe(200);
    expect(await alertScopeFor(env, "m", "client")).toEqual({ sql: "a.client_id IS NULL", params: [] });
  });
});
