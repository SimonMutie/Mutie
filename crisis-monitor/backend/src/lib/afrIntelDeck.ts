import { AFRICA_GEO_COUNTRIES } from "./africaGeo";
import { provinceAt, type PROVINCES } from "./conflictZones";
import { CLASS_INFO, type IncidentClass } from "./incidentClass";
import { renderMap, RISK_COLOR, RISK_LEVELS, type Callout, type RiskLevel, type Severity } from "./taskMap";
import type { AnalysisEvent } from "./afrIntelAnalysis";
import type { TaskSpec } from "./afrIntelTasks";

/**
 * AfrIntel presentations: the data behind a strategic slide deck. The situation analysis (lib/afrIntelAnalysis.ts)
 * gathers the events, counts them and has the analyst model write the judgement; in deck mode the model also writes
 * slide headlines (the "so what" of each slide), three key messages, strategic implications and recommendations,
 * and this file turns everything into one JSON document: numbers for the infographics (KPI tiles, trends, kinds,
 * severity, hotspots, actors), risk by area, and two maps drawn from the platform's own boundaries (a risk map shaded
 * by area risk level, and an incident map with the major events annotated). The page lays it out as slides in the
 * asker's brand and exports an animated PowerPoint (frontend/src/deck). Every figure comes from the events; the
 * model writes words only.
 */

export interface DeckAi {
  key_messages: string[];
  slide_titles: { trend: string; risk_map: string; incident_map: string; kinds: string; hotspots: string; actors: string; humanitarian: string };
  implications: { title: string; detail: string }[];
  recommendations: { title: string; detail: string; priority: "Immediate" | "Short term" | "Medium term"; owner: string }[];
}

const titleProp = (what: string) => ({ type: "string", description: `Headline for the ${what} slide: the judgement it shows, at most 90 characters.` });
export const DECK_AI_PROPS = {
  key_messages: { type: "array", items: { type: "string" }, description: "Exactly 3 key messages for the executive summary, each at most 110 characters." },
  slide_titles: {
    type: "object",
    additionalProperties: false,
    required: ["trend", "risk_map", "incident_map", "kinds", "hotspots", "actors", "humanitarian"],
    properties: {
      trend: titleProp("trend over time"),
      risk_map: titleProp("risk map (risk by area)"),
      incident_map: titleProp("incident map with the major events"),
      kinds: titleProp("kinds of incident"),
      hotspots: titleProp("hotspots by area"),
      actors: titleProp("actors"),
      humanitarian: titleProp("humanitarian implications"),
    },
  },
  implications: {
    type: "array",
    description: "3-4 strategic implications for the audience.",
    items: { type: "object", additionalProperties: false, required: ["title", "detail"], properties: { title: { type: "string", description: "At most 60 characters." }, detail: { type: "string", description: "2 sentences." } } },
  },
  recommendations: {
    type: "array",
    description: "4-6 recommendations, most urgent first.",
    items: {
      type: "object",
      additionalProperties: false,
      required: ["title", "detail", "priority", "owner"],
      properties: {
        title: { type: "string", description: "An action, at most 70 characters." },
        detail: { type: "string", description: "1-2 sentences: what to do and why, tied to the evidence." },
        priority: { type: "string", enum: ["Immediate", "Short term", "Medium term"] },
        owner: { type: "string", description: "Who should act (security team, programme managers, leadership, logistics...), a few words." },
      },
    },
  },
};
export const DECK_AI_REQUIRED = ["key_messages", "slide_titles", "implications", "recommendations"];

export function deckInstructions(audience: string | null, days: number): string {
  return `\n\nTHIS IS A PRESENTATION${audience ? ` FOR ${audience.toUpperCase()}` : " FOR SENIOR DECISION-MAKERS"}. Keep every text tight enough for a slide: detail fields at most 2-3 short sentences, key development details at most 2 sentences, at most 6 key developments, at most 4 patterns, at most 4 signposts per scenario.\n- key_messages: the 3 things the audience must take away.\n- slide_titles: a judgement headline for each data slide (for example "Violence shifted west as RSF drone strikes doubled"), never a label like "Trend".\n- implications: 3-4 strategic implications for ${audience ?? "the audience"} over the next ${days >= 60 ? "quarter" : "month"}: operations, staff security, access, reputation, programming, investment, as fits.\n- recommendations: 4-6 concrete actions, most urgent first, each tied to the evidence, with a priority and who should act.`;
}

