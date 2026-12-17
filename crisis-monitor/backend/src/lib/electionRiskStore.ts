import type { Env } from "../bindings";
import { newId } from "../ids";
import { callStructured } from "./llm";
import { wordSet, overlap } from "./duplicateCheck";
import { KE_WATCH, ensureElectionWatchTables, recollectOnce } from "./electionWatch";
import { storedIncidents, type ElEvent } from "./electionReport";
import { CONFIDENCE, defaultPoint, KINDS, monthSummary, QUADRANTS, quadrantOf, RISK_BY_ID, RISK_IDS, RISKS, type RiskId, type RiskPoint } from "./electionRisk";

/**
 * The points of the Electoral Risk Observatory, kept between reports.
 *
 * Incidents come from the curated incident store, the same ones as the violence map: their details are always the
 * incident's own, so an incident corrected or removed there changes or leaves the quadrant too. Only where an incident
 * sits on the two axes is kept here.
 *
 * Everything else is read from the open sources Election Watch collects (the period's election coverage): political,
 * institutional and government statements and positions, electoral processes and deadlines, procurement and
 * technology, contestation in the courts and on the streets. The AI keeps what bears on electoral risk, places it,
 * and the analyst can correct every detail or remove it.
 *
 * Each month also gets a written reading of the quadrant: how it looks, what it means, what moved.
 */

export const THEMES = ["political", "institutional", "government", "process", "deadline", "procurement", "contestation", "incident"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_LABEL: Record<Theme, string> = {
  political: "Political statement",
  institutional: "Institutional statement",
  government: "Government position",
  process: "Electoral process",
  deadline: "Deadline",
  procurement: "Procurement and technology",
  contestation: "Contestation",
  incident: "Incident",
};

export interface MonthReading {
  month: string;
  headline: string;
  paragraphs: string[];
  writtenAt: string | null;
  edited: boolean;
}

interface PointRow {
  id: string;
  ref: string;
  kind: string;
  theme: string;
  day: string;
  title: string;
  detail: string;
  risk: string;
  x: number;
  y: number;
  why: string;
  confidence: string;
  verified: number;
  source: string;
  url: string;
  status: string;
  edited: number;
  approved?: number;
}

const ready = new WeakSet<object>();
export async function ensureRiskStore(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS election_risk_points (id TEXT PRIMARY KEY, ref TEXT UNIQUE, kind TEXT NOT NULL, theme TEXT NOT NULL, day TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', risk TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, why TEXT NOT NULL DEFAULT '', confidence TEXT NOT NULL DEFAULT 'Medium', verified INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'kept', edited INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)"
    ),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS election_risk_points_day ON election_risk_points (day)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS election_risk_seen (item_id TEXT PRIMARY KEY, decided_at TEXT NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS election_risk_months (month TEXT PRIMARY KEY, headline TEXT NOT NULL DEFAULT '', paragraphs TEXT NOT NULL DEFAULT '[]', stale INTEGER NOT NULL DEFAULT 1, edited INTEGER NOT NULL DEFAULT 0, written_at TEXT)"),
  ]);
  // Statements and developments wait for the analyst's approval before they are published (15 Dec 2026).
  await env.DB.prepare("ALTER TABLE election_risk_points ADD COLUMN approved INTEGER NOT NULL DEFAULT 0").run().catch(() => undefined);
  // Read under the refined selection of 17 Dec 2026 (points kept before then are screened again once).
  await env.DB.prepare("ALTER TABLE election_risk_points ADD COLUMN screened INTEGER NOT NULL DEFAULT 0").run().catch(() => undefined);
  ready.add(env.DB);
}

