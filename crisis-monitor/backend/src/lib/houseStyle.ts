import type { Env } from "../bindings";
import { newId } from "../ids";
import { callStructured } from "./llm";

/**
 * House style (14 Dec 2026): the platform learns how the analyst writes.
 *
 * Two kinds of lesson: the analyst's own rewrites (every save of a report on the page keeps what the machine wrote and
 * what the analyst made of it) and articles the analyst admires (pasted, linked or uploaded in the style library).
 * From these a short house style guide is distilled by the AI and given to every writer: the weekly and monthly
 * analysis, the daily digest and the scenario studies. Exemplars teach style only, never facts.
 * The analyst's preferences that are not words (the order of a report's sections) are kept too.
 */

export type StyleKind = "edit" | "article";
export interface StyleExample {
  id: string;
  kind: StyleKind;
  product: string;
  title: string;
  url: string | null;
  before_text: string | null;
  after_text: string;
  words: number;
  created_at: string;
  created_by: string | null;
}
export interface StyleGuide {
  guide: string;
  prefs: { sectionOrder?: string[]; electionOrder?: string[];
  /** The analyst's election section order under the layout of 15 December 2026. */
  electionOrder2?: string[]; electionRejected?: string[];
  /**
   * The structure learned from the analyst's last edited report, for the next one (16 Dec 2026): the sections they
   * added from a prompt (written again for the new period), the sections they hid, the headings they rewrote; for the
   * election analysis and for the weekly and monthly reports.
   */
  electionCustom?: { prompt: string; mode: string }[]; electionHidden?: string[]; electionHeadings?: Record<string, { kicker?: string; title?: string; lead?: string }>;
  reportCustom?: { prompt: string; mode: string }[]; reportHidden?: string[]; reportHeadings?: Record<string, { kicker?: string; title?: string; lead?: string }> };
  updated_at: string | null;
  learned_from: { edits: number; articles: number };
}

let ready = false;
export async function ensureStyleTables(env: Env): Promise<void> {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS style_examples (id TEXT PRIMARY KEY, kind TEXT NOT NULL, product TEXT NOT NULL, title TEXT NOT NULL, url TEXT, before_text TEXT, after_text TEXT NOT NULL, words INTEGER NOT NULL, created_at TEXT NOT NULL, created_by TEXT)"
    ),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS style_examples_kind ON style_examples (kind, created_at)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS style_guide (id TEXT PRIMARY KEY, guide TEXT NOT NULL, prefs TEXT, updated_at TEXT, learned_edits INTEGER, learned_articles INTEGER)"),
  ]);
  ready = true;
}

const words = (t: string) => (t.match(/\S+/g) ?? []).length;
const norm = (t: string) => t.replace(/\s+/g, " ").trim();

/** How different two texts are, 0 (same) to 1, by the words they share. */
export function changeOf(a: string, b: string): number {
  const wa = norm(a).toLowerCase().split(" "), wb = norm(b).toLowerCase().split(" ");
  const bag = new Map<string, number>();
  for (const w of wa) bag.set(w, (bag.get(w) ?? 0) + 1);
  let common = 0;
  for (const w of wb) {
    const n = bag.get(w) ?? 0;
    if (n) {
      common++;
      bag.set(w, n - 1);
    }
  }
  return 1 - (2 * common) / Math.max(1, wa.length + wb.length);
}

/**
 * The analyst's rewrites between two versions of a set of texts (keyed by where they sit): each text the analyst
 * changed in more than a word or two, with what the machine wrote before. New text with no "before" is kept too: it
 * shows how the analyst writes from scratch.
 */
export function rewritesOf(before: Record<string, string>, after: Record<string, string>): { where: string; before: string | null; after: string }[] {
  const out: { where: string; before: string | null; after: string }[] = [];
  for (const [where, a] of Object.entries(after)) {
    const now = norm(a ?? "");
    if (words(now) < 6) continue;
    const was = norm(before[where] ?? "");
    if (was === now) continue;
    if (was && changeOf(was, now) < 0.06) continue;
    out.push({ where, before: was || null, after: now });
  }
  return out;
}

/** Keeps the analyst's rewrites from one save (at most 20), newest first when read. */
export async function recordRewrites(env: Env, product: string, title: string, pairs: { where: string; before: string | null; after: string }[], by: string | null): Promise<number> {
  if (!pairs.length) return 0;
  await ensureStyleTables(env);
  const now = new Date().toISOString();
  const rows = pairs.slice(0, 20).map((p) =>
    env.DB.prepare("INSERT INTO style_examples (id, kind, product, title, url, before_text, after_text, words, created_at, created_by) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(
      newId(),
      "edit",
      product,
      `${title} · ${p.where}`.slice(0, 200),
      null,
      p.before ? p.before.slice(0, 6000) : null,
      p.after.slice(0, 6000),
      words(p.after),
      now,
      by
    )
  );
  await env.DB.batch(rows);
  // Only the latest 400 rewrites are kept.
  await env.DB.prepare("DELETE FROM style_examples WHERE kind = 'edit' AND id NOT IN (SELECT id FROM style_examples WHERE kind = 'edit' ORDER BY created_at DESC LIMIT 400)").run();
  return rows.length;
}

