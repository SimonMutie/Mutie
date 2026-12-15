import type { Env } from "../bindings";
import { callStructured } from "./llm";
import type { ElEvent, ElCategory } from "./electionReport";

/**
 * The Electoral Risk Observatory: the period's incidents, statements and developments placed on a strategic risk
 * quadrant, read month on month, with a register of eight risks, the convergence pathways and the strategic take.
 *
 * Two axes: political and institutional destabilisation (x, 0 to 10) and security escalation (y, 0 to 10). Their
 * halves make four risk environments. The quadrants describe environments, not predictions or phases: where the
 * month's points concentrate, and which way their centre moves from month to month, shows where the risk is going.
 *
 * Borrowed from the scenario studio: driving forces, signposts that a pathway is activating (seen or not, with the
 * evidence), and triggers that would move the picture abruptly. Allegations are never confirmed incidents: each point
 * carries its confidence and whether it is independently verified.
 */

export const RISKS = [
  { id: "iebc", n: 1, label: "IEBC credibility and technology", short: "IEBC and technology", color: "#2563eb", monitor: "Procurement litigation, tender documents, consultations, voter registration, technology testing, auditability.", why: "A technical procurement dispute can grow into a dispute over the legitimacy of the whole process." },
  { id: "opposition", n: 2, label: "Opposition cohesion and candidate selection", short: "Opposition cohesion", color: "#7c3aed", monitor: "Coalition talks, competing presidential ambitions, defections, joint mobilisation, nomination rules.", why: "Fragmentation would change the character and geography of political mobilisation." },
  { id: "ruling", n: 3, label: "Ruling coalition cohesion and succession tensions", short: "Ruling coalition cohesion", color: "#0891b2", monitor: "UDA factional competition, nomination disputes, regional bargaining, defections, access to state resources.", why: "Internal competition can destabilise the governing camp as local and national interests diverge." },
  { id: "violence", n: 4, label: "Organised political violence and coercion", short: "Organised violence", color: "#dc2626", monitor: "Hired gangs, attacks on rallies, abductions, intimidation, retaliatory mob violence, accountability.", why: "Violence below the threshold of conventional electoral violence is harder to attribute, prevent and punish." },
  { id: "protest", n: 5, label: "Political mobilisation and protest escalation", short: "Protest escalation", color: "#ea580c", monitor: "Frequency and spread of demonstrations, mobilisation calls, police response, counter-mobilisation, arrests, injuries.", why: "Peaceful demonstrations become flashpoints when met by counter-mobilisation, excessive force or opportunists." },
  { id: "ethnic", n: 6, label: "Ethnic mobilisation and localised political competition", short: "Ethnic mobilisation", color: "#a16207", monitor: "Identity-based rhetoric, inflammatory speeches, inter-community tension, local representation disputes, displacement.", why: "National competition can turn into local communal tension where it overlaps old grievances and resource disputes." },
  { id: "information", n: 7, label: "Information warfare and contested electoral narratives", short: "Information warfare", color: "#db2777", monitor: "Disinformation, fabricated evidence, manipulated videos, online incitement, coordinated attacks on the IEBC, rigging claims.", why: "Narratives can set perceptions of illegitimacy before a vote is cast." },
  { id: "neutrality", n: 8, label: "State response and institutional neutrality", short: "Institutional neutrality", color: "#475569", monitor: "Police conduct, selective enforcement, investigations, judicial independence, IPOA, IEBC communication, NCIC.", why: "The state's response decides whether incidents stay contained or become evidence of bias." },
] as const;
export type RiskId = (typeof RISKS)[number]["id"];
export const RISK_IDS = RISKS.map((r) => r.id) as RiskId[];
export const RISK_BY_ID = Object.fromEntries(RISKS.map((r) => [r.id, r])) as Record<RiskId, (typeof RISKS)[number]>;