const now = () => new Date().toISOString();
const clean = (s: unknown, max = 2000) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
const clamp = (v: number) => Math.max(0.2, Math.min(9.8, Math.round(v * 10) / 10));
const pick = <T extends string>(v: unknown, from: readonly T[], dflt: T): T => (from.includes(v as T) ? (v as T) : dflt);
const list = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : x && typeof x === "object" ? (Object.values(x as object).find(Array.isArray) as T[] | undefined) ?? [] : []);
const shiftDay = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The first day of the month `back` months before `day`'s month ("last three months" = back 2). */
export function monthStart(day: string, back = 0): string {
  const d = new Date(`${day.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - back);
  return d.toISOString().slice(0, 10);
}
const monthEnd = (month: string) => shiftDay(monthStart(`${month}-01`, -1), -1);

function rowToPoint(r: PointRow): RiskPoint {
  return {
    id: r.id,
    ref: r.ref,
    day: r.day,
    kind: pick(r.kind, KINDS, "development"),
    theme: pick(r.theme, THEMES, "process"),
    title: r.title,
    detail: r.detail,
    risk: pick(r.risk as RiskId, RISK_IDS, "iebc"),
    x: r.x,
    y: r.y,
    why: r.why,
    confidence: pick(r.confidence, CONFIDENCE, "Medium"),
    verified: !!r.verified,
    source: r.source,
    url: r.url,
    edited: !!r.edited,
    pending: !r.approved,
  };
}

/** The quadrant's points for a span: the incidents as they now stand, where they sit; the developments kept. */
export async function resolvePoints(env: Env, from: string, to: string, events?: ElEvent[], opts: { pending?: boolean } = {}): Promise<RiskPoint[]> {
  await ensureRiskStore(env);
  const evs = events ?? (await storedIncidents(env, from, to));
  const rows = (await env.DB.prepare("SELECT * FROM election_risk_points WHERE status = 'kept' AND (ref LIKE 'e:%' OR (day >= ? AND day <= ?))").bind(from, to).all<PointRow>()).results ?? [];
  const placed = new Map(rows.filter((r) => r.ref.startsWith("e:")).map((r) => [r.ref.slice(2), r]));
  const incidents = evs
    .filter((e) => e.day >= from && e.day <= to)
    .map((e): RiskPoint => {
      const base = defaultPoint(e);
      const p = placed.get(e.id);
      const pt: RiskPoint = { ...base, id: `inc-${e.id}`, theme: "incident", ...(p ? { risk: pick(p.risk as RiskId, RISK_IDS, base.risk), x: p.x, y: p.y, why: p.why || base.why, edited: !!p.edited } : {}) };
      // The approved incidents of the violence map sit in security deterioration (localised coercion and violence).
      return { ...pt, x: Math.min(pt.x, 4.8), y: Math.max(pt.y, 5.2) };
    });
  const developments = rows.filter((r) => !r.ref.startsWith("e:") && r.day >= from && r.day <= to && (opts.pending || r.approved)).map(rowToPoint);
  return [...incidents, ...developments].sort((a, b) => a.day.localeCompare(b.day));
}

// ── Reading the open sources ────────────────────────────────────────────

/**
 * What makes a story a signal for one of the eight risks (17 Dec 2026): each risk has its own vocabulary of the
 * events that move it, so a story is read only when it names one. Routine campaigning, endorsements, project
 * launches, opinion and entertainment are noise and are left out unless they carry two distinct signals.
 */
export const SIGNALS: Record<RiskId, RegExp> = {
  iebc: /\b(iebc|electoral (?:commission|body|agency)|commissioners?|(?:election|electoral|technology|kiems) (?:tender|procurement|contract|vendor|provider)|tenders?\b[^.]{0,40}\b(?:iebc|election|kiems|technology)|kiems|biometric|results transmission|forms? 34[ab]?|voter (?:register|registration|roll|list)|register audit|mass voter registration|boundar(?:y|ies) (?:review|delimitation)|delimitation|ballot (?:papers?|printing)|election (?:timetable|calendar|budget|funding)|by-elections?|gazett\w* (?:notice|the date)|elections act|electoral (?:laws?|amendment|reforms?))\b/i,
  opposition: /\b(united opposition|opposition (?:coalition|alliance|leaders|unity|talks|candidate|split|rift|summit)|unity talks|joint (?:ticket|candidate|flagbearer)|single (?:candidate|flagbearer)|flagbearer|running mate|presidential (?:bid|ticket|candidate)|(?:defect\w*|decamp\w*|ditch\w*|quits?|walks? out of)\b[^.]{0,40}\b(?:party|coalition|alliance|odm|uda|dcp|wiper|jubilee|azimio)|(?:rift|split|fallout|wrangles?|infighting)\b[^.]{0,40}\b(?:opposition|odm|dcp|wiper|jubilee|azimio|coalition)|kalonzo|gachagua|matiang'?i|karua|sifuna|azimio)\b/i,
  ruling: /\b(uda|kenya kwanza|broad[- ]based (?:government|arrangement)|ruling (?:coalition|party|alliance)|succession|(?:nomination|primaries|party election)s? (?:rules?|dispute|row|wrangles?|chaos|results|petitions?)|direct tickets?|(?:rift|split|fallout|purge|infighting|wrangles?)\b[^.]{0,40}\b(?:uda|kenya kwanza|government|cabinet)|impeach\w*|deputy president|cabinet reshuffle)\b/i,
  violence: /\b(goons|hired (?:youths?|gangs?)|gangs?\b[^.]{0,30}\b(?:political|rally|politician|aspirant)|(?:attack\w*|disrupt\w*|storm\w*|stoned|ambush\w*)\b[^.]{0,40}\b(?:rally|rallies|convoy|motorcade|meeting|campaign|aspirant|mp|mca|senator|governor|supporters)|abduct\w*|enforced disappearance|missing (?:activist|aide|youth|blogger|critic)|political (?:violence|killing|attack)|(?:shot|hacked|killed|murdered|lynched)\b[^.]{0,40}\b(?:supporter|aide|aspirant|politician|activist)|clashes?\b[^.]{0,40}\b(?:supporters|rival|political))\b/i,
  protest: /\b(protests?|protesters|demonstrat\w*|mass action|maandamano|picket\w*|riots?|rioters|tear ?gas|teargassed|police dispers\w*|street (?:battles?|running battles)|running battles|counter-protest|boycott\w*|sit-?in|march (?:on|to)|occupy)\b/i,
  ethnic: /\b(tribal|ethnic|tribalism|community (?:tensions?|clash\w*|violence)|inter-?communal|outsiders|madoadoa|hate speech|ncic|incit\w*|derogatory|(?:land|boundary|grazing) (?:dispute|clash\w*|conflict)|evict\w*|chased away|our (?:people|community)|ethnic (?:profiling|mobilisation|balkanisation)|tribal (?:kingpins?|arithmetic))\b/i,
  information: /\b(disinformation|misinformation|fake (?:news|poll|video|letter|document|results|account)|deepfakes?|doctored|manipulated (?:video|image)|propaganda|bloggers? (?:arrested|charged|abducted)|rigg\w*|stolen election|(?:hack\w*|breach\w*)\b[^.]{0,30}\b(?:iebc|server|portal|system|results)|cyber ?attacks?|smear campaign|bot (?:network|accounts)|coordinated (?:campaign|inauthentic))\b/i,
  neutrality: /\b(police (?:brutality|bias|partisan\w*|excesses|killings?|crackdown|harassment)|ipoa|dci|odpp|(?:arrest\w*|charged|detained|summoned)\b[^.]{0,50}\b(?:mp|mca|senator|governor|politician|aspirant|activist|blogger|opposition|incitement|hate speech)|court (?:orders?|ruling|bars|halts|quashes|suspends|stops|blocks)|(?:high|supreme) court|judiciary|chief justice|selective (?:enforcement|prosecution)|state (?:resources|machinery)|partisan (?:police|officers|civil servants)|inspector[- ]general|election security|security (?:plan|deployment|roadmap) (?:for|ahead of) (?:the )?(?:election|polls)|national police service|nis\b|withdrawn security|security withdrawn)\b/i,
};
const NOISE =
  /\b(opinion|op-ed|commentary|editorial|column(?:ist)?|letters? to the editor|explainer|quiz|horoscope|obituar\w*|burial|funeral|fundraiser|harambee|church service|thanksgiving|prayer (?:meeting|rally)|empowerment|bursar(?:y|ies)|(?:launch\w*|commission\w*|flag\w* off|inspect\w*)\b[^.]{0,30}\b(?:project|road|market|hospital|school|water|stadium|housing)|development tour|courtesy call|endorse\w*|popularity|sport|football|athletics|premier league|celebrity|music|entertainment|stock market|shares|interest rates?|recipe|weather)\b/i;

/** The risks a story speaks to; none means it is not read for the quadrant. */
export function signalsOf(text: string): RiskId[] {
  const hits = RISKS.map((r) => r.id).filter((id) => SIGNALS[id].test(text));
  if (NOISE.test(text) && hits.length < 2) return [];
  return hits;
}

interface Cand {
  id: string;
  day: string;
  title: string;
  summary: string;
  domain: string;
  url: string;
  lead: boolean;
  /** The risks its words signal. */
  sig: RiskId[];
}

async function candidates(env: Env, from: string, to: string, max: number): Promise<{ list: Cand[]; skipped: string[]; remaining: number }> {
  await ensureElectionWatchTables(env, KE_WATCH);
  const t = KE_WATCH.t;
  const rows =
    (
      await env.DB.prepare(
        `SELECT i.id, i.title, i.summary, i.domain, i.url, i.published_at, i.category FROM ${t.items} i LEFT JOIN election_risk_seen s ON s.item_id = i.id
         WHERE s.item_id IS NULL AND i.category IN ('coverage','election_admin','intimidation','disinformation') AND i.status != 'rejected' AND i.published_at >= ? AND i.published_at < ?
         ORDER BY i.published_at DESC LIMIT 1500`
      )
        .bind(`${from}T00:00:00Z`, `${shiftDay(to, 1)}T00:00:00Z`)
        .all<{ id: string; title: string; summary: string | null; domain: string | null; url: string; published_at: string; category: string }>()
    ).results ?? [];
  const leadUrls = new Set(
    ((await env.DB.prepare(`SELECT url FROM ${t.leads} WHERE published_at >= ?`).bind(`${from}T00:00:00Z`).all<{ url: string }>().catch(() => ({ results: [] }))).results ?? []).map((r) => r.url)
  );
  const skipped: string[] = [];
  const kept: (Cand & { w: Set<string> })[] = [];
  for (const r of rows) {
    const text = `${r.title} ${r.summary ?? ""}`;
    const w = wordSet(r.title);
    // Not about the electoral contest, or the same story as one already in the batch: decided without a reading.
    const sig = signalsOf(text);
    if (!sig.length || kept.some((k) => overlap(k.w, w) > 0.6)) {
      skipped.push(r.id);
      continue;
    }
    kept.push({ id: r.id, day: r.published_at.slice(0, 10), title: r.title, summary: (r.summary ?? "").slice(0, 260), domain: r.domain ?? "", url: r.url, lead: leadUrls.has(r.url), w, sig });
  }
  // Leads (polls, declarations, the IEBC, the courts) first, then spread over the months so a backfill fills each.
  const byMonth = new Map<string, typeof kept>();
  for (const k of kept.sort((a, b) => Number(b.lead) - Number(a.lead))) byMonth.set(k.day.slice(0, 7), [...(byMonth.get(k.day.slice(0, 7)) ?? []), k]);
  const out: Cand[] = [];
  const queues = [...byMonth.values()];
  while (out.length < max && queues.some((q) => q.length)) for (const q of queues) if (q.length && out.length < max) out.push(q.shift()!);
  return { list: out, skipped, remaining: kept.length - out.length };
}

const PLACE_RULES =
  `x, political and institutional destabilisation, 0 to 10, one decimal (avoid whole numbers): 0-2 ordinary contestation (rallies and rhetoric within the rules, routine process steps on time, coalition talks); 3-4 sharp but channelled through institutions (a petition filed, a deadline under pressure, a public row, a defection); 5-6 trust in an institution or the process is eroding (unresolved procurement litigation, credible rigging or bias claims, partisan conduct by officials, deadlines missed, calls for mass action or boycott); 7-8 serious legitimacy or coordination breakdown (an institution's decisions openly rejected, a court order defied, a coalition collapsing into rival mobilisation); 9-10 institutional collapse. ` +
  `y, security escalation, 0 to 10, one decimal: 0-2 no physical threat; 3-4 threats, incitement, hate speech or an isolated contained incident; 5-6 violence or coercion with injuries, or repeated attacks; 7-8 deadly, organised or spreading violence; 9-10 sustained, dispersed, politically consequential violence. ` +
  `The four environments: contained contestation (x<5, y<5): politics noisy but within the rules; contested process (x>=5, y<5): the credibility of the IEBC, the courts or the process eroding, without violence; security deterioration (x<5, y>=5): coercion and violence while institutions hold; systemic instability (x>=5, y>=5): violence tied to a legitimacy dispute. ` +
  `A statement is placed by what it does: a call to mass action or a boycott raises x and some y; a threat or incitement raises y; an institution answering a dispute transparently lowers x. Place each on its own facts: do not round to the same spot.`;

const PLACE_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      description: "one entry for every # line",
      items: {
        type: "object",
        properties: {
          n: { type: "integer" },
          keep: {
            type: "boolean",
            description:
              "true ONLY for one of: (a) a decision, ruling, filing, appointment, deadline met or missed, or official act by the IEBC, the courts, Parliament, the executive, the police, NCIC, IPOA or the Registrar of Political Parties that bears on the electoral process or on political violence; (b) a statement that threatens, incites, rejects an institution or a result, alleges rigging or bias, or calls for mass action or a boycott; (c) a realignment: a defection, split, coalition deal or collapse, a primaries or nomination dispute; (d) protest, mobilisation or counter-mobilisation over politics; (e) a disinformation or cyber incident about the election. " +
              "FALSE for: routine rallies, tours and church visits; endorsements, popularity claims and predictions of victory; project launches and empowerment events; generic campaign rhetoric; opinion, analysis, explainers and profiles; anything outside Kenya; and a development already covered by another line or a stored point. When in doubt, false",
          },
          duplicate_of: { type: "string", description: "#n of an earlier line or the S code of a stored point reporting the same development; empty if none" },
          kind: { type: "string", enum: ["statement", "development"], description: "statement: what someone said or claimed; development: something decided, filed, ruled, launched, missed or done" },
          theme: { type: "string", enum: THEMES.filter((t) => t !== "incident"), description: "political (politicians and parties), institutional (IEBC, NCIC, IPOA, judiciary, police as institutions), government (executive positions and actions), process (registration, nominations, timetable, laws), deadline (a statutory or announced deadline met, missed or at risk), procurement (tenders, technology, KIEMS), contestation (court petitions, mass action, boycotts, walkouts, rejection of decisions)" },
          title: { type: "string", description: "at most 12 words, who and what" },
          detail: { type: "string", description: "what was said or done, 25 to 50 words, from the line only" },
          risk: { type: "string", enum: RISK_IDS },
          x: { type: "number" },
          y: { type: "number" },
          why: { type: "string", description: "why it sits there, at most 25 words" },
          confidence: { type: "string", enum: [...CONFIDENCE] },
          verified: { type: "boolean", description: "the development is established (official record, several outlets); false for claims and allegations" },
        },
        required: ["n", "keep", "duplicate_of"],
      },
    },
    incidents: {
      type: "array",
      description: "one entry for every E line: where the incident sits. Incidents of political violence belong to security deterioration: x 0 to 4.9 (higher where it strains institutions), y 5 to 10 (higher for deadly, organised or spreading violence)",
      items: { type: "object", properties: { n: { type: "integer" }, risk: { type: "string", enum: RISK_IDS }, x: { type: "number" }, y: { type: "number" }, why: { type: "string", description: "at most 25 words" } }, required: ["n", "risk", "x", "y"] },
    },
  },
  required: ["items", "incidents"],
};

