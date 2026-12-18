import type { Env } from "../bindings";
import { newId } from "../ids";
import * as llm from "./llm";
import { callStructured } from "./llm";
import { longWriteTimeout } from "./aiTimeouts";
import { houseStyle } from "./houseStyle";
import { conflictRows, rowCategory, type Row } from "./conflictPicture";
import { AFRICA_GEO_COUNTRIES } from "./africaGeo";
import { PROVINCES, provinceAt } from "./conflictZones";
import { eatDay } from "./dailyDigest";

/**
 * Scenario analysis studio (14 Dec 2026): the Lens's method for building and keeping scenarios, after the seven-stage
 * framework of the Airmic / ORIC / Barnett Waddingham guide "Scenario Analysis – A Practical Guide" (2023):
 *
 *   1. Definition, approach and governance: the question, the scope, the horizon, the scenario type (event-based,
 *      operational impact, behavioural, stress test, back-casting) and viewpoint, who owns and reads it.
 *   2. Framework and planning: objectives, the evidence brought to it (the Lens's incidents, escalations, digests and
 *      assessments, the client's footprint) and who should take part in a workshop or exercise.
 *   3. Assessment and measurement: the drivers (PESTLE plus security) rated for impact and uncertainty; the
 *      storylines (several, genuinely different; plausible, not predictions); their assumptions; their impact on
 *      each part of an operation; the cascade of connected effects; the controls in place and the gaps.
 *   4. Validation and modelling: a red-team review for the biases the guide names (anchoring, confirmation,
 *      groupthink, availability, overconfidence); the Lens's own base rates set against the storylines'
 *      assumptions; a Monte Carlo simulation of each storyline's events, disruption and harm over the horizon.
 *   5. Reporting: one page, in the house style, for the leadership that decides.
 *   6. Decision-making and actions: options weighed, actions with owners, priorities and triggers.
 *   7. Process review: a review date and the triggers for an earlier one; the Lens checks every signpost against new
 *      incidents, so drift shows before the review is due.
 *
 * An exercise pack (a tabletop exercise built on the stress-test storyline: injects, roles, questions, debrief) is
 * written with it, for resilience testing. Scenarios are not forecasts: they are plausible futures built from
 * incomplete information to stretch thinking and test plans.
 */

export const SCENARIO_TYPES = ["event", "operational", "behavioural", "stress", "backcasting"] as const;
export type ScenarioType = (typeof SCENARIO_TYPES)[number];
export const TYPE_LABEL: Record<ScenarioType, string> = {
  event: "Event-based: what events do we see, and how will our context change?",
  operational: "Operational impact: what events do we see, and how might they affect our operations and finances?",
  behavioural: "Behavioural: how might events change people's perceptions and behaviour (communities, authorities, armed actors, staff)?",
  stress: "Stress test: severe but plausible events: are we resilient enough to survive and continue?",
  backcasting: "Back-casting: what future do we want, and what must happen to make it more likely?",
};
export const VIEWPOINTS = ["trajectory", "cyclic", "step-change", "shift"] as const;
export const VIEWPOINT_LABEL: Record<(typeof VIEWPOINTS)[number], string> = {
  trajectory: "The situation continues along its current trajectory",
  cyclic: "The situation is cyclic and we are at a stage of the cycle (seasons, elections, offensives)",
  "step-change": "A step change is coming and we must be ready for it",
  shift: "A fundamental shift in norms or power is under way",
};
export const IMPACT_AREAS = ["Staff safety", "Operations & access", "Assets & premises", "Finance", "Reputation", "Legal & compliance", "Programmes & beneficiaries"] as const;
export const BIASES = ["Anchoring", "Confirmation bias", "Groupthink", "Availability", "Overconfidence"] as const;

export interface StudySpec {
  country: string;
  question: string;
  scope?: string;
  horizonMonths: number;
  type: ScenarioType;
  viewpoint: (typeof VIEWPOINTS)[number];
  purposes: string[];
  audience?: string;
  /** The organisation the study is for: its footprint, staff, operations, plans in place. */
  organisation?: string;
  /** The analyst's (or workshop's) own input: expert judgement the model must weigh. */
  notes?: string;
}
type Tri = { min: number; likely: number; max: number };
export interface Storyline {
  id: string;
  name: string;
  kind: "baseline" | "alternative" | "stress" | "opportunity";
  plausibility: "High" | "Moderate" | "Low";
  /** Indicative only: scenarios are not forecasts. */
  likelihood: number;
  narrative: string;
  pathway: { when: string; event: string }[];
  assumptions: string[];
  impacts: { area: string; severity: 1 | 2 | 3 | 4 | 5; note: string }[];
  cascade: { from: string; to: string; label: string }[];
  signposts: { text: string; terms: string[]; direction: "toward" | "away" }[];
  model: { categories: string[]; regions: string[]; eventsPerMonth: Tri; disruptionDaysPerEvent: Tri; deathsPerEvent: Tri };
  /** Measured by the Lens (stage 4). */
  baseRate?: { perMonth: number; months: { month: string; n: number }[]; min: number; max: number; flag: string | null };
  sim?: { events: Pct; disruptionDays: Pct; deaths: Pct; histogram: { bin: string; n: number }[] };
  /** Process review: the signposts seen since the study was written. */
  tracking?: { seenToward: number; seenAway: number; hits: { index: number; seen: { day: string; text: string }[] }[] };
}
type Pct = { p10: number; p50: number; p90: number; mean: number };
export interface StudyContent {
  version: 1;
  spec: StudySpec;
  countryName: string;
  title: string;
  bottomLine: string;
  objectives: string[];
  evidence: { incidents: number; months: number; escalations: number; digests: number; assessment: string | null };
  participants: { role: string; why: string }[];
  method: string;
  drivers: { name: string; domain: string; impact: number; uncertainty: number; trend: "rising" | "steady" | "easing"; note: string }[];
  criticalUncertainties: string[];
  storylines: Storyline[];
  controls: { control: string; status: "In place" | "Partial" | "Gap"; note: string }[];
  validation: { bias: string; risk: "Low" | "Moderate" | "High"; finding: string; correction: string }[];
  challenge: string;
  plausibilityCheck: string;
  options: { option: string; pros: string; cons: string; fit: "Strong" | "Partial" | "Weak" }[];
  actions: { action: string; owner: string; priority: "Immediate" | "Short term" | "Medium term"; trigger: string }[];
  exercise: { title: string; objectives: string[]; roles: string[]; injects: { time: string; inject: string; questions: string[]; expected: string }[]; debrief: string[] };
  review: { next: string; triggers: string[]; additionalScenarios: string[] };
  writtenBy: "model" | "none";
  generatedAt: string;
  trackedAt?: string;
  edited?: { by: string; at: string } | null;
}

