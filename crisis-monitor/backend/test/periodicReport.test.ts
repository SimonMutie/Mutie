import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

const llm = vi.hoisted(() => ({ calls: [] as { toolName: string; user: string; system: string }[], fail: false }));
vi.mock("../src/lib/llm", () => ({
  callStructured: vi.fn(async (_env: unknown, call: { toolName: string; user: string; system: string }) => {
    llm.calls.push(call);
    if (llm.fail) return null;
    if (call.toolName === "write_report_section")
      return { provider: "t", model: "t", data: { kicker: "Analyst request", title: "Aid access under pressure", lead: "What the period shows.", paragraphs: ["Fighting near the capital closed two corridors."], figures: [{ kind: "stat", title: "Corridors", unit: "routes", source: "The Lens", items: [{ label: "Closed", value: 2 }] }] } };
    if (call.toolName === "write_region_notes") {
      const names = [...call.user.matchAll(/^== ([^:]+):/gm)].map((m) => m[1]);
      return { provider: "test", model: "t", data: { regions: names.map((n) => ({ region: n, headline: `${n}: attacks on the move`, note: `Militants struck along the main roads of ${n}, shifting from fixed positions to mobile ambushes.`, outlook: "Further attacks are likely." })) } };
    }
    return {
      provider: "test", model: "t",
      data: {
        title: "Al-Shabaab shifts its weight to the north-east border",
        executive_summary: ["Violence in the north-east rose sharply as al-Shabaab moved its effort onto the roads of Mandera, striking police convoys twice; incidents rose by half on the week before.", "We assess the group is very likely to sustain the campaign while the KDF thins its posture; banditry in the Kerio Valley is likely to ease with the rains."],
        bluf: "Violence rose sharply in the north-east. We assess al-Shabaab is very likely to sustain IED attacks on the Mandera corridor.",
        key_judgements: [{ text: "Al-Shabaab will very likely keep up IED attacks on the Mandera–Elwak road.", confidence: "Moderate" }, { text: "Banditry in the Kerio Valley is likely to ease with the rains.", confidence: "Low" }],
        articles: [
          { kicker: "North-east", title: "The border war moves onto the roads", highlights: ["IED attacks doubled on the Mandera–Elwak road", "Two police convoys hit"], paragraphs: ["Al-Shabaab shifted its effort from fixed positions to the roads of Mandera, striking police convoys twice in a week [1]. The pattern mirrors its 2021 campaign.", "P2.", "P3."], reflections: ["R1.", "R2.", "R3."], confidence: "Moderate", regions: ["Mandera"] },
          { kicker: "Rift Valley", title: "Banditry and the disarmament dilemma", paragraphs: ["Q1.", "Q2.", "Q3."], reflections: ["S1.", "S2.", "S3."], confidence: "Low" },
        ],
        summary: [{ text: "Violence rose in the north-east as al-Shabaab moved onto the roads.", target: "article:1" }, { text: "Incidents rose by half on the week before.", target: "stats" }, { text: "North-Eastern is now the most dangerous region.", target: "region:North-Eastern" }, { text: "Politics stayed calm.", target: "overview" }],
        overview: ["Parliament passed the finance bill amid protests in Nairobi.", "Food prices rose again in the north."],
        neighbours: { title: "Jubaland's war spills south", paragraphs: ["SNA and Jubaland forces fought in Gedo.", "Refugees crossed into Mandera."], reflections: ["Cross-border attacks are likely to rise."], countries: ["SO"] },
        domains: [{ domain: "Political", level: "Moderate", trend: "steady", note: "Calm." }, { domain: "Security", level: "Severe", trend: "up", note: "IED attacks rising." }],
        calendar: [{ date: "2 April", event: "Garissa University attack anniversary", note: "Anniversaries draw militant messaging.", alert: "High" }],
        outlook: "Over the next week attacks on the border roads are likely to continue.",
        indicators: ["IED finds on the Mandera–Elwak road", "KDF redeployments"],
      },
    };
  }),
}));

import * as P from "../src/lib/periodicReport";
import { reportHtml } from "../src/lib/reportPage";
import { writeFileSync } from "node:fs";