export interface RiskRefresh {
  read: number;
  kept: number;
  incidentsPlaced: number;
  remaining: number;
}

/**
 * Reads up to `max` unread coverage items of the span into the quadrant, and places the incidents not yet placed.
 * Each item is decided once. The months that gained points are marked for a new reading.
 */
export async function refreshRiskPoints(env: Env, opts: { from: string; to: string; max?: number }): Promise<RiskRefresh> {
  await ensureRiskStore(env);
  const { from, to } = opts;
  const c = await candidates(env, from, to, opts.max ?? 60);
  const events = await storedIncidents(env, from, to);
  const placedRefs = new Set(((await env.DB.prepare("SELECT ref FROM election_risk_points WHERE ref LIKE 'e:%'").all<{ ref: string }>()).results ?? []).map((r) => r.ref));
  const unplaced = events.filter((e) => !placedRefs.has(`e:${e.id}`)).slice(0, 40);
  const markSeen = async (ids: string[]) => {
    for (let i = 0; i < ids.length; i += 50)
      await env.DB.batch(ids.slice(i, i + 50).map((id) => env.DB.prepare("INSERT OR IGNORE INTO election_risk_seen (item_id, decided_at) VALUES (?, ?)").bind(id, now())));
  };
  await markSeen(c.skipped);
  if (!c.list.length && !unplaced.length) return { read: 0, kept: 0, incidentsPlaced: 0, remaining: c.remaining };

  const stored = ((await env.DB.prepare("SELECT id, day, title FROM election_risk_points WHERE status = 'kept' AND ref NOT LIKE 'e:%' AND day >= ? AND day <= ? ORDER BY day DESC LIMIT 300").bind(shiftDay(from, -14), to).all<{ id: string; day: string; title: string }>()).results ?? []);
  const user =
    `THE EIGHT RISKS\n${RISKS.map((r) => `${r.id}: ${r.label}`).join("\n")}\n\nPLACEMENT\n${PLACE_RULES}\n\n` +
    `STORED POINTS (for duplicates)\n${stored.map((s) => `S${s.id} ${s.day} ${s.title}`).join("\n") || "(none)"}\n\n` +
    `COVERAGE TO READ\n${c.list.map((x, i) => `#${i + 1} ${x.day} (${x.domain}) [signals: ${x.sig.join(", ")}] ${x.title}${x.summary ? ` — ${x.summary}` : ""}`).join("\n") || "(none)"}\n\n` +
    `INCIDENTS TO PLACE (curated political violence and incitement)\n${unplaced.map((e, i) => `E${i + 1} ${e.day} · ${e.county ?? ""} · ${e.category} · ${e.deaths ? `${e.deaths} dead · ` : ""}${e.title}: ${e.summary.slice(0, 200)}`).join("\n") || "(none)"}`;
  const out = (
    await callStructured<{ items: unknown; incidents: unknown }>(env, {
      role: "coder",
      feature: "reports",
      toolName: "place_electoral_developments",
      toolDescription: "Decide which coverage bears on Kenya's electoral risk and place it, and the incidents, on the risk quadrant",
      maxTokens: 12000,
      schema: PLACE_SCHEMA,
      system:
        "You keep Afrilens Consulting's Kenya 2027 Electoral Risk Observatory. From the period's election coverage you keep the statements, positions, processes, deadlines, procurement and contestation that change the electoral risk environment, and place each on two axes. " +
        "A high volume of rallies and rhetoric is not instability. Never invent a fact; never treat an allegation as established.",
      user,
    }).catch(() => null)
  )?.data;
  if (!out) return { read: 0, kept: 0, incidentsPlaced: 0, remaining: c.remaining + c.list.length };

  const touched = new Set<string>();
  let kept = 0;
  const byN = new Map(list<Record<string, unknown>>(out.items).filter((x) => x && typeof x === "object").map((x) => [Number(x.n), x]));
  for (const [i, cand] of c.list.entries()) {
    const x = byN.get(i + 1);
    const px = Number(x?.x), py = Number(x?.y);
    if (!x || !x.keep || clean(x.duplicate_of) || !Number.isFinite(px) || !Number.isFinite(py) || !clean(x.title)) continue;
    const id = newId();
    await env.DB.prepare(
      "INSERT OR IGNORE INTO election_risk_points (id, ref, kind, theme, day, title, detail, risk, x, y, why, confidence, verified, source, url, status, edited, screened, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'kept',0,1,?,?)"
    )
      .bind(id, `n:${cand.id}`, pick(x.kind, ["statement", "development"] as const, "development"), pick(x.theme, THEMES, "process"), cand.day, clean(x.title, 140), clean(x.detail, 500) || cand.summary, pick(x.risk as RiskId, RISK_IDS, "iebc"), clamp(px), clamp(py), clean(x.why, 220), pick(x.confidence, CONFIDENCE, "Medium"), x.verified ? 1 : 0, cand.domain, cand.url, now(), now())
      .run();
    kept++;
    touched.add(cand.day.slice(0, 7));
  }
  let placed = 0;
  for (const p of list<Record<string, unknown>>(out.incidents)) {
    const e = unplaced[Number(p?.n) - 1];
    const px = Number(p?.x), py = Number(p?.y);
    if (!e || !Number.isFinite(px) || !Number.isFinite(py)) continue;
    await env.DB.prepare(
      "INSERT INTO election_risk_points (id, ref, kind, theme, day, title, detail, risk, x, y, why, confidence, verified, source, url, status, edited, created_at, updated_at) VALUES (?,?,'incident','incident',?,?,'',?,?,?,?,'Medium',0,'','','kept',0,?,?) ON CONFLICT(ref) DO NOTHING"
    )
      .bind(newId(), `e:${e.id}`, e.day, e.title.slice(0, 140), pick(p.risk as RiskId, RISK_IDS, defaultPoint(e).risk), clamp(px), clamp(py), clean(p.why, 220), now(), now())
      .run();
    placed++;
    touched.add(e.day.slice(0, 7));
  }
  await markSeen(c.list.map((x) => x.id));
  await markStale(env, [...touched]);
  return { read: c.list.length, kept, incidentsPlaced: placed, remaining: c.remaining };
}