/** The four risk environments, by position: q1 bottom left, q2 bottom right, q3 top left, q4 top right. */
export const QUADRANTS = [
  { id: "q1", n: 1, name: "Managed tension", title: "Political contestation, contained security environment", color: "#2f9e6e", looks: "Institutions keep their credibility and competition stays largely peaceful despite sharp rhetoric and protests. Tracks: rallies and rhetoric that stay within the rules, protests that pass off peacefully, disputes settled through institutions." },
  { id: "q2", n: 2, name: "Contested process", title: "Institutional legitimacy crisis", color: "#d79b16", looks: "Disputes over the IEBC, technology, registration or results erode acceptance of the process, possibly without widespread violence. Tracks: procurement litigation, attacks on the IEBC's credibility, rigging narratives, questions over the courts and oversight bodies." },
  { id: "q3", n: 3, name: "Security deterioration", title: "Localised coercion and political violence", color: "#e2621b", looks: "Gangs, intimidation, abductions, rally disruption and retaliation grow more frequent while institutions still broadly function. Tracks: attacks on rallies and aspirants, abductions, hired goons, communal flashpoints, heavy-handed policing." },
  { id: "q4", n: 4, name: "Systemic instability", title: "Convergent electoral crisis", color: "#c0262d", looks: "Institutional distrust meets organised violence, competing claims to legitimacy and weak dispute resolution. Tracks: violence tied to a legitimacy dispute, partisan conduct by the state, coordinated campaigns of coercion, breakdown of dispute resolution." },
] as const;
export type QuadrantId = (typeof QUADRANTS)[number]["id"];
export const quadrantOf = (x: number, y: number): QuadrantId => (y >= 5 ? (x >= 5 ? "q4" : "q3") : x >= 5 ? "q2" : "q1");

export const PATHWAYS = [
  { id: "A", name: "Electoral legitimacy crisis", chain: ["IEBC procurement dispute", "Opposition mobilisation", "Public confrontation", "Allegations of institutional bias", "Declining confidence in the election"] },
  { id: "B", name: "Political violence and fragmentation", chain: ["Coalition competition", "Local coercive networks mobilised", "Attacks and intimidation", "Retaliatory violence", "Wider insecurity, less participation"] },
  { id: "C", name: "Contested results and institutional paralysis", chain: ["Technology or operational failure", "Competing readings of results", "Institutional processes rejected", "Street mobilisation", "Pressure on courts and security"] },
] as const;

export const KINDS = ["incident", "statement", "development"] as const;
export type PointKind = (typeof KINDS)[number];
export const CONFIDENCE = ["High", "Medium", "Low"] as const;
export const TRAJECTORY = ["Improving", "Stable", "Deteriorating", "Unclear"] as const;
export const VELOCITY = ["Slow", "Moderate", "Rapid"] as const;
export const RAG = ["Green", "Amber", "Red"] as const;
export const PATH_STATUS = ["Dormant", "Emerging", "Active"] as const;

export interface RiskPoint {
  id: string;
  /** "e:<incident id>" for an incident in the report, "d:<n>" for a development in the material. */
  ref: string;
  day: string;
  kind: PointKind;
  title: string;
  detail: string;
  risk: RiskId;
  x: number;
  y: number;
  why: string;
  confidence: (typeof CONFIDENCE)[number];
  verified: boolean;
  source: string;
}
export interface RiskEntry {
  risk: RiskId;
  likelihood: number;
  impact: number;
  trajectory: (typeof TRAJECTORY)[number];
  velocity: (typeof VELOCITY)[number];
  confidence: (typeof CONFIDENCE)[number];
  status: (typeof RAG)[number];
  note: string;
}
export interface RiskPathway {
  id: "A" | "B" | "C";
  status: (typeof PATH_STATUS)[number];
  note: string;
  signposts: { text: string; seen: boolean; evidence: string }[];
}
export interface RiskChange {
  title: string;
  implication: string;
  watch: string;
}
export interface RiskMatrix {
  generatedAt: string;
  intro: string[];
  points: RiskPoint[];
  quadrants: { id: QuadrantId; now: string }[];
  register: RiskEntry[];
  /** The register of the previous report, for the change in each score. */
  previous: { at: string; scores: Partial<Record<RiskId, number>> } | null;
  drivers: string[];
  triggers: string[];
  pathways: RiskPathway[];
  takeaway: string[];
  changes: RiskChange[];
}

