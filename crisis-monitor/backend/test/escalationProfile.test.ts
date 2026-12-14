import { describe, expect, it } from "vitest";
import { DEFAULT_PROFILE, evaluateProfile, profileSchema, readProfile, type ProfileReport } from "../src/lib/escalationProfile";

const rep = (p: Partial<ProfileReport> = {}): ProfileReport => ({
  sourceKey: "a.example", indicators: [], fatalities: null, trajectory: "stable", confidence: "high", masterCategory: "NSAG", incidentType: null, text: "", ...p,
});
const at = (reports: ProfileReport[], countryCode = "CF", lat = 4.36, lon = 18.56) => ({ countryCode, lat, lon, reports });

describe("a client's escalation profile", () => {
  it("by default, behaves as the platform: a clash is Elevated, a robbery shoot-out a pin", () => {
    expect(evaluateProfile(DEFAULT_PROFILE, at([rep({ indicators: ["armed_clash"] })])).level).toBe("elevated");
    const robbery = rep({ masterCategory: "CRM", indicators: ["armed_clash"], fatalities: 1, text: "Robbers fired on SERNIC agents" });
    expect(evaluateProfile(DEFAULT_PROFILE, at([robbery, { ...robbery, sourceKey: "b" }])).level).toBe("watch");
  });

  it("lets a client make protests escalate when two outlets report them", () => {
    const p = profileSchema.parse({ categories: ["NSAG", "STF", "ICV", "POL", "PRO"] });
    const protest = rep({ masterCategory: "PRO", text: "Traders protest in Bamako" });
    expect(evaluateProfile(p, at([protest])).level).toBe("watch");
    expect(evaluateProfile(p, at([protest, { ...protest, sourceKey: "b" }])).level).toBe("elevated");
    expect(evaluateProfile(DEFAULT_PROFILE, at([protest, { ...protest, sourceKey: "b" }])).level).not.toBe("elevated");
  });

  it("keeps incidents outside a client's areas silent", () => {
    const p = profileSchema.parse({ areas: { countries: ["ML"] } });
    const d = evaluateProfile(p, at([rep({ indicators: ["armed_clash"] })], "CF"));
    expect(d.level).toBe("watch");
    expect(d.inArea).toBe(false);
    expect(evaluateProfile(p, at([rep({ indicators: ["armed_clash"] })], "ML")).level).toBe("elevated");
    const circle = profileSchema.parse({ areas: { circles: [{ name: "Bangui", lat: 4.36, lng: 18.56, radiusKm: 50 }] } });
    expect(evaluateProfile(circle, at([rep({ indicators: ["armed_clash"] })])).inArea).toBe(true);
  });

  it("uses a client's own thresholds", () => {
    const p = profileSchema.parse({ thresholds: { criticalDeaths: 10 } });
    expect(evaluateProfile(p, at([rep({ indicators: ["armed_clash"], fatalities: 12 })])).level).toBe("critical");
    expect(evaluateProfile(DEFAULT_PROFILE, at([rep({ indicators: ["armed_clash"], fatalities: 12 })])).level).toBe("elevated");
  });

  it("flags a client's own words, with the aid sound, even outside its areas", () => {
    const p = profileSchema.parse({ areas: { countries: ["ML"] }, alwaysFlag: { keywords: ["Hôtel Ledger"] } });
    const d = evaluateProfile(p, at([rep({ masterCategory: "CRM", text: "Armed robbery at the hotel ledger plaza in Bangui" })]));
    expect(d.level).toBe("elevated");
    expect(d.sound).toBe("aid");
  });

  it("applies a client's own criterion with its level and sound", () => {
    const p = profileSchema.parse({
      criteria: [{ id: "c1", name: "Any incident on the Bangui–Damara road", level: "critical", sound: "bell", keywords: ["Damara"], countries: ["CF"] }],
    });
    const d = evaluateProfile(p, at([rep({ masterCategory: "CRM", text: "Coupeurs de route sur l'axe Bangui-Damara" })]));
    expect(d.level).toBe("critical");
    expect(d.sound).toBe("bell");
    expect(d.matched).toEqual(["Any incident on the Bangui–Damara road"]);
  });

  it("can switch off the always-flags, and falls back to defaults on a bad stored profile", () => {
    const p = profileSchema.parse({ alwaysFlag: { abductions: false } });
    expect(evaluateProfile(p, at([rep({ masterCategory: "CRM", text: "A trader was kidnapped" })])).level).toBe("watch");
    expect(evaluateProfile(DEFAULT_PROFILE, at([rep({ masterCategory: "CRM", text: "A trader was kidnapped" })])).level).toBe("elevated");
    expect(readProfile("{not json")).toEqual(DEFAULT_PROFILE);
  });
});
