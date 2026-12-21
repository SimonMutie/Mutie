import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type { Env } from "../src/bindings";
import { createSessionToken, verifySessionToken } from "../src/auth";
import { requireAuth } from "../src/middleware";
import { fakeD1 } from "./fakeD1";

/** A session in use is renewed once its token is a day old, so a reader is not cut off mid-task (14 Dec 2026). */
describe("session renewal", () => {
  it("sends a fresh token for a day-old session, none for a new one", async () => {
    const d1 = fakeD1();
    d1.db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, read_only INTEGER, disabled INTEGER, tokens_valid_after INTEGER, role TEXT, client_id TEXT); CREATE TABLE clients (id TEXT PRIMARY KEY, paused INTEGER, can_live_osint INTEGER, can_trends INTEGER, can_afrintel INTEGER, no_x_data INTEGER); INSERT INTO users VALUES ('u1',0,0,0,'admin',NULL);");
    const env = { DB: d1.DB, SESSION_SECRET: "s3cret" } as unknown as Env;
    const app = new Hono<{ Bindings: Env }>();
    app.use("*", requireAuth as never);
    app.get("/x", (c) => c.json({ ok: true }));
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.now() - 2 * 86_400_000));
    const old = await createSessionToken("u1", "admin", "s3cret");
    vi.useRealTimers();
    const r1 = await app.request("/x", { headers: { Authorization: `Bearer ${old}` } }, env);
    expect(r1.status).toBe(200);
    const fresh = r1.headers.get("X-Lens-Token");
    expect(fresh).toBeTruthy();
    expect((await verifySessionToken(fresh!, "s3cret"))?.userId).toBe("u1");
    const r2 = await app.request("/x", { headers: { Authorization: `Bearer ${fresh}` } }, env);
    expect(r2.status).toBe(200);
    expect(r2.headers.get("X-Lens-Token")).toBeNull();
  });
});
