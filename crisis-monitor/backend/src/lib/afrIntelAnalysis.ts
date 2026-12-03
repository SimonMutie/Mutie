import type { Env } from "../bindings";
import { all, first } from "../db";
import { effectiveReadScope } from "../routes/incidents";
import { AFRICA_GEO_COUNTRIES } from "./africaGeo";
import { PROVINCES, provinceAt } from "./conflictZones";
import { callStructured } from "./llm";
import { CLASS_INFO, CLASS_ORDER, classify, type IncidentClass } from "./incidentClass";
import { INDICATOR_BY_ID } from "./escalationCodebook";
import { incidentDay } from "./incidentDate";
import { INCIDENT_DAY_SQL } from "./incidentDaySql";
import { esc, renderMap, RISK_COLOR, RISK_LEVELS, SEVERITY_R, type Callout, type RiskLevel, type Severity } from "./taskMap";
import { buildDeck, DECK_AI_PROPS, DECK_AI_REQUIRED, deckInstructions, type DeckAi } from "./afrIntelDeck";
import { dailyBars, lineChart, rankedBars } from "./reportCharts";
import type { AfrTask, TaskIncident, TaskResult } from "./afrIntelTasks";

/**
 * AfrIntel's situation analysis: "analyse the Sudan conflict over the past week" becomes a finished report with
 * maps and graphs. It takes every event the Lens coded from open sources in the country (escalation reports, one
 * event per incident and day however many articles carried it) and the asker's own incidents (scoped exactly as
 * their incident list is), for the period and the period before it, and works out what changed: events and tolls
 * day by day, by kind, by state, the actors most named. The analyst model then writes the bottom line, the key
 * developments, the patterns that stand out, the geography, the actors, the humanitarian implications, and three
 * scenarios for the coming period with probabilities and signposts. The whole is one self-contained HTML page
 * (inline SVG map and charts), ready to read, print to PDF or send.
 */

export interface AnalysisEvent {
  id: string;
  source: "lens" | "database";
  date: string; // YYYY-MM-DD
  lat: number;
  lon: number;
  located: boolean; // below country level
  state: string | null;
  place: string;
  cls: IncidentClass;
  severity: Severity;
  deaths: number;
  actors: string[];
  text: string;
  trajectory: string | null;
  url: string | null;
}

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const label = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const longDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const countryName = (code: string) => AFRICA_GEO_COUNTRIES[code]?.name ?? code;
/** "Kassala, Kassala" → "Kassala". */
const uniqueParts = (s: string) => [...new Set(s.split(/\s*,\s*/).filter(Boolean))].join(", ");
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);

function severityFor(deaths: number, indicators: string[]): Severity {
  if (deaths >= 10 || indicators.some((i) => INDICATOR_BY_ID[i]?.tier === "critical")) return "Critical";
  if (deaths >= 3) return "High";
  if (deaths >= 1 || indicators.length >= 2) return "Medium";
  return "Low";
}
const SEV_SCORE: Record<Severity, number> = { Critical: 30, High: 12, Medium: 4, Low: 1 };
const scoreOf = (e: AnalysisEvent) => SEV_SCORE[e.severity] + e.deaths * 1.5 + (e.located ? 2 : 0);

interface ReportRow {
  id: string; incident_id: string | null; country_code: string; place: string | null; admin1: string | null; lat: number; lon: number; geo_precision: string; geo_label: string | null;
  event_date: string; actors: string; indicators: string; fatalities: number | null; trajectory: string; what_happened: string; significance: string | null;
}

/** Lens events in the countries from `from` on: one per incident (or lone report) and day. */
async function lensEvents(env: Env, countries: string[], from: string): Promise<AnalysisEvent[]> {
  let rows: ReportRow[] = [];
  try {
    rows = await all<ReportRow>(
      env.DB,
      `SELECT id, incident_id, country_code, place, admin1, lat, lon, geo_precision, geo_label, event_date, actors, indicators, fatalities, trajectory, what_happened, significance
         FROM escalation_reports WHERE country_code IN (${countries.map(() => "?").join(",")}) AND event_date >= ? ORDER BY event_date LIMIT 8000`,
      [...countries, from]
    );
  } catch (err) {
    console.error("[afrintel analysis] no escalation reports", err);
  }
  const groups = new Map<string, ReportRow[]>();
  for (const r of rows) {
    const key = `${r.incident_id ?? r.id}|${r.event_date}`;
    const g = groups.get(key);
    if (g) g.push(r);
    else groups.set(key, [r]);
  }
  const out: AnalysisEvent[] = [];
  for (const [key, g] of groups) {
    const parse = (s: string) => {
      try {
        const v = JSON.parse(s);
        return Array.isArray(v) ? v.map(String) : [];
      } catch {
        return [];
      }
    };
    const indicators = [...new Set(g.flatMap((r) => parse(r.indicators)))];
    const actors = [...new Set(g.flatMap((r) => parse(r.actors)).map((a) => a.trim()).filter(Boolean))];
    const best = [...g].sort((a, b) => (a.geo_precision === "country" ? 1 : 0) - (b.geo_precision === "country" ? 1 : 0) || b.what_happened.length - a.what_happened.length)[0];
    const deaths = Math.max(0, ...g.map((r) => r.fatalities ?? 0));
    const located = best.geo_precision !== "country";
    const state = best.admin1 || (located ? provinceAt(best.lat, best.lon)?.name ?? null : null);
    out.push({
      id: key, source: "lens", date: best.event_date, lat: best.lat, lon: best.lon, located, state,
      place: uniqueParts(best.geo_label || [best.place, state].filter(Boolean).join(", ")) || countryName(best.country_code),
      cls: classify({ ids: indicators, text: [best.what_happened] }),
      severity: severityFor(deaths, indicators),
      deaths, actors, text: best.what_happened.replace(/\s+/g, " ").trim(), trajectory: best.trajectory, url: null,
    });
  }
  return out;
}

