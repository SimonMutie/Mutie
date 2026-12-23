import { describe, expect, it } from "vitest";
import { isGenericAreaName, pointMismatch, reconcileCountry } from "../src/lib/locationAudit";
import { codingFrom, placingFrom } from "../src/lib/recordReview";

const TANKER = "An unidentified projectile hit a tanker about 96 nautical miles off Ras Al Khafji, Saudi Arabia, in the Gulf, igniting a fire in the engine room, according to UKMTO.";

describe("placing a record in the right country", () => {
  it("keeps a tanker off Saudi Arabia in Saudi Arabia, not in Zambia's Eastern Province", () => {
    const r = reconcileCountry({ countryCode: "SA", place: "96 nautical miles off Ras Al Khafji", admin1: "Eastern Province" }, TANKER);
    expect(r.changed).toBe(false);
  });
  it("does not move a report by a name that only says which part of a country", () => {
    expect(isGenericAreaName("Eastern Province")).toBe(true);
    expect(isGenericAreaName("North West Region")).toBe(true);
    expect(isGenericAreaName("Central")).toBe(true);
    expect(isGenericAreaName("Borno State")).toBe(false);
    expect(reconcileCountry({ countryCode: "KE", place: null, admin1: "Eastern Province" }, "Bandits attacked a village.").changed).toBe(false);
  });
  it("still moves a report its text places in another country", () => {
    expect(reconcileCountry({ countryCode: "TD", place: "Maiduguri", admin1: "Borno" }, "Boko Haram attacked Maiduguri in Borno State, Nigeria.").countryCode).toBe("NG");
  });
  it("lets a ship hit at sea lie off its country's coast", () => {
    const at = { countryCode: "SA", lat: 28.9, lon: 50.0, place: "off Ras Al Khafji", admin1: null, precision: "approximate" };
    expect(pointMismatch({ ...at, atSea: true })).toBeNull();
    expect(pointMismatch(at)).not.toBeNull();
    expect(pointMismatch({ ...at, lat: -13.5, lon: 32.6, atSea: true })).not.toBeNull(); // Zambia is not at sea
  });
});

describe("the AI review's answers", () => {
  const at = { countryCode: "ZM", place: "96 nautical miles off Ras Al Khafji", admin1: "Eastern Province", label: null, lat: -13.6, lon: 32.6, precision: "region" };
  it("takes a corrected country and drops coordinates outside it", () => {
    const fix = placingFrom({ placing_correct: false, country_iso2: "sa", admin1: "Eastern Province", place: "Ras Al Khafji", lat: -13.6, lon: 32.6, reason: "Saudi Arabia" }, at, true);
    expect(fix).toMatchObject({ countryCode: "SA", place: "Ras Al Khafji", lat: null, lon: null });
    expect(placingFrom({ placing_correct: false, country_iso2: "SA", admin1: null, place: null, lat: 28.9, lon: 50.0, reason: "" }, at, true)).toMatchObject({ lat: 28.9, lon: 50.0 });
    expect(placingFrom({ placing_correct: true }, at)).toBeNull();
  });
  it("takes a corrected category and a type of that category only", () => {
    expect(codingFrom({ coding_correct: false, category: "NSAG", type: "NSAG-06" }, "NSAG", "NSAG-04")).toEqual({ master: "NSAG", sub: "NSAG-06" });
    expect(codingFrom({ coding_correct: false, category: "CRM", type: "NSAG-06" }, "NSAG", "NSAG-04")).toEqual({ master: "CRM", sub: null });
    expect(codingFrom({ coding_correct: false, category: "NSAG", type: "NSAG-04" }, "NSAG", "NSAG-04")).toBeNull();
    expect(codingFrom({ coding_correct: true, category: "CRM" }, "NSAG", null)).toBeNull();
  });
});