async function markStale(env: Env, months: string[]) {
  for (const m of months) await env.DB.prepare("INSERT INTO election_risk_months (month, stale) VALUES (?, 1) ON CONFLICT(month) DO UPDATE SET stale = 1").bind(m).run();
}

/**
 * Screens again, under the refined selection, the statements and developments kept before it that the analyst has
 * not approved or edited: those without a signal are removed, the rest are judged again (keep or drop) and placed
 * afresh. A batch per call; returns how many are left.
 */
export async function rescreenPending(env: Env, max = 60): Promise<{ removed: number; kept: number; left: number }> {
  await ensureRiskStore(env);
  const rows = (await env.DB.prepare("SELECT * FROM election_risk_points WHERE status = 'kept' AND approved = 0 AND edited = 0 AND screened = 0 AND ref NOT LIKE 'e:%' ORDER BY day DESC LIMIT ?").bind(max).all<PointRow>()).results ?? [];
  if (!rows.length) return { removed: 0, kept: 0, left: 0 };
  let removed = 0, kept = 0;
  const drop = async (id: string) => {
    await env.DB.prepare("UPDATE election_risk_points SET status = 'removed', screened = 1, updated_at = ? WHERE id = ?").bind(now(), id).run();
    removed++;
  };
  const withSig = [];
  for (const r of rows) {
    const sig = signalsOf(`${r.title} ${r.detail}`);
    if (!sig.length) await drop(r.id);
    else withSig.push({ r, sig });
  }
  if (withSig.length) {
    const out = (
      await callStructured<{ items: unknown }>(env, {
        role: "coder",
        feature: "reports",
        toolName: "place_electoral_developments",
        toolDescription: "Judge again which developments bear on Kenya's electoral risk and place them on the risk quadrant",
        maxTokens: 9000,
        schema: { type: "object", properties: { items: PLACE_SCHEMA.properties.items }, required: ["items"] },
        system:
          "You keep Afrilens Consulting's Kenya 2027 Electoral Risk Observatory and are screening its points again under stricter rules: keep only what changes the electoral risk environment, and place it precisely. " +
          "A high volume of rallies and rhetoric is not instability. Never invent a fact.",
        user: `THE EIGHT RISKS\n${RISKS.map((r) => `${r.id}: ${r.label}`).join("\n")}\n\nPLACEMENT\n${PLACE_RULES}\n\nPOINTS TO SCREEN\n${withSig.map(({ r, sig }, i) => `#${i + 1} ${r.day} (${r.source}) [signals: ${sig.join(", ")}] ${r.title} — ${r.detail}`).join("\n")}`,
      }).catch(() => null)
    )?.data;
    if (!out) return { removed, kept, left: rows.length - removed };
    const byN = new Map(list<Record<string, unknown>>(out.items).filter((x) => x && typeof x === "object").map((x) => [Number(x.n), x]));
    for (const [i, { r }] of withSig.entries()) {
      const x = byN.get(i + 1);
      const px = Number(x?.x), py = Number(x?.y);
      if (!x || !x.keep || clean(x.duplicate_of) || !Number.isFinite(px) || !Number.isFinite(py)) {
        await drop(r.id);
        continue;
      }
      await env.DB.prepare("UPDATE election_risk_points SET x = ?, y = ?, risk = ?, theme = ?, kind = ?, why = ?, screened = 1, updated_at = ? WHERE id = ?")
        .bind(clamp(px), clamp(py), pick(x.risk as RiskId, RISK_IDS, r.risk as RiskId), pick(x.theme, THEMES, r.theme as Theme), pick(x.kind, ["statement", "development"] as const, r.kind as "statement"), clean(x.why, 220) || r.why, now(), r.id)
        .run();
      kept++;
    }
  }
  await markStale(env, [...new Set(rows.map((r) => r.day.slice(0, 7)))]);
  const left = (await env.DB.prepare("SELECT COUNT(*) AS n FROM election_risk_points WHERE status = 'kept' AND approved = 0 AND edited = 0 AND screened = 0 AND ref NOT LIKE 'e:%'").first<{ n: number }>())?.n ?? 0;
  return { removed, kept, left };
}