interface DbRow {
  id: string; occurred_date: string | null; occurred_at: string | null; latitude: number | null; longitude: number | null; country: string | null; province: string | null; city: string | null; precise_location: string | null;
  sector: string | null; tactic: string | null; actor: string | null; details: string | null;
  civilian_death_child: number | null; civilian_death_female: number | null; civilian_death_male: number | null; civilian_death_unknown: number | null;
}

/** The asker's own incidents in the countries, scoped as their incident list is. */
async function databaseEvents(env: Env, owner: string, countries: string[], from: string): Promise<AnalysisEvent[]> {
  const user = await first<{ role: string }>(env.DB, "SELECT role FROM users WHERE id = ?", [owner]).catch(() => null);
  const scope = await effectiveReadScope(env.DB, user?.role ?? "client", owner).catch(() => [owner]);
  const names = countries.flatMap((c) => [c, countryName(c)]);
  const params: unknown[] = [...names, from];
  let scopeSql = "";
  if (scope) {
    scopeSql = ` AND owner_id IN (${scope.map(() => "?").join(",")})`;
    params.push(...scope);
  }
  let rows: DbRow[] = [];
  try {
    rows = await all<DbRow>(
      env.DB,
      `SELECT id, occurred_date, occurred_at, latitude, longitude, country, province, city, precise_location, sector, tactic, actor, details,
              civilian_death_child, civilian_death_female, civilian_death_male, civilian_death_unknown
         FROM incidents WHERE country COLLATE NOCASE IN (${names.map(() => "?").join(",")}) AND (${INCIDENT_DAY_SQL} IS NULL OR ${INCIDENT_DAY_SQL} >= ?)${scopeSql} LIMIT 20000`,
      params
    );
  } catch (err) {
    console.error("[afrintel analysis] incident database unavailable", err);
  }
  return rows
    .map((r) => ({ ...r, day: incidentDay(r.occurred_at, r.occurred_date) }))
    .filter((r): r is typeof r & { day: string } => !!r.day && r.day >= from)
    .map((r): AnalysisEvent => {
      const deaths = [r.civilian_death_child, r.civilian_death_female, r.civilian_death_male, r.civilian_death_unknown].reduce<number>((a, x) => a + (Number(x) || 0), 0);
      const located = r.latitude != null && r.longitude != null;
      const state = r.province || (located ? provinceAt(r.latitude!, r.longitude!)?.name ?? null : null);
      return {
        id: r.id, source: "database", date: r.day, lat: r.latitude ?? 0, lon: r.longitude ?? 0, located, state,
        place: [r.precise_location, r.city, state].filter(Boolean).slice(0, 2).join(", ") || (r.country ?? ""),
        cls: classify({ ids: [r.tactic, r.sector], text: [r.tactic, r.sector, r.details] }),
        severity: deaths >= 10 ? "Critical" : deaths >= 3 ? "High" : deaths >= 1 ? "Medium" : "Low",
        deaths, actors: r.actor ? [r.actor] : [], text: (r.details ?? "").replace(/\s+/g, " ").trim(), trajectory: null, url: null,
      };
    });
}

/** The same event in the asker's database and the Lens's coding is kept once, from the database. */
function merge(db: AnalysisEvent[], lens: AnalysisEvent[]): AnalysisEvent[] {
  const out = [...db];
  for (const l of lens) {
    const dup = db.some((d) => d.date === l.date && d.located && l.located && Math.hypot(d.lat - l.lat, (d.lon - l.lon) * Math.cos((d.lat * Math.PI) / 180)) < 0.03);
    if (!dup) out.push(l);
  }
  return out;
}

interface AiAnalysis {
  headline: string;
  bluf: string;
  risk_level: RiskLevel;
  trend: "Escalating" | "Stable" | "De-escalating";
  key_developments: { date: string; location: string; title: string; detail: string }[];
  patterns: { title: string; detail: string }[];
  geography: string;
  actors: string;
  humanitarian: string;
  scenarios: { name: string; probability: number; description: string; signposts: string[] }[];
  watch: string[];
  callouts: { n: number; place: string; text: string }[];
  caveats: string;
}

