import { describe, expect, it, vi } from "vitest";

// A straight-ish road from Nairobi north-east to Mandera.
const ROAD: [number, number][] = [[36.8172, -1.2864], [37.07, -1.03], [37.65, 0.05], [38.6, 1.2], [39.57, 1.75], [40.07, 2.74], [41.0, 3.3], [41.86, 3.94]];

vi.mock("../src/lib/routing", () => ({
  roadRoute: vi.fn(async () => ({ coordinates: ROAD, distanceMeters: 1_010_000, durationSeconds: 15 * 3600, provider: "OpenStreetMap routing (OSRM)" })),
}));
const ANALYSIS = vi.hoisted(() => ({
  headline: "RSF drone strikes widen beyond Darfur as El Fasher fighting continues",
  bluf: "Fighting intensified around El Fasher while drone strikes reached new areas.",
  risk_level: "Extreme", trend: "Escalating",
  key_developments: [{ date: "2026-11-28", location: "El Fasher, North Darfur", title: "Shelling of Abu Shouk camp", detail: "RSF shelling hit the camp." }],
  patterns: [{ title: "Drones reach the east", detail: "Two strikes in Kassala, none the week before." }],
  geography: "Violence concentrated in North Darfur.", actors: "RSF and SAF.", humanitarian: "Access to El Fasher remains cut.",
  scenarios: [{ name: "Continued siege", probability: 60, description: "Fighting continues.", signposts: ["More shelling"] }, { name: "Major assault", probability: 25, description: "RSF storms the city.", signposts: ["Massing"] }, { name: "Local truce", probability: 15, description: "Pause.", signposts: ["Talks"] }],
  watch: ["Drone strikes in the east"], callouts: [{ n: 1, place: "El Fasher", text: "Shelling of Abu Shouk camp" }], caveats: "Communications are limited in Darfur.",
}));
const DECK_EXTRA = vi.hoisted(() => ({
  key_messages: ["El Fasher siege deepens", "Drones now reach eastern Sudan", "Aid access to Darfur remains cut"],
  slide_titles: { trend: "Deaths spiked as shelling of El Fasher resumed", risk_map: "Risk is extreme in North Darfur and rising in Kassala", incident_map: "The deadliest events cluster around El Fasher", kinds: "Shelling and drones drive the toll", hotspots: "Kassala joins North Darfur as a hotspot", actors: "RSF is named in almost every event", humanitarian: "Civilians in camps bear the brunt" },
  implications: [{ title: "Eastern operations now exposed", detail: "Drone reach to Kassala puts the eastern logistics hub at risk." }],
  recommendations: [{ title: "Review Kassala staff posture", detail: "Move non-essential staff away from the airport.", priority: "Immediate", owner: "Security team" }],
}));
vi.mock("../src/lib/llm", async (orig) => ({
  ...(await orig<typeof import("../src/lib/llm")>()),
  callStructured: vi.fn(async (_env: unknown, opts: { toolName: string }) => opts.toolName === "write_analysis" ? { provider: "anthropic", model: "t", data: ANALYSIS } : opts.toolName === "write_briefing" ? { provider: "anthropic", model: "t", data: { ...ANALYSIS, ...DECK_EXTRA } } : ({ provider: "anthropic", model: "t", data: { callouts: [{ n: 1, place: "Elwak", text: "IED on a police vehicle" }], risk_level: "High", risk_rationale: "Two serious incidents in the north-east.", assessment: "Risk concentrates in the north-east, beyond Wajir." } })),
}));

import { createTask, getTask, getTaskSvg, haversineKm, indexRoute, locate, measure, resetTaskTable, runTask, saveTaskSvgEdit, shareTaskMap, sharedTaskMap, specFrom, unshareTaskMap } from "../src/lib/afrIntelTasks";
import { listNotifications, resetNotificationTable } from "../src/lib/notifications";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

const recent = new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);
const old = new Date(Date.now() - 900 * 86_400_000).toISOString().slice(0, 10);