// ── Editing ─────────────────────────────────────────────────────────────

export const POINT_FIELDS = ["title", "detail", "day", "kind", "theme", "risk", "x", "y", "why", "confidence", "verified", "source", "approved"];

/**
 * One field of a point as the analyst corrected it. A development's every field can change; an incident's details
 * belong to the incident log, so only where it sits (risk, x, y, why) is set here. Returns false when nothing fits.
 */
export async function editRiskPoint(env: Env, id: string, field: string, raw: string): Promise<boolean> {
  await ensureRiskStore(env);
  const v = String(raw).replace(/ /g, " ").trim();
  let col: string | null = null;
  let val: string | number | null = null;
  switch (field) {
    case "title": [col, val] = ["title", v.slice(0, 160)]; if (!val) return false; break;
    case "detail": [col, val] = ["detail", v.slice(0, 800)]; break;
    case "why": [col, val] = ["why", v.slice(0, 300)]; break;
    case "source": [col, val] = ["source", v.slice(0, 120)]; break;
    case "day": {
      const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : (() => { const t = Date.parse(`${v} UTC`); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : ""; })();
      if (!d) return false;
      [col, val] = ["day", d];
      break;
    }
    case "kind": if (!["statement", "development"].includes(v.toLowerCase())) return false; [col, val] = ["kind", v.toLowerCase()]; break;
    case "theme": { const t = THEMES.find((x) => x === v || THEME_LABEL[x].toLowerCase() === v.toLowerCase()); if (!t || t === "incident") return false; [col, val] = ["theme", t]; break; }
    case "risk": { const r = RISKS.find((x) => x.id === v || x.short.toLowerCase() === v.toLowerCase() || x.label.toLowerCase() === v.toLowerCase()); if (!r) return false; [col, val] = ["risk", r.id]; break; }
    case "x": case "y": { const n = Number(v.replace(",", ".")); if (!Number.isFinite(n)) return false; [col, val] = [field, clamp(n)]; break; }
    case "confidence": { const c = CONFIDENCE.find((x) => x.toLowerCase() === v.toLowerCase()); if (!c) return false; [col, val] = ["confidence", c]; break; }
    case "verified": [col, val] = ["verified", /^(yes|true|verified|1)$/i.test(v) ? 1 : 0]; break;
    case "approved": [col, val] = ["approved", /^(yes|true|approved|1)$/i.test(v) ? 1 : 0]; break;
    default: return false;
  }
  if (id.startsWith("inc-")) {
    if (!["risk", "x", "y", "why"].includes(col)) return false;
    if (col === "x") val = Math.min(Number(val), 4.8);
    if (col === "y") val = Math.max(Number(val), 5.2);
    const eid = id.slice(4);
    const e = (await env.DB.prepare("SELECT data FROM election_incidents WHERE id = ?").bind(eid).first<{ data: string }>().catch(() => null))?.data;
    const ev = e ? (JSON.parse(e) as ElEvent) : null;
    const base = ev ? defaultPoint(ev) : null;
    await env.DB.prepare(
      "INSERT INTO election_risk_points (id, ref, kind, theme, day, title, detail, risk, x, y, why, confidence, verified, source, url, status, edited, created_at, updated_at) VALUES (?,?,'incident','incident',?,?,'',?,?,?,'', 'Medium',0,'','','kept',1,?,?) ON CONFLICT(ref) DO NOTHING"
    )
      .bind(newId(), `e:${eid}`, ev?.day ?? now().slice(0, 10), ev?.title.slice(0, 140) ?? "", base?.risk ?? "violence", base?.x ?? 4, base?.y ?? 6, now(), now())
      .run();
    await env.DB.prepare(`UPDATE election_risk_points SET ${col} = ?, edited = 1, updated_at = ? WHERE ref = ?`).bind(val, now(), `e:${eid}`).run();
    if (ev) await markStale(env, [ev.day.slice(0, 7)]);
    return true;
  }
  const before = await env.DB.prepare("SELECT day FROM election_risk_points WHERE id = ?").bind(id).first<{ day: string }>();
  if (!before) return false;
  // A correction is the analyst's review: the point is approved with it (unless the edit is the approval itself).
  await env.DB.prepare(`UPDATE election_risk_points SET ${col} = ?, ${col === "approved" ? "" : "approved = 1, "}edited = 1, updated_at = ? WHERE id = ?`).bind(val, now(), id).run();
  await markStale(env, [before.day.slice(0, 7), ...(col === "day" ? [String(val).slice(0, 7)] : [])]);
  return true;
}