const AI_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["headline", "bluf", "risk_level", "trend", "key_developments", "patterns", "geography", "actors", "humanitarian", "scenarios", "watch", "callouts", "caveats"],
  properties: {
    headline: { type: "string", description: "One-line judgement, at most 110 characters." },
    bluf: { type: "string", description: "Bottom line up front: 3-5 sentences." },
    risk_level: { type: "string", enum: RISK_LEVELS },
    trend: { type: "string", enum: ["Escalating", "Stable", "De-escalating"] },
    key_developments: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["date", "location", "title", "detail"], properties: { date: { type: "string", description: "YYYY-MM-DD" }, location: { type: "string" }, title: { type: "string" }, detail: { type: "string" } } },
    },
    patterns: { type: "array", items: { type: "object", additionalProperties: false, required: ["title", "detail"], properties: { title: { type: "string" }, detail: { type: "string" } } } },
    geography: { type: "string" },
    actors: { type: "string" },
    humanitarian: { type: "string" },
    scenarios: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "probability", "description", "signposts"],
        properties: { name: { type: "string" }, probability: { type: "integer" }, description: { type: "string" }, signposts: { type: "array", items: { type: "string" } } },
      },
    },
    watch: { type: "array", items: { type: "string" } },
    callouts: { type: "array", items: { type: "object", additionalProperties: false, required: ["n", "place", "text"], properties: { n: { type: "integer" }, place: { type: "string" }, text: { type: "string" } } } },
    caveats: { type: "string" },
  },
};

/**
 * Runs the analysis. As a report ("report"): one HTML page. As a presentation ("deck"): the same numbers and writing,
 * plus implications, recommendations and slide headlines, and a risk map, returned as the deck's data (JSON) for the
 * page to lay out as slides and export as PowerPoint (lib/afrIntelDeck.ts).
 */