export const scoreOf = (e: { likelihood: number; impact: number }) => e.likelihood * e.impact;
export const classOf = (s: number) => (s >= 16 ? "Critical" : s >= 10 ? "High" : s >= 5 ? "Moderate" : "Low");
export const CLASS_COLOR: Record<string, string> = { Critical: "#b42318", High: "#e2621b", Moderate: "#d79b16", Low: "#2f9e6e" };
/** Three or more risks deteriorating together calls for a deeper strategic assessment. */
export const convergenceOf = (m: RiskMatrix) => m.register.filter((r) => r.trajectory === "Deteriorating");

/** Where an incident sits when the AI did not place it: by its kind, nudged by its toll. */
const DEFAULT_PLACE: Record<ElCategory, { risk: RiskId; x: number; y: number }> = {
  political_violence: { risk: "violence", x: 3.4, y: 6.4 },
  abduction: { risk: "violence", x: 4.4, y: 7.0 },
  protest_policing: { risk: "protest", x: 5.4, y: 5.6 },
  hate_speech: { risk: "ethnic", x: 4.0, y: 4.4 },
  incitement_arrest: { risk: "neutrality", x: 5.6, y: 3.6 },
};
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const jitter = (s: string, k: number) => ((hash(s + k) % 1000) / 1000 - 0.5) * 0.9;
const clamp = (v: number) => Math.max(0.3, Math.min(9.7, Math.round(v * 10) / 10));

export function defaultPoint(e: ElEvent): RiskPoint {
  const d = DEFAULT_PLACE[e.category] ?? DEFAULT_PLACE.political_violence;
  return {
    id: `p-${e.id}`,
    ref: `e:${e.id}`,
    day: e.day,
    kind: "incident",
    title: e.title,
    detail: e.summary,
    risk: d.risk,
    x: clamp(d.x + jitter(e.id, 1)),
    y: clamp(d.y + Math.min(2, e.deaths * 0.6 + e.injured * 0.1) + jitter(e.id, 2)),
    why: "Placed by its kind and toll.",
    confidence: e.sources.length > 1 ? "High" : "Medium",
    verified: e.sources.length > 1,
    source: e.sources[0]?.outlet ?? "",
  };
}

