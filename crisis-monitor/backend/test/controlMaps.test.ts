import { beforeAll, describe, expect, it } from "vitest";
import { controlMapsRouter } from "../src/routes/controlMaps";
import { createSessionToken } from "../src/auth";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

describe("territorial control maps", () => {
  let env: Env;
  let admin: Record<string, string>;
  let viewer: Record<string, string>;
  beforeAll(async () => {
    const d1 = fakeD1();
    d1.db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, client_id TEXT, read_only INTEGER DEFAULT 0, disabled INTEGER DEFAULT 0, tokens_valid_after INTEGER DEFAULT 0);
      INSERT INTO users (id, username) VALUES ('a', 'admin'), ('u', 'ann');`);
    env = { DB: d1.DB, SESSION_SECRET: "s" } as unknown as Env;
    admin = { Authorization: `Bearer ${await createSessionToken("a", "admin", "s")}`, "Content-Type": "application/json" };
    viewer = { Authorization: `Bearer ${await createSessionToken("u", "client", "s")}`, "Content-Type": "application/json" };
  });
  const call = (path: string, init: RequestInit) => controlMapsRouter.request(path, init, env);
  const square = { type: "Polygon", coordinates: [[[32, 15], [33, 15], [33, 16], [32, 16], [32, 15]]] };

  it("lets admins draw groups' areas and everyone signed in see them", async () => {
    expect((await call("/layers", { method: "POST", headers: viewer, body: JSON.stringify({ name: "RSF", color: "#d97706" }) })).status).toBe(403);
    const layer = ((await (await call("/layers", { method: "POST", headers: admin, body: JSON.stringify({ name: "RSF", color: "#d97706" }) })).json()) as { layer: { id: string } }).layer;
    const made = await call("/areas", { method: "POST", headers: admin, body: JSON.stringify({ layerId: layer.id, status: "control", label: "Khartoum North", asOf: "2026-11-20", geometry: square }) });
    expect(made.status).toBe(201);
    expect((await call("/areas", { method: "POST", headers: admin, body: JSON.stringify({ layerId: layer.id, status: "owned", geometry: square }) })).status).toBe(400);
    const seen = (await (await call("/", { headers: viewer })).json()) as { layers: unknown[]; areas: { status: string; geometry: { type: string } }[] };
    expect(seen.layers).toHaveLength(1);
    expect(seen.areas[0].geometry.type).toBe("Polygon");
    // Removing a group removes its areas.
    await call(`/layers/${layer.id}`, { method: "DELETE", headers: admin });
    expect(((await (await call("/", { headers: viewer })).json()) as { areas: unknown[] }).areas).toHaveLength(0);
  });

  it("keeps a placed image to trace over, and serves it as an image", async () => {
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const o = ((await (await call("/overlays", { method: "POST", headers: admin, body: JSON.stringify({ name: "Sudan control map", image: png, north: 22, south: 9, east: 38, west: 22 }) })).json()) as { overlay: { id: string } }).overlay;
    await call(`/overlays/${o.id}`, { method: "PATCH", headers: admin, body: JSON.stringify({ north: 23, opacity: 0.4 }) });
    const list = (await (await call("/overlays", { headers: viewer })).json()) as { overlays: { north: number; opacity: number }[] };
    expect(list.overlays[0]).toMatchObject({ north: 23, opacity: 0.4 });
    const img = await call(`/overlays/${o.id}/image`, { headers: viewer });
    expect(img.headers.get("content-type")).toBe("image/png");
  });

  it("starts Sudan's map from the platform's state boundaries, once, and tags groups with their country", async () => {
    expect((await call("/countries/SD", { method: "POST", headers: viewer })).status).toBe(403);
    const r = (await (await call("/countries/SD", { method: "POST", headers: admin })).json()) as { seeded: boolean; areas: number };
    expect(r).toMatchObject({ seeded: true });
    expect(r.areas).toBe(17);
    // A second start keeps what is there: no duplicate groups or areas.
    expect(((await (await call("/countries/SD", { method: "POST", headers: admin })).json()) as { areas: number }).areas).toBe(0);
    const seen = (await (await call("/", { headers: viewer })).json()) as { layers: { id: string; country: string; name: string }[]; areas: { layerId: string; status: string; asOf: string; geometry: { type: string } }[] };
    const sd = seen.layers.filter((l) => l.country === "SD");
    expect(sd.map((l) => l.name)).toEqual(["Sudanese Armed Forces (SAF)", "Rapid Support Forces (RSF)"]);
    const ids = new Set(sd.map((l) => l.id));
    const sudanAreas = seen.areas.filter((a) => ids.has(a.layerId));
    expect(sudanAreas).toHaveLength(17);
    expect(sudanAreas.every((a) => a.geometry.type === "MultiPolygon" && a.asOf)).toBe(true);
    expect(sudanAreas.filter((a) => a.status === "contested")).toHaveLength(3);
    // A country without a starting map adds nothing; a group can be given a country.
    expect(((await (await call("/countries/ML", { method: "POST", headers: admin })).json()) as { seeded: boolean }).seeded).toBe(false);
    const g = ((await (await call("/layers", { method: "POST", headers: admin, body: JSON.stringify({ name: "JNIM", color: "#444444", country: "ML" }) })).json()) as { layer: { country: string } }).layer;
    expect(g.country).toBe("ML");
  });
});