export async function executeAnalysis(env: Env, task: AfrTask, mode: "report" | "deck" = "report"): Promise<{ result: TaskResult; svg: string }> {
  const spec = task.spec;
  const deck = mode === "deck";
  const countries = (spec.countries ?? []).filter((c) => /^[A-Z]{2}$/.test(c));
  if (!countries.length) throw new Error("Say which country to analyse.");
  const days = Math.min(deck ? 365 : 90, Math.max(1, spec.days ?? (deck ? 30 : 7)));
  // Long periods are summed by week or month for the model and the charts.
  const step = days > 180 ? 30 : days > 45 ? 7 : 1;
  const now = new Date();
  const today = isoDay(new Date(now.getTime() + 3 * 3600_000)); // East Africa time
  const end = Date.parse(today + "T00:00:00Z");
  const from = isoDay(new Date(end - (days - 1) * DAY));
  const prevFrom = isoDay(new Date(end - (2 * days - 1) * DAY));
  const all_ = merge(await databaseEvents(env, task.owner, countries, prevFrom), await lensEvents(env, countries, prevFrom)).filter((e) => e.date <= today);
  const focusRe = spec.focus ? new RegExp(spec.focus.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3).join("|") || "$^", "i") : null;
  const cur = all_.filter((e) => e.date >= from);
  const prev = all_.filter((e) => e.date < from);

  // ── Numbers ──
  const dayKeys = Array.from({ length: days }, (_, i) => isoDay(new Date(end - (days - 1 - i) * DAY)));
  const prevKeys = Array.from({ length: days }, (_, i) => isoDay(new Date(end - (2 * days - 1 - i) * DAY)));
  const byDay = (list: AnalysisEvent[], keys: string[], f: (e: AnalysisEvent) => number) => keys.map((k) => list.filter((e) => e.date === k).reduce((a, e) => a + f(e), 0));
  const curDaily = byDay(cur, dayKeys, () => 1), prevDaily = byDay(prev, prevKeys, () => 1);
  const curDeaths = byDay(cur, dayKeys, (e) => e.deaths), prevDeathsDaily = byDay(prev, prevKeys, (e) => e.deaths);
  const count = <K extends string>(list: AnalysisEvent[], key: (e: AnalysisEvent) => K | null) => {
    const m = new Map<K, number>();
    for (const e of list) {
      const k = key(e);
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  };
  const kindCur = count(cur, (e) => e.cls), kindPrev = count(prev, (e) => e.cls);
  const stateCur = count(cur, (e) => e.state), statePrev = count(prev, (e) => e.state);
  const actorCount = new Map<string, number>();
  for (const e of cur) for (const a of e.actors) actorCount.set(a, (actorCount.get(a) ?? 0) + 1);
  const deathsCur = cur.reduce((a, e) => a + e.deaths, 0), deathsPrev = prev.reduce((a, e) => a + e.deaths, 0);
  const airCur = kindCur.get("air_strike") ?? 0, airPrev = kindPrev.get("air_strike") ?? 0;
  const topStates = [...stateCur.entries()].sort((a, b) => b[1] - a[1]);
  const newStates = topStates.filter(([s]) => !statePrev.get(s)).map(([s]) => s);

  // ── The major events, annotated on the map ──
  const major = cur.filter((e) => e.located).sort((a, b) => scoreOf(b) - scoreOf(a)).slice(0, 7).sort((a, b) => a.date.localeCompare(b.date));
  const periodText = `${longDate(from)} – ${longDate(today)}`;
  const names = countries.map(countryName).join(" / ");
  const lines = (list: AnalysisEvent[], n: number) =>
    [...list].sort((a, b) => scoreOf(b) - scoreOf(a)).slice(0, n).sort((a, b) => a.date.localeCompare(b.date))
      .map((e) => `${e.date} | ${e.place} | ${CLASS_INFO[e.cls].label} | ${e.severity} | killed ${e.deaths} | actors: ${e.actors.slice(0, 4).join(", ") || "-"} | ${e.text.slice(0, 260)}`).join("\n");

  const stepLine = (list: number[], deaths: number[]) => {
    const out: string[] = [];
    for (let i = 0; i < dayKeys.length; i += step) out.push(`${dayKeys[i]}${step > 1 ? `+${Math.min(step, dayKeys.length - i)}d` : ""}: ${list.slice(i, i + step).reduce((a, b) => a + b, 0)} (${deaths.slice(i, i + step).reduce((a, b) => a + b, 0)} killed)`);
    return out.join("; ");
  };
  const ai = cur.length || prev.length
    ? await callStructured<AiAnalysis & Partial<DeckAi>>(env, {
        role: "analyst",
        feature: deck ? "afrintel presentation" : "afrintel analysis",
        system: (deck ? "You are a senior conflict and security analyst at Afrilens preparing a strategic briefing deck for senior decision-makers. Every slide must carry a judgement, not a description. " : "") + "You are a senior conflict analyst writing a weekly situation analysis for humanitarian and security decision-makers. Use only the events given; never invent events, figures or actors. Be specific (dates, places, actors, numbers), analytical rather than descriptive, neutral, and attribute contested claims. Open-source event counts reflect reporting as well as violence: say so where coverage gaps (communication blackouts, remote areas) may distort the picture.",
        user: `ANALYSIS: ${names}${spec.focus ? ` — focus: ${spec.focus}` : ""}\nPERIOD: ${periodText} (${days} days), compared with the ${days} days before.\nREQUEST: "${task.request.slice(0, 400)}"\n\nNUMBERS\nEvents: ${cur.length} (previous period ${prev.length}, ${pct(cur.length, prev.length)}%)\nReported deaths: ${deathsCur} (previous ${deathsPrev})\nEvents by ${step === 1 ? "day" : step === 7 ? "week" : "30 days"}: ${stepLine(curDaily, curDeaths)}\nBy kind (this / previous): ${CLASS_ORDER.filter((c) => kindCur.get(c) || kindPrev.get(c)).map((c) => `${CLASS_INFO[c].label} ${kindCur.get(c) ?? 0}/${kindPrev.get(c) ?? 0}`).join("; ")}\nBy state (this / previous): ${topStates.slice(0, 14).map(([s, n]) => `${s} ${n}/${statePrev.get(s) ?? 0}`).join("; ")}\nStates with events this period and none before: ${newStates.join(", ") || "none"}\nActors most named: ${[...actorCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([a, n]) => `${a} (${n})`).join(", ")}\n\nEVENTS THIS PERIOD (most serious first, by date):\n${lines(cur, 170) || "(none)"}\n\nEVENTS IN THE PREVIOUS PERIOD (the most serious):\n${lines(prev, 50) || "(none)"}\n\nMAP CALLOUTS — the numbered events below are annotated on the map:\n${major.map((e, i) => `${i + 1}. ${e.date} | ${e.place} | ${CLASS_INFO[e.cls].label} | killed ${e.deaths} | ${e.text.slice(0, 220)}`).join("\n") || "(none)"}\n\nWrite:\n- headline: one-line judgement.\n- bluf: 3-5 sentences, the bottom line up front: what happened this ${days === 7 ? "week" : "period"}, what changed and what it means.\n- risk_level and trend for the coming ${days === 7 ? "week" : "period"}.\n- key_developments: the 5-8 most important developments in date order, each with a short title and 2-3 sentences of detail.\n- patterns: 3-5 glaring patterns (shifts in geography, tactics such as drones or sieges, targeting of civilians or infrastructure, actor behaviour, tempo), each with the evidence from the numbers and events.\n- geography: a paragraph on where violence concentrated and moved, by state and town.\n- actors: a paragraph on the main actors, their apparent objectives and behaviour.\n- humanitarian: a paragraph on implications for civilians, displacement, access and aid operations.\n- scenarios: exactly 3 scenarios for the next ${days === 7 ? "7 days" : `${days} days`} (most likely first), with probabilities in whole percent that add up to 100, a 2-3 sentence description each, and 2-4 signposts each that would show it is unfolding.\n- watch: 4-6 indicators to watch.\n- callouts: for each numbered map event, "place" (at most 40 characters) and "text" (at most 150 characters, what happened, without date or toll).\n- caveats: 1-2 sentences on data limits.${deck ? deckInstructions(spec.audience ?? null, days) : ""}`,
        schema: deck ? { ...AI_SCHEMA, required: [...AI_SCHEMA.required, ...DECK_AI_REQUIRED], properties: { ...AI_SCHEMA.properties, ...DECK_AI_PROPS } } : AI_SCHEMA,
        toolName: deck ? "write_briefing" : "write_analysis",
        toolDescription: deck ? "Write the strategic briefing." : "Write the situation analysis.",
        maxTokens: deck ? 11000 : 7000,
      }).then((r) => r?.data ?? null).catch((err) => {
        console.error("[afrintel analysis] analyst model failed", err);
        return null;
      })
    : null;

  // ── Map ──
  const provs = PROVINCES.filter((p) => countries.includes(p.country));
  const extent: [number, number, number, number] = provs.length
    ? [Math.min(...provs.map((p) => p.bbox[0])), Math.min(...provs.map((p) => p.bbox[1])), Math.max(...provs.map((p) => p.bbox[2])), Math.max(...provs.map((p) => p.bbox[3]))]
    : (() => {
        const loc = cur.filter((e) => e.located);
        return loc.length ? [Math.min(...loc.map((e) => e.lon)) - 1, Math.min(...loc.map((e) => e.lat)) - 1, Math.max(...loc.map((e) => e.lon)) + 1, Math.max(...loc.map((e) => e.lat)) + 1] as [number, number, number, number] : [20, -5, 40, 15] as [number, number, number, number];
      })();
  const choropleth = new Map<string, number>();
  for (const e of cur) {
    if (!e.state) continue;
    const p = provs.find((q) => q.name.toLowerCase() === e.state!.toLowerCase()) ?? (e.located ? provinceAt(e.lat, e.lon) : null);
    if (p) choropleth.set(`${p.country}|${p.name}`, (choropleth.get(`${p.country}|${p.name}`) ?? 0) + 1);
  }
  const callouts: Callout[] = major.map((e, i) => {
    const a = ai?.callouts.find((c) => c.n === i + 1);
    return { n: i + 1, lat: e.lat, lon: e.lon, cls: e.cls, severity: e.severity, date: label(e.date) + " " + e.date.slice(0, 4), place: a?.place || e.place, text: a?.text || e.text.slice(0, 150), toll: e.deaths ? `${e.deaths} killed` : "" };
  });
  const MAPW = 1100, MAPH = 760;
  const mapSvg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MAPW} ${MAPH}" width="100%" font-family="Helvetica, Arial, sans-serif">`,
    ...renderMap({ route: null, bufferKm: 0, circle: null, extent, endpoints: [], towns: [], incidents: cur.filter((e) => e.located).map((e) => ({ lat: e.lat, lon: e.lon, severity: e.severity, source: e.source, cls: e.cls })), callouts, choropleth, focusCountries: countries }, { x: 1, y: 1, w: MAPW - 2, h: MAPH - 2 }),
    `</svg>`,
  ].join("");

  // ── Charts ──
  const kindItems = CLASS_ORDER.filter((c) => kindCur.get(c) || kindPrev.get(c)).map((c) => ({ label: CLASS_INFO[c].short, value: kindCur.get(c) ?? 0, previous: kindPrev.get(c) ?? 0, color: CLASS_INFO[c].color })).sort((a, b) => b.value - a.value);
  const stateItems = topStates.slice(0, 10).map(([s, n]) => ({ label: s, value: n, previous: statePrev.get(s) ?? 0, color: "#b5452a" }));
  const actorItems = [...actorCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([a, n]) => ({ label: a, value: n, color: "#14213d" }));
  const dayLabels = dayKeys.map(label);
  const charts = {
    daily: dailyBars({ title: "Events per day", labels: dayLabels, current: curDaily, previous: prevDaily, color: "#14213d", unit: "events (one per incident and day)" }),
    deaths: lineChart({ title: "Reported deaths per day", labels: dayLabels, series: [{ name: "Previous 7 days", color: "#b71c1c", values: prevDeathsDaily, dashed: true }, { name: "This week", color: "#b71c1c", values: curDeaths }], unit: "deaths as reported; figures are often disputed" }),
    kinds: rankedBars({ title: "Events by kind", items: kindItems, unit: "events" }),
    states: rankedBars({ title: "Hotspots by state", items: stateItems, unit: "events" }),
    actors: rankedBars({ title: "Actors most named", items: actorItems, unit: "events naming the actor" }),
  };

  // ── Result and page ──
  const level: RiskLevel = ai && RISK_LEVELS.includes(ai.risk_level) ? ai.risk_level : deathsCur >= 100 || cur.length >= 60 ? "Extreme" : deathsCur >= 20 || cur.length >= 20 ? "High" : cur.length >= 5 ? "Moderate" : "Low";
  const title = `${names}: ${spec.focus ? `${spec.focus} — ` : ""}${days === 7 ? "weekly" : `${days}-day`} situation analysis`;
  const subtitle = `${periodText} · ${cur.length} events · ${deathsCur} reported deaths`;
  const stats = [
    `${cur.length} events (${pct(cur.length, prev.length) >= 0 ? "+" : ""}${pct(cur.length, prev.length)}% on the previous ${days} days).`,
    `${deathsCur} reported deaths (previous ${deathsPrev}).`,
    `${stateCur.size} states affected${topStates[0] ? `; most active: ${topStates[0][0]} (${topStates[0][1]})` : ""}.`,
  ];
  const incidents: TaskIncident[] = cur.map((e) => ({
    n: null, source: e.source, id: e.id, date: e.date, lat: e.lat, lon: e.lon, distanceKm: 0, chainageKm: null, side: null, severity: e.severity, cls: e.cls,
    place: e.place, type: CLASS_INFO[e.cls].label, description: e.text.slice(0, 600), deaths: e.deaths, injured: 0, abducted: 0, url: e.url,
  }));
  const result: TaskResult = {
    kind: "analysis",
    title, subtitle, summary: ai?.bluf ?? "", stats, routeKm: null, durationH: null, provider: null,
    incidents,
    counts: { total: cur.length, database: cur.filter((e) => e.source === "database").length, lens: cur.filter((e) => e.source === "lens").length, bySeverity: { Critical: 0, High: 0, Medium: 0, Low: 0 }, byKind: Object.fromEntries(kindCur) },
    risk: { level, rationale: ai?.headline ?? "" },
  };
  for (const e of cur) result.counts.bySeverity[e.severity]++;

  const kpis = [
    { label: "Events", value: cur.length, delta: pct(cur.length, prev.length), unit: "%" },
    { label: "Reported deaths", value: deathsCur, delta: pct(deathsCur, deathsPrev), unit: "%" },
    { label: "Air / drone strikes, shelling", value: airCur, delta: airCur - airPrev, unit: "" },
    { label: "States affected", value: stateCur.size, delta: stateCur.size - new Set(prev.map((e) => e.state).filter(Boolean)).size, unit: "" },
  ];
  if (deck) {
    const data = buildDeck({
      ai, spec, request: task.request, now, countries, names, days, step, from, today, periodText, level, kpis, dayKeys, prevKeys,
      cur, prev, curDaily, prevDaily, curDeaths, prevDeathsDaily, kindItems, topStates, statePrev, newStates, actorItems, major, callouts, extent, provs,
    });
    return { result: { ...result, kind: "presentation", title: data.title, subtitle }, svg: JSON.stringify(data) };
  }
  const html = reportHtml({ title, subtitle, periodText, names, ai, level, kpis, mapSvg, charts, topStates, newStates, cur, prev, days, request: task.request, now, presentKinds: CLASS_ORDER.filter((c) => kindCur.get(c)), focusNote: focusRe && !cur.some((e) => focusRe.test(e.text)) ? spec.focus ?? null : null });
  return { result, svg: html };
}