const POINT = {
  type: "object",
  properties: {
    ref: { type: "string", description: "the line it comes from: E<n> for an incident, D<n> for a development" },
    kind: { type: "string", enum: [...KINDS], description: "incident (something that physically happened), statement (what someone said: speeches, threats, claims, official positions), development (a decision, ruling, filing, appointment, defection, deal, process step)" },
    title: { type: "string", description: "at most 12 words" },
    detail: { type: "string", description: "what happened, 25 to 45 words, from the material only" },
    risk: { type: "string", enum: RISK_IDS, description: "the one of the eight risks it bears on most" },
    x: { type: "number", description: "political and institutional destabilisation, 0 to 10: 0-2 ordinary contestation; 3-4 sharp but managed; 5-6 trust in an institution or the process is being eroded; 7-8 serious legitimacy or coordination breakdown; 9-10 institutional collapse" },
    y: { type: "number", description: "security escalation, 0 to 10: 0-2 no physical threat; 3-4 isolated, contained incident or threat; 5-6 violence or coercion with injuries or repeat attacks; 7-8 deadly, organised or spreading violence; 9-10 sustained, dispersed, politically consequential violence" },
    why: { type: "string", description: "why it sits there, at most 25 words" },
    confidence: { type: "string", enum: [...CONFIDENCE], description: "from source quality and corroboration" },
    verified: { type: "boolean", description: "independently corroborated (two or more credible sources, or official confirmation); false for allegations, single-source claims, abductions not yet confirmed, alleged sponsorship or state involvement" },
  },
  required: ["ref", "kind", "title", "detail", "risk", "x", "y", "why", "confidence", "verified"],
};
const SCHEMA = {
  type: "object",
  properties: {
    intro: { type: "array", items: { type: "string" }, description: "2 paragraphs, 70 to 110 words each, introducing the page to a senior reader: what the quadrant measures and why it separates a noisy election from a deteriorating one; then where this period's points concentrate and which way the picture moved" },
    points: { type: "array", items: POINT, description: "EVERY incident line (E) and the 15 to 30 most consequential developments and statements (D) of the period, each placed on the two axes. Spread judgements honestly: most noise belongs in quadrant 1" },
    quadrants: { type: "array", items: { type: "object", properties: { id: { type: "string", enum: QUADRANTS.map((q) => q.id) }, now: { type: "string", description: "what this period's points in that environment show, at most 35 words; say so plainly if it is empty" } }, required: ["id", "now"] }, description: "exactly the four quadrants" },
    register: {
      type: "array",
      description: "exactly the eight risks",
      items: {
        type: "object",
        properties: {
          risk: { type: "string", enum: RISK_IDS },
          likelihood: { type: "integer", description: "1 to 5: how plausible the risk is over the next 30 to 60 days" },
          impact: { type: "integer", description: "1 to 5: how consequential for electoral credibility, public security or institutional stability" },
          trajectory: { type: "string", enum: [...TRAJECTORY] },
          velocity: { type: "string", enum: [...VELOCITY], description: "how fast the risk is changing" },
          confidence: { type: "string", enum: [...CONFIDENCE] },
          status: { type: "string", enum: [...RAG], description: "against the thresholds given" },
          note: { type: "string", description: "the evidence for the score and the trajectory, 20 to 40 words" },
        },
        required: ["risk", "likelihood", "impact", "trajectory", "velocity", "confidence", "status", "note"],
      },
    },
    drivers: { type: "array", items: { type: "string" }, description: "3 or 4 driving forces behind the period's movement, one sentence each" },
    triggers: { type: "array", items: { type: "string" }, description: "2 or 3 triggers or wildcards that would move the picture abruptly, one sentence each" },
    pathways: {
      type: "array",
      description: "exactly the three convergence pathways A, B and C",
      items: {
        type: "object",
        properties: {
          id: { type: "string", enum: ["A", "B", "C"] },
          status: { type: "string", enum: [...PATH_STATUS], description: "Dormant: no link of the chain is moving; Emerging: the first links are; Active: several links are moving together" },
          note: { type: "string", description: "how far along the chain the evidence goes, 35 to 60 words" },
          signposts: { type: "array", items: { type: "object", properties: { text: { type: "string", description: "an observable signpost that the pathway is activating, at most 16 words" }, seen: { type: "boolean", description: "seen in this period" }, evidence: { type: "string", description: "when seen, the development or incident that shows it, at most 18 words; empty otherwise" } }, required: ["text", "seen", "evidence"] }, description: "3 or 4" },
        },
        required: ["id", "status", "note", "signposts"],
      },
    },
    takeaway: { type: "array", items: { type: "string" }, description: "the strategic takeaway, 2 or 3 paragraphs of 90 to 140 words answering: what has materially changed in the risk environment (not how many events); which institutions are gaining or losing credibility; where competition is becoming coercion; which areas are newly exposed; whether risks are converging" },
    changes: { type: "array", items: { type: "object", properties: { title: { type: "string", description: "at most 10 words" }, implication: { type: "string", description: "what it means, 25 to 45 words" }, watch: { type: "string", description: "the indicator to watch next, at most 25 words" } }, required: ["title", "implication", "watch"] }, description: "the three most consequential changes of the period" },
  },
  required: ["intro", "points", "quadrants", "register", "drivers", "triggers", "pathways", "takeaway", "changes"],
};

