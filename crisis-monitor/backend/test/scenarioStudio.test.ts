import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";
import { writeFileSync } from "node:fs";

const llm = vi.hoisted(() => ({ calls: [] as { toolName: string; user: string }[] }));
const story = (name: string, kind: string, likelihood: number, rate: number) => ({
  name, kind, plausibility: kind === "stress" ? "Low" : "High", likelihood,
  narrative: `${name}: al-Shabaab sustains IED attacks on the Mandera–Elwak road while KDF thins its posture. Police convoys are hit weekly and NGOs suspend road movement north of Wajir.`,
  pathway: [{ when: "Weeks 1-2", event: "IED strikes a police convoy near Elwak" }, { when: "Month 2", event: "NGOs suspend road travel" }, { when: "Month 3", event: "Clan militias fill the gap" }],
  assumptions: ["KDF posture unchanged", "Rains delay transhumance"],
  impacts: [{ area: "Staff safety", severity: kind === "stress" ? 5 : 3, note: "Road movement exposed" }, { area: "Operations & access", severity: 4, note: "Field visits suspended" }],
  cascade: [{ from: "KDF drawdown", to: "IED attacks on roads", label: "freedom of movement" }, { from: "IED attacks on roads", to: "NGO road suspension", label: "risk threshold" }, { from: "NGO road suspension", to: "Aid gaps in Mandera", label: "access" }],
  signposts: [{ text: "IED attack on the Mandera–Elwak road", terms: ["mandera", "ied"], direction: "toward" }, { text: "Clan peace deal in Wajir", terms: ["wajir", "peace"], direction: "away" }],
  model: { categories: ["NSAG"], regions: ["North-Eastern"], events_per_month: { min: rate / 2, likely: rate, max: rate * 2 }, disruption_days_per_event: { min: 1, likely: 2, max: 7 }, deaths_per_event: { min: 0, likely: 2, max: 8 } },
});
vi.mock("../src/lib/llm", () => ({
  callStructured: vi.fn(async (_e: unknown, call: { toolName: string; user: string }) => {
    llm.calls.push(call);
    if (call.toolName === "red_team_scenarios")
      return { provider: "t", model: "t", data: { biases: [{ bias: "Availability", risk: "High", finding: "Recent Mandera IEDs dominate the set.", correction: "Weigh the quieter coast." }], challenge: "No storyline covers a negotiated clan settlement.", plausibility: "The stress case doubles the base rate; plausible only with a KDF drawdown." } };
    return {
      provider: "t", model: "t",
      data: {
        title: "The north-east border corridor over the next quarter",
        bottom_line: "Three futures; plan against the stress case on the roads.",
        objectives: ["Test road movement plans"], participants: [{ role: "Country security manager", why: "owns movement" }], method: "A half-day desktop exercise.",
        drivers: [{ name: "KDF posture", domain: "Security", impact: 5, uncertainty: 5, trend: "easing", note: "Drawdown talk" }, { name: "Rains", domain: "Environmental", impact: 3, uncertainty: 1, trend: "steady", note: "Seasonal" }],
        critical_uncertainties: ["KDF posture"],
        storylines: [story("Grinding on", "baseline", 50, 3), story("Roads close", "stress", 20, 9), story("Local truce", "alternative", 30, 1)],
        controls: [{ control: "Journey management", status: "Partial", note: "No tracking north of Wajir" }],
        options: [{ option: "Fly staff", pros: "Avoids roads", cons: "Cost", fit: "Strong" }],
        actions: [{ action: "Suspend road moves north of Wajir", owner: "Security manager", priority: "Immediate", trigger: "now" }],
        exercise: { title: "Convoy hit", objectives: ["Test the crisis plan"], roles: ["Crisis lead", "Media role-player"], injects: [{ time: "T+0", inject: "A staff vehicle is hit by an IED near Elwak", questions: ["Who calls the families?"], expected: "Account for staff, activate the crisis team" }], debrief: ["What worked?"] },
        review: { next: "in 4 weeks", triggers: ["A second IED on the road"], additional_scenarios: ["Election violence in 2027"] },
      },
    };
  }),
}));

import * as S from "../src/lib/scenarioStudio";
import { studyHtml } from "../src/lib/scenarioPage";

