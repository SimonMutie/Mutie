import { describe, expect, it } from "vitest";
import { poisRouter, publicPoisRouter } from "../src/routes/pois";
import { incidentDay } from "../src/lib/incidentDate";
import { createSessionToken } from "../src/auth";
import { cleanRings, nearestBeyond, poiIncidents, resetPoiTableCache } from "../src/lib/pois";
import { resetGeofenceTableCache } from "../src/lib/geofences";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";
import { Hono } from "hono";
import { resetShareViewerCache } from "../src/lib/shareViewer";

const today = new Date().toISOString().slice(0, 10);
// Nairobi CBD (-1.2864, 36.8172). Westlands ~3.5 km NW, Eastleigh ~3 km NE, Kibera ~5.5 km SW, Ruiru ~19 km NE.
function setup() {
  resetPoiTableCache();
  resetGeofenceTableCache();
  const d1 = fakeD1();
  d1.db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT, client_id TEXT);
    CREATE TABLE clients (id TEXT PRIMARY KEY, can_view_all_incidents INTEGER);
    INSERT INTO users VALUES ('me','client',NULL), ('other','client',NULL);
    CREATE TABLE incidents (id TEXT PRIMARY KEY, owner_id TEXT, occurred_date TEXT, occurred_time TEXT, occurred_at TEXT, latitude REAL, longitude REAL, country TEXT, province TEXT, city TEXT, suburb TEXT, precise_location TEXT, sector TEXT, tactic TEXT, actor TEXT, severity TEXT, details TEXT, raw_row TEXT,
      civilian_death_child INTEGER, civilian_death_female INTEGER, civilian_death_male INTEGER, civilian_death_unknown INTEGER, civilian_injury_female INTEGER, civilian_injury_male INTEGER, civilian_injury_unknown INTEGER, kidnappings_ngo INTEGER);
    CREATE TABLE escalation_incidents (id TEXT PRIMARY KEY, country_code TEXT, country_name TEXT, location_label TEXT, lat REAL, lon REAL, geo_precision TEXT, level TEXT, status TEXT, headline TEXT, summary TEXT, assessment TEXT, outlook TEXT, caveats TEXT, detail TEXT, synthesis_model TEXT, first_event_date TEXT, last_event_date TEXT, updated_at TEXT);`);
  const inc = d1.db.prepare(`INSERT INTO incidents (id, owner_id, occurred_date, latitude, longitude, country, city, sector, tactic, details, raw_row, civilian_death_male, civilian_injury_male) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  inc.run("rob", "me", today, -1.2676, 36.8108, "Kenya", "Westlands", "Crime", "Armed robbery", "Armed robbery at a bank", null, 1, 2);
  inc.run("arrest", "me", today, -1.2733, 36.8434, "Kenya", "Eastleigh", "Security", "Arrest operation", "Police raid", JSON.stringify({ "Combatant death - state security": 2 }), 0, 0);
  inc.run("far", "me", today, -1.1452, 36.9615, "Kenya", "Ruiru", "Crime", "Homicide", "Far away", null, 1, 0);
  // Entered by hand with a day-first date: kept by the period filter.
  inc.run("manual", "me", `${today.slice(8, 10)}/${today.slice(5, 7)}/${today.slice(0, 4)}`, -1.29, 36.82, "Kenya", "CBD", "Crime", "Carjacking", "Entered by hand", null, 0, 0);
  inc.run("theirs", "other", today, -1.287, 36.818, "Kenya", "CBD", "Crime", "Theft", "Someone else's", null, 0, 0);
  d1.db.prepare(`INSERT INTO escalation_incidents (id, country_code, country_name, location_label, lat, lon, geo_precision, level, status, headline, summary, detail, last_event_date, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run("kib", "KE", "Kenya", "Kibera", -1.3133, 36.7876, "place", "elevated", "active", "IED attack near Kibera", "Explosive device.", JSON.stringify({ reportCount: 1, sources: [], fatalitiesMax: 3 }), today, today);
  return { env: { DB: d1.DB, SESSION_SECRET: "s" } as unknown as Env };
}
const auth = async (id: string) => ({ Authorization: `Bearer ${await createSessionToken(id, "client", "s")}`, "Content-Type": "application/json" });

describe("points of interest", () => {
  it("keeps rings sorted, distinct and within limits", () => {
    expect(cleanRings([10, 2, 5, 5, -1, 1999])).toEqual([2, 5, 10]);
    expect(cleanRings([])).toEqual([2, 5, 10]);
    expect(cleanRings([150, 750, 1000, 1200])).toEqual([150, 750, 1000]);
  });

  it("finds incidents of every kind around a point, by ring, with direction, kind and toll, from the asker's data and the Lens", async () => {
    const { env } = setup();
    const hits = await poiIncidents(env, "me", { lat: -1.2864, lng: 36.8172, rings: [2, 5, 10] });
    const byId = Object.fromEntries(hits.map((h) => [h.id, h]));
    expect(Object.keys(byId).sort()).toEqual(["arrest", "lens:kib", "manual", "rob"]); // Ruiru is beyond 10 km; the other user's theft is not theirs
    expect(byId.rob).toMatchObject({ ring: 1, direction: "NNW", cls: "crime", deaths: 1, injured: 2 });
    expect(byId.arrest).toMatchObject({ cls: "security_ops", deaths: 2 });
    expect(byId["lens:kib"]).toMatchObject({ source: "lens", ring: 1, cls: "terrorism" });
  });

  it("creates, lists and deletes a point, and keeps an alert geofence in step", async () => {
    const { env } = setup();
    const h = await auth("me");
    const res = await poisRouter.request("/", { method: "POST", headers: h, body: JSON.stringify({ name: "Nairobi office", category: "Office", lat: -1.2864, lng: 36.8172, rings: [5, 2], alert_km: 5 }) }, env);
    expect(res.status).toBe(201);
    const p = (await res.json()) as { id: string; rings: number[] };
    expect(p.rings).toEqual([2, 5]);
    const fences = await (env.DB as unknown as { prepare: (s: string) => { all: () => Promise<{ results: { name: string; radius_km: number }[] }> } }).prepare("SELECT name, radius_km FROM geofences").all();
    expect(fences.results).toEqual([{ name: "Nairobi office (point of interest)", radius_km: 5 }]);
    const inc = (await (await poisRouter.request(`/${p.id}/incidents?rings=2,5,10`, { headers: h }, env)).json()) as { incidents: unknown[]; rings: number[] };
    expect(inc.rings).toEqual([2, 5, 10]);
    expect(inc.incidents).toHaveLength(4);
    expect((await poisRouter.request(`/${p.id}/incidents`, { headers: await auth("other") }, env)).status).toBe(404);
    await poisRouter.request(`/${p.id}`, { method: "PATCH", headers: h, body: JSON.stringify({ alert_km: null }) }, env);
    const after = await (env.DB as unknown as { prepare: (s: string) => { all: () => Promise<{ results: unknown[] }> } }).prepare("SELECT * FROM geofences").all();
    expect(after.results).toHaveLength(0);
    expect((await poisRouter.request(`/${p.id}`, { method: "DELETE", headers: h }, env)).status).toBe(204);
    const list = (await (await poisRouter.request("/", { headers: h }, env)).json()) as { pois: unknown[] };
    expect(list.pois).toHaveLength(0);
  });
});

describe("incident dates", () => {
  it("reads the day from any common format, day first unless it cannot be", () => {
    expect(incidentDay(null, "2026-11-30")).toBe("2026-11-30");
    expect(incidentDay(null, "30/11/2026")).toBe("2026-11-30");
    expect(incidentDay(null, "11/30/2026")).toBe("2026-11-30");
    expect(incidentDay(null, "5-3-26")).toBe("2026-03-05");
    expect(incidentDay("2026-01-02T08:00:00.000Z", "garbage")).toBe("2026-01-02");
    expect(incidentDay(null, "")).toBeNull();
  });
  it("keeps hand-entered incidents with day-first dates inside the period", async () => {
    const { env } = setup();
    const hits = await poiIncidents(env, "me", { lat: -1.2864, lng: 36.8172, rings: [2, 5, 10] }, { days: 30 });
    expect(hits.find((h) => h.id === "manual")).toMatchObject({ source: "database", date: today });
  });
});

describe("point-of-interest dashboard: assessment, branding and link", () => {
  it("saves the analyst's assessment, brands the dashboard and shares it by link, which can be withdrawn", async () => {
    const { env } = setup();
    const h = await auth("me");
    const p = (await (await poisRouter.request("/", { method: "POST", headers: h, body: JSON.stringify({ name: "Office", category: "Office", lat: -1.2864, lng: 36.8172 }) }, env)).json()) as { id: string };
    const a = { headline: "Crime dominates within 5 km", risk_level: "High", trend: "Rising", summary: "Edited by the analyst.", key_points: ["Robberies NNW", ""], recommendations: ["Avoid night movement"], days: 90, rings: [2, 5, 10] };
    const saved = (await (await poisRouter.request(`/${p.id}/analysis`, { method: "PUT", headers: h, body: JSON.stringify(a) }, env)).json()) as { analysis: { summary: string; key_points: string[] } };
    expect(saved.analysis).toMatchObject({ summary: "Edited by the analyst.", key_points: ["Robberies NNW"] });
    const logo = "data:image/png;base64,iVBORw0KGgo=";
    const b = (await (await poisRouter.request(`/${p.id}/branding`, { method: "PUT", headers: h, body: JSON.stringify({ client_name: "Acme Relief", logo_data: logo, primary: "#004b87", accent: "#f7a800" }) }, env)).json()) as { branding: { primary: string } };
    expect(b.branding.primary).toBe("#004b87");
    expect((await poisRouter.request(`/${p.id}/branding`, { method: "PUT", headers: h, body: JSON.stringify({ client_name: null, logo_data: "javascript:alert(1)", primary: "#004b87", accent: "#f7a800" }) }, env)).status).toBe(400);
    // A client without the sharing capability cannot publish.
    expect((await poisRouter.request(`/${p.id}/share`, { method: "PUT", headers: h, body: JSON.stringify({ on: true }) }, env)).status).toBe(403);
    (env.DB as unknown as { prepare: (s: string) => { bind: (...a: unknown[]) => { run: () => Promise<unknown> } } });
    const admin = { Authorization: `Bearer ${await createSessionToken("me", "admin", "s")}`, "Content-Type": "application/json" };
    const shared = (await (await poisRouter.request(`/${p.id}/share`, { method: "PUT", headers: admin, body: JSON.stringify({ on: true, days: 30, sources: "database", show_list: false }) }, env)).json()) as { share_token: string };
    expect(shared.share_token).toBeTruthy();
    const pub = (await (await publicPoisRouter.request(`/${shared.share_token}`, {}, env)).json()) as { incidents: { source: string; details: string }[]; analysis: { headline: string }; branding: { client_name: string } };
    expect(pub.analysis.headline).toBe("Crime dominates within 5 km");
    expect(pub.branding.client_name).toBe("Acme Relief");
    expect(pub.incidents.length).toBeGreaterThan(0);
    expect(pub.incidents.every((i) => i.source === "database" && i.details === "")).toBe(true);
    await poisRouter.request(`/${p.id}/share`, { method: "PUT", headers: admin, body: JSON.stringify({ on: false }) }, env);
    expect((await publicPoisRouter.request(`/${shared.share_token}`, {}, env)).status).toBe(404);
  });
});

describe("when the rings hold nothing", () => {
  it("names the nearest incidents just beyond them, nearest first", async () => {
    const { env } = setup();
    // A point 15 km east of the CBD with a 2 km ring: everything is beyond it.
    const near = await nearestBeyond(env, "me", { lat: -1.2864, lng: 36.9522, rings: [2] });
    expect(near.length).toBeGreaterThan(2);
    expect(near[0].distance_km).toBeLessThanOrEqual(near[1].distance_km);
    expect(near.every((i) => i.distance_km > 2)).toBe(true);
  });

  it("lets a published link's viewer, without an account, read only the shared point's feeds and nothing else", async () => {
    const { env } = setup();
    resetShareViewerCache();
    const db = (env.DB as unknown as { prepare: (s: string) => { bind: (...a: unknown[]) => { run: () => Promise<unknown> } } });
    await db.prepare("INSERT INTO users VALUES ('boss','admin',NULL)").bind().run();
    const admin = { Authorization: `Bearer ${await createSessionToken("boss", "admin", "s")}`, "Content-Type": "application/json" };
    const app = new Hono<{ Bindings: Env }>().route("/api/pois", poisRouter);
    const make = async (name: string) => (await (await app.request("/api/pois", { method: "POST", headers: admin, body: JSON.stringify({ name, category: "Office", lat: -1.2864, lng: 36.8172 }) }, env)).json()) as { id: string };
    const shown = await make("Shown office");
    const hidden = await make("Private office");
    const { share_token } = (await (await app.request(`/api/pois/${shown.id}/share`, { method: "PUT", headers: admin, body: JSON.stringify({ on: true }) }, env)).json()) as { share_token: string };
    const viewer = { "X-Lens-Share": share_token, "Content-Type": "application/json" };

    const list = (await (await app.request("/api/pois", { headers: viewer }, env)).json()) as { pois: { id: string; share_token: string | null }[] };
    expect(list.pois.map((p) => p.id)).toEqual([shown.id]);
    expect(list.pois[0].share_token).toBeNull();
    expect((await app.request(`/api/pois/${shown.id}/incidents`, { headers: viewer }, env)).status).toBe(200);
    expect((await app.request(`/api/pois/${hidden.id}/incidents`, { headers: viewer }, env)).status).toBe(404);
    expect((await app.request(`/api/pois/${shown.id}`, { method: "DELETE", headers: viewer }, env)).status).toBe(401);
    expect((await app.request("/api/pois", { headers: { "X-Lens-Share": "not-a-real-token" } }, env)).status).toBe(401);
  });

  it("publishes All time as All time, opens the link on the saved view, and lets the viewer change the period", async () => {
    const { env } = setup();
    const db = (env.DB as unknown as { prepare: (s: string) => { bind: (...a: unknown[]) => { run: () => Promise<unknown> } } });
    await db.prepare("INSERT INTO users VALUES ('boss','admin',NULL)").bind().run();
    const admin = { Authorization: `Bearer ${await createSessionToken("boss", "admin", "s")}`, "Content-Type": "application/json" };
    const p = (await (await poisRouter.request("/", { method: "POST", headers: admin, body: JSON.stringify({ name: "Office", category: "Office", lat: -1.2864, lng: 36.8172 }) }, env)).json()) as { id: string };
    const shared = (await (await poisRouter.request(`/${p.id}/share`, { method: "PUT", headers: admin, body: JSON.stringify({ on: true, days: null }) }, env)).json()) as { share_token: string; share: { days: number | null } };
    expect(shared.share.days).toBeNull();
    const open = async (q = "") => ((await (await publicPoisRouter.request(`/${shared.share_token}${q}`, {}, env)).json()) as { days: number | null }).days;
    expect(await open()).toBeNull();
    await poisRouter.request(`/${p.id}/layout`, { method: "PUT", headers: admin, body: JSON.stringify({ cards: [], days: 90 }) }, env);
    expect(await open()).toBe(90);
    expect(await open("?days=all")).toBeNull();
    expect(await open("?days=365")).toBe(365);
  });

  it("keeps pictures for image cards: the owner adds and reads them, the shared link shows them, nobody else can", async () => {
    const { env } = setup();
    const db = (env.DB as unknown as { prepare: (s: string) => { bind: (...a: unknown[]) => { run: () => Promise<unknown> } } });
    await db.prepare("INSERT INTO users VALUES ('boss','admin',NULL)").bind().run();
    const admin = { Authorization: `Bearer ${await createSessionToken("boss", "admin", "s")}`, "Content-Type": "application/json" };
    const p = (await (await poisRouter.request("/", { method: "POST", headers: admin, body: JSON.stringify({ name: "Office", category: "Office", lat: -1.2864, lng: 36.8172 }) }, env)).json()) as { id: string };
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    expect((await poisRouter.request(`/${p.id}/images`, { method: "POST", headers: admin, body: JSON.stringify({ data: "data:text/html;base64,PGI+" }) }, env)).status).toBe(400);
    const { id } = (await (await poisRouter.request(`/${p.id}/images`, { method: "POST", headers: admin, body: JSON.stringify({ data: png }) }, env)).json()) as { id: string };
    const mine = await poisRouter.request(`/${p.id}/images/${id}`, { headers: admin }, env);
    expect(mine.headers.get("Content-Type")).toBe("image/png");
    expect((await mine.arrayBuffer()).byteLength).toBeGreaterThan(50);
    const other = { Authorization: `Bearer ${await createSessionToken("other", "client", "s")}` };
    expect((await poisRouter.request(`/${p.id}/images/${id}`, { headers: other }, env)).status).toBe(404);
    const { share_token } = (await (await poisRouter.request(`/${p.id}/share`, { method: "PUT", headers: admin, body: JSON.stringify({ on: true }) }, env)).json()) as { share_token: string };
    expect((await publicPoisRouter.request(`/${share_token}/images/${id}`, {}, env)).status).toBe(200);
    expect((await publicPoisRouter.request(`/not-a-token/images/${id}`, {}, env)).status).toBe(404);
    const layout = { cards: [{ id: "n1", view: "note", span: 4, x: 0, y: 0, h: 6, text: "- point", group: "g1" }, { id: "i1", view: "image", span: 6, x: 4, y: 0, h: 10, imageId: id, caption: "Market", fit: "contain", group: "g1" }] };
    expect((await poisRouter.request(`/${p.id}/layout`, { method: "PUT", headers: admin, body: JSON.stringify(layout) }, env)).status).toBe(200);
  });
});
