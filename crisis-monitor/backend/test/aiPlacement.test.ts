import { beforeEach, describe, expect, it, vi } from "vitest";

const answers: Record<string, unknown>[] = [];
const prompts: string[] = [];
vi.mock("../src/lib/llm", async (orig) => ({
  ...(await orig<typeof import("../src/lib/llm")>()),
  callStructured: vi.fn(async (_env: unknown, call: { user: string }) => {
    prompts.push(call.user);
    const a = answers.shift();
    return a ? { data: a, model: "test" } : null;
  }),
}));

import { aiPlaceRecord, isShipAtSea, placingProblem, sameProvince } from "../src/lib/aiPlacement";
import { checkRowPoints } from "../src/lib/conflictPicture";

const env = { DB: undefined } as never;
const TANKER = "An unidentified projectile hit a tanker about 96 nautical miles off Ras Al Khafji, Saudi Arabia, in the Gulf, igniting a fire in the engine room, according to UKMTO.";

beforeEach(() => {
  answers.length = 0;
  prompts.length = 0;
});

describe("placing checked against country, province and sea", () => {
  it("reads province names in other spellings and languages as the same province", () => {
    expect(sameProvince("Eastern Province", "Ash Sharqiyah")).toBe(true);
    expect(sameProvince("Borno State", "Borno")).toBe(true);
    expect(sameProvince("North Kivu", "Nord-Kivu")).toBe(true);
    expect(sameProvince("Borno", "Yobe")).toBe(false);
  });
  it("knows a ship struck at sea", () => {
    expect(isShipAtSea(TANKER)).toBe(true);
    expect(isShipAtSea("Gunmen attacked a bus near Maiduguri.")).toBe(false);
  });
  it("finds a ship placed on land, a point in another country and a point in another province", () => {
    expect(placingProblem({ countryCode: "ZM", province: "Eastern", place: null, lat: -13.6, lon: 32.6 }, true)).toMatch(/on land/);
    expect(placingProblem({ countryCode: "SA", province: "Eastern Province", place: null, lat: 28.6, lon: 50.2 }, true)).toBeNull();
    expect(placingProblem({ countryCode: "SA", province: "Eastern Province", place: null, lat: -13.6, lon: 32.6 }, false)).toMatch(/Zambia/);
    expect(placingProblem({ countryCode: "NG", province: "Yobe", place: "Maiduguri", lat: 11.85, lon: 13.15 }, false)).toMatch(/Borno/);
    expect(placingProblem({ countryCode: "NG", province: "Borno", place: "Maiduguri", lat: 11.85, lon: 13.15 }, false)).toBeNull();
  });
});

describe("the AI placer", () => {
  const rec = { countryCode: "ZM", province: "Eastern Province", place: "96 nautical miles off Ras Al Khafji", lat: -13.6, lon: 32.6 };
  it("moves the tanker from Zambia to the sea off Saudi Arabia", async () => {
    answers.push({ placing_correct: false, country_iso2: "SA", province: "Eastern Province", district: null, place: "Off Ras Al Khafji", lat: 28.7, lon: 50.4, at_sea: true, reason: "The tanker was hit in the Gulf off Saudi Arabia." });
    const r = await aiPlaceRecord(env, { description: TANKER, title: null, text: TANKER, publishedAt: null, record: rec });
    expect(r).toMatchObject({ changed: true, uncertain: false, at: { countryCode: "SA", lat: 28.7, lon: 50.4 } });
    expect(prompts[0]).toMatch(/ON LAND in Eastern, Zambia/);
    expect(prompts[0]).toMatch(/ship or boat struck at sea/);
  });
  it("asks again when its answer puts the ship on land, and takes the corrected one", async () => {
    answers.push({ placing_correct: false, country_iso2: "SA", province: "Eastern Province", district: null, place: "Ras Al Khafji", lat: 28.42, lon: 48.49, at_sea: true, reason: "Saudi coast." });
    answers.push({ placing_correct: false, country_iso2: "SA", province: "Eastern Province", district: null, place: "Off Ras Al Khafji", lat: 28.9, lon: 50.3, at_sea: true, reason: "96 nm out to sea." });
    const r = await aiPlaceRecord(env, { description: TANKER, title: null, text: TANKER, publishedAt: null, record: rec });
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toMatch(/placed on land/);
    expect(r).toMatchObject({ changed: true, at: { lat: 28.9, lon: 50.3 } });
  });
  it("keeps a right placing", async () => {
    answers.push({ placing_correct: true, country_iso2: "NG", province: "Borno", district: null, place: "Maiduguri", lat: 11.85, lon: 13.15, at_sea: false, reason: "" });
    const r = await aiPlaceRecord(env, { description: "Gunmen attacked Maiduguri.", title: null, text: "Gunmen attacked Maiduguri, Borno State.", publishedAt: null, record: { countryCode: "NG", province: "Borno", place: "Maiduguri", lat: 11.85, lon: 13.15 } });
    expect(r).toMatchObject({ changed: false, uncertain: false });
  });
  it("leaves the record alone when no model answers", async () => {
    expect(await aiPlaceRecord(env, { description: TANKER, title: null, text: TANKER, publishedAt: null, record: rec })).toBeNull();
  });
});

describe("the map", () => {
  it("keeps a ship struck at sea at sea", () => {
    const rows = [{ d: "2026-12-17", country: "Saudi Arabia", province: "Eastern Province", county: null, city: null, precise_location: "Off Ras Al Khafji", latitude: 28.9, longitude: 50.3, details: TANKER, origin: "lens" }];
    checkRowPoints(rows as never);
    expect(rows[0]).toMatchObject({ country: "Saudi Arabia", latitude: 28.9, longitude: 50.3 });
  });
});
