import { describe, expect, it } from "vitest";
import { titleIsRelevant } from "../src/lib/titleGate";
import { claudePacing } from "../src/escalationIncidents";

describe("headlines in the newly read languages", () => {
  it("passes violence in Spanish, Kinyarwanda/Kirundi and Sango, not ordinary news", () => {
    expect(titleIsRelevant("Ataque armado deja tres muertos en Tifariti")).toBe(true);
    expect(titleIsRelevant("Abarwanyi ba FDLR bagabye igitero i Rutshuru")).toBe(true);
    expect(titleIsRelevant("Bira na Bangassou: azo use akui")).toBe(true);
    expect(titleIsRelevant("Inauguración de un mercado en El Aaiún")).toBe(false);
    expect(titleIsRelevant("Kigali yakiriye inama y'ubukungu")).toBe(false);
  });
});

describe("reading is not spread over the day", () => {
  it("can read everything left of today's limit at midnight", () => {
    expect(claudePacing({ calls: 0, limit: 1000 }, new Date("2026-12-07T00:01:00Z")).articles).toBe(850);
  });
});