/** Approves every statement and development still waiting, in a span. */
export async function approveAll(env: Env, from: string, to: string): Promise<number> {
  await ensureRiskStore(env);
  const rows = (await env.DB.prepare("SELECT id, day FROM election_risk_points WHERE status = 'kept' AND approved = 0 AND ref NOT LIKE 'e:%' AND day >= ? AND day <= ?").bind(from, to).all<{ id: string; day: string }>()).results ?? [];
  if (!rows.length) return 0;
  await env.DB.prepare("UPDATE election_risk_points SET approved = 1, updated_at = ? WHERE status = 'kept' AND approved = 0 AND ref NOT LIKE 'e:%' AND day >= ? AND day <= ?").bind(now(), from, to).run();
  await markStale(env, [...new Set(rows.map((r) => r.day.slice(0, 7)))]);
  return rows.length;
}

/** Developments the analyst removed: off the quadrant for good (their coverage is not read again). */
export async function removeRiskPoints(env: Env, ids: string[]): Promise<number> {
  await ensureRiskStore(env);
  let n = 0;
  for (const id of ids) {
    const r = await env.DB.prepare("SELECT day FROM election_risk_points WHERE id = ? AND ref NOT LIKE 'e:%'").bind(id).first<{ day: string }>();
    if (!r) continue;
    await env.DB.prepare("UPDATE election_risk_points SET status = 'removed', updated_at = ? WHERE id = ?").bind(now(), id).run();
    await markStale(env, [r.day.slice(0, 7)]);
    n++;
  }
  return n;
}