// ── Evidence ────────────────────────────────────────────────────────────

const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const clean = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
const clamp = (n: unknown, lo: number, hi: number, d: number) => (typeof n === "number" && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d);

function regionOf(r: Row, code: string): string | null {
  if (r.latitude != null && r.longitude != null) {
    const p = provinceAt(r.latitude, r.longitude);
    if (p?.country === code) return p.name;
  }
  return r.province ?? null;
}

/** What the Lens holds on the country: the last 12 months by month and category, by region, and the main incidents. */
async function evidence(env: Env, code: string) {
  const to = shift(eatDay(Date.now()), -1);
  const from = shift(to, -364);
  const { rows, escalations } = await conflictRows(env, code, from, to, shift(to, -89));
  const events = rows.map((r) => ({ r, day: r.d, month: r.d.slice(0, 7), cat: rowCategory(r) ?? "OTHER", region: regionOf(r, code), deaths: Number(r.deaths) || 0 }));
  const months = [...new Set(events.map((e) => e.month))].sort();
  const byMonthCat = new Map<string, number>();
  for (const e of events) byMonthCat.set(`${e.month}|${e.cat}`, (byMonthCat.get(`${e.month}|${e.cat}`) ?? 0) + 1);
  const cats = [...new Set(events.map((e) => e.cat))];
  const regions = [...events.reduce((m, e) => (e.region ? m.set(e.region, (m.get(e.region) ?? 0) + 1) : m), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const recent = events.filter((e) => e.day >= shift(to, -89)).sort((a, b) => b.deaths - a.deaths || b.day.localeCompare(a.day)).slice(0, 70);
  let digests: string[] = [];
  let digestCount = 0;
  try {
    const d = await env.DB.prepare("SELECT day, content FROM daily_digests WHERE country_code = ? AND day >= ? AND content IS NOT NULL ORDER BY day DESC LIMIT 30").bind(code, shift(to, -45)).all<{ day: string; content: string }>();
    digestCount = d.results?.length ?? 0;
    for (const row of d.results ?? [])
      try {
        for (const e of (JSON.parse(row.content) as { entries?: { section: string; title: string }[] }).entries ?? []) if (e.section !== "neighbours") digests.push(`${row.day} [${e.section}] ${e.title}`);
      } catch {
        /* unreadable */
      }
  } catch {
    /* no digests */
  }
  digests = digests.slice(0, 80);
  let assessment: string | null = null;
  try {
    const a = await env.DB.prepare("SELECT content FROM periodic_reports WHERE country_code = ? AND content IS NOT NULL ORDER BY period_to DESC LIMIT 1").bind(code).first<{ content: string }>();
    if (a) {
      const c = JSON.parse(a.content) as { title?: string; bluf?: string; keyJudgements?: { text: string }[]; outlook?: string };
      assessment = [c.title, c.bluf, ...(c.keyJudgements ?? []).map((k) => `- ${k.text}`), c.outlook].filter(Boolean).join("\n");
    }
  } catch {
    /* no assessments */
  }
  return { events, months, byMonthCat, cats, regions, recent, escalations, digests, digestCount, assessment, from, to };
}
type Evidence = Awaited<ReturnType<typeof evidence>>;

// ── Modelling ───────────────────────────────────────────────────────────

/** A seeded generator, so a study's numbers are the same each time it is drawn. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}
function triangular(r: () => number, t: Tri) {
  const { min, likely, max } = t;
  if (max <= min) return min;
  const u = r(), c = (likely - min) / (max - min);
  return u < c ? min + Math.sqrt(u * (max - min) * (likely - min)) : max - Math.sqrt((1 - u) * (max - min) * (max - likely));
}
function poisson(r: () => number, lambda: number) {
  if (lambda > 60) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r())));
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do {
    k++;
    p *= r();
  } while (p > L);
  return k - 1;
}
const pcts = (xs: number[]): Pct => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (q: number) => Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))] * 10) / 10;
  return { p10: at(0.1), p50: at(0.5), p90: at(0.9), mean: Math.round((s.reduce((a, b) => a + b, 0) / Math.max(1, s.length)) * 10) / 10 };
};

/**
 * Monte Carlo (stage 4): over the horizon, the storyline's monthly rate of events is drawn from its range, the
 * events from a Poisson process at that rate, and each event's disruption and deaths from their ranges; 5,000 runs.
 */
export function simulate(model: Storyline["model"], months: number, seed: number): NonNullable<Storyline["sim"]> {
  const r = rng(seed);
  const ev: number[] = [], dd: number[] = [], de: number[] = [];
  for (let i = 0; i < 5000; i++) {
    const rate = triangular(r, model.eventsPerMonth);
    const n = poisson(r, Math.max(0, rate) * months);
    let d = 0, k = 0;
    for (let j = 0; j < n; j++) {
      d += triangular(r, model.disruptionDaysPerEvent);
      k += triangular(r, model.deathsPerEvent);
    }
    ev.push(n);
    dd.push(d);
    de.push(k);
  }
  const max = Math.max(...ev);
  const bins = 12, w = Math.max(1, Math.ceil((max + 1) / bins));
  const histogram = Array.from({ length: Math.ceil((max + 1) / w) }, (_, b) => ({ bin: w === 1 ? String(b * w) : `${b * w}–${b * w + w - 1}`, n: ev.filter((x) => x >= b * w && x < b * w + w).length }));
  return { events: pcts(ev), disruptionDays: pcts(dd), deaths: pcts(de), histogram };
}

/** The Lens's own base rate for a storyline's kind of event: per month over the last 12, in its regions if named. */
export function baseRate(ev: Evidence, model: Storyline["model"]): NonNullable<Storyline["baseRate"]> {
  const cats = new Set(model.categories.map((c) => c.toUpperCase()));
  const regs = model.regions.map((x) => x.toLowerCase());
  const months = Array.from({ length: 12 }, (_, i) => shift(`${ev.to.slice(0, 7)}-15`, -30 * (11 - i)).slice(0, 7)).filter((m, i, a) => a.indexOf(m) === i);
  const per = months.map((m) => ({
    month: m,
    n: ev.events.filter((e) => e.month === m && (!cats.size || cats.has(e.cat)) && (!regs.length || (e.region && regs.some((g) => e.region!.toLowerCase().includes(g) || g.includes(e.region!.toLowerCase()))))).length,
  }));
  const counts = per.map((p) => p.n);
  const perMonth = Math.round((counts.reduce((a, b) => a + b, 0) / Math.max(1, counts.length)) * 10) / 10;
  const likely = model.eventsPerMonth.likely;
  const flag =
    perMonth >= 1 && likely > perMonth * 2.5
      ? `The storyline assumes ${likely} events a month, ${Math.round(likely / perMonth)}× the Lens's base rate (${perMonth}): plausible only if its pathway breaks the pattern; check for availability bias.`
      : perMonth >= 2 && likely < perMonth * 0.4
        ? `The storyline assumes ${likely} events a month, well under the base rate (${perMonth}): check for optimism or anchoring on a quiet spell.`
        : null;
  return { perMonth, months: per, min: Math.min(...counts), max: Math.max(...counts), flag };
}

// ── Writing ─────────────────────────────────────────────────────────────

const str = { type: "string" } as const;
const tri = { type: "object", properties: { min: { type: "number" }, likely: { type: "number" }, max: { type: "number" } }, required: ["min", "likely", "max"] } as const;
const SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "the study's title, at most 12 words" },
    bottom_line: { type: "string", description: "3 or 4 sentences for the decision-maker: the range of futures, the one to plan against, what to do now" },
    objectives: { type: "array", items: str, description: "3 to 5 objectives of the study, tied to the question and purposes" },
    participants: { type: "array", description: "who should take part in the workshop or exercise", items: { type: "object", properties: { role: str, why: str }, required: ["role", "why"] } },
    method: { type: "string", description: "how to run it: workshop, war game or desktop exercise, and why, 2 sentences" },
    drivers: {
      type: "array",
      description: "6 to 10 drivers across Political, Economic, Social, Technological, Legal, Environmental and Security, each rated 1-5 for impact on the question and 1-5 for uncertainty",
      items: { type: "object", properties: { name: str, domain: { type: "string", enum: ["Political", "Economic", "Social", "Technological", "Legal", "Environmental", "Security"] }, impact: { type: "integer" }, uncertainty: { type: "integer" }, trend: { type: "string", enum: ["rising", "steady", "easing"] }, note: str }, required: ["name", "domain", "impact", "uncertainty", "trend", "note"] },
    },
    critical_uncertainties: { type: "array", items: str, description: "the 2 drivers with the highest impact and uncertainty, around which the storylines differ" },
    storylines: {
      type: "array",
      description: "3 or 4 storylines: a baseline (the current trajectory), one or two genuine alternatives, and a severe-but-plausible stress case; for back-casting, an opportunity storyline. Genuinely different, internally consistent, each plausible. NOT forecasts",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "evocative, 2 to 5 words" },
          kind: { type: "string", enum: ["baseline", "alternative", "stress", "opportunity"] },
          plausibility: { type: "string", enum: ["High", "Moderate", "Low"] },
          likelihood: { type: "integer", description: "indicative percent over the horizon; the storylines add up to 100" },
          narrative: { type: "string", description: "the future at the horizon, 120 to 180 words, concrete: places, actors, acts" },
          pathway: { type: "array", description: "4 to 6 dated steps from today to that future", items: { type: "object", properties: { when: { type: "string", description: "e.g. 'Weeks 1-2', 'Month 2', 'By March'" }, event: str }, required: ["when", "event"] } },
          assumptions: { type: "array", items: str, description: "2 to 4 assumptions it rests on" },
          impacts: { type: "array", description: `one per area: ${IMPACT_AREAS.join(", ")}; severity 1 (negligible) to 5 (severe) for the organisation described`, items: { type: "object", properties: { area: { type: "string", enum: [...IMPACT_AREAS] }, severity: { type: "integer" }, note: str }, required: ["area", "severity", "note"] } },
          cascade: { type: "array", description: "4 to 8 links of connected effects (driver → event → impact), short node names reused across links", items: { type: "object", properties: { from: str, to: str, label: str }, required: ["from", "to", "label"] } },
          signposts: {
            type: "array",
            description: "3 to 5 observable signposts showing it emerging (toward) or receding (away)",
            items: { type: "object", properties: { text: str, terms: { type: "array", items: str, description: "1 to 3 lower-case words that would all appear in an incident report of it (place, actor, act)" }, direction: { type: "string", enum: ["toward", "away"] } }, required: ["text", "terms", "direction"] },
          },
          model: {
            type: "object",
            description: "the storyline's quantitative assumptions, for simulation: the kind of security event that drives it, by master category codes (NSAG, STF, CRM, ICV, POL, PRO) and regions; how many such events a month, how many days each disrupts operations, how many people each kills (min, most likely, max)",
            properties: { categories: { type: "array", items: str }, regions: { type: "array", items: str }, events_per_month: tri, disruption_days_per_event: tri, deaths_per_event: tri },
            required: ["categories", "regions", "events_per_month", "disruption_days_per_event", "deaths_per_event"],
          },
        },
        required: ["name", "kind", "plausibility", "likelihood", "narrative", "pathway", "assumptions", "impacts", "cascade", "signposts", "model"],
      },
    },
    controls: { type: "array", description: "4 to 8 controls or mitigations relevant to the storylines, whether in place for the organisation described, partial, or a gap", items: { type: "object", properties: { control: str, status: { type: "string", enum: ["In place", "Partial", "Gap"] }, note: str }, required: ["control", "status", "note"] } },
    options: { type: "array", description: "2 to 4 strategic options weighed across the storylines", items: { type: "object", properties: { option: str, pros: str, cons: str, fit: { type: "string", enum: ["Strong", "Partial", "Weak"], description: "how robust it is across all storylines" } }, required: ["option", "pros", "cons", "fit"] } },
    actions: { type: "array", description: "5 to 8 actions", items: { type: "object", properties: { action: str, owner: { type: "string", description: "a role, not a name" }, priority: { type: "string", enum: ["Immediate", "Short term", "Medium term"] }, trigger: { type: "string", description: "'now' or the signpost or event that should trigger it" } }, required: ["action", "owner", "priority", "trigger"] } },
    exercise: {
      type: "object",
      description: "a tabletop exercise built on the stress storyline to test the organisation's crisis and continuity plans",
      properties: {
        title: str,
        objectives: { type: "array", items: str },
        roles: { type: "array", items: str, description: "response-team roles and role-players (media, authorities, families, donors)" },
        injects: { type: "array", description: "6 to 10 injects in time order", items: { type: "object", properties: { time: { type: "string", description: "e.g. 'T+0', 'T+45 min', 'Day 2'" }, inject: str, questions: { type: "array", items: str }, expected: { type: "string", description: "the decisions and actions a good response would take" } }, required: ["time", "inject", "questions", "expected"] } },
        debrief: { type: "array", items: str, description: "4 to 6 debrief questions" },
      },
      required: ["title", "objectives", "roles", "injects", "debrief"],
    },
    review: {
      type: "object",
      properties: { next: { type: "string", description: "when to review, e.g. 'in 4 weeks' or a date" }, triggers: { type: "array", items: str, description: "events that should trigger an earlier review" }, additional_scenarios: { type: "array", items: str, description: "scenarios this study shows should be built next" } },
      required: ["next", "triggers", "additional_scenarios"],
    },
  },
  required: ["title", "bottom_line", "objectives", "participants", "method", "drivers", "critical_uncertainties", "storylines", "controls", "options", "actions", "exercise", "review"],
};
type Written = {
  title: string;
  bottom_line: string;
  objectives: string[];
  participants: { role: string; why: string }[];
  method: string;
  drivers: StudyContent["drivers"];
  critical_uncertainties: string[];
  storylines: (Omit<Storyline, "id" | "model" | "baseRate" | "sim" | "tracking"> & { model: { categories: string[]; regions: string[]; events_per_month: Tri; disruption_days_per_event: Tri; deaths_per_event: Tri } })[];
  controls: StudyContent["controls"];
  options: StudyContent["options"];
  actions: StudyContent["actions"];
  exercise: StudyContent["exercise"];
  review: { next: string; triggers: string[]; additional_scenarios: string[] };
};
const VALIDATE_SCHEMA = {
  type: "object",
  properties: {
    biases: { type: "array", description: `one per bias: ${BIASES.join(", ")}`, items: { type: "object", properties: { bias: { type: "string", enum: [...BIASES] }, risk: { type: "string", enum: ["Low", "Moderate", "High"] }, finding: str, correction: str }, required: ["bias", "risk", "finding", "correction"] } },
    challenge: { type: "string", description: "the red team's strongest challenge to the scenario set: what it misses or gets wrong, the future no storyline covers, 4 to 6 sentences" },
    plausibility: { type: "string", description: "a check of each storyline's plausibility against the evidence and base rates, 3 to 5 sentences" },
  },
  required: ["biases", "challenge", "plausibility"],
};