const THRESHOLDS = `THRESHOLDS (Green / Amber / Red):
IEBC credibility: transparent processes and stakeholder engagement / sustained political or legal disputes / major unresolved credibility crisis or inability to deliver critical preparations.
Opposition cohesion: negotiations and coordinated messaging / public disagreements and competing mobilisation / breakdown of coalition arrangements with competing mobilisation.
Ruling coalition cohesion: stable coordination / increasing factional competition / open fractures, defections or disruptive internal conflict.
Political violence: isolated, investigated incidents / repeated attacks or intimidation / sustained organised violence, retaliation or geographic spread.
Public protests: peaceful, contained mobilisation / repeated clashes and disruption / widespread violence or sustained breakdown of public order.
Ethnic mobilisation: ordinary political competition / increasing identity-based rhetoric / organised communal intimidation or attacks.
Information environment: corrective communication and credible information / persistent misinformation / widespread acceptance of fabricated electoral claims or incitement.
Institutional neutrality: consistent and accountable conduct / allegations with uneven enforcement / documented systematic interference or failure to enforce the law impartially.
RISK SCORE = likelihood x impact (1-4 Low, 5-9 Moderate, 10-15 High, 16-25 Critical): a prioritisation aid, not a probability.`;

interface Written {
  intro: string[];
  points: { ref: string; kind: string; title: string; detail: string; risk: string; x: number; y: number; why: string; confidence: string; verified: boolean }[];
  quadrants: { id: string; now: string }[];
  register: { risk: string; likelihood: number; impact: number; trajectory: string; velocity: string; confidence: string; status: string; note: string }[];
  drivers: string[];
  triggers: string[];
  pathways: { id: string; status: string; note: string; signposts: { text: string; seen: boolean; evidence: string }[] }[];
  takeaway: string[];
  changes: { title: string; implication: string; watch: string }[];
}

const list = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : x && typeof x === "object" ? (Object.values(x as object).find(Array.isArray) as T[] | undefined) ?? [] : []);
const clean = (s: unknown, max = 2000) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
const pick = <T extends string>(v: unknown, from: readonly T[], dflt: T): T => (from.includes(v as T) ? (v as T) : dflt);
const int15 = (v: unknown) => Math.max(1, Math.min(5, Math.round(Number(v) || 3)));

/** The matrix of the last report before this one, for its earlier months' points and its scores. */
export interface PriorMatrix {
  at: string;
  matrix: RiskMatrix;
}

/**
 * Builds the observatory for a period: the AI places the incidents and the most consequential developments, scores
 * the eight risks against the thresholds, reads the pathways' signposts and writes the take; whatever it leaves out
 * is filled by rule, so the page always stands. The previous report's points from before this period come along, so
 * the quadrant shows the months before too.
 */