function setup() {
  resetTaskTable();
  resetNotificationTable();
  const d1 = fakeD1();
  d1.db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT, client_id TEXT);
    CREATE TABLE clients (id TEXT PRIMARY KEY, can_view_all_incidents INTEGER);
    CREATE TABLE incidents (id TEXT PRIMARY KEY, owner_id TEXT, occurred_date TEXT, occurred_at TEXT, latitude REAL, longitude REAL, country TEXT, province TEXT, county TEXT, city TEXT, suburb TEXT, precise_location TEXT,
      sector TEXT, tactic TEXT, actor TEXT, severity TEXT, details TEXT, civilian_death_child INTEGER, civilian_death_female INTEGER, civilian_death_male INTEGER, civilian_death_unknown INTEGER,
      civilian_injury_female INTEGER, civilian_injury_male INTEGER, civilian_injury_unknown INTEGER, kidnappings_ngo INTEGER);
    CREATE TABLE escalation_incidents (id TEXT PRIMARY KEY, country_code TEXT, country_name TEXT, location_label TEXT, lat REAL, lon REAL, geo_precision TEXT, level TEXT, status TEXT, headline TEXT, summary TEXT, assessment TEXT, outlook TEXT, caveats TEXT, detail TEXT, synthesis_model TEXT, first_event_date TEXT, last_event_date TEXT, updated_at TEXT);
    CREATE TABLE escalation_reports (id TEXT PRIMARY KEY, article_id TEXT, incident_id TEXT, country_code TEXT, country_name TEXT, place TEXT, admin1 TEXT, lat REAL, lon REAL, geo_precision TEXT, geo_method TEXT, geo_label TEXT, event_date TEXT, date_basis TEXT, actors TEXT, indicators TEXT, fatalities INTEGER, trajectory TEXT, trajectory_reason TEXT, what_happened TEXT, significance TEXT, confidence TEXT, notes TEXT, excerpt TEXT, created_at TEXT);
    INSERT INTO users VALUES ('me', 'client', NULL), ('other', 'client', NULL);`);
  const ins = d1.db.prepare("INSERT INTO incidents (id, owner_id, occurred_date, latitude, longitude, country, city, tactic, severity, details, civilian_death_unknown) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
  // On the road near Elwak (critical), 2 km off the road near Wajir, 20 km off the road, someone else's, and an old one.
  ins.run("near1", "me", recent, 3.30 + 0.005, 41.0, "Kenya", "Elwak", "IED", "Critical", "IED struck a police vehicle", 4);
  ins.run("near2", "me", recent, 1.75 + 0.018, 39.57, "Kenya", "Wajir", "Shooting", null, "Gunmen shot a trader", 1);
  ins.run("far", "me", recent, 1.2 + 0.18, 38.6, "Kenya", "Off-road", "Raid", "High", "Far from the road", 0);
  ins.run("theirs", "other", recent, 2.74, 40.07, "Kenya", "Wajir", "Raid", "High", "Another client's incident", 2);
  ins.run("old", "me", old, 3.94, 41.86, "Kenya", "Mandera", "Raid", "High", "Long ago", 0);
  d1.db.prepare("INSERT INTO escalation_incidents (id, country_code, country_name, location_label, lat, lon, geo_precision, level, status, headline, summary, detail, last_event_date, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("lens1", "KE", "Kenya", "Mandera", 3.93, 41.85, "place", "elevated", "expired", "Al-Shabaab attack on Mandera outpost", "Militants attacked an outpost.", JSON.stringify({ fatalitiesMax: 3, sources: [] }), recent, recent);
  return { env: { DB: d1.DB } as unknown as Env };
}

describe("measuring along a road", () => {
  it("finds distance, side and how far along", () => {
    const ix = indexRoute([[36, 0], [37, 0]], 5);
    const north = measure(ix, 0.02, 36.5)!;
    expect(north.distanceKm).toBeCloseTo(2.2, 1);
    expect(north.chainageKm).toBeCloseTo(55.6, 0);
    expect(north.side).toBe("left");
    expect(measure(ix, -0.02, 36.5)!.side).toBe("right");
    expect(measure(ix, 1, 36.5)).toBeNull();
  });
  it("finds places by name, then by the model's coordinates", () => {
    const n = locate({ name: "Mandera", country: "KE", lat: null, lng: null });
    expect(haversineKm(n.lat, n.lon, 3.94, 41.86)).toBeLessThan(5);
    expect(locate({ name: "Nowhereville", country: "KE", lat: 1, lng: 37 })).toMatchObject({ lat: 1, lon: 37 });
    expect(() => locate({ name: "Nowhereville", country: "KE", lat: null, lng: null })).toThrow(/Could not find/);
  });
  it("reads Assist's task", () => {
    expect(specFrom({ kind: "route_corridor", title: null, from: { name: "Nairobi", country: "ke", lat: null, lng: null }, to: { name: "Mandera", country: "KE", lat: 3.9, lng: 41.8 }, via: [], center: null, buffer_km: 3, radius_km: 25, days: null, annotate: 10 })).toMatchObject({ bufferKm: 3, days: null, from: { country: "KE" } });
    expect(specFrom({ kind: "route_corridor", from: null })).toBeNull();
  });
});

describe("AfrIntel route task", () => {
  it("maps the incidents within 3 km of the road, numbers the major ones, and sends the map to the bell", async () => {
    const { env } = setup();
    const spec = specFrom({ kind: "route_corridor", title: null, from: { name: "Nairobi", country: "KE", lat: null, lng: null }, to: { name: "Mandera", country: "KE", lat: null, lng: null }, via: [], center: null, buffer_km: 3, radius_km: 25, days: 365, annotate: 10 })!;
    const t = await createTask(env, "me", "Create a route from Nairobi to Mandera and populate incidents within 3 km", spec);
    const done = await runTask(env, t.id);
    expect(done?.status).toBe("done");
    const r = done!.result!;
    expect(r.incidents.map((i) => i.id).sort()).toEqual(["lens1", "near1", "near2"]);
    expect(r.counts).toMatchObject({ total: 3, database: 2, lens: 1 });
    const elwak = r.incidents.find((i) => i.id === "near1")!;
    expect(elwak.distanceKm).toBeLessThan(1);
    expect(elwak.n).not.toBeNull();
    expect(r.title).toBe("Security incidents within 3 km of the Nairobi–Mandera road");
    const svg = (await getTaskSvg(env, t.id, "me"))!;
    expect(svg).toContain("Security incidents within 3 km of the Nairobi–Mandera road");
    for (const bit of [">N</text>", "LEGEND", "OVERALL RISK", "RISK ALONG THE ROUTE", "IED on a police vehicle", "Corridor, 3 km each side of the road", "km</text>", "ASSESSMENT", 'data-layer="annotations"', "Terrorism / IED"]) expect(svg).toContain(bit);
    expect(svg).not.toContain("MAJOR INCIDENTS");
    expect(r.risk?.level).toBe("High");
    expect(r.incidents.find((i) => i.id === "near1")?.cls).toBe("terrorism");
    expect(await getTaskSvg(env, t.id, "other")).toBeNull();
    expect(await getTask(env, t.id, "other")).toBeNull();
    // Callouts carry what the map editor needs to move a box and redraw its leader.
    expect(svg).toMatch(/data-callout="1" data-ax="[\d.]+" data-ay="[\d.]+"/);
    expect(svg).toContain('data-box="1"');
    // An edited map is kept beside the original, for its owner only, and can be reset.
    const edited = svg.replace("Security incidents within 3 km", "Incidents near the road");
    expect(await saveTaskSvgEdit(env, t.id, "other", edited)).toBe(false);
    expect(await saveTaskSvgEdit(env, t.id, "me", edited)).toBe(true);
    expect(await getTaskSvg(env, t.id, "me", false)).toContain("Incidents near the road");
    expect(await getTaskSvg(env, t.id, "me")).toBe(svg);
    await saveTaskSvgEdit(env, t.id, "me", null);
    expect(await getTaskSvg(env, t.id, "me", false)).toBe(svg);
    // A public link shows the map as last edited, only for its owner to make, and stops when unshared.
    expect(await shareTaskMap(env, t.id, "other")).toBeNull();
    const link = (await shareTaskMap(env, t.id, "me"))!;
    expect((await shareTaskMap(env, t.id, "me"))!.token).toBe(link.token);
    await saveTaskSvgEdit(env, t.id, "me", edited);
    expect(await sharedTaskMap(env, link.token)).toMatchObject({ title: "Security incidents within 3 km of the Nairobi–Mandera road", svg: edited });
    await unshareTaskMap(env, t.id, "me");
    expect(await sharedTaskMap(env, link.token)).toBeNull();
    expect((await shareTaskMap(env, t.id, "me"))!.token).not.toBe(link.token);
    const { notifications, unread } = await listNotifications(env, "me");
    expect(unread).toBe(1);
    expect(notifications[0]).toMatchObject({ link_kind: "afrintel_task", link_id: t.id, title: r.title });
    // Running again does nothing: it is claimed once.
    await runTask(env, t.id);
    expect((await listNotifications(env, "me")).notifications).toHaveLength(1);
  });
});

describe("AfrIntel analysis task", () => {
  it("reads Assist's analysis request with a week by default", () => {
    expect(specFrom({ kind: "analysis", title: null, countries: ["sd"], focus: null, from: null, to: null, via: [], center: null, buffer_km: 5, radius_km: 25, days: null, annotate: 8 })).toMatchObject({ kind: "analysis", countries: ["SD"], days: 7 });
    expect(specFrom({ kind: "analysis", countries: [], days: 7 })).toBeNull();
  });
  it("writes a week's analysis of Sudan with a map, charts and scenarios, compared with the week before", async () => {
    const { env } = setup();
    const d1 = (env.DB as unknown as { prepare: (s: string) => { bind: (...a: unknown[]) => { run: () => Promise<unknown> } } });
    const day = (n: number) => new Date(Date.now() + 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10);
    const add = (id: string, inc: string | null, date: string, admin1: string, lat: number, lon: number, ind: string[], deaths: number, text: string, actors: string[]) =>
      d1.prepare("INSERT INTO escalation_reports (id, article_id, incident_id, country_code, country_name, place, admin1, lat, lon, geo_precision, geo_method, geo_label, event_date, date_basis, actors, indicators, fatalities, trajectory, what_happened, confidence, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(id, "a" + id, inc, "SD", "Sudan", null, admin1, lat, lon, "place", "gazetteer", null, date, "reported", JSON.stringify(actors), JSON.stringify(ind), deaths, "escalation", text, "high", date).run();
    await add("r1", "i1", day(1), "North Darfur", 13.63, 25.35, ["heavy_weapons", "attack_on_civilians"], 12, "RSF shelling hit Abu Shouk camp in El Fasher", ["RSF"]);
    await add("r2", "i1", day(1), "North Darfur", 13.63, 25.35, ["heavy_weapons"], 9, "Second report of the same shelling", ["RSF"]);
    await add("r3", "i2", day(2), "Kassala", 15.45, 36.4, ["air_or_drone_strike"], 2, "Drone strike on Kassala airport", ["RSF"]);
    await add("r4", "i3", day(9), "North Darfur", 13.6, 25.3, ["armed_clash"], 4, "Clashes west of El Fasher", ["SAF", "RSF"]);
    const spec = specFrom({ kind: "analysis", title: null, countries: ["SD"], focus: null, from: null, to: null, via: [], center: null, buffer_km: 5, radius_km: 25, days: 7, annotate: 8 })!;
    const t = await createTask(env, "me", "Analyse the Sudan conflict over the past week with graphs and maps", spec);
    const done = await runTask(env, t.id);
    expect(done?.status).toBe("done");
    const r = done!.result!;
    expect(r.kind).toBe("analysis");
    expect(r.counts.total).toBe(2); // the two reports of one shelling are one event
    expect(r.incidents.find((i) => i.place.includes("North Darfur"))).toMatchObject({ deaths: 12, severity: "Critical" });
    expect(r.risk?.level).toBe("Extreme");
    const html = (await getTaskSvg(env, t.id, "me"))!;
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    for (const bit of ["Sudan: weekly situation analysis", "RSF drone strikes widen", "Events per day", "Hotspots by state", "Events by kind", "Reported deaths per day", "Scenarios: the next 7 days", "Continued siege", "60%", "Patterns that stand out", 'data-layer="annotations"', "Kassala", "Indicators to watch"]) expect(html).toContain(bit);
    const { notifications } = await listNotifications(env, "me");
    expect(notifications[0].body).toContain("Open to read the analysis");
  });
});

describe("AfrIntel presentation task", () => {
  it("reads Assist's presentation request with 30 days by default and an audience", () => {
    expect(specFrom({ kind: "presentation", title: null, countries: ["sd", "ss"], focus: null, audience: "the board", from: null, to: null, via: [], center: null, buffer_km: 5, radius_km: 25, days: null, annotate: 8 })).toMatchObject({ kind: "presentation", countries: ["SD", "SS"], days: 30, audience: "the board" });
  });
  it("builds the deck's data: numbers, series, risk by area, two maps and the strategic writing", async () => {
    const { env } = setup();
    const d1 = (env.DB as unknown as { prepare: (s: string) => { bind: (...a: unknown[]) => { run: () => Promise<unknown> } } });
    const day = (n: number) => new Date(Date.now() + 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10);
    const add = (id: string, date: string, admin1: string, lat: number, lon: number, ind: string[], deaths: number, text: string) =>
      d1.prepare("INSERT INTO escalation_reports (id, article_id, incident_id, country_code, country_name, place, admin1, lat, lon, geo_precision, geo_method, geo_label, event_date, date_basis, actors, indicators, fatalities, trajectory, what_happened, confidence, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(id, "a" + id, id, "SD", "Sudan", null, admin1, lat, lon, "place", "gazetteer", null, date, "reported", JSON.stringify(["RSF"]), JSON.stringify(ind), deaths, "escalation", text, "high", date).run();
    for (let i = 0; i < 12; i++) await add("n" + i, day(i * 2), "North Darfur", 13.63, 25.35, ["heavy_weapons"], 3, "RSF shelling in El Fasher");
    await add("k1", day(3), "Kassala", 15.45, 36.4, ["air_or_drone_strike"], 2, "Drone strike on Kassala airport");
    await add("o1", day(40), "Khartoum", 15.55, 32.53, ["armed_clash"], 1, "Clashes in Omdurman");
    const spec = specFrom({ kind: "presentation", title: null, countries: ["SD"], focus: null, audience: "the board", from: null, to: null, via: [], center: null, buffer_km: 5, radius_km: 25, days: 30, annotate: 8 })!;
    const t = await createTask(env, "me", "Make a strategic PowerPoint on Sudan for the board", spec);
    const done = await runTask(env, t.id);
    expect(done?.status).toBe("done");
    expect(done!.result!.kind).toBe("presentation");
    const deck = JSON.parse((await getTaskSvg(env, t.id, "me"))!);
    expect(deck).toMatchObject({ version: 1, days: 30, audience: "the board", level: "Extreme", keyMessages: DECK_EXTRA.key_messages, totals: { events: 13, prevEvents: 1 } });
    expect(deck.series.labels).toHaveLength(30);
    expect(deck.series.events.reduce((a: number, b: number) => a + b, 0)).toBe(13);
    expect(deck.areas[0]).toMatchObject({ name: "North Darfur", events: 12, level: "High" });
    expect(deck.areas.find((a: { name: string }) => a.name === "Kassala")).toMatchObject({ isNew: true });
    expect(deck.maps.risk).toContain("<svg");
    expect(deck.maps.incidents).toContain('data-layer="annotations"');
    expect(deck.recommendations[0]).toMatchObject({ priority: "Immediate", owner: "Security team" });
    expect(JSON.stringify(deck).length).toBeLessThan(1_800_000);
    if (process.env.DECK_OUT) (await import("node:fs")).writeFileSync(process.env.DECK_OUT, JSON.stringify(deck));
    const { notifications } = await listNotifications(env, "me");
    expect(notifications[0].body).toContain("download the animated PowerPoint");
  });
});
