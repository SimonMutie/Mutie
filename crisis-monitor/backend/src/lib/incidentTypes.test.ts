import { describe, expect, it } from "vitest";
import { INCIDENT_CODEBOOK } from "./incidentCodebookData";
import {
  MASTER_CATEGORIES, SUBCATEGORIES, asMasterCode, asSubcategory, guessSubcategory, legacyOf, masterOf, masterTaxonomyPromptText, subcategoryFor, subcategoryLabel,
} from "./incidentTypes";

describe("master incident taxonomy", () => {
  it("has the nine primary categories with their numbered subcategories, eight of them codebook sectors", () => {
    expect(MASTER_CATEGORIES.map((c) => c.code)).toEqual(["NSAG", "STF", "CRM", "ICV", "POL", "PRO", "HLT", "ACC", "NAT"]);
    const count = (m: string) => SUBCATEGORIES.filter((s) => s.code.startsWith(`${m}-`)).length;
    expect([count("NSAG"), count("STF"), count("CRM"), count("ICV"), count("POL"), count("PRO"), count("HLT"), count("ACC"), count("NAT")]).toEqual([24, 22, 28, 20, 28, 24, 20, 23, 17]);
    expect(new Set(SUBCATEGORIES.map((s) => s.code)).size).toBe(SUBCATEGORIES.length);
    for (const c of MASTER_CATEGORIES.filter((x) => x.code !== "PRO")) expect(INCIDENT_CODEBOOK.sectors.map((s) => s.code), c.code).toContain(c.sector);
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
    expect(legacyOf("POL", "POL-12")).toBe("POL");
    expect(asMasterCode("PRO")).toBe("PRO");
    expect(masterOf("PRO", null)).toBe("PRO");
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
    expect(guessSubcategory("Teachers strike over unpaid wages in Kinshasa", "PRO")).toBe("PRO-04");
    expect(guessSubcategory("Residents block the road with burning tyres", "PRO")).toBe("PRO-15");
    expect(subcategoryFor("STF-07", "NSAG", "Clashes with state forces near Bambari")).toBe("NSAG-02");
  });

  it("is told to the coder in full", () => {
    const t = masterTaxonomyPromptText();
    expect(t).toContain("NSAG Non-State Armed Group");
    expect(t).toContain("POL-07 Political incitement;");
    expect(t).toContain("NAT-17 Other natural hazards");
    expect(t).toContain("PRO-15 Road blockades and barricades");
    expect(t.length).toBeLessThan(11000);
  });
});

describe("Swahili subcategories", () => {
  it("guesses what happened from Swahili reports", () => {
    expect(guessSubcategory("Majambazi wavamia duka na kupora simu", "CRM")).toBe("CRM-03");
    expect(guessSubcategory("Watu watatu wamekamatwa na wanashikiliwa na polisi", "STF")).toBe("STF-07");
    expect(guessSubcategory("Kivuko kilizama na watu walizama", "ACC")).toBe("ACC-06");
    expect(guessSubcategory("Mlipuko wa kipindupindu umeua watano", "HLT")).toBe("HLT-03");
    expect(guessSubcategory("Wafanyabiashara waanza mgomo", "PRO")).toBe("PRO-05");
  });
});

describe("accuracy rules (12 Dec 2026)", () => {
  it("files arrests and dispersals as State Security Forces, never as protests or political events", async () => {
    const { enforceCategoryRules, SUBCATEGORY_CODES } = await import("./incidentTypes");
    expect(SUBCATEGORY_CODES).not.toContain("PRO-17");
    expect(enforceCategoryRules("PRO", null, "Police arrested 25 traders in Kariakoo after a protest over taxes")).toMatchObject({ master: "STF", sub: "STF-07", secondary: "PRO" });
    expect(enforceCategoryRules("POL", "POL-18", "Opposition leader detained by police in Arusha")).toMatchObject({ master: "STF", sub: "STF-07" });
    expect(enforceCategoryRules("PRO", "PRO-16", "Police fired tear gas to disperse students")).toMatchObject({ master: "STF", sub: "STF-13" });
    expect(enforceCategoryRules("PRO", null, "Watu 20 wamekamatwa na polisi Mbeya")).toMatchObject({ master: "STF" });
    // The protest itself stays a protest, even when arrests follow.
    expect(enforceCategoryRules("PRO", "PRO-03", "Rioters torched shops and blocked roads; 12 were arrested")).toMatchObject({ master: "PRO", sub: "PRO-03" });
  });
  it("keeps health to outbreaks and drops response efforts", async () => {
    const { enforceCategoryRules } = await import("./incidentTypes");
    expect(enforceCategoryRules("HLT", "HLT-03", "Cholera outbreak: 40 new cases and 3 deaths in Kasai", { deaths: 3 })).toMatchObject({ master: "HLT" });
    expect(enforceCategoryRules("HLT", "HLT-07", "Ministry launches measles vaccination campaign for 2 million children")).toBeNull();
    expect(enforceCategoryRules("HLT", "HLT-17", "Government declares public health emergency and plans response")).toBeNull();
    expect(enforceCategoryRules("HLT", null, "WHO delivers cholera kits and trains health workers in Tete")).toBeNull();
    expect(enforceCategoryRules("HLT", "HLT-14", "Dozens hospitalised after drinking toxic alcohol in Kiambu, 6 dead", { deaths: 6 })).toMatchObject({ master: "HLT" });
  });
});