function reportHtml(r: {
  title: string; subtitle: string; periodText: string; names: string; ai: AiAnalysis | null; level: RiskLevel;
  kpis: { label: string; value: number; delta: number; unit: string }[]; mapSvg: string; charts: Record<string, string>; topStates: [string, number][]; newStates: string[];
  cur: AnalysisEvent[]; prev: AnalysisEvent[]; days: number; request: string; now: Date; presentKinds: IncidentClass[]; focusNote: string | null;
}): string {
  const a = r.ai;
  const p = (t: string) => t.split(/\n{2,}/).map((x) => `<p>${esc(x.trim())}</p>`).join("");
  const trendArrow = a?.trend === "Escalating" ? "▲" : a?.trend === "De-escalating" ? "▼" : "▶";
  const kpi = r.kpis.map((k) => {
    const up = k.delta > 0, col = up ? "#b71c1c" : k.delta < 0 ? "#2e7d32" : "#6b7280";
    return `<div class="kpi"><div class="kv">${k.value.toLocaleString()}</div><div class="kl">${esc(k.label)}</div><div class="kd" style="color:${col}">${up ? "▲ +" : k.delta < 0 ? "▼ " : "= "}${k.delta}${k.unit} <span>vs previous ${r.days} days</span></div></div>`;
  }).join("");
  const legend = r.presentKinds.map((c) => `<span class="lg"><i style="background:${CLASS_INFO[c].color}"></i>${esc(CLASS_INFO[c].label)}</span>`).join("") +
    `<span class="lg"><i class="ch"></i>State shading: events this period</span><span class="lg">Size: ${(["Low", "Medium", "High", "Critical"] as Severity[]).map((s) => `<b class="sz" style="width:${SEVERITY_R[s] * 2}px;height:${SEVERITY_R[s] * 2}px"></b>`).join("")} severity</span><span class="lg"><i class="dm"></i>Diamond: Lens monitoring · circle: your database</span>`;
  const devs = (a?.key_developments ?? []).map((d) => `<li><div class="dd">${esc(/^\d{4}-\d{2}-\d{2}$/.test(d.date) ? label(d.date) : d.date)}</div><div><b>${esc(d.title)}</b> <span class="loc">${esc(d.location)}</span><p>${esc(d.detail)}</p></div></li>`).join("");
  const pats = (a?.patterns ?? []).map((x, i) => `<div class="pat"><div class="pn">${i + 1}</div><div><b>${esc(x.title)}</b><p>${esc(x.detail)}</p></div></div>`).join("");
  const sc = (a?.scenarios ?? []).map((s, i) => `<div class="sc${i === 0 ? " ml" : ""}"><div class="sh"><b>${esc(s.name)}</b><span>${s.probability}%</span></div><div class="pb"><i style="width:${Math.max(3, Math.min(100, s.probability))}%"></i></div>${i === 0 ? `<div class="tag">Most likely</div>` : ""}<p>${esc(s.description)}</p><div class="sg">Signposts</div><ul>${s.signposts.map((g) => `<li>${esc(g)}</li>`).join("")}</ul></div>`).join("");
  const watch = (a?.watch ?? []).map((w) => `<li>${esc(w)}</li>`).join("");
  const generated = r.now.toLocaleString("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " EAT";
  const noData = !r.cur.length;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(r.title)}</title>
<style>
:root{--ink:#1f2937;--navy:#14213d;--gold:#d4af37;--muted:#6b7280;--line:#e5e7eb}
*{box-sizing:border-box}body{margin:0;background:#eef0f3;color:var(--ink);font:15px/1.55 Helvetica,Arial,sans-serif}
.page{max-width:1160px;margin:0 auto;background:#fff;box-shadow:0 2px 18px rgba(0,0,0,.08)}
header{background:var(--navy);color:#fff;padding:26px 34px 22px;border-bottom:5px solid var(--gold);display:flex;gap:24px;align-items:flex-end}
header h1{margin:0;font-size:28px;line-height:1.2}header .sub{color:#cfd6e4;margin-top:6px;font-size:15px}
header .brand{margin-left:auto;text-align:right;white-space:nowrap}header .brand b{color:var(--gold);letter-spacing:.12em;font-size:14px}header .brand div{color:#cfd6e4;font-size:12px}
main{padding:26px 34px 30px}
.top{display:grid;grid-template-columns:1fr 250px;gap:22px;align-items:stretch}
.bluf{border-left:5px solid var(--gold);background:#fbf8ee;padding:16px 20px;border-radius:4px}
.bluf .h{font-size:19px;font-weight:700;color:var(--navy);margin-bottom:6px}.bluf p{margin:0}
.risk{border-radius:8px;color:#fff;padding:16px 18px;display:flex;flex-direction:column;justify-content:center}
.risk .l{font-size:11px;letter-spacing:.16em;opacity:.85;font-weight:700}.risk .v{font-size:30px;font-weight:800;letter-spacing:.04em}
.risk .t{margin-top:8px;font-size:14px;font-weight:700;background:rgba(255,255,255,.18);border-radius:4px;padding:4px 8px;align-self:flex-start}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:22px 0 6px}
.kpi{border:1px solid var(--line);border-radius:8px;padding:14px 16px}.kv{font-size:30px;font-weight:800;color:var(--navy);line-height:1.1}.kl{font-size:12.5px;color:var(--muted);margin-top:2px}
.kd{font-size:12.5px;font-weight:700;margin-top:6px}.kd span{font-weight:400;color:var(--muted)}
h2{font-size:15px;letter-spacing:.12em;text-transform:uppercase;color:var(--navy);border-bottom:2px solid var(--gold);padding-bottom:6px;margin:30px 0 14px}
.map{border:1px solid #c9ced6;border-radius:6px;overflow:hidden}.legend{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12.5px;color:#374151;margin-top:10px}
.lg{display:inline-flex;align-items:center;gap:6px}.lg i{width:12px;height:12px;border-radius:50%;display:inline-block}.lg i.ch{border-radius:2px;background:linear-gradient(90deg,#fde0c4,#b5362a)}
.lg i.dm{border-radius:1px;transform:rotate(45deg);background:#7a7a7a;width:9px;height:9px}.sz{display:inline-block;border-radius:50%;background:#7a7a7a;margin:0 2px;vertical-align:middle}
.dev{list-style:none;margin:0;padding:0}.dev li{display:grid;grid-template-columns:88px 1fr;gap:14px;padding:10px 0;border-bottom:1px solid var(--line)}
.dd{font-weight:800;color:var(--navy);font-size:14px}.loc{color:var(--muted);font-size:13px;margin-left:6px}.dev p{margin:3px 0 0}
.pats{display:grid;grid-template-columns:1fr 1fr;gap:14px}.pat{display:flex;gap:12px;border:1px solid var(--line);border-radius:8px;padding:14px}
.pn{flex:0 0 28px;height:28px;border-radius:50%;background:var(--navy);color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center}.pat p{margin:4px 0 0;font-size:14px}
.charts{display:grid;grid-template-columns:1fr 1fr;gap:22px 28px}.chart{border:1px solid var(--line);border-radius:8px;padding:14px 16px 8px}
.cols{display:grid;grid-template-columns:1fr 1fr 1fr;gap:22px}.cols h3{margin:0 0 6px;font-size:14px;color:var(--navy)}.cols p{margin:0 0 8px;font-size:14px}
.scs{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.sc{border:1px solid var(--line);border-radius:8px;padding:16px;position:relative}.sc.ml{border:2px solid var(--navy)}
.sh{display:flex;justify-content:space-between;gap:10px;align-items:baseline}.sh b{font-size:15.5px;color:var(--navy)}.sh span{font-size:24px;font-weight:800;color:var(--navy)}
.pb{height:8px;background:#eef0f3;border-radius:4px;margin:8px 0}.pb i{display:block;height:100%;background:var(--gold);border-radius:4px}
.tag{position:absolute;top:-11px;left:14px;background:var(--navy);color:#fff;font-size:11px;font-weight:700;letter-spacing:.08em;padding:2px 8px;border-radius:3px;text-transform:uppercase}
.sc p{font-size:14px;margin:8px 0}.sg{font-size:11.5px;font-weight:700;letter-spacing:.1em;color:var(--muted);text-transform:uppercase}.sc ul{margin:4px 0 0;padding-left:18px;font-size:13.5px}
.watch{columns:2;font-size:14px}.watch li{break-inside:avoid;margin-bottom:6px}
.note{background:#f8fafc;border:1px solid var(--line);border-radius:6px;padding:12px 16px;font-size:13px;color:#4b5563}
footer{background:#f3f1ec;padding:16px 34px;font-size:12px;color:#555}
@media (max-width:800px){.top,.kpis,.pats,.charts,.cols,.scs{grid-template-columns:1fr}.watch{columns:1}header{flex-direction:column;align-items:flex-start}header .brand{margin-left:0;text-align:left}}
@media print{body{background:#fff}.page{box-shadow:none;max-width:none}h2{break-after:avoid}.chart,.sc,.pat,.map,.dev li{break-inside:avoid}header,.risk,.pn,.tag,.pb i{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body><div class="page">
<header><div><h1>${esc(r.title)}</h1><div class="sub">${esc(r.subtitle)}</div></div><div class="brand"><b>THE LENS</b><div>Afrilens Consulting · AfrIntel</div></div></header>
<main>
${noData ? `<div class="note">The Lens holds no events for ${esc(r.names)} in this period. Check the country, widen the period, or look at the Coverage check: a communications blackout can leave an area unreported.</div>` : ""}
<div class="top"><div class="bluf"><div class="h">${esc(a?.headline ?? "Situation analysis")}</div>${a ? `<p>${esc(a.bluf)}</p>` : `<p>The analyst model could not write the assessment this time; the figures, map and charts below are complete.</p>`}</div>
<div class="risk" style="background:${RISK_COLOR[r.level]}"><div class="l">RISK OUTLOOK</div><div class="v">${esc(r.level.toUpperCase())}</div>${a ? `<div class="t">${trendArrow} ${esc(a.trend)}</div>` : ""}</div></div>
<div class="kpis">${kpi}</div>
${r.focusNote ? `<div class="note">Few events this period mention "${esc(r.focusNote)}" directly; the analysis covers the whole country with that focus in mind.</div>` : ""}
${devs ? `<h2>Key developments</h2><ul class="dev">${devs}</ul>` : ""}
<h2>Where it happened</h2><div class="map">${r.mapSvg}</div><div class="legend">${legend}</div>
${pats ? `<h2>Patterns that stand out</h2><div class="pats">${pats}</div>` : ""}
<h2>The week in numbers</h2><div class="charts"><div class="chart">${r.charts.daily}</div><div class="chart">${r.charts.deaths}</div><div class="chart">${r.charts.kinds}</div><div class="chart">${r.charts.states}</div>${r.charts.actors && r.cur.some((e) => e.actors.length) ? `<div class="chart">${r.charts.actors}</div>` : ""}<div class="chart" style="font-size:14px"><b style="font-size:13px">Geographic shift</b><p style="margin:8px 0">${r.topStates.length ? `Most active: ${r.topStates.slice(0, 4).map(([s, n]) => `${esc(s)} (${n})`).join(", ")}.` : "No state-level locations this period."}</p>${r.newStates.length ? `<p style="margin:8px 0"><b>New this period</b> (no events in the previous ${r.days} days): ${r.newStates.slice(0, 8).map(esc).join(", ")}.</p>` : ""}</div></div>
${a ? `<h2>Analysis</h2><div class="cols"><div><h3>Geography</h3>${p(a.geography)}</div><div><h3>Actors</h3>${p(a.actors)}</div><div><h3>Humanitarian implications</h3>${p(a.humanitarian)}</div></div>` : ""}
${sc ? `<h2>Scenarios: the next ${r.days === 7 ? "7 days" : `${r.days} days`}</h2><div class="scs">${sc}</div>` : ""}
${watch ? `<h2>Indicators to watch</h2><ul class="watch">${watch}</ul>` : ""}
<h2>Method and sources</h2><div class="note">${r.cur.length} events this period and ${r.prev.length} in the previous ${r.days} days: incidents the Lens coded from open-source reporting (one event per incident and day, however many reports carried it) and incidents in your own database, the same event counted once. Counts follow reporting, not only violence: areas under communications blackout or far from media are under-counted, and tolls are as reported, often disputed. ${a?.caveats ? esc(a.caveats) : ""}</div>
</main>
<footer>Produced by AfrIntel, The Lens (Afrilens Consulting), on ${esc(generated)} at the request: "${esc(r.request.slice(0, 200))}".</footer>
</div></body></html>`;
}