export async function addArticle(env: Env, a: { title: string; text: string; url?: string | null; by: string | null }): Promise<StyleExample> {
  await ensureStyleTables(env);
  const text = a.text.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 40000);
  const row: StyleExample = { id: newId(), kind: "article", product: "any", title: a.title.trim().slice(0, 200) || text.slice(0, 80), url: a.url ?? null, before_text: null, after_text: text, words: words(text), created_at: new Date().toISOString(), created_by: a.by };
  await env.DB.prepare("INSERT INTO style_examples (id, kind, product, title, url, before_text, after_text, words, created_at, created_by) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .bind(row.id, row.kind, row.product, row.title, row.url, null, row.after_text, row.words, row.created_at, row.created_by)
    .run();
  return row;
}

export async function listExamples(env: Env): Promise<StyleExample[]> {
  await ensureStyleTables(env);
  const r = await env.DB.prepare("SELECT * FROM style_examples ORDER BY created_at DESC LIMIT 300").all<StyleExample>();
  return r.results ?? [];
}

export async function deleteExample(env: Env, id: string): Promise<void> {
  await ensureStyleTables(env);
  await env.DB.prepare("DELETE FROM style_examples WHERE id = ?").bind(id).run();
}

export async function getGuide(env: Env): Promise<StyleGuide> {
  await ensureStyleTables(env);
  const r = await env.DB.prepare("SELECT * FROM style_guide WHERE id = 'house'").first<{ guide: string; prefs: string | null; updated_at: string | null; learned_edits: number | null; learned_articles: number | null }>();
  let prefs: StyleGuide["prefs"] = {};
  try {
    prefs = r?.prefs ? JSON.parse(r.prefs) : {};
  } catch {
    prefs = {};
  }
  return { guide: r?.guide ?? "", prefs, updated_at: r?.updated_at ?? null, learned_from: { edits: r?.learned_edits ?? 0, articles: r?.learned_articles ?? 0 } };
}

async function putGuide(env: Env, g: Partial<Pick<StyleGuide, "guide" | "prefs">> & { learned?: { edits: number; articles: number } }): Promise<void> {
  const cur = await getGuide(env);
  await env.DB.prepare(
    "INSERT INTO style_guide (id, guide, prefs, updated_at, learned_edits, learned_articles) VALUES ('house',?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET guide = excluded.guide, prefs = excluded.prefs, updated_at = excluded.updated_at, learned_edits = excluded.learned_edits, learned_articles = excluded.learned_articles"
  )
    .bind(g.guide ?? cur.guide, JSON.stringify({ ...cur.prefs, ...(g.prefs ?? {}) }), new Date().toISOString(), g.learned?.edits ?? cur.learned_from.edits, g.learned?.articles ?? cur.learned_from.articles)
    .run();
}

/** The analyst wrote or corrected the guide by hand. */
export const setGuideText = (env: Env, guide: string) => putGuide(env, { guide: guide.trim().slice(0, 8000) });
/** A preference that is not words: the order the analyst put a report's sections in. */
export const setPrefs = (env: Env, prefs: StyleGuide["prefs"]) => putGuide(env, { prefs });

const LEARN_SCHEMA = {
  type: "object",
  properties: {
    guide: {
      type: "string",
      description:
        "The house style guide: 12 to 25 short imperative rules in plain lines starting with '- ', grouped under a few headings (Voice, Structure, Sentences, Words, Judgements, Things to avoid). Each rule concrete and usable, drawn from the evidence; include a few short phrases the analyst prefers or rejects where the evidence shows them.",
    },
  },
  required: ["guide"],
};

/**
 * Distils the house style guide from the analyst's latest rewrites and the articles in the library, building on the
 * guide as it stands. Called after a save with rewrites, after an article is added, or on demand.
 */
