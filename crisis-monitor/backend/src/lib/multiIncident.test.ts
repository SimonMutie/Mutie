import { describe, expect, it, vi } from "vitest";
import { verifySituations } from "./escalationCoder";

vi.mock("./llm", async (orig) => {
  const real = await orig<typeof import("./llm")>();
  return { ...real, callStructured: vi.fn(async () => ({ data: { incident_headlines: [2] }, provider: "anthropic", model: "test" })) };
});

describe("every incident in an article", () => {
  it("keeps each non-armed incident a police bulletin reports, as its own record", () => {
    const now = new Date("2026-12-12T12:00:00Z");
    const text = "Police in Dar es Salaam, Tanzania, said robbers attacked a shop in Kariakoo on Thursday. In a separate incident, a man was stabbed to death in Mbagala on Friday. Traffic police said a bus overturned near Chalinze on Friday, injuring 12.";
    const article = { url: "https://x.example", title: "Police bulletin", text, textBasis: "full_text" as const, publishedAt: "2026-12-12T08:00:00Z", domain: "x.example" };
    const ev = (type: string, category: string, place: string, quote: string, summary: string) => ({ type, category, subcategory: null, country_iso2: "TZ", place, admin1: "Dar es Salaam", lat: null, lon: null, event_date: "2026-12-11", date_in_text: "on Thursday", deaths: null, deaths_quote: null, people_affected: null, people_affected_quote: null, quote, summary, confidence: "high" });
    const list = verifySituations(
      {
        is_event_report: false,
        rejection_reason: "crime_or_unrest_without_armed_actor",
        situation_events: [
          ev("violent_crime", "CRM", "Kariakoo", "robbers attacked a shop in Kariakoo on Thursday", "Robbers attacked a shop in Kariakoo, Dar es Salaam, Tanzania, on Thursday."),
          ev("violent_crime", "CRM", "Mbagala", "a man was stabbed to death in Mbagala on Friday", "A man was stabbed to death in Mbagala, Dar es Salaam, Tanzania, on Friday."),
          ev("accident", "ACC", "Chalinze", "a bus overturned near Chalinze on Friday, injuring 12", "A bus overturned near Chalinze, Tanzania, on Friday, injuring 12."),
        ],
      } as never,
      article as never,
      now
    );
    expect(list.map((v) => v.place)).toEqual(["Kariakoo", "Mbagala", "Chalinze"]);
    expect(list.map((v) => v.masterCategory)).toEqual(["CRM", "CRM", "ACC"]);
  });

  it("lets the AI pick out incident headlines the keyword filter missed", async () => {
    const { triageHeadlines } = await import("./headlineTriage");
    const r = await triageHeadlines({} as never, [
      { id: "a", title: "Simba beat Yanga 2-0" },
      { id: "b", title: "Wananchi wamvamia mwizi sokoni Tandika" },
    ]);
    expect([...r.yes]).toEqual(["b"]);
    expect(r.judged.size).toBe(2);
  });
});
