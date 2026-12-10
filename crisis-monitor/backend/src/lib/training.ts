import type { Env } from "../bindings";
import { all, first, nowIso, run } from "../db";
import { newId } from "../ids";
import { asTaxonomyCode, TAXONOMY_BY_CODE } from "./incidentTaxonomy";
import { AFRICA_GEO_COUNTRIES, resolveCountryCode } from "./africaGeo";

/**
 * Training: how the Lens learns from the people who use it.
 *
 * A lesson is one thing an analyst has taught it. Lessons come two ways:
 *  - by correction, automatically: moving a misplaced incident teaches where that place is; removing one teaches what
 *    is not an incident; approving, rejecting or editing a row in the daily review teaches what to keep, what to drop,
 *    and the right category, place and date;
 *  - by hand, on the Training page: a place name and where it is, a rule in plain words, a worked example, a keyword
 *    to watch for, or a source to trust less (or not read at all).
 *
 * What the Lens does with them:
 *  - place lessons are looked up before any gazetteer or geocoder, so a corrected place is never misplaced again;
 *  - rules and examples are given to the AI coder with every article, those for the article's country first;
 *  - keywords get an article read; muted sources are skipped and low-rated ones counted as weaker evidence.
 * Every lesson can be switched off or deleted; switching off stops its use at once. Nothing is ever retrained
 * silently: each lesson is visible, attributed and counted ("used 14 times").
 *
 * And the dataset: every reviewed incident and every correction, exported as labelled examples (JSON Lines) to train
 * Afrilens's own model later.
 */

export type LessonKind = "place" | "rule" | "example" | "not_incident" | "keyword" | "source";
export const LESSON_KINDS: { kind: LessonKind; label: string; help: string }[] = [
  { kind: "place", label: "Place", help: "A place name and where it is: the Lens will put reports naming it there." },
  { kind: "rule", label: "Rule", help: "An instruction in plain words for the AI coder (\"In Kenya, 'goons' are hired political thugs: code as POL\")." },
  { kind: "example", label: "Worked example", help: "A headline or passage and how it should be coded (category, place, date)." },
  { kind: "not_incident", label: "Not an incident", help: "A headline or passage that looks like an incident but is not, so similar items are rejected." },
  { kind: "keyword", label: "Keyword", help: "A word or phrase that should always get an item read, with its category." },
  { kind: "source", label: "Source rating", help: "Trust a source less, more, or not read it at all." },
];

export interface Lesson {
  id: string;
  kind: LessonKind;
  country: string | null;
  /** The name, phrase, headline or domain the lesson is about. */
  subject: string;
  /** What it teaches: a category, a place and point, a rule, a rating. */
  detail: Record<string, unknown>;
  note: string | null;
  origin: "correction" | "manual";
  authorId: string | null;
  authorName: string | null;
  active: boolean;
  uses: number;
  createdAt: string;
}