const label = (d: string, step: number) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", step >= 30 ? { month: "short", year: "2-digit", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" });
const countryName = (code: string) => AFRICA_GEO_COUNTRIES[code]?.name ?? code;

export interface DeckData {
  version: 1;
  title: string;
  subtitle: string;
  periodText: string;
  from: string;
  to: string;
  days: number;
  countries: { code: string; name: string }[];
  focus: string | null;
  audience: string | null;
  request: string;
  generated: string;
  level: RiskLevel;
  trend: "Escalating" | "Stable" | "De-escalating" | null;
  headline: string;
  bluf: string;
  keyMessages: string[];
  slideTitles: Partial<DeckAi["slide_titles"]>;
  kpis: { label: string; value: number; delta: number; unit: string }[];
  /** Events and deaths per step (a day, a week or 30 days), this period and the one before. */
  series: { step: number; labels: string[]; events: number[]; eventsPrev: number[]; deaths: number[]; deathsPrev: number[] };
  kinds: { label: string; value: number; previous: number; color: string }[];
  severity: Record<Severity, number>;
  areas: { name: string; country: string; events: number; previous: number; deaths: number; level: RiskLevel; isNew: boolean }[];
  actors: { label: string; value: number }[];
  developments: { date: string; location: string; title: string; detail: string }[];
  patterns: { title: string; detail: string }[];
  geography: string;
  actorsText: string;
  humanitarian: string;
  scenarios: { name: string; probability: number; description: string; signposts: string[] }[];
  watch: string[];
  implications: DeckAi["implications"];
  recommendations: DeckAi["recommendations"];
  callouts: { n: number; date: string; place: string; text: string; toll: string; kind: string; color: string }[];
  presentKinds: { label: string; color: string }[];
  caveats: string;
  method: string;
  totals: { events: number; prevEvents: number; deaths: number; prevDeaths: number; lens: number; database: number };
  maps: { risk: string; incidents: string };
  riskColors: Record<RiskLevel, string>;
}

type Province = (typeof PROVINCES)[number];

/** A risk level for an area from its events this period, scaled to a week so short and long periods compare. */
function areaLevel(events: AnalysisEvent[], days: number): RiskLevel {
  const crit = events.filter((e) => e.severity === "Critical").length;
  const high = events.filter((e) => e.severity === "High").length;
  const deaths = events.reduce((a, e) => a + e.deaths, 0);
  const weekly = ((events.length + deaths * 0.5 + crit * 3 + high * 1.5) * 7) / Math.max(1, days);
  return weekly >= 30 ? "Extreme" : weekly >= 10 ? "High" : weekly >= 3 ? "Moderate" : "Low";
}