const PLACES: [string, string, number, number, string, string][] = [
  ["Mandera", "Mandera", 3.94, 41.86, "ied_attack", "An IED struck a police vehicle on the Mandera–Elwak road, killing officers; al-Shabaab claimed it."],
  ["Elwak", "Mandera", 2.8, 40.93, "armed_clash", "Militants attacked a police camp at Elwak overnight."],
  ["Garissa", "Garissa", -0.45, 39.65, "abduction", "Gunmen abducted two NGO staff near Dadaab refugee camp."],
  ["Lamu", "Lamu", -2.27, 40.9, "ied_attack", "A roadside bomb hit a bus on the Lamu–Garsen road."],
  ["Kapedo", "Turkana", 1.18, 36.1, "banditry", "Bandits ambushed herders in Kapedo, stealing 300 cattle."],
  ["Tiaty", "Baringo", 0.65, 35.95, "armed_clash", "Security officers opened fire during a disarmament operation near Tiaty."],
  ["Kilimani", "Nairobi", -1.29, 36.79, "robbery", "Masked gunmen abducted a man and woman from a taxi on Ngong Road."],
  ["Wajir", "Wajir", 1.75, 40.06, "armed_clash", "Clan militias clashed over a water point near Wajir."],
];
describe("weekly and monthly reports", () => {
  let env: Env;
  beforeEach(async () => {
    const d1 = fakeD1();
    env = { DB: d1.DB } as unknown as Env;
    P.resetReportTables();
    llm.calls.length = 0;
    llm.fail = false;
    await d1.DB.prepare(`CREATE TABLE IF NOT EXISTS escalation_reports (id TEXT PRIMARY KEY, article_id TEXT, incident_id TEXT, country_code TEXT, country_name TEXT, place TEXT, admin1 TEXT,
      lat REAL, lon REAL, event_date TEXT, actors TEXT, indicators TEXT, fatalities INTEGER, what_happened TEXT)`).run();
    let k = 0;
    // Eight weeks of incidents, rising in the north-east in the last week.
    for (let d = 0; d < 56; d++) {
      const day = new Date(Date.parse("2026-12-07T00:00:00Z") - d * 86_400_000).toISOString().slice(0, 10);
      const n = d < 7 ? 3 : 1;
      for (let j = 0; j < n; j++) {
        const [place, admin1, lat, lon, ind, what] = PLACES[(d * 3 + j) % PLACES.length];
        if (d >= 7 && admin1 === "Mandera" && j > 0) continue;
        k++;
        await d1.DB.prepare("INSERT INTO escalation_reports VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(`r${k}`, `a${k}`, `i${k}`, "KE", "Kenya", place, admin1, lat + j * 0.03, lon + j * 0.03, `${day}T10:00:00Z`, '["al-Shabaab"]', `[{"id":"${ind}"}]`, ind === "ied_attack" ? 4 : (d + j) % 3, what).run();
      }
    }
  });

  it("counts each incident once: reports of the same incident are merged before anything is counted or written", () => {
    const ev = (o: Partial<{ day: string; place: string; deaths: number; details: string; incidentId: string; category: string; lat: number; lon: number }>) => {
      const day = o.day ?? "2026-12-02";
      return {
        row: { d: day, details: o.details ?? "Militants ambushed a police convoy on the Mandera–Elwak road with an IED", tactic: "IED", incidentId: o.incidentId ?? null, ref: null, latitude: o.lat ?? null, longitude: o.lon ?? null, reviewed: 0 } as never,
        day, category: o.category ?? "NSAG", place: o.place ?? "Mandera", region: "North-Eastern", deaths: o.deaths ?? 0, abduction: false, aid: false,
      };
    };
    const merged = P.mergeDuplicates([
      ev({ deaths: 3 }),
      ev({ day: "2026-12-03", deaths: 4, details: "An IED hit a police convoy on the Mandera–Elwak road, militants then ambushed the survivors" }),
      ev({ place: "Wajir", details: "Herders clashed over water at a borehole", category: "ICV" }),
      ev({ day: "2026-12-06", deaths: 3 }), // the same kind of attack four days later: a new incident
      ev({ incidentId: "esc1", place: "Elwak", details: "Attack on a camp" }),
      ev({ incidentId: "esc1", place: "Elwak town", details: "Gunmen stormed the police camp", day: "2026-12-03" }),
    ]);
    expect(merged).toHaveLength(4);
    const convoy = merged.find((e) => e.place === "Mandera" && e.day === "2026-12-02")!;
    expect(convoy.deaths).toBe(4);
    expect(convoy.row.details).toContain("survivors");
  });

  it("works out the periods", () => {
    const now = Date.parse("2026-12-10T08:00:00Z");
    expect(P.reportPeriod("week", "last", now)).toMatchObject({ from: "2026-11-30", to: "2026-12-06", prevFrom: "2026-11-23", prevTo: "2026-11-29" });
    expect(P.reportPeriod("month", "last", now)).toMatchObject({ from: "2026-11-01", to: "2026-11-30", prevFrom: "2026-10-01", prevTo: "2026-10-31" });
    expect(P.reportPeriod("week", "current", now)).toMatchObject({ from: "2026-12-07", to: "2026-12-09" });
  });

  it("measures, briefs the regions, writes the analysis and renders the page", async () => {
    const c = await P.composeReport(env, "KE", "week", "2026-12-01", "2026-12-07", "2026-11-24", "2026-11-30");
    expect(c.stats.cur.incidents).toBeGreaterThan(c.stats.prev.incidents);
    expect(c.incidents.length).toBeGreaterThan(5);
    expect(c.regions.length).toBeGreaterThan(2);
    expect(c.regions[0].note).toContain("Militants struck");
    expect(c.matrix.periods).toHaveLength(6);
    expect(c.matrix.rows.length).toBeGreaterThan(2);
    expect(c.articles).toHaveLength(2);
    expect(c.writtenBy).toBe("model");
    // The analyst model is told to cover the country only, and gets the figures and incidents.
    expect(llm.calls.find((x) => x.toolName === "write_assessment")!.user).toContain("KEY INCIDENTS");
    // Borderline pairs went to the duplicate check before anything was written.
    expect(llm.calls.findIndex((x) => x.toolName === "same_incidents")).toBeLessThan(llm.calls.findIndex((x) => x.toolName === "write_assessment"));
    const html = reportHtml(c, { tileBase: "https://api.example/api/basemap/tile" });
    expect(c.callouts!.length).toBeGreaterThan(1);
    expect(c.trend!.labels).toHaveLength(12);
    expect(c.threatMatrix!.rows.length).toBeGreaterThan(2);
    expect(c.log!.length).toBe(c.stats.cur.incidents);
    expect(c.domains).toHaveLength(5);
    expect(c.neighbours?.title).toContain("Jubaland");
    expect(c.regions[0].stat).toMatch(/activity/);
    for (const t of ["Executive summary", "ANNEX A", "Incident log", "The neighbourhood", "THREAT OUTLOOK BY DOMAIN", "RISK BY THREAT", "THE LONGER VIEW", "HIGHLIGHTS", "Executive summary", "KEY STATISTICS", "OVERALL RISK RATING", "LEVELS OF JUDGEMENT", "Roughly even chance", "very likely to sustain the campaign", "highlights and key incidents", "The week in statistics", "Strategic analysis", "ANALYTIC REFLECTIONS", "Regions at a glance", "RISK OVER TIME", "INDICATORS AND WARNINGS", "machine researched and analyst curated"]) expect(html).toContain(t);
    expect(html).toContain("api.example/api/basemap/tile/streets-v2-dark/");
    writeFileSync("/tmp/rep/week.html", reportHtml(c));
    const m = await P.composeReport(env, "KE", "month", "2026-11-01", "2026-11-30", "2026-10-01", "2026-10-31");
    expect(m.matrix.periods).toHaveLength(4);
    writeFileSync("/tmp/rep/month.html", reportHtml(m));

    // Editing on the page itself: the editing copy marks what can be typed, changed and moved; the published page does not.
    const ed = reportHtml(c, { editable: true });
    writeFileSync("/tmp/rep/edit.html", ed);
    for (const t of ['data-edit="title"', 'data-edit="executiveSummary.0"', 'data-edit="articles.0.paragraphs.0"', 'data-edit="regions.0.notep.0"', 'data-cycle="overall"', 'data-cycle="regions.0.level"', 'data-move="sec:context"', 'data-move="art:', 'data-move="reg:', "lens-edit-save"]) expect(ed).toContain(t);
    expect(html).not.toContain("data-edit");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("§§");
    expect(html).toMatch(/<span class="no">01<\/span>/);

    // Saving what was typed, changed and moved.
    const second = c.regions[1].name;
    const saved = P.applyEdits(c, {
      paths: { title: "New title", "executiveSummary.0": "Edited summary.", "executiveSummary.1": "", "articles.0.paragraphs.1": "Rewritten paragraph.", "regions.0.notep.0": "First.", "regions.0.notep.1": "Second." },
      cycles: { overall: "Critical", "regions.0.level": "Low", "articles.0.confidence": "Low" },
      order: { sec: ["regions", "map", "context"], art: [c.articles[1].id, c.articles[0].id], reg: [second] },
    }, "a");
    expect(saved.title).toBe("New title");
    expect(saved.executiveSummary![0]).toBe("Edited summary.");
    expect(saved.executiveSummary!.includes("")).toBe(false);
    expect(saved.overall).toBe("Critical");
    expect(saved.sectionOrder).toEqual(["regions", "map", "context"]);
    expect(saved.articles[0].id).toBe(c.articles[1].id);
    expect(saved.articles[1].paragraphs[1]).toBe("Rewritten paragraph.");
    expect(saved.articles[1].confidence).toBe("Low");
    expect(saved.regions[0].name).toBe(second);
    const r0 = saved.regions.find((r) => r.name === c.regions[0].name)!;
    expect(r0.note).toBe("First.\n\nSecond.");
    // An article deleted on the page is gone; the rest keep their order.
    // A section's heading rewritten, and a section deleted: gone from the page, back greyed while editing.
    const hid = P.applyEdits(c, { paths: { "headings.stats.title": "The numbers", "headings.stats.lead": "", "headings.bogus.title": "x" }, hidden: ["regions"] }, "a");
    expect(hid.headings).toEqual({ stats: { title: "The numbers", lead: "" } });
    expect(hid.hiddenSections).toEqual(["regions"]);
    const hidHtml = reportHtml(hid);
    expect(hidHtml).toContain("<h2>The numbers</h2>");
    expect(hidHtml).toMatch(/<section class="sechid sec"><details class="secfold"><summary><header class="op" id="regions">/);
    const hidEd = reportHtml(hid, { editable: true });
    expect(hidEd).toMatch(/<section class="sec edgone" data-move="sec:regions"/);
    expect(hidEd).toContain('data-edit="headings.map.title" data-orig=');
    // A section from the analyst's prompt: before the outlook, editable, its figure set into the text; learned.
    const withCs = await P.addReportSection(env, c, "Aid access around the capital", "both");
    const cs = withCs.customSections![0];
    const csHtml = reportHtml(withCs);
    expect(csHtml).toContain("Aid access under pressure");
    expect(csHtml.indexOf(`id="${cs.id}"`)).toBeLessThan(csHtml.indexOf('id="outlook"'));
    expect(csHtml).toContain(`data-fig="${cs.id}-f0"`);
    expect(reportHtml(withCs, { editable: true })).toContain('data-edit="customSections.0.prompt"');
    const csEd = P.applyEdits(withCs, { paths: { "customSections.0.paragraphs.0": "Rewritten." }, figs: { [`${cs.id}-f0`]: { place: "full", width: 100 } } }, "a");
    expect(csEd.customSections![0].paragraphs[0]).toBe("Rewritten.");
    expect(csEd.figLayout![`${cs.id}-f0`].place).toBe("full");
    expect(P.learnedReportStructure({ ...csEd, hiddenSections: ["regions", cs.id] })).toEqual({ reportCustom: [], reportHidden: ["regions"], reportHeadings: {} });
    expect(P.learnedReportStructure(csEd).reportCustom).toEqual([{ prompt: "Aid access around the capital", mode: "both" }]);
    // Custom dates: exactly that span, compared with the span of the same length before it.
    expect(P.reportPeriod("month", "2026-11-03..2026-11-20")).toEqual({ from: "2026-11-03", to: "2026-11-20", prevFrom: "2026-10-16", prevTo: "2026-11-02" });
    expect(P.reportPeriod("week", "2026-12-10..2026-12-01")).toEqual({ from: "2026-12-01", to: "2026-12-10", prevFrom: "2026-11-21", prevTo: "2026-11-30" });
    const dropped = P.applyEdits(c, { dropped: [c.articles[0].id] }, "a");
    expect(dropped.articles.map((a) => a.id)).toEqual(c.articles.slice(1).map((a) => a.id));
    expect(r0.level).toBe("Low");
    expect(c.title).not.toBe("New title");
    const moved = reportHtml(saved);
    expect(moved.indexOf('id="regions"')).toBeLessThan(moved.indexOf('id="map"'));
  });

  it("is still made, with its figures, when the model does not answer; the analyst writes the rest", async () => {
    llm.fail = true;
    const row = await P.writeReport(env, "KE", "week", "2026-12-03", "a");
    expect(row.status).toBe("ready");
    const c = JSON.parse(row.content!) as P.ReportContent;
    expect(c.writtenBy).toBe("figures");
    expect(c.articles).toHaveLength(2);
    const edited = P.applyEdits(c, { title: "Analyst title", articles: [{ id: "a1", kicker: "North-east", title: "T", paragraphs: ["x", "y", "z"], reflections: ["1", "2", "3"], confidence: "High" }] }, "a");
    expect(edited.title).toBe("Analyst title");
    expect(edited.articles).toHaveLength(1);
    expect(edited.edited?.by).toBe("a");
    expect(edited.stats).toEqual(c.stats);
  });
});
