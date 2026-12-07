import { describe, expect, it } from "vitest";
import { pointMismatch, reconcileCountry } from "./locationAudit";
import { checkRowPoints } from "./conflictPicture";

describe("location audit", () => {
  it("files a report under the country its places are in", () => {
    const r = reconcileCountry({ countryCode: "TD", place: null, admin1: "Borno" }, "Boko Haram fighters attacked a village in Borno State, Nigeria");
    expect(r.changed).toBe(true);
    expect(r.countryCode).toBe("NG");
    expect(reconcileCountry({ countryCode: "SS", place: "Juba", admin1: null }, "Fighting in Juba").changed).toBe(false);
    expect(reconcileCountry({ countryCode: "TD", place: "N'Djamena", admin1: null }, "").changed).toBe(false);
  });

  it("finds points that cannot be right", () => {
    // A point in Chad filed under Nigeria.
    expect(pointMismatch({ countryCode: "NG", lat: 12.1, lon: 15.05, place: null, admin1: null, precision: "place" })).toMatch(/Chad/);
    // A country centre while a place is named.
    expect(pointMismatch({ countryCode: "NG", lat: 9.08, lon: 8.68, place: "Maiduguri", admin1: "Borno", method: "country-centroid", precision: "country" })).toMatch(/centre/);
    // Maiduguri where it is.
    expect(pointMismatch({ countryCode: "NG", lat: 11.85, lon: 13.16, place: "Maiduguri", admin1: "Borno", method: "geonames", precision: "place" })).toBeNull();
    // A point far from the town it names.
    expect(pointMismatch({ countryCode: "NG", lat: 6.5, lon: 3.4, place: "Maiduguri", admin1: null, method: "model-estimate", precision: "approximate" })).toMatch(/km from/);
  });

  it("moves or drops a front-map dot in the wrong country", () => {
    const base = { d: "2026-12-07", county: null, city: null, sector: null, sector_code: null, actor: null, interest_group: null, tactic: null, details: "", deaths: 0, kidnapped: 0, reviewed: 0 };
    const rows = [
      { ...base, country: "Chad", province: "Borno", precise_location: null, latitude: 15.4, longitude: 18.7, origin: 2, details: "Attack in Borno State" },
      { ...base, country: "Kenya", province: null, precise_location: "Nowhere-at-all", latitude: 9.0, longitude: 38.7 },
      { ...base, country: "Kenya", province: null, precise_location: "Mandera", latitude: 9.0, longitude: 38.7 },
    ];
    checkRowPoints(rows as never);
    expect(rows[0].country).toBe("Nigeria");
    expect(rows[0].latitude).toBeGreaterThan(10);
    expect(rows[0].longitude).toBeGreaterThan(11);
    expect(rows[0].longitude).toBeLessThan(15);
    expect(rows[1].latitude).toBeNull();
    expect(rows[2].latitude).toBeCloseTo(3.9, 0);
  });
});

describe("a Yemen report filed under Libya", () => {
  it("goes back to Yemen, at al-Jawf", async () => {
    const text = "Yemeni army reports artillery and four air strikes on Houthi sites east of al-Hazm, al-Jawf";
    const r = reconcileCountry({ countryCode: "LY", place: "Al Jawf", admin1: null }, text);
    expect(r).toMatchObject({ changed: true, countryCode: "YE" });
    const { locateText } = await import("./africaGeo");
    expect(locateText(text)?.countryCode).toBe("YE");
  });
});