export function buildDeck(x: {
  ai: (Partial<DeckAi> & {
    headline?: string; bluf?: string; risk_level?: RiskLevel; trend?: "Escalating" | "Stable" | "De-escalating";
    key_developments?: { date: string; location: string; title: string; detail: string }[]; patterns?: { title: string; detail: string }[];
    geography?: string; actors?: string; humanitarian?: string; scenarios?: { name: string; probability: number; description: string; signposts: string[] }[]; watch?: string[]; caveats?: string;
  }) | null;
  spec: TaskSpec; request: string; now: Date; countries: string[]; names: string; days: number; step: number; from: string; today: string; periodText: string; level: RiskLevel;
  kpis: { label: string; value: number; delta: number; unit: string }[]; dayKeys: string[]; prevKeys: string[];
  cur: AnalysisEvent[]; prev: AnalysisEvent[]; curDaily: number[]; prevDaily: number[]; curDeaths: number[]; prevDeathsDaily: number[];
  kindItems: { label: string; value: number; previous: number; color: string }[]; topStates: [string, number][]; statePrev: Map<string, number>; newStates: string[];
  actorItems: { label: string; value: number }[]; major: AnalysisEvent[]; callouts: Callout[]; extent: [number, number, number, number]; provs: Province[];
}): DeckData {
  const a = x.ai;
  // ── Series by step ──
  const sumSteps = (list: number[]) => {
    const out: number[] = [];
    for (let i = 0; i < list.length; i += x.step) out.push(list.slice(i, i + x.step).reduce((p, q) => p + q, 0));
    return out;
  };
  const labels: string[] = [];
  for (let i = 0; i < x.dayKeys.length; i += x.step) labels.push(label(x.dayKeys[i], x.step));

  // ── Risk by area ──
  const provKey = (e: AnalysisEvent): string | null => {
    if (!e.state) return null;
    const p = x.provs.find((q) => q.name.toLowerCase() === e.state!.toLowerCase()) ?? (e.located ? provinceAt(e.lat, e.lon) : null);
    return p ? `${p.country}|${p.name}` : null;
  };
  const byArea = new Map<string, AnalysisEvent[]>();
  for (const e of x.cur) {
    const k = provKey(e);
    if (!k) continue;
    const list = byArea.get(k);
    if (list) list.push(e);
    else byArea.set(k, [e]);
  }
  const prevByArea = new Map<string, number>();
  for (const e of x.prev) {
    const k = provKey(e);
    if (k) prevByArea.set(k, (prevByArea.get(k) ?? 0) + 1);
  }
  const riskFill = new Map<string, RiskLevel | "none">();
  for (const p of x.provs) riskFill.set(`${p.country}|${p.name}`, "none");
  const areas: DeckData["areas"] = [];
  for (const [k, list] of byArea) {
    const level = areaLevel(list, x.days);
    riskFill.set(k, level);
    const [country, name] = k.split("|");
    areas.push({ name, country, events: list.length, previous: prevByArea.get(k) ?? 0, deaths: list.reduce((s, e) => s + e.deaths, 0), level, isNew: !prevByArea.get(k) });
  }
  const order = (l: RiskLevel) => RISK_LEVELS.indexOf(l);
  areas.sort((p, q) => order(p.level) - order(q.level) || q.events - p.events || q.deaths - p.deaths);

  // ── Maps, from the platform's own boundaries ──
  const svg = (w: number, h: number, body: string[]) => [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Helvetica, Arial, sans-serif">`, ...body, `</svg>`].join("");
  const located = x.cur.filter((e) => e.located);
  const riskMap = svg(1040, 840, renderMap({
    route: null, bufferKm: 0, circle: null, extent: x.extent, endpoints: [], towns: [],
    // Only the serious events on the risk map, so the shading reads first.
    incidents: located.filter((e) => e.severity === "Critical" || e.severity === "High").map((e) => ({ lat: e.lat, lon: e.lon, severity: e.severity, source: e.source, cls: e.cls })),
    callouts: [], riskFill, focusCountries: x.countries,
  }, { x: 1, y: 1, w: 1038, h: 838 }));
  const incidentMap = svg(1240, 622, renderMap({
    route: null, bufferKm: 0, circle: null, extent: x.extent, endpoints: [], towns: [],
    incidents: located.map((e) => ({ lat: e.lat, lon: e.lon, severity: e.severity, source: e.source, cls: e.cls })),
    callouts: x.callouts.slice(0, 6), choropleth: new Map(), focusCountries: x.countries,
  }, { x: 1, y: 1, w: 1238, h: 620 }));

  const severity: Record<Severity, number> = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  for (const e of x.cur) severity[e.severity]++;
  const deaths = x.cur.reduce((s, e) => s + e.deaths, 0);
  const prevDeaths = x.prev.reduce((s, e) => s + e.deaths, 0);
  const kindsPresent = [...new Set(located.map((e) => e.cls))] as IncidentClass[];
  const title = x.spec.title || `${x.names}${x.spec.focus ? `: ${x.spec.focus}` : ""} — strategic briefing`;
  const trim = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  return {
    version: 1,
    title,
    subtitle: `${x.periodText} · ${x.cur.length} events · ${deaths} reported deaths`,
    periodText: x.periodText,
    from: x.from,
    to: x.today,
    days: x.days,
    countries: x.countries.map((c) => ({ code: c, name: countryName(c) })),
    focus: x.spec.focus ?? null,
    audience: x.spec.audience ?? null,
    request: x.request.slice(0, 400),
    generated: x.now.toISOString(),
    level: x.level,
    trend: a?.trend ?? null,
    headline: trim(a?.headline, 160) || `${x.names}: ${x.cur.length} events in the period`,
    bluf: trim(a?.bluf, 900),
    keyMessages: (a?.key_messages ?? []).map((m) => trim(m, 140)).filter(Boolean).slice(0, 3),
    slideTitles: a?.slide_titles ?? {},
    kpis: x.kpis,
    series: { step: x.step, labels, events: sumSteps(x.curDaily), eventsPrev: sumSteps(x.prevDaily), deaths: sumSteps(x.curDeaths), deathsPrev: sumSteps(x.prevDeathsDaily) },
    kinds: x.kindItems.filter((k) => k.value > 0).slice(0, 8),
    severity,
    areas: areas.slice(0, 40),
    actors: x.actorItems.map((i) => ({ label: trim(i.label, 40), value: i.value })).slice(0, 8),
    developments: (a?.key_developments ?? []).slice(0, 6).map((d) => ({ date: d.date, location: trim(d.location, 60), title: trim(d.title, 90), detail: trim(d.detail, 260) })),
    patterns: (a?.patterns ?? []).slice(0, 4).map((p) => ({ title: trim(p.title, 80), detail: trim(p.detail, 300) })),
    geography: trim(a?.geography, 700),
    actorsText: trim(a?.actors, 700),
    humanitarian: trim(a?.humanitarian, 800),
    scenarios: (a?.scenarios ?? []).slice(0, 3).map((s) => ({ name: trim(s.name, 60), probability: Math.max(0, Math.min(100, Math.round(Number(s.probability) || 0))), description: trim(s.description, 300), signposts: (s.signposts ?? []).slice(0, 4).map((g) => trim(g, 110)) })),
    watch: (a?.watch ?? []).slice(0, 8).map((w) => trim(w, 140)),
    implications: (a?.implications ?? []).slice(0, 4).map((i) => ({ title: trim(i.title, 70), detail: trim(i.detail, 280) })),
    recommendations: (a?.recommendations ?? []).slice(0, 6).map((r) => ({ title: trim(r.title, 80), detail: trim(r.detail, 240), priority: r.priority === "Immediate" || r.priority === "Medium term" ? r.priority : "Short term", owner: trim(r.owner, 40) })),
    callouts: x.callouts.slice(0, 6).map((c) => ({ n: c.n, date: c.date, place: c.place, text: c.text, toll: c.toll, kind: CLASS_INFO[c.cls].label, color: CLASS_INFO[c.cls].color })),
    presentKinds: kindsPresent.map((c) => ({ label: CLASS_INFO[c].label, color: CLASS_INFO[c].color })),
    caveats: trim(a?.caveats, 400),
    method: `${x.cur.length} events in ${x.periodText} and ${x.prev.length} in the ${x.days} days before: incidents the Lens coded from open-source reporting (one event per incident and day, however many reports carried it) and incidents in your own database, the same event counted once. Counts follow reporting as well as violence; tolls are as reported and often disputed. Risk by area weighs events, deaths and severity per week.`,
    totals: { events: x.cur.length, prevEvents: x.prev.length, deaths, prevDeaths, lens: x.cur.filter((e) => e.source === "lens").length, database: x.cur.filter((e) => e.source === "database").length },
    maps: { risk: riskMap, incidents: incidentMap },
    riskColors: RISK_COLOR,
  };
}