describe("scenario studio", () => {
  let env: Env;
  beforeEach(async () => {
    const d1 = fakeD1();
    env = { DB: d1.DB } as unknown as Env;
    S.resetStudyTables();
    llm.calls.length = 0;
    await d1.DB.prepare(`CREATE TABLE IF NOT EXISTS escalation_reports (id TEXT PRIMARY KEY, article_id TEXT, incident_id TEXT, country_code TEXT, country_name TEXT, place TEXT, admin1 TEXT,
      lat REAL, lon REAL, event_date TEXT, actors TEXT, indicators TEXT, fatalities INTEGER, what_happened TEXT)`).run();
    const today = new Date().toISOString().slice(0, 10);
    for (let d = 1; d < 300; d += 4) {
      const day = new Date(Date.parse(`${today}T00:00:00Z`) - d * 86_400_000).toISOString().slice(0, 10);
      await d1.DB.prepare("INSERT INTO escalation_reports VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(`r${d}`, `a${d}`, `i${d}`, "KE", "Kenya", "Elwak", "North-Eastern", 2.8 + d / 1000, 40.93, `${day}T10:00:00Z`, '["al-Shabaab"]', '[{"id":"ied_attack"}]', 2, "An IED hit a police vehicle near Mandera").run();
    }
  });

  it("simulates and measures the base rate", () => {
    const sim = S.simulate({ categories: [], regions: [], eventsPerMonth: { min: 2, likely: 3, max: 4 }, disruptionDaysPerEvent: { min: 1, likely: 1, max: 1 }, deathsPerEvent: { min: 0, likely: 0, max: 0 } }, 3, 42);
    expect(sim.events.p50).toBeGreaterThanOrEqual(7);
    expect(sim.events.p50).toBeLessThanOrEqual(11);
    expect(sim.disruptionDays.p50).toBe(sim.events.p50);
    expect(sim.histogram.reduce((a, h) => a + h.n, 0)).toBe(5000);
  });

  it("writes a study through the seven stages, red-teams it, and tracks its signposts", async () => {
    const row = await S.writeStudy(env, { country: "KE", question: "How could insecurity on the north-east roads evolve over the next three months?", horizonMonths: 3, type: "stress", viewpoint: "step-change", purposes: ["Resilience"], organisation: "INGO with 40 staff in Mandera and Garissa" }, "a");
    expect(row.status).toBe("ready");
    const c = JSON.parse(row.content!) as S.StudyContent;
    expect(c.storylines).toHaveLength(3);
    expect(c.storylines.reduce((a, s) => a + s.likelihood, 0)).toBe(100);
    expect(c.storylines[0].baseRate!.perMonth).toBeGreaterThan(5);
    expect(c.storylines[1].sim!.events.p50).toBeGreaterThan(c.storylines[2].sim!.events.p50);
    expect(c.validation).toHaveLength(5);
    expect(c.challenge).toContain("clan settlement");
    expect(llm.calls[0].user).toContain("BY MONTH AND CATEGORY");
    expect(llm.calls[1].user).toContain("Lens base rate");
    const tracked = await S.trackStudy(env, { ...c, generatedAt: new Date(Date.now() - 40 * 86_400_000).toISOString() });
    expect(tracked.storylines[0].tracking!.seenToward).toBe(1);
    const html = studyHtml(tracked);
    for (const t of ["BOTTOM LINE", "Drivers and critical uncertainties", "PATHWAY FROM TODAY", "CASCADE", "SIMULATED EVENTS", "LENS BASE RATE", "BIAS REVIEW", "Options and actions", "T+0", "SIGNPOST DRIFT", "machine researched"]) expect(html).toContain(t);
    writeFileSync("/tmp/rep/scen.html", html);
    const ed = S.applyStudyEdits(c, { storylines: [{ id: "s1", name: "Grinding on", narrative: "x", plausibility: "High", likelihood: 50, assumptions: [], model: { eventsPerMonth: { min: 1, likely: 2, max: 3 }, disruptionDaysPerEvent: { min: 1, likely: 1, max: 1 }, deathsPerEvent: { min: 0, likely: 0, max: 0 } } }] }, "a");
    expect(ed.storylines[0].sim!.events.p50).toBeLessThan(c.storylines[0].sim!.events.p50);
  });
});
