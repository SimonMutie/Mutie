import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

const llm = vi.hoisted(() => ({ calls: [] as { toolName: string; user: string; system: string }[], odd: false }));
vi.mock("../src/lib/llm", () => ({
  callStructured: vi.fn(async (_env: unknown, call: { toolName: string; user: string; system: string }) => {
    llm.calls.push(call);
    if (call.toolName === "curate_election_incidents") {
      const lines = [...call.user.matchAll(/^#(\d+) \[(\d{4}-\d{2}-\d{2})\] \(([^;)]+)(?:; ([^;)]+))?/gm)];
      const cat: Record<string, string> = { "Political clashes": "political_violence", "Protests": "protest_policing", "Calls for violence": "hate_speech", "Incitement & arrests": "incitement_arrest", "Abductions": "abduction" };
      return {
        provider: "t", model: "t",
        data: {
          incidents: lines.map((m) => ({
            n: Number(m[1]), keep: !/opinion/i.test(call.user.split("\n").find((l) => l.startsWith(`#${m[1]} `)) ?? ""), duplicate_of: 0, category: cat[m[3]] ?? "political_violence", day: m[2],
            county: m[4] && m[4] !== "county not coded" ? m[4] : "", place: "", actor: /police/i.test(m[0]) ? "Police and security forces" : "Hired gangs and goons", target: "Rallies and campaign events",
            deaths: /killed/i.test(call.user.split("\n").find((l) => l.startsWith(`#${m[1]} `)) ?? "") ? 2 : 0, injured: 3, severity: 2,
            title: (call.user.split("\n").find((l) => l.startsWith(`#${m[1]} `)) ?? "").replace(/^#\d+ \[[^\]]+\] \([^)]*\) /, "").slice(0, 80),
            summary: "Rival supporters clashed at a rally; police dispersed the crowd with teargas.",
          })),
        },
      };
    }
    if (call.toolName === "write_report_section") {
      const infographic = /an infographic \(figures first/.test(call.system);
      return { provider: "t", model: "t", data: {
        kicker: "Analyst request", title: infographic ? "Incidents by county" : "The tender dispute and credibility", lead: "What the material shows.",
        paragraphs: ["The tender dispute has become a test of the commission's credibility.", "Opposition leaders tie it to the mass action threat."],
        figures: [{ kind: "bars", title: "Incidents by county", unit: "incidents", source: "The Lens", items: [{ label: "Nairobi", value: 3 }, { label: "Kisumu", value: 2 }] }],
      } };
    }
    if (call.toolName === "place_electoral_developments") {
      const items = [...call.user.matchAll(/^#(\d+) (\d{4}-\d{2}-\d{2}) \(([^)]*)\) ([^\n]*)$/gm)];
      const incs = [...call.user.matchAll(/^E(\d+) (\d{4}-\d{2}-\d{2}) · ([^\n]*)$/gm)];
      const pd = (t: string) => /IEBC|tender|technology/i.test(t) ? ["iebc", 6.9, 2.8, "development", "procurement"] : /warn|vows|threat/i.test(t) ? ["opposition", 5.4, 4.2, "statement", "political"] : /nomination|UDA/i.test(t) ? ["ruling", 4.6, 2.2, "development", "process"] : ["opposition", 2.4, 1.6, "development", "political"];
      const pe = (t: string) => /abduct/i.test(t) ? ["violence", 5.6, 7.4] : /dead|killed/i.test(t) ? ["violence", 4.2, 7.8] : /protest/i.test(t) ? ["protest", 5.8, 6.1] : /arrest|ethnic|hate/i.test(t) ? ["ethnic", 3.6, 3.4] : ["violence", 3.2, 5.6];
      return { provider: "t", model: "t", data: {
        items: items.map((m) => { const [risk, x, y, kind, theme] = pd(m[4]); return { n: Number(m[1]), keep: !/cooperation pact/i.test(m[4]) || true, duplicate_of: "", kind, theme, title: m[4].split(" — ")[0].slice(0, 70), detail: m[4].slice(0, 160), risk, x, y, why: "Bears on confidence in the process.", confidence: "Medium", verified: !/vows/i.test(m[4]) }; }),
        incidents: incs.map((m) => { const [risk, x, y] = pe(m[3]); return { n: Number(m[1]), risk, x, y, why: "Violence tied to political competition." }; }),
      } };
    }
    if (call.toolName === "read_the_quadrant_month") {
      const month = /^MONTH (\S+)/m.exec(call.user)?.[1] ?? "";
      return { provider: "t", model: "t", data: { headline: `Coercion edges upward in ${month}`, paragraphs: [`In ${month} the points crowd the upper left.`, "It reads as a deteriorating, not merely noisy, election.", "Watch the tender ruling next month."] } };
    }
    if (call.toolName === "build_electoral_risk_observatory") {
      const E = [...call.user.matchAll(/^E(\d+) (\d{4}-\d{2}-\d{2}) · ([^\n]*)$/gm)];
      const D = [...call.user.matchAll(/^D(\d+) (\d{4}-\d{2}-\d{2}) ([^\n]*)$/gm)];
      const placeE = (t: string) => /abduct/i.test(t) ? ["violence", 5.6, 7.4] : /killed|dead/i.test(t) ? ["violence", 4.2, 7.8] : /protest|teargas|bullets/i.test(t) ? ["protest", 5.8, 6.1] : /arrest|ethnic/i.test(t) ? ["ethnic", 3.6, 3.4] : ["violence", 3.2, 5.6];
      const placeD = (t: string) => /IEBC|tender|technology/i.test(t) ? ["iebc", 6.9, 2.8, "development"] : /warn|says|vows|threat/i.test(t) ? ["opposition", 5.4, 4.2, "statement"] : /nomination|UDA/i.test(t) ? ["ruling", 4.6, 2.2, "development"] : ["opposition", 2.4, 1.6, "development"];
      return { provider: "t", model: "t", data: {
        intro: ["The quadrant separates a noisy election from a deteriorating one: it places every incident, statement and development of the period on two judgements, institutional strain and security escalation.", "This period's points crowd the upper left, where coercion grows while institutions hold, and the centre of gravity moved up and right from October to December as the IEBC dispute sharpened."],
        points: [
          ...E.map((m) => { const [risk, x, y] = placeE(m[3]); return { ref: `E${m[1]}`, kind: "incident", title: m[3].split(" · ").pop()!.split(":")[0].slice(0, 70), detail: m[3].slice(0, 200), risk, x, y, why: "Physical violence tied to political competition.", confidence: "High", verified: !/abduct/i.test(m[3]) }; }),
          ...D.map((m) => { const [risk, x, y, kind] = placeD(m[3]); return { ref: `D${m[1]}`, kind, title: m[3].split(" — ")[0].slice(0, 70), detail: m[3].slice(0, 200), risk, x, y, why: "Bears on confidence in the process.", confidence: "Medium", verified: true }; }),
        ],
        quadrants: [{ id: "q1", now: "Coalition talks and rallies that passed off peacefully." }, { id: "q2", now: "The technology tender case keeps the IEBC under strain." }, { id: "q3", now: "Rally attacks, a killing and an abduction cluster here." }, { id: "q4", now: "Empty for now: no violence yet tied to a legitimacy dispute." }],
        register: ["iebc", "opposition", "ruling", "violence", "protest", "ethnic", "information", "neutrality"].map((risk, i) => ({ risk, likelihood: [4, 3, 2, 4, 3, 2, 3, 3][i], impact: [4, 4, 5, 4, 4, 5, 4, 4][i], trajectory: ["Deteriorating", "Deteriorating", "Unclear", "Deteriorating", "Deteriorating", "Stable", "Deteriorating", "Unclear"][i], velocity: "Moderate", confidence: "Medium", status: ["Amber", "Amber", "Green", "Red", "Amber", "Green", "Amber", "Amber"][i], note: "Repeated rally attacks and an unresolved procurement case push this up." })),
        drivers: ["Succession politics within the ruling coalition.", "The opposition's search for a single candidate."],
        triggers: ["A court ruling that halts the technology tender.", "A killing at a major rally."],
        pathways: [{ id: "A", status: "Emerging", note: "The tender dispute and the mobilisation threat are moving; bias claims not yet.", signposts: [{ text: "Opposition calls mass action over the tender", seen: true, evidence: "January demonstrations announced" }, { text: "IEBC misses a statutory deadline", seen: false, evidence: "" }] }, { id: "B", status: "Active", note: "Gangs at rallies and retaliation in Eldoret.", signposts: [{ text: "Retaliatory attacks after a rally killing", seen: true, evidence: "Eldoret clash" }] }, { id: "C", status: "Dormant", note: "Results are months away.", signposts: [{ text: "Failed technology test", seen: false, evidence: "" }] }],
        takeaway: ["What changed is not the volume of politics but its texture: coercion now travels with campaigns.", "Three risks deteriorate together; the convergence alert is raised."],
        changes: [{ title: "Coercion follows the rallies", implication: "Hired gangs now shadow campaign events in three counties.", watch: "Attacks on rallies outside Nairobi." }, { title: "The tender case turns political", implication: "A procurement dispute is becoming a legitimacy dispute.", watch: "The court's ruling and the opposition's response." }, { title: "Abductions without accountability", implication: "Unexplained disappearances erode trust in the police.", watch: "IPOA findings." }],
      } };
    }
    if (call.toolName === "draw_writeup_figures") {
      const no = (key: string) => Number(new RegExp(`^ARTICLE (\\d+): [^\\n]*${key}`, "m").exec(call.user)?.[1] ?? 0);
      return { provider: "t", model: "t", data: { figures: [
        { article: no("94 of 105"), kind: "share", title: "Nomination rules: IEBC compliance review", unit: "parties", note: "IEBC, 20 November", items: [{ label: "Cleared", value: 11 }, { label: "Flagged", value: 94 }] },
        { article: no("Judiciary"), kind: "gap", title: "Judiciary budget, FY 2027/28", unit: "KES bn", note: "Chief Registrar, November", items: [{ label: "Allocated", value: 30.41 }, { label: "Required", value: 50.76 }] },
        { article: no("IEBC:"), kind: "stat", title: "The IEBC's readiness gaps", unit: "", items: [{ label: "Ageing KIEMS kits", value: 60000 }, { label: "Vacant posts", value: 319 }] },
        { article: no("Opposition Fragmentation"), kind: "bars", title: "Presidential preference, TIFA", unit: "%", note: "TIFA Research, 12 November", beforeLabel: "June", afterLabel: "November", items: [{ label: "Ruto", value: 31, before: 24 }, { label: "Sifuna", value: 31, before: 15 }, { label: "Kalonzo", value: 9, before: 13 }, { label: "Matiang'i", value: 5, before: 14 }, { label: "Gachagua", value: 4, before: 7 }] },
        { article: no("94 of 105"), kind: "bars", title: "Invented", unit: "%", items: [{ label: "A", value: 77 }, { label: "B", value: 66 }] },
      ] } };
    }
    const art = (k: string, t: string) => ({ kicker: k, title: t, paragraphs: ["Clashes between rival supporters at rallies in Nairobi and Kisumu set the period's pattern: hired youths disrupted gatherings and police answered with teargas.", "Incitement moved online first and offline after.", "The pattern mirrors 2017."], reflections: ["Violence is likely to rise as primaries near.", "Policing will shape escalation.", "Online incitement is a leading indicator."] });
    if (llm.odd)
      return { provider: "t", model: "t", data: {
        title: "Odd shapes", executive_summary: JSON.stringify(["One.", "Two."]), risk: "High", risk_note: "x",
        violence: { first: art("Rallies", "Goons and teargas") },
        hotspots: { Nairobi: { headline: "The capital", note: "Nairobi note." }, Kisumu: { headline: "Kisumu", note: "Kisumu note." } },
        developments: "none this period", outlook: "Rising.", indicators: "Attacks on party offices.",
      } };
    return { provider: "t", model: "t", data: {
      title: "Rally violence and a fractured opposition set the tone for 2027",
      executive_summary: ["Political violence clustered around rallies in Nairobi and Kisumu.", "The IEBC advanced its calendar while parties stumbled.", "Risks will rise with the primaries."],
      risk: "Elevated", risk_note: "Localised but recurrent violence around rallies.",
      violence: [art("Rallies", "Goons and teargas: the rally as flashpoint"), art("Online", "From hate speech to the street")],
      hotspots: [{ county: "Nairobi", headline: "The capital's estates as battleground", note: "Nairobi's estates saw the most clashes." }, { county: "Kisumu", headline: "ODM's split turns local", note: "Kisumu saw rival factions clash." }],
      developments: [{ ...art("Coalitions", "The opposition's unity talks stall"), figure: { kind: "bars", title: "Party support", unit: "%", items: [{ label: "UDA", value: 25, before: 17 }, { label: "ODM", value: 10, before: 20 }] } }],
      outlook: "Violence is likely to rise into the primaries.",
      indicators: ["Attacks on party offices.", "Recruitment of youths by aspirants."],
    } };
  }),
}));

import * as R from "../src/lib/electionReport";
import * as RS from "../src/lib/electionRiskStore";
import { electionHtml, liveViolenceHtml } from "../src/lib/electionPage";
import { ensureElectionWatchTables, KE_WATCH } from "../src/lib/electionWatch";
import { EDIT_SCRIPT } from "../src/lib/editMode";

const SAMPLE = `Electoral Calendar Progress
IEBC Advances 2027 Election Calendar as 94 of 105 Parties Fail Initial Nomination Rules Review
The IEBC confirmed on 11 November that all 105 fully registered political parties submitted certified nomination rules. On 20 November, the IEBC cleared only 11 parties while flagging 94 for non-compliance.
The widespread non-compliance suggests that parties are less prepared than the Commission's progress might indicate.

Preparedness of key institutions
Key institutions have made steady progress, but funding constraints could undermine them.
IEBC: Budget Deficits Threaten Readiness
The IEBC faces replacing approximately 60,000 ageing KIEMS kits, with 319 vacant staff positions.
Judiciary: KES 20.35 Billion Budget Shortfall
The Judiciary was allocated KES 30.41 billion against a KES 50.76 billion requirement.

Opinion Polls
Opposition Fragmentation Reshapes Presidential Race
A TIFA Research survey released on 12 November places President Ruto and Senator Sifuna tied at 31%, up from 24% and 15% respectively in June. Kalonzo Musyoka fell from 13% to 9%, Matiang'i from 14% to 5% and Gachagua from 7% to 4%.`;

describe("election analysis", () => {
  it("keeps the analyst's write-ups word for word, in sections and articles", () => {
    const w = R.parseWriteups(SAMPLE);
    expect(w.map((s) => s.heading)).toEqual(["Electoral Calendar Progress", "Preparedness of key institutions", "Opinion Polls"]);
    expect(w[0].articles[0].title).toContain("94 of 105");
    expect(w[0].articles[0].paragraphs).toHaveLength(2);
    expect(w[1].intro[0]).toContain("steady progress");
    expect(w[1].articles.map((a) => a.title)).toEqual(["IEBC: Budget Deficits Threaten Readiness", "Judiciary: KES 20.35 Billion Budget Shortfall"]);
    const all = w.flatMap((s) => [s.heading, ...s.intro, ...s.articles.flatMap((a) => [a.title, ...a.paragraphs])]).join("\n");
    for (const line of SAMPLE.split("\n").filter(Boolean)) expect(all).toContain(line);
  });

  it("takes the AI's lists in whatever shape they come", () => {
    expect(R.asList([1, 2])).toEqual([1, 2]);
    expect(R.asList('["a","b"]')).toEqual(["a", "b"]);
    expect(R.asList({ Nairobi: { note: "n" } })).toEqual([{ county: "Nairobi", note: "n" }]);
    expect(R.asList({ county: "Nairobi", note: "n" })).toEqual([{ county: "Nairobi", note: "n" }]);
    expect(R.asList("one line")).toEqual(["one line"]);
    expect(R.asList(null)).toEqual([]);
  });

  it("ships an editing script that parses", () => {
    expect(() => new Function(EDIT_SCRIPT)).not.toThrow();
    expect(EDIT_SCRIPT).toContain("dropped:dropped");
  });

  it("draws only figures the text states", () => {
    expect(R.figureGrounded({ kind: "bars", title: "", unit: "%", items: [{ label: "Ruto", value: 31, before: 24 }, { label: "Sifuna", value: 31, before: 15 }] }, "Ruto and Sifuna tied at 31%, up from 24% and 15%")).toBe(true);
    expect(R.figureGrounded({ kind: "bars", title: "", unit: "%", items: [{ label: "Ruto", value: 32 }, { label: "Sifuna", value: 31 }] }, "tied at 31%")).toBe(false);
    expect(R.figureGrounded({ kind: "stat", title: "", unit: "", items: [{ label: "kits", value: 60000 }] }, "approximately 60,000 ageing kits")).toBe(true);
  });

  it("places incidents in counties and counts them once", () => {
    expect(R.countyAt(-1.286, 36.817)).toBe("047");
    expect(R.countyAt(-0.0917, 34.768)).toBe("042");
    expect(R.countyCodeOf("Uasin Gishu County")).toBe("027");
    const m = R.mergeCandidates([
      { day: "2026-11-02", countyCode: "047", title: "Goons disrupt rally in Kibra", text: "Hired goons disrupted a rally in Kibra, Nairobi, injuring five", sources: [{ outlet: "a", url: "u1", title: "" }], deaths: 0, lat: null, lon: null, category: "political_violence" },
      { day: "2026-11-03", countyCode: "047", title: "Rally in Kibra disrupted by goons", text: "Goons disrupted a rally in Kibra Nairobi; five injured", sources: [{ outlet: "b", url: "u2", title: "" }], deaths: 1, lat: null, lon: null, category: "political_violence" },
      { day: "2026-11-03", countyCode: "042", title: "Teargas in Kisumu", text: "Police fired teargas at protesters in Kisumu", sources: [], deaths: 0, lat: null, lon: null, category: "protest_policing" },
    ]);
    expect(m).toHaveLength(2);
    expect(m[0].sources).toHaveLength(2);
    expect(m[0].deaths).toBe(1);
  });

  it("collects, curates, measures, writes and renders the analysis", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await ensureElectionWatchTables(env, KE_WATCH);
    const items: [string, string, string, string | null, number | null][] = [
      ["2026-10-20", "political_violence", "Goons disrupt Sifuna rally in Kibra, five injured", "047", null],
      ["2026-10-21", "political_violence", "Rally in Kibra disrupted by goons", "047", null],
      ["2026-10-28", "protest_policing", "Police teargas Linda Mwananchi protesters in Kisumu", "042", null],
      ["2026-11-04", "political_violence", "Two killed as rival supporters clash in Eldoret", "027", 2],
      ["2026-11-09", "hate_speech", "Police arrest MP over ethnic remarks at Nakuru rally", "032", null],
      ["2026-11-12", "intimidation", "Aspirant receives death threats in Mombasa", "001", null],
      ["2026-11-19", "disinformation", "Doctored video of IEBC chair circulates online", null, null],
      ["2026-11-22", "abduction", "Youth activist abducted in Nairobi after protest", "047", null],
      ["2026-11-30", "election_admin", "IEBC registration centre vandalised in Migori", "044", null],
      ["2026-12-05", "political_violence", "Gunshots at Gachagua meeting in Murang'a", "021", null],
      ["2026-12-08", "protest_policing", "Police fire live bullets at protesters in Kisumu, one killed", "042", 1],
      ["2026-12-10", "hate_speech", "Opinion: the danger of tribal rhetoric", null, null],
    ];
    for (const [i, [d, cat, title, cty, dead]] of items.entries())
      await d1.DB.prepare(`INSERT INTO ${KE_WATCH.t.items} (id,url,title,summary,domain,published_at,category,severity,county_code,fatalities,cluster_id,method,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'rules','auto',?)`)
        .bind(`i${i}`, `https://news.example/${i}`, title, `${title}.`, "nation.africa", `${d}T08:00:00.000Z`, cat, 2, cty, dead, i === 1 ? "i0" : `i${i}`, d).run();
    await d1.DB.prepare(`INSERT INTO ${KE_WATCH.t.items} (id,url,title,summary,domain,published_at,category,severity,county_code,fatalities,cluster_id,method,status,created_at) VALUES ('c1','https://news.example/c1','ODM and UDA sign cooperation pact','The pact formalises talks','nation.africa','2026-11-15T08:00:00.000Z','coverage',1,NULL,NULL,'c1','rules','auto','x')`).run();
    for (const [k, d, t] of [["c2", "2026-10-25", "IEBC technology tender challenged in court"], ["c3", "2026-11-20", "Opposition vows January demonstrations over IEBC tender"], ["c4", "2026-12-02", "UDA nomination rules spark row among aspirants"], ["c5", "2026-12-11", "NCIC warns politicians over hate speech"]])
      await d1.DB.prepare(`INSERT INTO ${KE_WATCH.t.items} (id,url,title,summary,domain,published_at,category,severity,county_code,fatalities,cluster_id,method,status,created_at) VALUES (?,?,?,?,'nation.africa',?,'coverage',1,NULL,NULL,?,'rules','auto','x')`).bind(k, `https://news.example/${k}`, t, `${t}.`, `${d}T08:00:00.000Z`, k).run();

    const real = process.env.WRITEUPS_FILE && existsSync(process.env.WRITEUPS_FILE) ? readFileSync(process.env.WRITEUPS_FILE, "utf8") : SAMPLE;
    const c = await R.composeElection(env, { from: "2026-10-16", to: "2026-12-14", writeups: real, topUp: false });
    // Reports of the same rally are one incident; the opinion piece is not an incident; disinformation and an attack
    // on a registration centre are not among the five kinds.
    expect(c.collection.watchReports).toBe(12);
    expect(c.events.length).toBe(8);
    expect(new Set(c.events.map((e) => e.category))).toEqual(new Set(["political_violence", "protest_policing", "hate_speech", "incitement_arrest", "abduction"]));
    const cur = llm.calls.find((x) => x.toolName === "curate_election_incidents")!;
    expect(cur.system).toContain("nothing more");
    expect(cur.system).toContain("Incitement & arrests");
    expect(c.stats.deaths).toBe(c.events.reduce((a, e) => a + e.deaths, 0));
    expect(c.stats.byCounty.slice(0, 2).map((x) => x.name).sort()).toEqual(["Kisumu", "Nairobi"]);
    expect(c.hotspots.map((h) => h.county)).toContain("Nairobi");
    expect(c.hotspots.find((h) => h.county === "Nairobi")!.note).toContain("estates");
    expect(c.writtenBy).toBe("model");
    // Figures: only those grounded in their article.
    const figs = c.writeups.flatMap((s) => s.articles.flatMap((a) => a.figures));
    expect(figs.some((x) => x.title === "Invented")).toBe(false);
    if (!process.env.WRITEUPS_FILE) {
      expect(figs.map((x) => x.kind).sort()).toEqual(["bars", "gap", "share", "stat"]);
      // The development's figure was not in the material: dropped.
      expect(c.developments[0].figure).toBeNull();
    }
    const write = llm.calls.find((x) => x.toolName === "write_election_analysis")!;
    expect(write.user).toContain("THE ANALYST'S OWN WRITE-UPS");
    expect(write.user).toContain("ODM and UDA sign cooperation pact");

    const html = electionHtml(c);
    for (const t of ["Election<br>Analysis", "Executive summary", "The electoral timeline", "Political violence, incitement, arrests and an emerging pattern of abductions", "HOTSPOT COUNTIES", "THE CALENDAR IN FULL", "Hide ▲", "Electoral Calendar Progress", "Opinion Polls", "Key developments", "Outlook", "ANNEX A", "General Election", "machine researched and analyst curated", "days to polling day"]) expect(html).toContain(t);
    expect(html).not.toContain("§§");
    // The risk observatory: every incident placed, the developments too, right after the violence map.
    expect(c.riskMatrix!.points.filter((p) => p.kind === "incident").length).toBe(c.events.length);
    // Statements and developments wait for approval: none is published yet. The incidents sit in security deterioration.
    expect(c.riskMatrix!.points.some((p) => p.theme !== "incident")).toBe(false);
    expect(c.riskMatrix!.points.every((p) => p.x < 5 && p.y >= 5)).toBe(true);
    // Placed by the AI and stored: the incidents keep their own details, only their place is the store's.
    const placedInc = c.riskMatrix!.points.find((p) => p.theme === "incident" && /abduct/i.test(p.title))!;
    expect(placedInc.y).toBe(7.4);
    expect(c.riskMatrix!.register.length).toBe(8);
    for (const t of ["Where the electoral risk lies", "Convergence alert", "Systemic instability", "Contained contestation", "POINTS IN DEC", "Convergence pathways", "Strategic takeaway", "Likelihood × impact"]) expect(html).toContain(t);
    // The house order: violence (its hotspot counties under the dashboard), the observatory, the calendar's progress,
    // the timeline, the other write-ups, key developments, the outlook, the incident log.
    const at = (t: string) => html.indexOf(t);
    const seq = ['id="violence"', 'id="hotspots"', 'id="risk"', "<h2>Electoral Calendar Progress", 'id="timeline"', "<h2>Preparedness of key institutions", "<h2>Opinion Polls", 'id="developments"', 'id="outlook"', 'id="log"'].map(at);
    expect(seq.every((v) => v > 0)).toBe(true);
    expect([...seq].sort((a, b) => a - b)).toEqual(seq);
    const sec2 = R.applyElectionEdits(c, { paths: { "headings.timeline.kicker": "", "headings.risk.title": "Risk picture", [`headings.${c.writeups[0].id}.title`]: "Calendar" }, hidden: ["developments"] }, "t");
    const sec2Html = electionHtml(sec2);
    expect(sec2Html).toContain("<h2>Risk picture</h2>");
    expect(sec2Html).toContain("<h2>Calendar</h2>");
    expect(sec2Html).toMatch(/<section class="sechid sec ctx"><details class="secfold"><summary><header class="op" id="developments">/);
    expect(sec2Html).not.toContain("days to go");
    expect(electionHtml(sec2, { editable: true })).toMatch(/<section class="sec ctx edgone" data-move="sec:developments"/);
    expect(EDIT_SCRIPT).toContain("hidden:hidden");
    // A section added from a prompt: written from the report, before the outlook, its figure set into the text.
    const withCs = await R.addCustomSection(env, c, "An analysis of the IEBC tender dispute", "both");
    const cs = withCs.customSections![0];
    expect(cs.title).toBe("The tender dispute and credibility");
    const csHtml = electionHtml(withCs);
    expect(csHtml.indexOf(`id="${cs.id}"`)).toBeGreaterThan(csHtml.indexOf('id="developments"'));
    expect(csHtml.indexOf(`id="${cs.id}"`)).toBeLessThan(csHtml.indexOf('id="outlook"'));
    expect(csHtml).toContain(`data-fig="${cs.id}-f0" data-place="right"`);
    const csEd = electionHtml(withCs, { editable: true });
    for (const t of ['data-edit="customSections.0.prompt"', 'data-cycle="customSections.0.rewrite"', 'data-edit="customSections.0.paragraphs.0"']) expect(csEd).toContain(t);
    const placed = R.applyElectionEdits(withCs, { figs: { [`${cs.id}-f0`]: { place: "left", width: 35 } }, cycles: { "customSections.0.mode": "infographic" } }, "t");
    expect(placed.figLayout![`${cs.id}-f0`]).toEqual({ place: "left", width: 35 });
    expect(placed.customSections![0].mode).toBe("infographic");
    expect(electionHtml(placed)).toContain(`data-fig="${cs.id}-f0" data-place="left" style="--fw:35%"`);
    const learned = R.learnedStructure({ ...placed, hiddenSections: ["timeline"], headings: { risk: { title: "Risk picture" } } });
    expect(learned).toEqual({ electionCustom: [{ prompt: "An analysis of the IEBC tender dispute", mode: "infographic" }], electionHidden: ["timeline"], electionHeadings: { risk: { title: "Risk picture" } } });
    const rewritten = await R.rewriteCustomSections(env, { ...placed, customSections: [{ ...placed.customSections![0], prompt: "An infographic of incidents by county" }] }, [0]);
    expect(rewritten.customSections![0].title).toBe("Incidents by county");
    expect(rewritten.customSections![0].id).toBe(cs.id);
    writeFileSync("/tmp/rep/election-cs.html", csHtml);
    writeFileSync("/tmp/rep/election-cs-edit.html", csEd);
    const firstArt = c.writeups[0]?.articles[0] ?? c.violence[0];
    const noArt = R.applyElectionEdits(c, { dropped: [firstArt.id] }, "t");
    expect(JSON.stringify(noArt)).not.toContain(`"id":"${firstArt.id}"`);
    const lost = R.applyElectionEdits(c, { removed: [c.events[0].id] }, "t");
    expect(lost.riskMatrix!.points.some((p) => p.ref === `e:${c.events[0].id}`)).toBe(false);
    expect(R.applyElectionEdits(c, { paths: { "riskMatrix.takeaway.0": "Rewritten." } }, "t").riskMatrix!.takeaway[0]).toBe("Rewritten.");
    const withSec = electionHtml({ ...c, writeups: c.writeups.map((w, i) => (i === 1 ? { ...w, heading: "Security Assessment" } : w)) });
    expect(withSec.indexOf("<h2>Security Assessment")).toBeLessThan(withSec.indexOf('id="violence"'));
    expect(withSec.indexOf("<h2>Security Assessment")).toBeGreaterThan(withSec.indexOf("Executive summary"));
    const mine = electionHtml({ ...c, sectionOrder: ["outlook", "violence", "timeline"], layout: 2 });
    expect(mine.indexOf('id="risk"')).toBeGreaterThan(mine.indexOf('id="violence"'));
    expect(mine.indexOf('id="outlook"')).toBeLessThan(mine.indexOf('id="violence"'));
    // An order saved under the old layout is not applied.
    const oldOrder = electionHtml({ ...c, sectionOrder: ["outlook", "violence", "timeline"] });
    expect(oldOrder.indexOf('id="outlook"')).toBeGreaterThan(oldOrder.indexOf('id="violence"'));
    expect(R.applyElectionEdits(c, { order: { sec: ["violence", "risk"] } }, "t").layout).toBe(2);
    expect(html).not.toContain("data-edit");
    const ed = electionHtml(c, { editable: true });
    for (const t of ['data-edit="riskMatrix.intro.0"', 'data-edit="riskMatrix.register.0.note"', 'data-edit="executiveSummary.0"', 'data-edit="writeups.0.articles.0.paragraphs.0"', 'data-cycle="risk"', 'data-move="sec:timeline"', 'data-move="art:v1"']) expect(ed).toContain(t);
    // The quadrant is drawn from the store as it stands: corrections, removals and the monthly readings show at once.
    const live0 = await R.withLiveRisk(env, c, { pending: true });
    expect(live0.riskMatrix!.points.filter((p) => p.theme !== "incident").every((p) => p.pending)).toBe(true);
    const proc = live0.riskMatrix!.points.find((p) => p.theme === "procurement")!;
    const other = live0.riskMatrix!.points.find((p) => p.theme === "political")!;
    const inc = live0.riskMatrix!.points.find((p) => p.theme === "incident")!;
    expect(await RS.editRiskPoint(env, proc.id, "x", "8.5")).toBe(true);
    expect(await RS.editRiskPoint(env, proc.id, "title", "IEBC tender halted by court")).toBe(true);
    expect(await RS.editRiskPoint(env, proc.id, "risk", "neutrality")).toBe(true);
    expect(await RS.editRiskPoint(env, inc.id, "y", "9.1")).toBe(true);
    expect(await RS.editRiskPoint(env, inc.id, "title", "Not here")).toBe(false);
    expect(await RS.editRiskPoint(env, inc.id, "x", "8")).toBe(true);
    expect(await RS.removeRiskPoints(env, [other.id])).toBe(1);
    expect(await RS.writeMonthReading(env, "2026-11")).not.toBeNull();
    expect(await RS.editMonthReading(env, "2026-11", "headline", "November: coercion follows the rallies")).toBe(true);
    const renamed = R.applyElectionEdits(c, { paths: { [`events.${inc.id.slice(4)}.title`]: "Renamed in the incident log" } }, "t");
    const lv2 = await R.withLiveRisk(env, renamed);
    const pts = lv2.riskMatrix!.points;
    // Corrected, so approved and published; the ones still waiting are not, until approved.
    const waiting = live0.riskMatrix!.points.filter((p) => p.pending && p.id !== proc.id && p.id !== other.id);
    expect(waiting.length).toBeGreaterThan(0);
    expect(pts.some((p) => p.id === waiting[0].id)).toBe(false);
    expect(pts.find((p) => p.id === inc.id)!.x).toBe(4.8);
    expect(pts.find((p) => p.id === proc.id)!.x).toBe(8.5);
    expect(pts.find((p) => p.id === proc.id)!.title).toBe("IEBC tender halted by court");
    expect(pts.find((p) => p.id === proc.id)!.risk).toBe("neutrality");
    expect(pts.some((p) => p.id === other.id)).toBe(false);
    expect(pts.find((p) => p.id === inc.id)!.y).toBe(9.1);
    expect(pts.find((p) => p.id === inc.id)!.title).toBe("Renamed in the incident log");
    expect(lv2.riskMatrix!.months!.find((m) => m.month === "2026-11")!.headline).toBe("November: coercion follows the rallies");
    const liveHtml = electionHtml(lv2);
    expect(liveHtml).not.toContain("Month by month");
    expect(liveHtml).toContain("The other points on the quadrant");
    const lvEd = await R.withLiveRisk(env, renamed, { pending: true });
    const liveEd = electionHtml(lvEd, { editable: true });
    for (const t of [`data-edit="rp.${proc.id}.title"`, `data-remove="rp:${proc.id}"`, `data-drag="rp.${proc.id}"`, `data-cycle="rp.${waiting[0].id}.approved"`, 'data-cycle="rpall.approve"', "Awaiting approval"].filter(Boolean)) expect(liveEd).toContain(t);
    expect(liveEd).not.toContain(`data-edit="rp.${inc.id}.`);
    expect(liveEd).not.toContain(`data-drag="rp.${inc.id}"`);
    expect(await RS.approveAll(env, "2026-01-01", "2026-12-31")).toBe(waiting.length);
    expect((await R.withLiveRisk(env, renamed)).riskMatrix!.points.some((p) => p.id === waiting[0].id)).toBe(true);
    const st = await RS.riskStatus(env);
    expect(st.months.length).toBeGreaterThan(0);
    writeFileSync("/tmp/rep/election-live.html", liveHtml);
    writeFileSync("/tmp/rep/election-live-edit.html", liveEd);
    writeFileSync("/tmp/rep/election.html", html);
    writeFileSync("/tmp/rep/election-edit.html", ed);

    // The store: each report decided once; a new report is read on the next refresh; removals hold everywhere.
    const curations = () => llm.calls.filter((x) => x.toolName === "curate_election_incidents").length;
    const before = curations();
    expect((await R.storedIncidents(env, "2026-10-16", "2026-12-14")).length).toBe(8);
    const again = await R.refreshElectionIncidents(env, { from: "2026-10-16", to: "2026-12-14" });
    expect(again.read).toBe(0);
    expect(curations()).toBe(before);
    await d1.DB.prepare(`INSERT INTO ${KE_WATCH.t.items} (id,url,title,summary,domain,published_at,category,severity,county_code,fatalities,cluster_id,method,status,created_at) VALUES ('n1','https://news.example/n1','Rival supporters clash in Kakamega','Rival supporters clashed in Kakamega.','nation.africa','2026-12-13T08:00:00.000Z','political_violence',2,'037',NULL,'n1','rules','auto','x')`).run();
    const fresh = await R.refreshElectionIncidents(env, { from: "2026-10-16", to: "2026-12-14" });
    expect(fresh.read).toBe(1);
    expect(fresh.added).toBe(1);
    const live = await R.storedIncidents(env, "2026-10-16", "2026-12-14");
    expect(live.some((e) => e.county === "Kakamega")).toBe(true);
    await R.removeIncidents(env, [live.find((e) => e.county === "Kakamega")!.id]);
    expect((await R.storedIncidents(env, "2026-10-16", "2026-12-14")).some((e) => e.county === "Kakamega")).toBe(false);
    expect((await R.refreshElectionIncidents(env, { from: "2026-10-16", to: "2026-12-14" })).read).toBe(0);
    const notes = await R.kpiNotes(env);
    expect(notes.deaths).toContain("ethnically motivated violence");
    expect(await R.setKpiNote(env, "injured", "  mostly  teargas ")).toBe(true);
    expect(await R.setKpiNote(env, "nope", "x")).toBe(false);
    expect((await R.kpiNotes(env)).injured).toBe("mostly teargas");
    expect(liveViolenceHtml(live, "2026-10-16", "2026-12-14", { editable: true, notes })).toContain('data-edit="notes.deaths"');
    const lv = liveViolenceHtml(live, "2026-10-16", "2026-12-14", { updatedAt: "2026-12-14T10:00:00Z", notes });
    expect(lv).toContain("in Isiolo");
    for (const t of ["Live", "elmap", "INCIDENT CHRONOLOGY", "Kakamega"]) expect(lv).toContain(t);
    writeFileSync("/tmp/rep/live.html", lv);
    for (const t of ['id="ly-risk"', "lyr-risk", "lyr-dots", "INCIDENT CHRONOLOGY"]) expect(lv).toContain(t);
    expect(lv).not.toContain("HOTSPOT COUNTIES");
    // A fresh store starts from the reports already written.
    const d2 = fakeD1();
    const env2 = { DB: d2.DB } as unknown as Env;
    await R.ensureElectionReportTables(env2);
    await d2.DB.prepare("INSERT INTO election_reports (id, country_code, period_from, period_to, status, content, created_at) VALUES ('r1','KE','2026-10-16','2026-12-14','ready',?, '2026-12-14')").bind(JSON.stringify(c)).run();
    expect(await R.seedStoreFromReports(env2)).toBe(c.events.length);
    expect((await R.storedIncidents(env2, "2026-10-16", "2026-12-14")).length).toBe(c.events.length);
    expect(await R.seedStoreFromReports(env2)).toBe(0);
    // Changes to incidents reach the written reports: corrected, removed, added; each report counted again.
    const ev0 = c.events[0], ev1 = c.events[1];
    const synced = await R.syncReports(env2, { edited: [{ ...ev0, category: "abduction", title: "Corrected title" }], removed: [ev1.id], added: [{ ...ev0, id: "new1", day: "2026-12-01" }] });
    expect(synced).toBe(1);
    const after = JSON.parse((await d2.DB.prepare("SELECT content FROM election_reports WHERE id = 'r1'").first<{ content: string }>())!.content);
    expect(after.events.find((e: { id: string }) => e.id === ev0.id).title).toBe("Corrected title");
    expect(after.events.some((e: { id: string }) => e.id === ev1.id)).toBe(false);
    expect(after.events.some((e: { id: string }) => e.id === "new1")).toBe(true);
    expect(after.stats.events).toBe(c.events.length);
    expect(R.EL_STYLE.abduction.label).toBe("Abductions");
    expect(liveViolenceHtml(live, "2026-10-16", "2026-12-14", { editable: true })).toContain(`data-remove="${live[0].id}"`);
    // The timeline follows the spotlight's phases.
    expect(c.timeline.find((m) => m.id === "lists")!.phase).toBe("Primaries");
    expect(R.phaseOf("2027-07-01")).toBe("Campaign");

    // The writer answering in odd shapes still makes a report.
    llm.odd = true;
    const odd = await R.composeElection(env, { from: "2026-10-16", to: "2026-12-14", writeups: SAMPLE, topUp: false });
    llm.odd = false;
    expect(odd.executiveSummary).toEqual(["One.", "Two."]);
    expect(odd.hotspots.find((h) => h.county === "Nairobi")!.note).toBe("Nairobi note.");
    expect(odd.violence).toHaveLength(1);
    expect(odd.developments).toEqual([]);
    expect(odd.indicators).toEqual(["Attacks on party offices."]);
    expect(electionHtml(odd)).toContain("Nairobi note.");

    // Removing incidents on the page: gone from the map, the figures and the log; counted again.
    const kisumu = c.events.filter((e) => e.county === "Kisumu");
    const r = R.applyElectionEdits(c, { removed: kisumu.map((e) => e.id) }, "u");
    expect(r.events).toHaveLength(c.events.length - kisumu.length);
    expect(r.stats.events).toBe(r.events.length);
    expect(r.stats.byCounty.some((x) => x.name === "Kisumu")).toBe(false);
    expect(r.hotspots.some((h) => h.county === "Kisumu")).toBe(false);
    expect(electionHtml(r)).not.toContain(kisumu[0].title);
    expect(ed).toContain(`data-remove="${c.events[0].id}"`);
    expect(ed).toContain(`data-ev="${c.events[0].id}"`);

    // Correcting an incident on the page: its narrative, county, kind and toll; the map and figures follow.
    const target = c.events.find((e) => e.county === "Nairobi")!;
    const fixed = R.applyElectionEdits(c, { paths: { [`events.${target.id}.summary`]: "Armed men believed to be police seized the activist in Ruai.", [`events.${target.id}.county`]: "Kakamega", [`events.${target.id}.deaths`]: "1" }, cycles: { [`events.${target.id}.category`]: "abduction" }, removed: [c.events.find((e) => e.id !== target.id)!.id] }, "u");
    const t2 = fixed.events.find((e) => e.id === target.id)!;
    expect(t2.summary).toContain("Ruai");
    expect(t2.county).toBe("Kakamega");
    expect(t2.lat).toBeNull();
    expect(t2.category).toBe("abduction");
    expect(t2.deaths).toBe(1);
    expect(fixed.events).toHaveLength(c.events.length - 1);
    expect(fixed.stats.byCounty.some((x) => x.name === "Kakamega")).toBe(true);
    expect(electionHtml(fixed)).toContain("Ruai");
    expect(ed).toContain(`data-edit="events.${c.events[0].id}.summary"`);
    expect(ed).toContain(`data-cycle="events.${c.events[0].id}.category"`);
    // An unchanged field sent back by the page changes nothing.
    expect(R.editIncidentField(target, "title", target.title)).toBeNull();
    expect(R.editIncidentField(target, "county", "Atlantis")).toBeNull();

    // Adding an incident the collection missed: into the store and into the report.
    const added = await R.addIncident(env, { day: "2026-12-10", category: "abduction", county: "Nairobi", place: "Ruai", title: "Activist Patrick Osoi abducted in Ruai", summary: "Armed men seized the activist.", sourceUrl: "https://example.org/osoi" });
    expect((await R.storedIncidents(env, "2026-10-16", "2026-12-14")).some((e) => e.id === added.id)).toBe(true);
    const withIt = R.withIncident(c, added);
    expect(withIt.events.some((e) => e.id === added.id)).toBe(true);
    expect(withIt.stats.events).toBe(c.stats.events + 1);
    await R.updateStoredIncidents(env, [{ ...added, summary: "Corrected." }]);
    expect((await R.storedIncidents(env, "2026-10-16", "2026-12-14")).find((e) => e.id === added.id)!.summary).toBe("Corrected.");

    // A report written before the five kinds: what is out of scope is dropped and the figures counted again.
    const old = { ...c, events: [...c.events, { ...c.events[0], id: "old1", category: "disinformation" as never }] };
    old.stats = { ...old.stats, byCategory: [...old.stats.byCategory, { code: "disinformation" as never, n: 1, deaths: 0 }] };
    expect(R.normaliseElection(old).events).toHaveLength(c.events.length);
    expect(electionHtml(old)).toContain("Political violence, incitement, arrests and an emerging pattern of abductions");

    // Editing on the page.
    const e2 = R.applyElectionEdits(c, { paths: { "executiveSummary.0": "Edited.", "writeups.0.articles.0.paragraphs.1": "", "violence.0.title": "New title", "events.0.title": "hack" }, cycles: { risk: "High" }, order: { sec: ["violence", "timeline"], art: ["v2", "v1"] } }, "u");
    expect(e2.executiveSummary[0]).toBe("Edited.");
    expect(e2.writeups[0].articles[0].paragraphs).toHaveLength(c.writeups[0].articles[0].paragraphs.length - 1);
    expect(e2.violence[0].id).toBe("v2");
    expect(e2.violence.find((v) => v.id === "v1")!.title).toBe("New title");
    expect(e2.events[0].title).toBe(c.events[0].title);
    expect(e2.risk).toBe("High");
    expect(electionHtml(e2).indexOf('id="violence"')).toBeLessThan(electionHtml(e2).indexOf('id="timeline"'));
  });
});