const ready = new WeakSet<object>();
export async function ensureTrainingTable(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS training_lessons (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, country TEXT, subject TEXT NOT NULL, subject_key TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '{}',
        note TEXT, origin TEXT NOT NULL DEFAULT 'manual', author_id TEXT, author_name TEXT, active INTEGER NOT NULL DEFAULT 1, uses INTEGER NOT NULL DEFAULT 0,
        ref TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`
    ),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_training_kind ON training_lessons (kind, active)`),
    env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_training_subject ON training_lessons (kind, COALESCE(country, ''), subject_key)`),
  ]);
  ready.add(env.DB);
}

export const keyOf = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

interface Row {
  id: string; kind: LessonKind; country: string | null; subject: string; detail: string; note: string | null; origin: string;
  author_id: string | null; author_name: string | null; active: number; uses: number; created_at: string;
}
const toLesson = (r: Row): Lesson => ({
  id: r.id, kind: r.kind, country: r.country, subject: r.subject, detail: safe(r.detail), note: r.note, origin: r.origin === "correction" ? "correction" : "manual",
  authorId: r.author_id, authorName: r.author_name, active: !!r.active, uses: r.uses, createdAt: r.created_at,
});
function safe(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Adds a lesson, or updates the one already taught about the same thing (same kind, country and subject). */
export async function teach(
  env: Env,
  l: { kind: LessonKind; country?: string | null; subject: string; detail?: Record<string, unknown>; note?: string | null; origin?: "correction" | "manual"; authorId?: string | null; authorName?: string | null; ref?: string | null }
): Promise<Lesson | null> {
  await ensureTrainingTable(env);
  const subject = l.subject.trim().slice(0, 600);
  if (subject.length < 2) return null;
  const country = l.country ? resolveCountryCode(l.country) ?? (AFRICA_GEO_COUNTRIES[l.country.toUpperCase()] ? l.country.toUpperCase() : null) : null;
  const now = nowIso();
  const key = keyOf(subject).slice(0, 300);
  const existing = await first<{ id: string }>(env.DB, `SELECT id FROM training_lessons WHERE kind = ? AND COALESCE(country, '') = ? AND subject_key = ?`, [l.kind, country ?? "", key]);
  const id = existing?.id ?? newId();
  await run(
    env.DB,
    existing
      ? `UPDATE training_lessons SET subject = ?, detail = ?, note = COALESCE(?, note), origin = ?, author_id = ?, author_name = ?, active = 1, ref = COALESCE(?, ref), updated_at = ? WHERE id = ?`
      : `INSERT INTO training_lessons (subject, detail, note, origin, author_id, author_name, ref, updated_at, id, kind, country, subject_key, created_at, active, uses) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,0)`,
    existing
      ? [subject, JSON.stringify(l.detail ?? {}), l.note ?? null, l.origin ?? "manual", l.authorId ?? null, l.authorName ?? null, l.ref ?? null, now, id]
      : [subject, JSON.stringify(l.detail ?? {}), l.note ?? null, l.origin ?? "manual", l.authorId ?? null, l.authorName ?? null, l.ref ?? null, now, id, l.kind, country, key, now]
  );
  cache = null;
  const r = await first<Row>(env.DB, `SELECT * FROM training_lessons WHERE id = ?`, [id]);
  return r ? toLesson(r) : null;
}

export async function listLessons(env: Env, opts: { kind?: string | null; country?: string | null; q?: string | null; limit?: number } = {}): Promise<Lesson[]> {
  await ensureTrainingTable(env);
  const where: string[] = [];
  const ps: unknown[] = [];
  if (opts.kind) (where.push("kind = ?"), ps.push(opts.kind));
  if (opts.country) (where.push("country = ?"), ps.push(opts.country));
  if (opts.q) (where.push("(subject LIKE ? OR note LIKE ? OR detail LIKE ?)"), ps.push(`%${opts.q}%`, `%${opts.q}%`, `%${opts.q}%`));
  const rows = await all<Row>(env.DB, `SELECT * FROM training_lessons ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY updated_at DESC LIMIT ?`, [...ps, Math.min(2000, opts.limit ?? 500)]);
  return rows.map(toLesson);
}

export async function setLessonActive(env: Env, id: string, active: boolean): Promise<boolean> {
  await ensureTrainingTable(env);
  const r = await env.DB.prepare(`UPDATE training_lessons SET active = ?, updated_at = ? WHERE id = ?`).bind(active ? 1 : 0, nowIso(), id).run();
  cache = null;
  return (r.meta?.changes ?? 0) > 0;
}

export async function deleteLesson(env: Env, id: string, by: { userId: string; admin: boolean }): Promise<boolean> {
  await ensureTrainingTable(env);
  // Anyone may delete what they taught; admins may delete any lesson.
  const r = by.admin
    ? await env.DB.prepare(`DELETE FROM training_lessons WHERE id = ?`).bind(id).run()
    : await env.DB.prepare(`DELETE FROM training_lessons WHERE id = ? AND author_id = ?`).bind(id, by.userId).run();
  cache = null;
  return (r.meta?.changes ?? 0) > 0;
}

/* ── Applying lessons ─────────────────────────────────────────────────────────────────────────────────────────── */

interface Active {
  places: Map<string, { id: string; country: string | null; lat: number; lon: number; label: string; admin1: string | null }[]>;
  rules: Lesson[];
  examples: Lesson[];
  notIncidents: Lesson[];
  keywords: Lesson[];
  sources: Map<string, { id: string; rating: string }>;
  loadedAt: number;
}
let cache: Active | null = null;
const uses = new Map<string, number>();

/** The active lessons, read at most once a minute. */
let cacheFor: object | null = null;
export async function activeLessons(env: Env): Promise<Active> {
  if (cache && cacheFor === env.DB && Date.now() - cache.loadedAt < 60_000) return cache;
  cacheFor = env.DB;
  await ensureTrainingTable(env);
  const rows = (await all<Row>(env.DB, `SELECT * FROM training_lessons WHERE active = 1 ORDER BY updated_at DESC LIMIT 5000`)).map(toLesson);
  const places = new Map<string, { id: string; country: string | null; lat: number; lon: number; label: string; admin1: string | null }[]>();
  const sources = new Map<string, { id: string; rating: string }>();
  for (const l of rows) {
    if (l.kind === "place") {
      const lat = Number(l.detail.lat), lon = Number(l.detail.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const k = keyOf(l.subject);
      const list = places.get(k) ?? [];
      list.push({ id: l.id, country: l.country, lat, lon, label: String(l.detail.label ?? l.subject), admin1: typeof l.detail.admin1 === "string" ? l.detail.admin1 : null });
      places.set(k, list);
    }
    if (l.kind === "source") sources.set(l.subject.toLowerCase().replace(/^www\./, ""), { id: l.id, rating: String(l.detail.rating ?? "low") });
  }
  cache = {
    places,
    rules: rows.filter((l) => l.kind === "rule"),
    examples: rows.filter((l) => l.kind === "example"),
    notIncidents: rows.filter((l) => l.kind === "not_incident"),
    keywords: rows.filter((l) => l.kind === "keyword"),
    sources,
    loadedAt: Date.now(),
  };
  return cache;
}

const used = (id: string) => uses.set(id, (uses.get(id) ?? 0) + 1);

/** Writes the use counts gathered since the last call (each tick). */
export async function flushLessonUses(env: Env): Promise<void> {
  if (!uses.size) return;
  const items = [...uses];
  uses.clear();
  await ensureTrainingTable(env);
  for (let i = 0; i < items.length; i += 50) await env.DB.batch(items.slice(i, i + 50).map(([id, n]) => env.DB.prepare(`UPDATE training_lessons SET uses = uses + ? WHERE id = ?`).bind(n, id)));
}

/** A place an analyst has taught, for a name in a country (or taught for any country). */
export async function taughtPlace(env: Env, name: string | null | undefined, country: string | null): Promise<{ lat: number; lon: number; label: string; admin1: string | null; country: string | null } | null> {
  if (!name) return null;
  const list = (await activeLessons(env)).places.get(keyOf(name));
  if (!list?.length) return null;
  // Only a lesson for this country (or for no country in particular): a name taught in Yemen says nothing of Libya.
  const hit = list.find((p) => p.country === country) ?? list.find((p) => !p.country) ?? null;
  if (!hit) return null;
  used(hit.id);
  return { lat: hit.lat, lon: hit.lon, label: hit.label, admin1: hit.admin1, country: hit.country };
}

/** A source an analyst has rated: "muted" (not read), "low", "high", or null. */
export async function taughtSourceRating(env: Env, domain: string | null | undefined): Promise<string | null> {
  if (!domain) return null;
  const s = (await activeLessons(env)).sources.get(domain.toLowerCase().replace(/^www\./, ""));
  if (!s) return null;
  used(s.id);
  return s.rating;
}

/** The words analysts have asked to be watched for. */
export async function taughtKeywords(env: Env): Promise<string[]> {
  return (await activeLessons(env)).keywords.map((k) => k.subject);
}

const words = (s: string) => new Set(keyOf(s).split(" ").filter((w) => w.length > 3));
function overlap(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n;
}

/**
 * What the coder is told from the lessons, for one article: every rule (its country's first, at most 40), and the
 * worked examples and not-an-incident examples most like the article (at most 8 of each). Empty when nothing applies.
 */
export async function lessonsForArticle(env: Env, article: { title: string; text: string }, countryHint: string | null = null): Promise<string> {
  const a = await activeLessons(env);
  if (!a.rules.length && !a.examples.length && !a.notIncidents.length) return "";
  const text = `${article.title} ${article.text.slice(0, 3000)}`;
  const mine = words(text);
  const named = new Set(Object.entries(AFRICA_GEO_COUNTRIES).filter(([, c]) => text.includes(c.name)).map(([code]) => code));
  if (countryHint) named.add(countryHint);
  const relevant = (l: Lesson) => !l.country || named.has(l.country);
  const rules = a.rules.filter(relevant).sort((x, y) => Number(!!y.country) - Number(!!x.country)).slice(0, 40);
  const rank = (list: Lesson[]) =>
    list
      .filter(relevant)
      .map((l) => ({ l, s: overlap(mine, words(l.subject)) }))
      .filter((x) => x.s >= 2)
      .sort((x, y) => y.s - x.s)
      .slice(0, 8)
      .map((x) => x.l);
  const examples = rank(a.examples);
  const nots = rank(a.notIncidents);
  for (const l of [...rules, ...examples, ...nots]) used(l.id);
  if (!rules.length && !examples.length && !nots.length) return "";
  const country = (c: string | null) => (c ? ` [${AFRICA_GEO_COUNTRIES[c]?.name ?? c}]` : "");
  const parts: string[] = ["LESSONS FROM AFRILENS ANALYSTS. These correct earlier mistakes; follow them where they apply, over the general rules above."];
  if (rules.length) parts.push("Rules:\n" + rules.map((r) => `- ${r.subject}${country(r.country)}`).join("\n"));
  if (examples.length)
    parts.push(
      "Worked examples (how analysts coded similar reports):\n" +
        examples
          .map((e) => {
            const d = e.detail;
            const cat = asTaxonomyCode(d.category);
            const bits = [cat ? `category ${cat} (${TAXONOMY_BY_CODE[cat].label})` : null, d.place ? `place ${d.place}` : null, d.country ? `country ${d.country}` : null, d.note ? String(d.note) : null, e.note].filter(Boolean);
            return `- "${e.subject.slice(0, 300)}"${country(e.country)} → ${bits.join("; ")}`;
          })
          .join("\n")
    );
  if (nots.length) parts.push("Not incidents (analysts removed reports like these; reject similar ones):\n" + nots.map((n) => `- "${n.subject.slice(0, 300)}"${country(n.country)}${n.note ? ` (${n.note})` : ""}`).join("\n"));
  return parts.join("\n\n");
}

/* ── The dataset ──────────────────────────────────────────────────────────────────────────────────────────────── */

/**
 * Labelled examples for training a model, as JSON Lines: every row reviewed in the daily review (kept → its final
 * coding; rejected → "not an incident"), every incident moved or removed on the map, and every lesson. Source text is
 * the headline, the summary and the quoted passage the Lens kept (not whole articles).
 */
export async function exportDataset(env: Env, since: string | null): Promise<string> {
  await ensureTrainingTable(env);
  const lines: string[] = [];
  const from = since ?? "2000-01-01";
  try {
    const staged = await all<{ id: string; status: string; row_json: string; source_url: string | null; source_title: string | null; quote: string | null; reviewed_at: string | null }>(
      env.DB,
      `SELECT id, status, row_json, source_url, source_title, quote, reviewed_at FROM incident_staging WHERE status IN ('approved', 'rejected', 'pushed') AND COALESCE(reviewed_at, created_at) >= ? LIMIT 20000`,
      [from]
    );
    for (const s of staged) {
      const row = safe(s.row_json);
      lines.push(
        JSON.stringify({
          type: "review",
          id: s.id,
          input: { headline: s.source_title, passage: s.quote, url: s.source_url },
          label: s.status === "rejected" ? { incident: false } : { incident: true, date: row.date, country: row.country, province: row.province, place: row.precise_location ?? row.city, lat: row.latitude, lon: row.longitude, sector: row.sector, actor: row.actor, tactic: row.tactic, details: row.details, deaths: row.civilian_death_unknown ?? null },
          reviewedAt: s.reviewed_at,
        })
      );
    }
  } catch {
    // no review table yet
  }
  try {
    const moved = await all<{ id: string; headline: string | null; country_code: string; manual_lat: number | null; manual_lon: number | null; manual_label: string | null; status: string; updated_at: string }>(
      env.DB,
      `SELECT id, headline, country_code, manual_lat, manual_lon, manual_label, status, updated_at FROM escalation_incidents WHERE (manual_lat IS NOT NULL OR status = 'dismissed') AND updated_at >= ? LIMIT 20000`,
      [from]
    );
    for (const m of moved)
      lines.push(
        JSON.stringify({
          type: m.status === "dismissed" ? "removed_incident" : "moved_incident",
          id: m.id,
          input: { headline: m.headline },
          label: m.status === "dismissed" ? { incident: false } : { incident: true, country: m.country_code, place: m.manual_label, lat: m.manual_lat, lon: m.manual_lon },
          at: m.updated_at,
        })
      );
  } catch {
    // no incident table yet
  }
  for (const l of await listLessons(env, { limit: 2000 })) lines.push(JSON.stringify({ type: "lesson", kind: l.kind, country: l.country, input: l.subject, label: l.detail, note: l.note, active: l.active, at: l.createdAt }));
  return lines.join("\n") + (lines.length ? "\n" : "");
}
