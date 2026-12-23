import { describe, expect, it } from "vitest";
import { actorKeys, similarity } from "../src/lib/incidentSimilarity";
import { collapseDuplicateRows, type Row } from "../src/lib/conflictPicture";

const largu1 = { date: "2026-12-20", lat: 1.83, lon: 30.43, precision: "place", category: "NSAG", sub: "NSAG-07", deaths: 12, actors: ["ADF"], place: "Largu", admin1: "Ituri", description: "ADF rebels killed 12 civilians in an attack on Largu village, Djugu territory, Ituri." };
const largu2 = { date: "2026-12-21", lat: 1.6, lon: 30.25, precision: "region", category: "NSAG", sub: "NSAG-01", deaths: 8, actors: ["Allied Democratic Forces"], place: "Djugu", admin1: "Ituri", description: "At least eight people were killed when Allied Democratic Forces fighters attacked Largu in Djugu territory overnight." };
const tanker1 = { date: "2026-12-17", lat: 11.6, lon: 43.15, precision: "place", category: "NSAG", sub: "NSAG-05", deaths: null, actors: [], place: "Djibouti", admin1: null, description: "A tanker was struck by a projectile off Djibouti in the Gulf of Aden, UKMTO said." };
const tanker2 = { date: "2026-12-17", lat: 11.35, lon: 43.47, precision: "place", category: "NSAG", sub: "NSAG-06", deaths: null, actors: ["Houthis"], place: "Zeila", admin1: "Awdal", description: "An oil tanker was hit by a drone near Zeila; the attack is attributed to the Houthis." };

describe("comparing two records of an incident", () => {
  it("reads the usual names of one group as one", () => {
    expect([...actorKeys(["Allied Democratic Forces"])]).toEqual(["adf"]);
    expect([...actorKeys("ISCAP, unidentified gunmen")]).toEqual(["adf"]);
    expect([...actorKeys(["Ansar Allah"])]).toEqual(["houthi"]);
    expect(actorKeys(["unknown gunmen"]).size).toBe(0);
  });
  it("calls two outlets' accounts of the Largu attack one incident, despite different tolls, days and pins", () => {
    const s = similarity(largu1, largu2);
    expect(s.verdict).toBe("same");
    expect(s.parts.placeNamed).toBe(true);
  });
  it("calls two ports' accounts of one tanker strike the same or asks the AI, never different", () => {
    expect(similarity(tanker1, tanker2).verdict).not.toBe("different");
  });
  it("keeps apart attacks days apart or far apart", () => {
    expect(similarity(largu1, { ...largu2, date: "2026-12-26" }).verdict).toBe("different");
    expect(similarity(largu1, { ...largu2, lat: -1.68, lon: 29.22, place: "Goma", admin1: "North Kivu", description: "ADF fighters attacked Goma." }).verdict).toBe("different");
  });
  it("leaves to the AI one attack that outlets blame on different groups", () => {
    const s = similarity(largu1, { ...largu2, actors: ["CODECO"], description: "CODECO militiamen killed eight people in Largu, Djugu territory." });
    expect(s.verdict).toBeNull();
  });
  it("keeps apart a flood and an attack in the same place", () => {
    expect(similarity(largu1, { ...largu1, category: "NAT", sub: "NAT-01", deaths: null, actors: [], description: "Floods destroyed homes in Largu." }).verdict).not.toBe("same");
  });
});

describe("one pin per incident on the map", () => {
  const row = (o: Partial<Row>): Row => ({ d: "2026-12-20", country: "DR Congo", province: "Ituri", county: null, city: null, precise_location: "Largu", latitude: 1.83, longitude: 30.43, sector: null, actor: "ADF", interest_group: null, tactic: "Civilian-targeted violence", details: largu1.description, deaths: 12, kidnapped: 0, reviewed: 0, ...o });
  it("folds the review's row, the Lens report and another outlet's report into one pin with every source and the toll range", () => {
    const rows = [
      row({ origin: 0, url: "https://radiookapi.net/largu" }),
      row({ origin: 2, d: "2026-12-21", latitude: 1.6, longitude: 30.25, precise_location: "Djugu", actor: "Allied Democratic Forces", deaths: 8, details: largu2.description, url: "https://actualite.cd/largu" }),
      row({ origin: 2, precise_location: "Goma", province: "North Kivu", latitude: -1.68, longitude: 29.22, details: "Gunmen robbed a shop in Goma.", tactic: "Robbery", actor: null, deaths: 0, url: "https://x.example/goma" }),
    ];
    expect(collapseDuplicateRows(rows)).toBe(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ url: "https://radiookapi.net/largu", alsoUrls: ["https://actualite.cd/largu"], deathsRange: [8, 12] });
  });
});
