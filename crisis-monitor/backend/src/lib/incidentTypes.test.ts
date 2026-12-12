import { describe, expect, it } from "vitest";
import { INCIDENT_CODEBOOK } from "./incidentCodebookData";
import {
  MASTER_CATEGORIES, SUBCATEGORIES, asMasterCode, asSubcategory, guessSubcategory, legacyOf, masterOf, masterTaxonomyPromptText, subcategoryFor, subcategoryLabel,
} from "./incidentTypes";

describe("master incident taxonomy", () => {
  it("has the eight primary categories with their numbered subcategories, matching the codebook's sectors", () => {
    expect(MASTER_CATEGORIES.map((c) => c.code)).toEqual(["NSAG", "STF", "CRM", "ICV", "POL", "HLT", "ACC", "NAT"]);
    const count = (m: string) => SUBCATEGORIES.filter((s) => s.code.startsWith(`${m}-`)).length;
    expect([count("NSAG"), count("STF"), count("CRM"), count("ICV"), count("POL"), count("HLT"), count("ACC"), count("NAT")]).toEqual([24, 22, 28, 20, 28, 20, 23, 17]);
    expect(new Set(SUBCATEGORIES.map((s) => s.code)).size).toBe(SUBCATEGORIES.length);
    for (const c of MASTER_CATEGORIES) expect(INCIDENT_CODEBOOK.sectors.map((s) => s.code), c.code).toContain(c.sector);
    for (const s of SUBCATEGORIES.filter((x) => x.operation)) {
      const sector = MASTER_CATEGORIES.find((c) => s.code.startsWith(`${c.code}-`))!.sector;
      expect(INCIDENT_CODEBOOK.operations.filter((o) => o.sector === sector).map((o) => o.name), s.code).toContain(s.operation);
    }
  });

  it("reads codes, sector codes, collection groups and the earlier type codes", () => {
    expect(asMasterCode("stf")).toBe("STF");
    expect(asMasterCode("AOG")).toBe("NSAG");
    expect(asMasterCode("COM")).toBe("ICV");
    expect(asMasterCode("TER")).toBe("NSAG");
    expect(asMasterCode("HUM")).toBeNull();
    expect(asSubcategory("SF-ARR", "STF")).toBe("STF-07");
    expect(asSubcategory("STF-07", "NSAG")).toBeNull();
    expect(masterOf("CRI", null)).toBe("CRM");
    expect(masterOf("CON", "STF-06")).toBe("STF");
    expect(legacyOf("POL", "POL-12")).toBe("PRO");
    expect(legacyOf("NAT")).toBe("DIS");
    expect(subcategoryLabel("NSAG-06")).toBe("Aerial and drone attacks");
  });

  it("guesses what happened from the words when the coder gives no subcategory", () => {
    expect(guessSubcategory("RSF fighters shelled El Fasher with artillery", "NSAG")).toBe("NSAG-05");
    expect(guessSubcategory("SPLA-IO forces ambushed a convoy near Nasir", "NSAG")).toBe("NSAG-01");
    expect(guessSubcategory("A drone strike hit the market", "STF")).toBe("STF-06");
    expect(guessSubcategory("Police arrested 12 suspects in Kisumu", "STF")).toBe("STF-07");
    expect(guessSubcategory("Burglars broke into a shop in Kampala", "CRM")).toBe("CRM-05");
    expect(guessSubcategory("Cholera outbreak in Kasai", "HLT")).toBe("HLT-03");
    expect(guessSubcategory("Bus crash kills 14", "ACC")).toBe("ACC-01");
    expect(guessSubcategory("Flash floods sweep Beira", "NAT")).toBe("NAT-01");
    expect(subcategoryFor("STF-07", "NSAG", "Clashes with state forces near Bambari")).toBe("NSAG-02");
  });

  it("is told to the coder in full", () => {
    const t = masterTaxonomyPromptText();
    expect(t).toContain("NSAG Non-State Armed Group");
    expect(t).toContain("POL-07 Political incitement;");
    expect(t).toContain("NAT-17 Other natural hazards");
    expect(t.length).toBeLessThan(9000);
  });
});