export async function composeRiskMatrix(
  env: Env,
  o: { from: string; to: string; events: ElEvent[]; material: string[]; writeups: string; house: string; prior: PriorMatrix | null; style: string; label: (c: ElCategory) => string }
): Promise<RiskMatrix> {
  const { events, material, prior } = o;
  const eLines = events.map((e, i) => `E${i + 1} ${e.day} · ${e.county ?? "county not stated"} · ${o.label(e.category)} · ${e.actor} → ${e.target}${e.deaths ? ` · ${e.deaths} dead` : ""}${e.injured ? ` · ${e.injured} injured` : ""} · ${e.sources.length} source(s) · ${e.title}: ${e.summary.slice(0, 220)}`);
  const dLines = material.slice(0, 140).map((m, i) => `D${i + 1} ${m}`);
  const prev = prior
    ? `PREVIOUS ASSESSMENT (${prior.at.slice(0, 10)}): ${prior.matrix.register.map((r) => `${RISK_BY_ID[r.risk]?.short ?? r.risk} L${r.likelihood}xI${r.impact} ${r.trajectory}`).join("; ")}. Pathways: ${prior.matrix.pathways.map((p) => `${p.id} ${p.status}`).join(", ")}.`
    : "PREVIOUS ASSESSMENT: none (this is the baseline).";
  const user =
    `PERIOD ${o.from} to ${o.to}; polling day 10 August 2027.\n\nTHE EIGHT RISKS\n${RISKS.map((r) => `${r.id}: ${r.label}. Monitor: ${r.monitor}`).join("\n")}\n\n` +
    `THE FOUR ENVIRONMENTS (x: political and institutional destabilisation; y: security escalation; split at 5)\n${QUADRANTS.map((q) => `${q.id} ${q.name} (${q.title}): ${q.looks}`).join("\n")}\n\n` +
    `CONVERGENCE PATHWAYS\n${PATHWAYS.map((p) => `${p.id} ${p.name}: ${p.chain.join(" → ")}`).join("\n")}\n\n${THRESHOLDS}\n\n${prev}\n\n` +
    `INCIDENTS (curated; place every one)\n${eLines.join("\n") || "(none)"}\n\nDEVELOPMENTS AND STATEMENTS (the period's election coverage; place the 15 to 30 that matter most)\n${dLines.join("\n") || "(none)"}\n\n` +
    `THE ANALYST'S WRITE-UPS (their judgement; align with it)\n${o.writeups.slice(0, 9000) || "(none)"}`;
  const w = (
    await callStructured<Written>(env, {
      role: "analyst",
      feature: "reports",
      toolName: "build_electoral_risk_observatory",
      toolDescription: "Place the period's incidents and developments on the electoral risk quadrant and score the eight risks",
      maxTokens: 14000,
      schema: SCHEMA,
      system:
        `You run Afrilens Consulting's Kenya 2027 Electoral Risk Observatory. Your task is to detect when the nature of the electoral risk is changing, not to describe events. ` +
        `A high volume of rallies, criticism or rhetoric is not evidence of instability: place it low. Concern arises when contestation undermines institutional confidence, normalises coercion or weakens peaceful dispute resolution. ` +
        `Do not treat an allegation as a confirmed incident: record confidence and verification honestly, above all for abductions, political sponsorship of gangs and state involvement. Never invent a fact, a name or a figure. ${o.style}${o.house}`,
      user,
    }).catch(() => null)
  )?.data;

  const byRef = new Map<string, RiskPoint>();
  for (const p of list<Written["points"][number]>(w?.points)) {
    if (!p || typeof p !== "object") continue;
    const m = /^([ED])(\d+)$/i.exec(String(p.ref ?? "").trim());
    if (!m) continue;
    const n = Number(m[2]) - 1;
    const isE = m[1].toUpperCase() === "E";
    const ev = isE ? events[n] : null;
    const line = isE ? null : material[n];
    if (!ev && !line) continue;
    const ref = ev ? `e:${ev.id}` : `d:${n + 1}`;
    if (byRef.has(ref)) continue;
    const x = Number(p.x), y = Number(p.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const day = ev ? ev.day : /^\d{4}-\d{2}-\d{2}/.exec(line ?? "")?.[0] ?? o.to;
    byRef.set(ref, {
      id: `p-${ev ? ev.id : `d${n + 1}-${hash(line ?? "").toString(36)}`}`,
      ref,
      day,
      kind: ev ? "incident" : pick(p.kind, KINDS, "development") === "incident" ? "development" : pick(p.kind, KINDS, "development"),
      title: clean(p.title, 140) || (ev ? ev.title : ""),
      detail: clean(p.detail, 400) || (ev ? ev.summary : ""),
      risk: pick(p.risk, RISK_IDS, ev ? DEFAULT_PLACE[ev.category]?.risk ?? "violence" : "iebc"),
      x: clamp(x + jitter(ref, 3) * 0.3),
      y: clamp(y + jitter(ref, 4) * 0.3),
      why: clean(p.why, 200),
      confidence: pick(p.confidence, CONFIDENCE, "Medium"),
      verified: !!p.verified,
      source: ev ? ev.sources[0]?.outlet ?? "" : /\(([^()]+)\)\s*$/.exec(line ?? "")?.[1] ?? "",
    });
  }
  // Every incident is on the quadrant, placed by rule where the AI did not.
  for (const e of events) if (!byRef.has(`e:${e.id}`)) byRef.set(`e:${e.id}`, defaultPoint(e));
  // The months before the period, from the previous report.
  const earlier = (prior?.matrix.points ?? []).filter((p) => p.day < o.from && p.day >= shiftMonths(o.from, -3) && !byRef.has(p.ref));
  const points = [...earlier, ...byRef.values()].sort((a, b) => a.day.localeCompare(b.day));

  const reg = new Map(list<Written["register"][number]>(w?.register).filter((r) => r && RISK_IDS.includes(r.risk as RiskId)).map((r) => [r.risk as RiskId, r]));
  const register: RiskEntry[] = RISKS.map((r) => {
    const x = reg.get(r.id);
    const was = prior?.matrix.register.find((p) => p.risk === r.id);
    return {
      risk: r.id,
      likelihood: x ? int15(x.likelihood) : was?.likelihood ?? 3,
      impact: x ? int15(x.impact) : was?.impact ?? 3,
      trajectory: pick(x?.trajectory, TRAJECTORY, "Unclear"),
      velocity: pick(x?.velocity, VELOCITY, "Moderate"),
      confidence: pick(x?.confidence, CONFIDENCE, "Medium"),
      status: pick(x?.status, RAG, "Amber"),
      note: clean(x?.note, 400),
    };
  });
  const qs = list<Written["quadrants"][number]>(w?.quadrants);
  const ps = list<Written["pathways"][number]>(w?.pathways);
  return {
    generatedAt: new Date().toISOString(),
    intro: list<string>(w?.intro).map((p) => clean(p)).filter(Boolean).slice(0, 3),
    points,
    quadrants: QUADRANTS.map((q) => ({ id: q.id, now: clean(qs.find((x) => x?.id === q.id)?.now, 300) })),
    register,
    previous: prior ? { at: prior.at, scores: Object.fromEntries(prior.matrix.register.map((r) => [r.risk, scoreOf(r)])) } : null,
    drivers: list<string>(w?.drivers).map((p) => clean(p, 300)).filter(Boolean).slice(0, 5),
    triggers: list<string>(w?.triggers).map((p) => clean(p, 300)).filter(Boolean).slice(0, 4),
    pathways: PATHWAYS.map((p) => {
      const x = ps.find((y) => y?.id === p.id);
      return {
        id: p.id,
        status: pick(x?.status, PATH_STATUS, "Dormant"),
        note: clean(x?.note, 500),
        signposts: list<{ text: string; seen: boolean; evidence: string }>(x?.signposts)
          .filter((s) => s && typeof s === "object" && clean(s.text))
          .slice(0, 5)
          .map((s) => ({ text: clean(s.text, 160), seen: !!s.seen, evidence: clean(s.evidence, 200) })),
      };
    }),
    takeaway: list<string>(w?.takeaway).map((p) => clean(p)).filter(Boolean).slice(0, 4),
    changes: list<RiskChange>(w?.changes)
      .filter((c) => c && typeof c === "object" && clean(c.title))
      .slice(0, 3)
      .map((c) => ({ title: clean(c.title, 120), implication: clean(c.implication, 400), watch: clean(c.watch, 300) })),
  };
}

export function shiftMonths(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

/** The calendar months the points fall in, oldest first ("2026-11"). */
export const monthsOf = (points: RiskPoint[]) => [...new Set(points.map((p) => p.day.slice(0, 7)))].sort();

/** Each month's centre of gravity and its spread over the quadrants. */
export function monthSummary(points: RiskPoint[]) {
  return monthsOf(points).map((m) => {
    const ps = points.filter((p) => p.day.startsWith(m));
    const n = ps.length || 1;
    const by = Object.fromEntries(QUADRANTS.map((q) => [q.id, ps.filter((p) => quadrantOf(p.x, p.y) === q.id).length])) as Record<QuadrantId, number>;
    return { month: m, n: ps.length, x: ps.reduce((a, p) => a + p.x, 0) / n, y: ps.reduce((a, p) => a + p.y, 0) / n, by };
  });
}

/** The matrix with an incident's point dropped (the analyst removed the incident). */
export function withoutIncidents(m: RiskMatrix, ids: string[]): RiskMatrix {
  const gone = new Set(ids.map((id) => `e:${id}`));
  return { ...m, points: m.points.filter((p) => !gone.has(p.ref)) };
}