export async function learn(env: Env): Promise<StyleGuide | null> {
  await ensureStyleTables(env);
  const edits = (await env.DB.prepare("SELECT * FROM style_examples WHERE kind = 'edit' ORDER BY created_at DESC LIMIT 40").all<StyleExample>()).results ?? [];
  const arts = (await env.DB.prepare("SELECT * FROM style_examples WHERE kind = 'article' ORDER BY created_at DESC LIMIT 8").all<StyleExample>()).results ?? [];
  const counts = await env.DB.prepare("SELECT SUM(kind = 'edit') AS e, SUM(kind = 'article') AS a FROM style_examples").first<{ e: number | null; a: number | null }>();
  const cur = await getGuide(env);
  if (!edits.length && !arts.length) {
    await putGuide(env, { guide: "", learned: { edits: 0, articles: 0 } });
    return getGuide(env);
  }
  const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}…` : t);
  const user =
    `THE GUIDE AS IT STANDS\n${cur.guide || "(none yet)"}\n\n` +
    `THE ANALYST'S REWRITES (newest first; BEFORE is what the machine wrote, AFTER is what the analyst made of it — the strongest evidence of the house style; where the guide and the rewrites disagree, the rewrites win)\n` +
    (edits.map((e, i) => `#${i + 1} ${e.title}\n${e.before_text ? `BEFORE: ${clip(e.before_text, 900)}\n` : "(written from scratch)\n"}AFTER: ${clip(e.after_text, 900)}`).join("\n\n") || "(none)") +
    `\n\nARTICLES THE ANALYST ADMIRES (learn their craft: structure, voice, how they move from fact to meaning; never their facts)\n` +
    (arts.map((a, i) => `== ${i + 1}. ${a.title}\n${clip(a.after_text, 5000)}`).join("\n\n") || "(none)");
  const r = await callStructured<{ guide: string }>(env, {
    role: "analyst",
    feature: "reports",
    toolName: "write_house_style",
    toolDescription: "Write the house style guide",
    maxTokens: 2500,
    schema: LEARN_SCHEMA,
    system:
      "You are the editor of Afrilens Consulting's intelligence products. From the evidence, write the house style guide that the writers of the weekly and monthly analysis, the daily digest and the scenario studies must follow so that what they write reads as the senior analyst writes. " +
      "Study what the analyst changes: what they cut, what they add, how they restructure sentences and paragraphs, the words they choose and the words they remove, how they phrase judgements, the length and rhythm of sentences, British or American spelling. Study the admired articles for craft. " +
      "Write rules about style and craft only: never facts, names, places, events or figures from the evidence. Keep what still holds from the guide as it stands; drop what the newer evidence contradicts.",
    user,
  }).catch(() => null);
  if (!r?.data?.guide?.trim()) return null;
  await putGuide(env, { guide: r.data.guide.trim().slice(0, 8000), learned: { edits: Number(counts?.e ?? 0), articles: Number(counts?.a ?? 0) } });
  return getGuide(env);
}

/**
 * What every writer is given: the house style guide, a few of the analyst's latest rewrites and a short passage from
 * an admired article. Empty when nothing has been learned yet.
 */
export async function houseStyle(env: Env, product: string): Promise<string> {
  try {
    const g = await getGuide(env);
    const edits = (await env.DB.prepare("SELECT * FROM style_examples WHERE kind = 'edit' AND before_text IS NOT NULL ORDER BY (product = ?) DESC, created_at DESC LIMIT 4").bind(product).all<StyleExample>()).results ?? [];
    const art = await env.DB.prepare("SELECT * FROM style_examples WHERE kind = 'article' ORDER BY created_at DESC LIMIT 1").first<StyleExample>();
    if (!g.guide && !edits.length && !art) return "";
    const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, "")}…` : t);
    return (
      `\n\nHOUSE STYLE — learned from the senior analyst's own edits and the articles they admire. Follow it; where it differs from the general style above, it wins. It teaches style only: never take facts, names or sentences from the examples.\n` +
      (g.guide ? `${g.guide}\n` : "") +
      (edits.length ? `\nHow the analyst rewrites (BEFORE → AFTER):\n${edits.map((e) => `BEFORE: ${clip(e.before_text ?? "", 500)}\nAFTER: ${clip(e.after_text, 500)}`).join("\n\n")}\n` : "") +
      (art ? `\nA passage the analyst admires, for voice and craft only:\n"${clip(art.after_text, 1400)}"\n` : "")
    );
  } catch {
    return "";
  }
}

/** Plain text from a web page: the article's paragraphs, headings and list items. */
export function textOfHtml(html: string): { title: string; text: string } {
  const title = (html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)?.[1] ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form)[\s\S]*?<\/\1>/gi, " ")
    .match(/<(p|h[1-4]|li|blockquote)[^>]*>[\s\S]*?<\/\1>/gi) ?? [];
  const dec = (t: string) =>
    t
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
      .replace(/&ldquo;|&rdquo;/g, '"')
      .replace(/&mdash;/g, "—")
      .replace(/&ndash;/g, "–")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/\s+/g, " ")
      .trim();
  const parts = body.map(dec).filter((p) => p.split(" ").length >= 6);
  return { title: dec(title), text: parts.join("\n\n") };
}