/** Adds a development the collection missed. */
export async function addRiskPoint(env: Env, p: { day: string; kind: string; theme: string; title: string; detail: string; risk: string; x: number; y: number; source?: string; url?: string; verified?: boolean }): Promise<string> {
  await ensureRiskStore(env);
  const id = newId();
  await env.DB.prepare(
    "INSERT INTO election_risk_points (id, ref, kind, theme, day, title, detail, risk, x, y, why, confidence, verified, source, url, status, edited, approved, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,'Added by the analyst.','High',?,?,?,'kept',1,1,?,?)"
  )
    .bind(id, `m:${id}`, pick(p.kind, ["statement", "development"] as const, "development"), pick(p.theme, THEMES, "process"), p.day, clean(p.title, 160), clean(p.detail, 800), pick(p.risk as RiskId, RISK_IDS, "iebc"), clamp(p.x), clamp(p.y), p.verified === false ? 0 : 1, clean(p.source, 120), clean(p.url, 500), now(), now())
    .run();
  await markStale(env, [p.day.slice(0, 7)]);
  return id;
}

// ── The monthly reading ─────────────────────────────────────────────────

export async function monthReadings(env: Env, months: string[]): Promise<MonthReading[]> {
  await ensureRiskStore(env);
  if (!months.length) return [];
  const rows = (await env.DB.prepare(`SELECT * FROM election_risk_months WHERE month IN (${months.map(() => "?").join(",")})`).bind(...months).all<{ month: string; headline: string; paragraphs: string; edited: number; written_at: string | null }>()).results ?? [];
  return months.map((m) => {
    const r = rows.find((x) => x.month === m);
    let paragraphs: string[] = [];
    try {
      paragraphs = r ? (JSON.parse(r.paragraphs) as string[]) : [];
    } catch {
      /* none */
    }
    return { month: m, headline: r?.headline ?? "", paragraphs, writtenAt: r?.written_at ?? null, edited: !!r?.edited };
  });
}

/** The analyst's correction of a month's reading: "headline" or a paragraph number. */
export async function editMonthReading(env: Env, month: string, part: string, raw: string): Promise<boolean> {
  if (!/^\d{4}-\d{2}$/.test(month)) return false;
  const [cur] = await monthReadings(env, [month]);
  const v = String(raw).replace(/ /g, " ").trim().slice(0, 3000);
  if (part === "headline") cur.headline = v;
  else {
    const k = Number(part);
    if (!Number.isInteger(k) || k < 0 || k > cur.paragraphs.length) return false;
    cur.paragraphs[k] = v;
    cur.paragraphs = cur.paragraphs.filter((p) => p.trim());
  }
  await env.DB.prepare("INSERT INTO election_risk_months (month, headline, paragraphs, stale, edited, written_at) VALUES (?,?,?,0,1,?) ON CONFLICT(month) DO UPDATE SET headline = excluded.headline, paragraphs = excluded.paragraphs, edited = 1, stale = 0").bind(month, cur.headline, JSON.stringify(cur.paragraphs), now()).run();
  return true;
}

const MONTH_SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string", description: "the month's risk picture in at most 14 words" },
    paragraphs: {
      type: "array",
      items: { type: "string" },
      description:
        "exactly 3 paragraphs of 80 to 130 words: (1) how the quadrant looks: where the month's points concentrate, which quadrants and which of the eight risks carry them, the outliers; (2) what it means: whether this is a noisy election or a deteriorating one, which institutions are gaining or losing credibility, where competition is becoming coercion; (3) what moved against the month before and what to watch next month",
    },
  },
  required: ["headline", "paragraphs"],
};

