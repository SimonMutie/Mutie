import { describe, expect, it } from "vitest";
import { missingDetails, searchQuery, unwrapLink } from "../src/lib/followUp";
import { aiCheckPlacement } from "../src/lib/recordCheck";

const rec = {
  description: "Gunmen attacked a market, killing five traders, police said.",
  countryCode: "NG",
  place: null,
  admin1: "Zamfara",
  precision: "region",
  eventDate: "2026-12-12",
  dateBasis: "publication",
  actors: [] as string[],
  category: "CRM",
};

describe("following up thin records", () => {
  it("names what a record lacks", () => {
    expect(missingDetails(rec)).toEqual(["where", "when", "who", "how"]);
    expect(
      missingDetails({ ...rec, place: "Gusau", precision: "place", dateBasis: "stated", actors: ["bandits"], description: "Bandits on motorbikes attacked Gusau market on Saturday morning, killing five traders and abducting twelve, police in Zamfara said." })
    ).toEqual([]);
  });

  it("searches by place, key words and country", () => {
    const q = searchQuery(rec);
    expect(q).toContain("Zamfara");
    expect(q).toContain("Gunmen");
    expect(q).toContain("Nigeria");
  });

  it("takes the article address out of a Bing link", () => {
    expect(unwrapLink("http://www.bing.com/news/apiclick.aspx?ref=FexRss&aid=&url=https%3a%2f%2fexample.com%2fa&c=1")).toBe("https://example.com/a");
    expect(unwrapLink("https://example.com/b")).toBe("https://example.com/b");
  });

  it("leaves a placing alone when no AI answers", async () => {
    const env = { DB: {} } as never;
    expect(
      await aiCheckPlacement(env, { description: "x", title: null, text: "y", publishedAt: null, at: { countryCode: "SD", place: "El Geneina", admin1: null, label: "El Geneina", lat: 13.45, lon: 22.45, precision: "place" } })
    ).toBeNull();
  });
});

import { suspectPlacing } from "../src/escalationIncidents";
describe("re-checking stored placings", () => {
  it("looks again at fighting in Baidoa placed in Mogadishu", () => {
    expect(suspectPlacing("Heavy fighting between al-Shabaab and the army in Baidoa killed 12.", "Mogadishu", "place")).toBe(true);
    expect(suspectPlacing("Heavy fighting in Baidoa killed 12.", "Baidoa", "place")).toBe(false);
    expect(suspectPlacing("Fighting reported in the region.", "Bay", "region")).toBe(true);
  });
});
