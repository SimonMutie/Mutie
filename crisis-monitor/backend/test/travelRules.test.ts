import { describe, it, expect } from "vitest";
import { advise, rateThreats, threatOf, TRAVEL_LABEL } from "../src/lib/travelRisk";
import { mercatorFrame, mercY, servable, tilesFor, basemapSvg } from "../src/lib/basemap";
import { wholeSentences } from "../src/lib/conflictPicture";

describe("travel risk rules (14 Dec 2026)", () => {
  it("names the threats from the incident", () => {
    expect(threatOf({ tactic: "Armed robbery", details: "Bandits stopped a bus on the Isiolo–Marsabit highway" })).toBe("banditry");
    expect(threatOf({ tactic: "Armed robbery", details: "Gunmen robbed a matatu along the road near Mwingi" })).toBe("road-robbery");
    expect(threatOf({ tactic: "Robbery", details: "Thieves broke into a shop in Kilimani" })).toBe("opportunistic");
    expect(threatOf({ tactic: "IED", details: "A roadside bomb hit a vehicle near Mandera" })).toBe("ied");
    expect(threatOf({ tactic: "Abduction", details: "Masked men abducted two people from a taxi" })).toBe("abduction");
    expect(threatOf({ tactic: "Armed clash", details: "Clan militias clashed over grazing", actor: "Tribal" })).toBe("intercommunal");
  });
  it("rates roads with serious threats Elevated or Critical, whatever the score", () => {
    expect(rateThreats(0.5, [{ threat: "banditry", deaths: 0 }]).level).toBe("High");
    expect(rateThreats(0.5, [{ threat: "road-robbery", deaths: 0 }]).level).toBe("High");
    expect(rateThreats(0.5, [{ threat: "ied", deaths: 0 }]).level).toBe("Extreme");
    expect(rateThreats(1, [{ threat: "nsag", deaths: 2 }]).level).toBe("Extreme");
    expect(rateThreats(0, [], true).level).toBe("High");
    expect(TRAVEL_LABEL.High).toBe("Elevated");
    expect(TRAVEL_LABEL.Extreme).toBe("Critical");
  });
  it("keeps opportunistic crime away from roads at Low to Medium, however much of it", () => {
    const many = Array.from({ length: 12 }, () => ({ threat: "opportunistic" as const, deaths: 0 }));
    expect(rateThreats(40, many).level).toBe("Moderate");
    expect(rateThreats(1, many.slice(0, 1)).level).toBe("Low");
    const a = advise("Moderate", ["opportunistic"], false);
    expect(a).toMatch(/situational awareness/);
    expect(a).toMatch(/windows up/);
    expect(a).toMatch(/after dark/);
    expect(a).toMatch(/abandoned or isolated roads/);
  });
  it("gives advice that fits the threats", () => {
    expect(advise("High", ["banditry"])).toMatch(/comply and do not resist/);
    expect(advise("Extreme", ["ied"])).toMatch(/disturbed ground/);
    expect(advise("High", ["protest"])).toMatch(/Avoid gatherings/);
  });
});

describe("MapTiler base maps", () => {
  it("puts the tiles exactly under the Mercator drawing", () => {
    const fr = mercatorFrame(33.9, -4.7, 41.9, 5.0, { x: 0, y: 70, w: 900, h: 730 });
    const [x, y] = fr.px(36.82, -1.29);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(70);
    const tiles = tilesFor(fr);
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.length).toBeLessThanOrEqual(24);
    const svg = basemapSvg(fr, "https://api.example/api/basemap/tile");
    expect(svg).toContain(`https://api.example/api/basemap/tile/${tiles[0].key}.jpg`);
    expect(basemapSvg(fr, undefined)).toBe("");
    expect(Math.abs(mercY(0))).toBeLessThan(1e-9);
  });
  it("serves only its own style over Africa and the Middle East", () => {
    expect(servable("streets-v2-dark", 6, 38, 31)).toBe(true);
    expect(servable("streets-v2-dark", 6, 10, 62)).toBe(false); // Antarctica
    expect(servable("satellite", 6, 38, 31)).toBe(false);
    expect(servable("streets-v2-dark", 15, 0, 0)).toBe(false);
  });
});

describe("summaries are never cut mid-word", () => {
  it("ends at a full sentence", () => {
    const t = "One two three. Four five six seven. Eight nine ten eleven twelve thirteen.";
    expect(wholeSentences(t, 40)).toBe("One two three. Four five six seven.");
    expect(wholeSentences(t, 500)).toBe(t);
  });
});