/** Writes (or rewrites) a month's reading of the quadrant from its points. */
export async function writeMonthReading(env: Env, month: string, style = ""): Promise<MonthReading | null> {
  await ensureRiskStore(env);
  const from = monthStart(`${month}-01`, 1);
  const to = monthEnd(month);
  const pts = await resolvePoints(env, from, to);
  const cur = pts.filter((p) => p.day.startsWith(month));
  const prevMonth = monthStart(`${month}-01`, 1).slice(0, 7);
  const prev = pts.filter((p) => p.day.startsWith(prevMonth));
  const [prevReading] = await monthReadings(env, [prevMonth]);
  const sum = (ps: RiskPoint[]) => {
    const s = monthSummary(ps)[0];
    return s ? `${s.n} points; centre at ${s.x.toFixed(1)} institutional, ${s.y.toFixed(1)} security; ${QUADRANTS.map((q) => `${q.name} ${s.by[q.id]}`).join(", ")}` : "no points";
  };
  const line = (p: RiskPoint) => `${p.day} · ${quadrantOf(p.x, p.y).toUpperCase()} (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) · ${p.theme === "incident" ? "incident" : THEME_LABEL[p.theme as Theme] ?? p.kind} · ${RISK_BY_ID[p.risk]?.short} · ${p.verified ? "verified" : "unverified"} · ${p.title}: ${p.detail.slice(0, 180)}`;
  const user =
    `MONTH ${month}\nQUADRANTS: ${QUADRANTS.map((q) => `${q.id.toUpperCase()} ${q.name} (${q.title})`).join("; ")}. x = political and institutional destabilisation, y = security escalation, split at 5.\n` +
    `THIS MONTH: ${sum(cur)}\nPREVIOUS MONTH (${prevMonth}): ${sum(prev)}${prevReading?.headline ? `; read then as: ${prevReading.headline}` : ""}\n\nTHE MONTH'S POINTS\n${cur.map(line).join("\n") || "(none)"}`;
  const out = (
    await callStructured<{ headline: string; paragraphs: unknown }>(env, {
      role: "analyst",
      feature: "reports",
      toolName: "read_the_quadrant_month",
      toolDescription: "Write the month's reading of the electoral risk quadrant",
      maxTokens: 2500,
      schema: MONTH_SCHEMA,
      system:
        "You write the monthly reading of Afrilens Consulting's Kenya 2027 electoral risk quadrant for security managers, diplomats and investors: what the month's shape is and what it means, not a list of events. " +
        "Sharp, economical British English; estimative language where you judge; ground every fact in the points given and never invent one." +
        style,
      user,
    }).catch(() => null)
  )?.data;
  const paragraphs = list<string>(out?.paragraphs).map((p) => clean(p)).filter(Boolean).slice(0, 4);
  if (!out || !paragraphs.length) return null;
  const r: MonthReading = { month, headline: clean(out.headline, 200), paragraphs, writtenAt: now(), edited: false };
  await env.DB.prepare("INSERT INTO election_risk_months (month, headline, paragraphs, stale, edited, written_at) VALUES (?,?,?,0,0,?) ON CONFLICT(month) DO UPDATE SET headline = excluded.headline, paragraphs = excluded.paragraphs, stale = 0, edited = 0, written_at = excluded.written_at")
    .bind(month, r.headline, JSON.stringify(r.paragraphs), r.writtenAt)
    .run();
  return r;
}

// ── Keeping it current ──────────────────────────────────────────────────

export interface RiskStatus {
  from: string;
  to: string;
  months: { month: string; points: number; incidents: number; developments: number; read: boolean; stale: boolean }[];
  unread: number;
  /** Statements and developments waiting for the analyst's approval. */
  pending: number;
}

/** The last three calendar months (the current one included). */
export const observatorySpan = (today = now().slice(0, 10)) => ({ from: monthStart(today, 2), to: today });

export async function riskStatus(env: Env): Promise<RiskStatus> {
  await ensureRiskStore(env);
  const { from, to } = observatorySpan();
  const pts = await resolvePoints(env, from, to, undefined, { pending: true });
  const ms = monthSummary(pts).map((s) => s.month);
  const all = [...new Set([...ms, from.slice(0, 7), monthStart(to, 1).slice(0, 7), to.slice(0, 7)])].sort();
  const readings = await env.DB.prepare(`SELECT month, stale, written_at FROM election_risk_months`).all<{ month: string; stale: number; written_at: string | null }>();
  const c = await candidates(env, from, to, 0);
  return {
    from,
    to,
    months: all.map((m) => {
      const r = (readings.results ?? []).find((x) => x.month === m);
      const p = pts.filter((x) => x.day.startsWith(m));
      return { month: m, points: p.length, incidents: p.filter((x) => x.theme === "incident").length, developments: p.filter((x) => x.theme !== "incident").length, read: !!r?.written_at, stale: !r?.written_at || !!r?.stale };
    }),
    // Coverage not yet read, and points still to be screened again under the refined selection.
    unread: c.remaining + c.list.length + ((await env.DB.prepare("SELECT COUNT(*) AS n FROM election_risk_points WHERE status = 'kept' AND approved = 0 AND edited = 0 AND screened = 0 AND ref NOT LIKE 'e:%'").first<{ n: number }>())?.n ?? 0),
    pending: pts.filter((p) => p.pending).length,
  };
}

/**
 * One step of filling and keeping the observatory current: once, the feeds and three months of archive are read
 * again under the wider coverage rules; then a batch of unread coverage is read into the quadrant; when nothing is
 * left to read, one month whose points changed gets a new reading (the analyst's own edits to a reading stand).
 */
export async function riskStep(env: Env, opts: { max?: number; style?: string; force?: boolean } = {}): Promise<{ refresh: RiskRefresh; wrote: string | null; status: RiskStatus }> {
  await ensureRiskStore(env);
  const { from, to } = observatorySpan();
  await recollectOnce(env, KE_WATCH, "risk_recollect_2026_12_15", 24 * 80, 3).catch(() => null);
  // Points kept before the refined selection are screened again first (a batch a step, until none is left).
  const re = await rescreenPending(env, opts.max ?? 60).catch(() => ({ removed: 0, kept: 0, left: 0 }));
  if (re.removed || re.kept) console.log(`[election-risk] screened again: ${re.kept} kept, ${re.removed} removed, ${re.left} left`);
  const refresh = re.left ? { read: 0, kept: 0, incidentsPlaced: 0, remaining: 1 } : await refreshRiskPoints(env, { from, to, max: opts.max ?? 60 });
  let wrote: string | null = null;
  // Monthly readings are no longer written (15 Dec 2026): the page's introduction carries the interpretation.
  if (opts.force && refresh.remaining === 0) {
    const stale = (await env.DB.prepare("SELECT month FROM election_risk_months WHERE (stale = 1 OR written_at IS NULL) AND edited = 0 AND month >= ? ORDER BY month").bind(from.slice(0, 7)).all<{ month: string }>()).results ?? [];
    const month = stale[0]?.month;
    if (month) wrote = (await writeMonthReading(env, month, opts.style ?? "")) ? month : null;
  }
  return { refresh, wrote, status: await riskStatus(env) };
}