const SYSTEM =
  `You are Afrilens Consulting's head of scenario analysis: a senior intelligence analyst and risk professional who runs scenario studies for security managers, humanitarian leaders, diplomats and investors in Africa, the Middle East and the rest of the world. ` +
  `You follow the discipline of good scenario practice: scenarios are plausible alternative futures built from incomplete information, not predictions; several genuinely different storylines, never one favoured story; every assumption explicit; impacts traced through connected, cascading effects; controls and gaps named; the stress case severe but plausible; actions robust across the futures and tied to triggers. ` +
  `Bring deep local nuance (actors, their alliances and rivalries, clan and communal dynamics, seasons, politics, security-force posture, cross-border dynamics) and global exposure. ` +
  `Ground the storylines in the evidence given: the Lens's 12 months of incidents, the recent major incidents, escalations, digests and assessments; never invent an incident or a figure as fact. Quantitative assumptions must be calibrated to the base rates given unless the pathway explains why they break. Sharp, precise British English.`;

function evidenceText(ev: Evidence, spec: StudySpec, name: string) {
  const monthLine = ev.months.map((m) => `${m}: ${ev.cats.map((c) => `${c} ${ev.byMonthCat.get(`${m}|${c}`) ?? 0}`).join(", ")}`).join("\n");
  return [
    `COUNTRY: ${name} (${spec.country})`,
    `QUESTION: ${spec.question}`,
    spec.scope ? `SCOPE: ${spec.scope}` : "",
    `HORIZON: ${spec.horizonMonths} months`,
    `TYPE: ${TYPE_LABEL[spec.type]}`,
    `VIEWPOINT: ${VIEWPOINT_LABEL[spec.viewpoint]}`,
    `PURPOSES: ${spec.purposes.join(", ") || "strategic planning"}`,
    spec.audience ? `AUDIENCE: ${spec.audience}` : "",
    spec.organisation ? `THE ORGANISATION: ${spec.organisation}` : "THE ORGANISATION: a typical international organisation operating in the country (staff, offices, field travel).",
    spec.notes ? `ANALYST AND WORKSHOP INPUT (expert judgement: weigh it, challenge it if the evidence disagrees):\n${spec.notes}` : "",
    `\nTHE LENS: SECURITY INCIDENTS BY MONTH AND CATEGORY, LAST 12 MONTHS\n${monthLine || "(none recorded)"}`,
    `\nBY REGION, LAST 12 MONTHS: ${ev.regions.slice(0, 20).map(([r, n]) => `${r} ${n}`).join("; ") || "(none)"}`,
    `\nMAJOR INCIDENTS, LAST 90 DAYS\n${ev.recent.map((e) => `${e.day} | ${e.cat} | ${e.region ?? ""} ${e.r.precise_location ?? ""}${e.deaths ? ` | ${e.deaths} killed` : ""} | ${clean(e.r.details).slice(0, 260)}`).join("\n") || "(none)"}`,
    `\nESCALATIONS FLAGGED, LAST 90 DAYS\n${ev.escalations.slice(0, 20).map((e) => `${e.level.toUpperCase()} | ${e.headline} (${e.place})`).join("\n") || "(none)"}`,
    `\nRECENT DAILY DIGEST HEADLINES\n${ev.digests.join("\n") || "(none)"}`,
    ev.assessment ? `\nLATEST WEEKLY/MONTHLY ASSESSMENT\n${ev.assessment}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function tidyTri(t: Partial<Tri> | undefined, d: Tri, hi: number): Tri {
  const a = clamp(t?.min, 0, hi, d.min), c = clamp(t?.max, 0, hi, d.max);
  const [min, max] = a <= c ? [a, c] : [c, a];
  return { min, likely: clamp(t?.likely, min, max, (min + max) / 2), max };
}

export async function composeStudy(env: Env, spec: StudySpec): Promise<StudyContent> {
  const countryName = AFRICA_GEO_COUNTRIES[spec.country]?.name ?? spec.country;
  const ev = await evidence(env, spec.country);
  const user = evidenceText(ev, spec, countryName);
  const written = await callStructured<Written>(env, { role: "analyst", feature: "scenarios", toolName: "write_scenario_study", toolDescription: "Write the scenario study", maxTokens: 16000, timeoutMs: longWriteTimeout(16000), schema: SCHEMA, system: SYSTEM + (await houseStyle(env, "scenario")), user }).catch(() => null);
  const w = written?.data;
  const seed = [...`${spec.country}${spec.question}`].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const storylines: Storyline[] = (w?.storylines ?? []).slice(0, 4).map((s, i) => {
    const model = {
      categories: (s.model?.categories ?? []).map((c) => clean(c).toUpperCase()).filter(Boolean).slice(0, 6),
      regions: (s.model?.regions ?? []).map(clean).filter(Boolean).slice(0, 8),
      eventsPerMonth: tidyTri(s.model?.events_per_month, { min: 1, likely: 3, max: 8 }, 500),
      disruptionDaysPerEvent: tidyTri(s.model?.disruption_days_per_event, { min: 0, likely: 1, max: 5 }, 120),
      deathsPerEvent: tidyTri(s.model?.deaths_per_event, { min: 0, likely: 1, max: 5 }, 500),
    };
    const st: Storyline = {
      id: `s${i + 1}`,
      name: clean(s.name) || `Storyline ${i + 1}`,
      kind: (["baseline", "alternative", "stress", "opportunity"].includes(s.kind) ? s.kind : "alternative") as Storyline["kind"],
      plausibility: (["High", "Moderate", "Low"].includes(s.plausibility) ? s.plausibility : "Moderate") as Storyline["plausibility"],
      likelihood: clamp(s.likelihood, 0, 100, 25),
      narrative: clean(s.narrative),
      pathway: (s.pathway ?? []).map((p) => ({ when: clean(p.when), event: clean(p.event) })).filter((p) => p.event).slice(0, 8),
      assumptions: (s.assumptions ?? []).map(clean).filter(Boolean).slice(0, 5),
      impacts: IMPACT_AREAS.map((area) => {
        const x = (s.impacts ?? []).find((y) => y.area === area);
        return { area, severity: clamp(x?.severity, 1, 5, 1) as 1 | 2 | 3 | 4 | 5, note: clean(x?.note) };
      }),
      cascade: (s.cascade ?? []).map((c) => ({ from: clean(c.from).slice(0, 48), to: clean(c.to).slice(0, 48), label: clean(c.label).slice(0, 60) })).filter((c) => c.from && c.to).slice(0, 10),
      signposts: (s.signposts ?? []).map((g) => ({ text: clean(g.text), terms: (g.terms ?? []).map((t) => clean(t).toLowerCase()).filter((t) => t.length >= 3).slice(0, 3), direction: g.direction === "away" ? ("away" as const) : ("toward" as const) })).filter((g) => g.text).slice(0, 6),
      model,
    };
    st.baseRate = baseRate(ev, model);
    st.sim = simulate(model, spec.horizonMonths, seed + i * 101);
    return st;
  });
  // Indicative likelihoods add up to 100.
  const total = storylines.reduce((a, s) => a + s.likelihood, 0);
  if (total > 0) {
    storylines.forEach((s) => (s.likelihood = Math.round((s.likelihood / total) * 100)));
    const drift = 100 - storylines.reduce((a, s) => a + s.likelihood, 0);
    if (storylines[0]) storylines[0].likelihood += drift;
  }

  // Stage 4: the red team.
  let validation: StudyContent["validation"] = [], challenge = "", plausibilityCheck = "";
  if (storylines.length) {
    const summary = storylines
      .map((s) => `${s.name} (${s.kind}, plausibility ${s.plausibility}, indicative ${s.likelihood}%): ${s.narrative}\nAssumptions: ${s.assumptions.join("; ")}\nModel: ${s.model.eventsPerMonth.likely} events/month (${s.model.eventsPerMonth.min}-${s.model.eventsPerMonth.max}) of ${s.model.categories.join("/") || "any"} in ${s.model.regions.join(", ") || "the country"}; Lens base rate ${s.baseRate?.perMonth}/month (range ${s.baseRate?.min}-${s.baseRate?.max})${s.baseRate?.flag ? `; FLAG: ${s.baseRate.flag}` : ""}`)
      .join("\n\n");
    const v = await callStructured<{ biases: StudyContent["validation"]; challenge: string; plausibility: string }>(env, {
      role: "analyst",
      feature: "scenarios",
      toolName: "red_team_scenarios",
      toolDescription: "Red-team the scenario set",
      maxTokens: 4000,
      timeoutMs: longWriteTimeout(4000),
      schema: VALIDATE_SCHEMA,
      system: `You are the red team for Afrilens Consulting's scenario studies: independent of the team that wrote them, sceptical, precise. Test the scenario set for the biases scenario practice warns of (anchoring on the first information, confirmation bias, groupthink, availability of recent events, overconfidence), check each storyline's plausibility against the evidence and base rates, and name the future the set misses. British English.`,
      user: `${user}\n\nTHE SCENARIO SET\n${summary}`,
    }).catch(() => null);
    validation = BIASES.map((b) => {
      const x = v?.data.biases?.find((y) => y.bias === b);
      return { bias: b, risk: (["Low", "Moderate", "High"].includes(x?.risk ?? "") ? x!.risk : "Moderate") as "Low" | "Moderate" | "High", finding: clean(x?.finding), correction: clean(x?.correction) };
    });
    challenge = clean(v?.data.challenge);
    plausibilityCheck = clean(v?.data.plausibility);
  }

  return {
    version: 1,
    spec,
    countryName,
    title: clean(w?.title) || `${countryName}: ${spec.question}`,
    bottomLine: clean(w?.bottom_line),
    objectives: (w?.objectives ?? []).map(clean).filter(Boolean),
    evidence: { incidents: ev.events.length, months: ev.months.length, escalations: ev.escalations.length, digests: ev.digestCount, assessment: ev.assessment ? ev.assessment.split("\n")[0] : null },
    participants: (w?.participants ?? []).map((p) => ({ role: clean(p.role), why: clean(p.why) })).filter((p) => p.role),
    method: clean(w?.method),
    drivers: (w?.drivers ?? []).map((d) => ({ name: clean(d.name), domain: clean(d.domain) || "Security", impact: clamp(d.impact, 1, 5, 3), uncertainty: clamp(d.uncertainty, 1, 5, 3), trend: (["rising", "steady", "easing"].includes(d.trend) ? d.trend : "steady") as "rising" | "steady" | "easing", note: clean(d.note) })).filter((d) => d.name).slice(0, 12),
    criticalUncertainties: (w?.critical_uncertainties ?? []).map(clean).filter(Boolean).slice(0, 3),
    storylines,
    controls: (w?.controls ?? []).map((c) => ({ control: clean(c.control), status: (["In place", "Partial", "Gap"].includes(c.status) ? c.status : "Partial") as "In place" | "Partial" | "Gap", note: clean(c.note) })).filter((c) => c.control),
    validation,
    challenge,
    plausibilityCheck,
    options: (w?.options ?? []).map((o) => ({ option: clean(o.option), pros: clean(o.pros), cons: clean(o.cons), fit: (["Strong", "Partial", "Weak"].includes(o.fit) ? o.fit : "Partial") as "Strong" | "Partial" | "Weak" })).filter((o) => o.option),
    actions: (w?.actions ?? []).map((a) => ({ action: clean(a.action), owner: clean(a.owner), priority: (["Immediate", "Short term", "Medium term"].includes(a.priority) ? a.priority : "Short term") as "Immediate" | "Short term" | "Medium term", trigger: clean(a.trigger) })).filter((a) => a.action),
    exercise: {
      title: clean(w?.exercise?.title),
      objectives: (w?.exercise?.objectives ?? []).map(clean).filter(Boolean),
      roles: (w?.exercise?.roles ?? []).map(clean).filter(Boolean),
      injects: (w?.exercise?.injects ?? []).map((x) => ({ time: clean(x.time), inject: clean(x.inject), questions: (x.questions ?? []).map(clean).filter(Boolean), expected: clean(x.expected) })).filter((x) => x.inject).slice(0, 12),
      debrief: (w?.exercise?.debrief ?? []).map(clean).filter(Boolean),
    },
    review: { next: clean(w?.review?.next) || `in ${Math.max(2, Math.round(spec.horizonMonths * 4 / 3))} weeks`, triggers: (w?.review?.triggers ?? []).map(clean).filter(Boolean), additionalScenarios: (w?.review?.additional_scenarios ?? []).map(clean).filter(Boolean) },
    writtenBy: w ? "model" : "none",
    generatedAt: new Date().toISOString(),
    edited: null,
  };
}

// ── Process review: signposts ───────────────────────────────────────────

const matches = (text: string, terms: string[]) => terms.length > 0 && terms.every((t) => new RegExp(`(^|[^\\p{L}])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu").test(text));

/** Which signposts the Lens's incidents in the country have shown since the study was written. */
export async function trackStudy(env: Env, c: StudyContent): Promise<StudyContent> {
  const since = c.generatedAt.slice(0, 10);
  const today = eatDay(Date.now());
  if (since > today) return c;
  const { rows, escalations } = await conflictRows(env, c.spec.country, since, today, since).catch(() => ({ rows: [] as Row[], escalations: [] as { headline: string; summary: string; place: string; lat: number; lon: number; level: string; id: string; country: string }[] }));
  const texts = [
    ...rows.map((r) => ({ day: r.d, text: `${r.tactic ?? ""}. ${r.precise_location ?? ""} ${r.province ?? ""}. ${r.details ?? ""}` })),
    ...escalations.map((e) => ({ day: since, text: `${e.headline}. ${e.place}. ${e.summary}` })),
  ];
  const storylines = c.storylines.map((s) => {
    const hits = s.signposts
      .map((g, index) => ({ index, seen: texts.filter((t) => matches(t.text, g.terms)).slice(0, 4).map((t) => ({ day: t.day, text: t.text.slice(0, 200) })) }))
      .filter((h) => h.seen.length);
    return {
      ...s,
      tracking: {
        seenToward: hits.filter((h) => s.signposts[h.index].direction === "toward").length,
        seenAway: hits.filter((h) => s.signposts[h.index].direction === "away").length,
        hits,
      },
    };
  });
  return { ...c, storylines, trackedAt: new Date().toISOString() };
}

// ── Storage ─────────────────────────────────────────────────────────────

let ready = new WeakSet<object>();
export function resetStudyTables() {
  ready = new WeakSet();
}
export async function ensureStudyTables(env: Env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS scenario_studies (id TEXT PRIMARY KEY, country_code TEXT NOT NULL, title TEXT, status TEXT NOT NULL, spec TEXT NOT NULL, content TEXT, error TEXT, created_by TEXT, created_at TEXT NOT NULL, written_at TEXT, edited_at TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS scenario_study_shares (token TEXT PRIMARY KEY, study_id TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL, revoked_at TEXT)`),
  ]);
  ready.add(env.DB);
}
export interface StudyRow {
  id: string;
  country_code: string;
  title: string | null;
  status: string;
  spec: string;
  content: string | null;
  error: string | null;
  created_by: string | null;
  created_at: string;
  written_at: string | null;
  edited_at: string | null;
}
export async function listStudies(env: Env) {
  await ensureStudyTables(env);
  return (await env.DB.prepare("SELECT id, country_code, title, status, error, created_at, written_at, edited_at FROM scenario_studies ORDER BY created_at DESC LIMIT 100").all()).results ?? [];
}
export async function getStudy(env: Env, id: string): Promise<StudyRow | null> {
  await ensureStudyTables(env);
  return (await env.DB.prepare("SELECT * FROM scenario_studies WHERE id = ?").bind(id).first<StudyRow>()) ?? null;
}
/** Writes a study (or rewrites one, with new analyst input). */
export async function writeStudy(env: Env, spec: StudySpec, by: string | null, id?: string): Promise<StudyRow> {
  await ensureStudyTables(env);
  const sid = id ?? newId();
  const now = new Date().toISOString();
  if (!id) await env.DB.prepare("INSERT INTO scenario_studies (id, country_code, title, status, spec, created_by, created_at) VALUES (?,?,?,'pending',?,?,?)").bind(sid, spec.country, spec.question.slice(0, 200), JSON.stringify(spec), by, now).run();
  else await env.DB.prepare("UPDATE scenario_studies SET spec = ?, status = CASE WHEN content IS NULL THEN 'pending' ELSE status END WHERE id = ?").bind(JSON.stringify(spec), sid).run();
  try {
    const content = await composeStudy(env, spec);
    if (content.writtenBy === "none") {
      const why = "getLastModelError" in llm ? llm.getLastModelError() : null;
      throw new Error(`the analyst model did not answer${why ? ` (${why.provider}: ${why.message})` : ""}; try again in a few minutes`);
    }
    await env.DB.prepare("UPDATE scenario_studies SET status = 'ready', title = ?, content = ?, error = NULL, written_at = ?, edited_at = NULL WHERE id = ?").bind(content.title, JSON.stringify(content), new Date().toISOString(), sid).run();
  } catch (err) {
    console.error("[scenarios] study failed", err);
    await env.DB.prepare("UPDATE scenario_studies SET status = CASE WHEN content IS NULL THEN 'failed' ELSE status END, error = ? WHERE id = ?").bind(err instanceof Error ? err.message : String(err), sid).run();
  }
  return (await getStudy(env, sid))!;
}

/** The analyst's edits: the written parts; the measured base rates and the simulation follow the edited model. */
export interface StudyEdits {
  title?: string;
  bottomLine?: string;
  storylines?: { id: string; name: string; narrative: string; plausibility: Storyline["plausibility"]; likelihood: number; assumptions: string[]; model?: { eventsPerMonth: Tri; disruptionDaysPerEvent: Tri; deathsPerEvent: Tri } }[];
  actions?: StudyContent["actions"];
  review?: StudyContent["review"];
}
export function applyStudyEdits(c: StudyContent, e: StudyEdits, by: string): StudyContent {
  const t = (s: unknown, n = 6000) => (typeof s === "string" ? s.trim().slice(0, n) : "");
  const out: StudyContent = { ...c };
  if (e.title !== undefined) out.title = t(e.title, 200) || c.title;
  if (e.bottomLine !== undefined) out.bottomLine = t(e.bottomLine);
  if (e.storylines)
    out.storylines = c.storylines.map((s, i) => {
      const x = e.storylines!.find((y) => y.id === s.id);
      if (!x) return s;
      const model = x.model
        ? { ...s.model, eventsPerMonth: tidyTri(x.model.eventsPerMonth, s.model.eventsPerMonth, 500), disruptionDaysPerEvent: tidyTri(x.model.disruptionDaysPerEvent, s.model.disruptionDaysPerEvent, 120), deathsPerEvent: tidyTri(x.model.deathsPerEvent, s.model.deathsPerEvent, 500) }
        : s.model;
      const sim = x.model ? simulate(model, c.spec.horizonMonths, 977 + i * 101) : s.sim;
      const br = s.baseRate && x.model ? { ...s.baseRate, flag: s.baseRate.perMonth >= 1 && model.eventsPerMonth.likely > s.baseRate.perMonth * 2.5 ? `The storyline assumes ${model.eventsPerMonth.likely} events a month, ${Math.round(model.eventsPerMonth.likely / s.baseRate.perMonth)}× the Lens's base rate (${s.baseRate.perMonth}).` : null } : s.baseRate;
      return { ...s, name: t(x.name, 80) || s.name, narrative: t(x.narrative), plausibility: (["High", "Moderate", "Low"].includes(x.plausibility) ? x.plausibility : s.plausibility), likelihood: clamp(x.likelihood, 0, 100, s.likelihood), assumptions: (x.assumptions ?? []).map((a) => t(a, 600)).filter(Boolean), model, sim, baseRate: br };
    });
  if (e.actions) out.actions = e.actions.map((a) => ({ action: t(a.action, 600), owner: t(a.owner, 120), priority: (["Immediate", "Short term", "Medium term"].includes(a.priority) ? a.priority : "Short term") as "Immediate" | "Short term" | "Medium term", trigger: t(a.trigger, 300) })).filter((a) => a.action);
  if (e.review) out.review = { next: t(e.review.next, 120), triggers: e.review.triggers.map((x) => t(x, 300)).filter(Boolean), additionalScenarios: e.review.additionalScenarios.map((x) => t(x, 300)).filter(Boolean) };
  out.edited = { by, at: new Date().toISOString() };
  return out;
}

export const studyRegions = (code: string) => PROVINCES.filter((p) => p.country === code).map((p) => p.name);

/** The study's written parts, by where they sit: what the house style learns from when the analyst rewrites them. */
export function studyTexts(c: StudyContent): Record<string, string> {
  const out: Record<string, string> = { "study title": c.title, "bottom line": c.bottomLine };
  c.storylines.forEach((s) => {
    out[`storyline ${s.id} name`] = s.name;
    out[`storyline ${s.id} narrative`] = s.narrative;
  });
  c.actions.forEach((a, i) => (out[`action ${i + 1}`] = a.action));
  return out;
}
