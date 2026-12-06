import type { Env } from "../bindings";
import { all, first, run, nowIso } from "../db";
import { newId } from "../ids";
import { parseBooleanQuery } from "../booleanQuery";
import { SOURCE_NAMES } from "../data/sourceNames";
import { callStructured } from "./llm";
import { notify } from "./notifications";
import { readArticle } from "./articleReader";
import { searchFeeds } from "./feedSearch";
import { bingNews, reviewCountryName, searchPlaces } from "./reviewCollector";

/**
 * Daily country digests: every morning, for each country followed, the previous day's major developments in four
 * sections (security and conflict, politics, humanitarian, and the neighbouring countries' major security and
 * political developments), each a titled summary of at most 150 words with its sources. Only news of that day:
 * items published from 00:00 to 24:00 Nairobi time.
 *
 *   1. GATHER: the platform's own outlet and wire feeds, and Bing News searches for the country by subject and by
 *      its main towns, and for each neighbour; kept only if published on the day.
 *   2. SELECT: the analyst model groups the headlines into developments, sorts them into sections and drops what is
 *      minor, background, opinion or not of the day.
 *   3. READ the leading articles of each development in full.
 *   4. WRITE: a title and a summary of at most 150 words for each, and a short overview.
 *
 * It is written from 05:00 Nairobi time and goes to the bell of everyone who follows the country at 06:00.
 */

export const DIGEST_WRITE_FROM_UTC_HOUR = 2; // 05:00 EAT
export const DIGEST_DELIVER_UTC_HOUR = 3; // 06:00 EAT
const EAT_MS = 3 * 3_600_000;
const MAX_WORDS = 150;
const MAX_ATTEMPTS = 3;
const MAX_FOCUS_ITEMS = 130;
const MAX_NEIGHBOUR_ITEMS = 70;
const MAX_READS = 36;

export type DigestSection = "security" | "politics" | "humanitarian" | "neighbours";
export const SECTION_ORDER: DigestSection[] = ["security", "politics", "humanitarian", "neighbours"];
export const SECTION_TITLES: Record<DigestSection, string> = {
  security: "Security & Conflict",
  politics: "Politics & Governance",
  humanitarian: "Humanitarian",
  neighbours: "Neighbouring Countries",
};

/** Borders, for the neighbours section. */
export const NEIGHBOURS: Record<string, string[]> = {
  SS: ["SD", "ET", "KE", "UG", "CD", "CF"],
  SD: ["SS", "EG", "LY", "TD", "CF", "ET", "ER"],
  ET: ["ER", "DJ", "SO", "KE", "SS", "SD"],
  SO: ["ET", "KE", "DJ"],
  KE: ["ET", "SO", "SS", "UG", "TZ"],
  UG: ["SS", "KE", "TZ", "RW", "CD"],
  ER: ["SD", "ET", "DJ"],
  DJ: ["ER", "ET", "SO"],
  CD: ["CF", "SS", "UG", "RW", "BI", "TZ", "ZM", "AO", "CG"],
  CF: ["TD", "SD", "SS", "CD", "CG", "CM"],
  TD: ["LY", "SD", "CF", "CM", "NG", "NE"],
  LY: ["EG", "SD", "TD", "NE", "DZ", "TN"],
  ML: ["DZ", "NE", "BF", "CI", "GN", "SN", "MR"],
  BF: ["ML", "NE", "BJ", "TG", "GH", "CI"],
  NE: ["DZ", "LY", "TD", "NG", "BJ", "BF", "ML"],
  NG: ["BJ", "NE", "TD", "CM"],
  MZ: ["TZ", "MW", "ZM", "ZW", "ZA"],
  RW: ["UG", "TZ", "BI", "CD"],
  BI: ["RW", "TZ", "CD"],
  TZ: ["KE", "UG", "RW", "BI", "CD", "ZM", "MW", "MZ"],
  EG: ["LY", "SD"],
  CM: ["NG", "TD", "CF", "CG", "GA"],
};

const TOPIC_TERMS: Record<Exclude<DigestSection, "neighbours">, string> = {
  security: "fighting OR attack OR killed OR clashes OR ambush OR militia OR army OR soldiers OR gunmen OR raid OR police",
  politics: "president OR government OR minister OR parliament OR election OR opposition OR decree OR court OR talks OR agreement",
  humanitarian: "humanitarian OR displaced OR refugees OR floods OR cholera OR hunger OR famine OR aid OR UN OR WFP OR OCHA",
};
const NEIGHBOUR_TERMS = "fighting OR attack OR killed OR clashes OR drone OR coup OR protest OR election OR president OR minister OR agreement";

// ── Days ─────────────────────────────────────────────────────────────────

/** The Nairobi calendar day of an instant: "2026-12-05". */
export const eatDay = (t: number) => new Date(t + EAT_MS).toISOString().slice(0, 10);
/** The day a digest written now covers: yesterday, Nairobi time. */
export const digestDayFor = (now: number) => eatDay(now - 86_400_000);
/** Whether a publication time falls on the day, Nairobi time. No time: not counted (only news of the day). */
export function onDay(published: string | null | undefined, day: string): boolean {
  const t = published ? Date.parse(published) : NaN;
  return Number.isFinite(t) && eatDay(t) === day;
}
export const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** A summary cut to at most `max` words, at the end of a sentence where one falls late enough. */
export function capWords(text: string, max = MAX_WORDS): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= max) return words.join(" ");
  const cut = words.slice(0, max).join(" ");
  const end = Math.max(cut.lastIndexOf(". "), cut.endsWith(".") ? cut.length - 1 : -1);
  return end > cut.length * 0.6 ? cut.slice(0, end + 1) : `${cut.replace(/[,;:]$/, "")}…`;
}

// ── Schema ───────────────────────────────────────────────────────────────

let ready = new WeakSet<object>();
export function resetDigestTables(): void {
  ready = new WeakSet();
}
export async function ensureDigestTables(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS daily_digests (
      id TEXT PRIMARY KEY, country_code TEXT NOT NULL, day TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      content TEXT, error TEXT, created_at TEXT NOT NULL, written_at TEXT, delivered_at TEXT, UNIQUE (country_code, day)
    )`
  ).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS digest_countries (country_code TEXT PRIMARY KEY, added_at TEXT NOT NULL)`).run();
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS digest_followers (user_id TEXT NOT NULL, country_code TEXT NOT NULL, following INTEGER NOT NULL, PRIMARY KEY (user_id, country_code))`
  ).run();
  // South Sudan is the first country followed.
  await env.DB.prepare("INSERT OR IGNORE INTO digest_countries (country_code, added_at) VALUES ('SS', ?)").bind(nowIso()).run();
  ready.add(env.DB);
}

// ── Content ──────────────────────────────────────────────────────────────

export interface DigestSource {
  title: string;
  outlet: string;
  url: string;
  published: string | null;
}
export interface DigestEntry {
  section: DigestSection;
  /** For the neighbours section: which country. */
  country: string | null;
  title: string;
  place: string | null;
  summary: string;
  sources: DigestSource[];
}
export interface DigestContent {
  country: string;
  countryName: string;
  day: string;
  overview: string;
  entries: DigestEntry[];
  itemsScanned: number;
  generatedAt: string;
}

interface Item {
  title: string;
  snippet: string;
  url: string;
  outlet: string;
  published: string;
  focus: boolean;
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
const outletOf = (url: string) => {
  const h = hostOf(url);
  return SOURCE_NAMES[h] ?? SOURCE_NAMES[h.split(".").slice(-2).join(".")] ?? h;
};
const titleKey = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

async function gather(env: Env, code: string, day: string): Promise<Item[]> {
  const name = reviewCountryName(code);
  const neighbours = NEIGHBOURS[code] ?? [];
  const places = searchPlaces(code, 10);
  const items: Item[] = [];
  const add = (focus: boolean, title: string, snippet: string, url: string, published: string | null) => {
    if (!/^https?:\/\//i.test(url) || !title || !onDay(published, day)) return;
    items.push({ title: title.trim(), snippet: (snippet ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300), url, outlet: outletOf(url), published: published!, focus });
  };

  // The platform's own outlet and wire feeds (36 hours covers the whole of yesterday from this morning).
  try {
    const focusText = [name, ...places].map((p) => `"${p}"`).join(" OR ");
    const queries = [
      { id: "focus", text: focusText, parsed: parseBooleanQuery(focusText) },
      ...neighbours.map((n) => {
        const text = `"${reviewCountryName(n)}" AND (${NEIGHBOUR_TERMS})`;
        return { id: n, text, parsed: parseBooleanQuery(text) };
      }),
    ];
    const res = await searchFeeds(env, queries, 36, 150);
    for (const [id, list] of res) for (const a of list) add(id === "focus", a.title, a.text, a.link, a.published);
  } catch (err) {
    console.error("[digest] feed search failed", err);
  }

  // News search: the country, the country by subject, its main towns, and each neighbour.
  const searches: { q: string; focus: boolean }[] = [
    { q: `"${name}"`, focus: true },
    ...Object.values(TOPIC_TERMS).map((t) => ({ q: `"${name}" (${t})`, focus: true })),
    { q: places.slice(0, 6).map((p) => `"${p}"`).join(" OR "), focus: true },
    ...neighbours.map((n) => ({ q: `"${reviewCountryName(n)}" (${NEIGHBOUR_TERMS})`, focus: false })),
  ];
  const results = await Promise.all(searches.map((s) => bingNews(s.q).then((r) => ({ s, r })).catch(() => ({ s, r: [] }))));
  for (const { s, r } of results) for (const a of r) add(s.focus, a.title, a.summary, a.url, a.published);

  // One per link and per headline; the focus country first, newest first within each.
  items.sort((a, b) => Number(b.focus) - Number(a.focus) || Date.parse(b.published) - Date.parse(a.published));
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const unique: Item[] = [];
  for (const it of items) {
    const k = titleKey(it.title);
    if (seenUrl.has(it.url) || seenTitle.has(k)) continue;
    seenUrl.add(it.url);
    seenTitle.add(k);
    unique.push(it);
  }
  return [...unique.filter((i) => i.focus).slice(0, MAX_FOCUS_ITEMS), ...unique.filter((i) => !i.focus).slice(0, MAX_NEIGHBOUR_ITEMS)];
}

interface Selected {
  developments: { section: DigestSection; country: string; items: number[]; importance: number }[];
}
interface Written {
  overview: string;
  entries: { n: number; title: string; place: string; summary: string }[];
}

const SELECT_SCHEMA = {
  type: "object",
  properties: {
    developments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          section: { type: "string", enum: SECTION_ORDER },
          country: { type: "string", description: "ISO code of the country the development is in" },
          items: { type: "array", items: { type: "integer" }, description: "numbers of the headlines that report it, the most informative first" },
          importance: { type: "integer", minimum: 1, maximum: 5 },
        },
        required: ["section", "country", "items", "importance"],
      },
    },
  },
  required: ["developments"],
};

const WRITE_SCHEMA = {
  type: "object",
  properties: {
    overview: { type: "string", description: "two or three sentences: the day's most important developments" },
    entries: {
      type: "array",
      items: {
        type: "object",
        properties: {
          n: { type: "integer" },
          title: { type: "string", description: "a clear news title, at most 12 words" },
          place: { type: "string", description: "where, e.g. 'Nasir, Upper Nile' or 'Juba'; empty if national" },
          summary: { type: "string", description: `at most ${MAX_WORDS} words` },
        },
        required: ["n", "title", "place", "summary"],
      },
    },
  },
  required: ["overview", "entries"],
};

const fmtTime = (iso: string) => new Date(Date.parse(iso) + EAT_MS).toISOString().slice(11, 16);

async function compose(env: Env, code: string, day: string, items: Item[]): Promise<DigestContent> {
  const name = reviewCountryName(code);
  const neighbourNames = (NEIGHBOURS[code] ?? []).map((n) => `${reviewCountryName(n)} (${n})`).join(", ");
  const list = items.map((it, i) => `[${i + 1}] ${fmtTime(it.published)} EAT | ${it.outlet} | ${it.title}${it.snippet ? ` | ${it.snippet}` : ""}`).join("\n");

  const sel = await callStructured<Selected>(env, {
    role: "analyst",
    feature: "digests",
    toolName: "select_developments",
    toolDescription: "Group the day's headlines into distinct developments and sort them into digest sections",
    maxTokens: 3000,
    system:
      `You edit the ${name} Daily Digest for a security and conflict analysis firm. The digest covers ONLY what happened or was reported on ${longDay(day)}. ` +
      `Group the numbered headlines into distinct developments (several headlines often report one development). Sections: ` +
      `"security" (fighting, attacks, killings, armed groups, security forces, crime of note, inside ${name}); ` +
      `"politics" (government, leaders, parties, appointments, elections, peace process, diplomacy, courts, inside ${name}); ` +
      `"humanitarian" (displacement, refugees, food, disease, floods, aid access, inside ${name}); ` +
      `"neighbours" (ONLY major security, conflict or political developments in ${neighbourNames}). ` +
      `Leave out: anything that happened before that day and is only recalled; opinion, analysis and features without news; sport, business and entertainment; minor items. ` +
      `At most 6 developments for each of the first three sections and at most 8 for neighbours. Use only the headlines given.`,
    user: `Headlines published on ${day} (Nairobi time):\n${list}`,
    schema: SELECT_SCHEMA,
  });
  const picked = (sel?.data.developments ?? [])
    .filter((d) => SECTION_ORDER.includes(d.section) && d.items?.some((n) => items[n - 1]))
    .sort((a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section) || b.importance - a.importance);
  if (!sel) throw new Error("the analyst model did not answer");

  // Read the leading articles of each development.
  const reads = new Map<number, string>();
  const toRead = [...new Set(picked.flatMap((d) => d.items.filter((n) => items[n - 1]).slice(0, 2)))].slice(0, MAX_READS);
  for (let i = 0; i < toRead.length; i += 6) {
    await Promise.all(
      toRead.slice(i, i + 6).map(async (n) => {
        const a = await readArticle(items[n - 1].url).catch(() => null);
        if (a?.text) reads.set(n, a.text.replace(/\s+/g, " ").slice(0, 2400));
      })
    );
  }

  const blocks = picked.map((d, i) => {
    const srcs = d.items.filter((n) => items[n - 1]).slice(0, 4);
    const body = srcs
      .map((n) => {
        const it = items[n - 1];
        return `- ${it.outlet}, ${fmtTime(it.published)} EAT: ${it.title}${it.snippet ? `. ${it.snippet}` : ""}${reads.has(n) ? `\n  Article: ${reads.get(n)}` : ""}`;
      })
      .join("\n");
    return `#${i + 1} [${d.section}${d.section === "neighbours" ? `, ${reviewCountryName(d.country)}` : ""}]\n${body}`;
  });

  const written = picked.length
    ? await callStructured<Written>(env, {
        role: "analyst",
        feature: "digests",
        toolName: "write_digest",
        toolDescription: "Write the digest's titles, summaries and overview",
        maxTokens: 7000,
        system:
          `You write the ${name} Daily Digest for ${longDay(day)}. For each numbered development write a clear news title (at most 12 words, no colon-led labels) and a factual summary of at most ${MAX_WORDS} words: ` +
          `what happened, where, who was involved, figures as reported (attributed: "according to ..."), and why it matters in one sentence. ` +
          `Use only the material given; never add facts, dates or numbers that are not in it; say "reportedly" where sources are unconfirmed. Plain, neutral British English. ` +
          `Then a two- or three-sentence overview of the day's most important developments.`,
        user: blocks.join("\n\n"),
        schema: WRITE_SCHEMA,
      })
    : null;

  const entries: DigestEntry[] = [];
  picked.forEach((d, i) => {
    const w = written?.data.entries.find((e) => e.n === i + 1);
    if (!w?.title || !w.summary) return;
    const srcs = [...new Set(d.items)].filter((n) => items[n - 1]).slice(0, 5).map((n) => items[n - 1]);
    entries.push({
      section: d.section,
      country: d.section === "neighbours" ? d.country : null,
      title: w.title.trim().replace(/\.$/, ""),
      place: w.place?.trim() || null,
      summary: capWords(w.summary),
      sources: srcs.map((s) => ({ title: s.title, outlet: s.outlet, url: s.url, published: s.published })),
    });
  });

  return {
    country: code,
    countryName: name,
    day,
    overview: written?.data.overview?.trim() || (entries.length ? "" : `No major developments were reported for ${name} on ${longDay(day)} in the sources the platform reads.`),
    entries,
    itemsScanned: items.length,
    generatedAt: nowIso(),
  };
}

// ── Writing and delivering ───────────────────────────────────────────────

export interface DigestRow {
  id: string;
  country_code: string;
  day: string;
  status: "pending" | "ready" | "delivered" | "failed";
  attempts: number;
  content: string | null;
  error: string | null;
  created_at: string;
  written_at: string | null;
  delivered_at: string | null;
}

/** Writes (or rewrites) one country's digest for one day. */
export async function writeDigest(env: Env, code: string, day: string): Promise<DigestRow> {
  await ensureDigestTables(env);
  await run(env.DB, "INSERT OR IGNORE INTO daily_digests (id, country_code, day, status, created_at) VALUES (?,?,?,'pending',?)", [newId(), code, day, nowIso()]);
  await run(env.DB, "UPDATE daily_digests SET attempts = attempts + 1 WHERE country_code = ? AND day = ?", [code, day]);
  try {
    const items = await gather(env, code, day);
    const content = await compose(env, code, day, items);
    await run(env.DB, "UPDATE daily_digests SET status = CASE WHEN status = 'delivered' THEN 'delivered' ELSE 'ready' END, content = ?, error = NULL, written_at = ? WHERE country_code = ? AND day = ?", [
      JSON.stringify(content), nowIso(), code, day,
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[digest] ${code} ${day} failed`, err);
    await run(env.DB, "UPDATE daily_digests SET status = CASE WHEN attempts >= ? THEN 'failed' ELSE status END, error = ? WHERE country_code = ? AND day = ? AND status != 'delivered'", [MAX_ATTEMPTS, msg, code, day]);
  }
  return (await first<DigestRow>(env.DB, "SELECT * FROM daily_digests WHERE country_code = ? AND day = ?", [code, day]))!;
}

/** Who gets a country's digest: those who follow it, and every admin who has not turned it off. */
export async function digestRecipients(env: Env, code: string): Promise<string[]> {
  const rows = await all<{ id: string }>(
    env.DB,
    `SELECT u.id FROM users u LEFT JOIN digest_followers f ON f.user_id = u.id AND f.country_code = ?
      WHERE COALESCE(u.disabled, 0) = 0 AND COALESCE(f.following, CASE WHEN u.role = 'admin' THEN 1 ELSE 0 END) = 1`,
    [code]
  );
  return rows.map((r) => r.id);
}

export async function deliverDigest(env: Env, row: DigestRow): Promise<number> {
  const content = row.content ? (JSON.parse(row.content) as DigestContent) : null;
  if (!content) return 0;
  const counts = SECTION_ORDER.map((s) => [s, content.entries.filter((e) => e.section === s).length] as const).filter(([, n]) => n > 0);
  const body = content.entries.length
    ? `${content.entries.length} developments on ${longDay(row.day)}: ${counts.map(([s, n]) => `${SECTION_TITLES[s].toLowerCase()} ${n}`).join(", ")}.`
    : `No major developments reported on ${longDay(row.day)}.`;
  const users = await digestRecipients(env, row.country_code);
  for (const u of users) await notify(env, u, { kind: "daily_digest", title: `${content.countryName} Daily Digest`, body, linkKind: "daily_digest", linkId: row.id });
  await run(env.DB, "UPDATE daily_digests SET status = 'delivered', delivered_at = ? WHERE id = ?", [nowIso(), row.id]);
  return users.length;
}

/** Cron: from 05:00 Nairobi time write yesterday's digests; from 06:00 deliver those that are ready. One country a tick. */
export async function runDigestsIfDue(env: Env, now = Date.now()): Promise<void> {
  const hour = new Date(now).getUTCHours();
  if (hour < DIGEST_WRITE_FROM_UTC_HOUR || hour > 12) return;
  await ensureDigestTables(env);
  const day = digestDayFor(now);
  const countries = (await all<{ country_code: string }>(env.DB, "SELECT country_code FROM digest_countries ORDER BY added_at")).map((r) => r.country_code);
  for (const code of countries) {
    let row = await first<DigestRow>(env.DB, "SELECT * FROM daily_digests WHERE country_code = ? AND day = ?", [code, day]);
    if (!row || (row.status === "pending" && row.attempts < MAX_ATTEMPTS)) {
      row = await writeDigest(env, code, day);
      // One digest written per tick keeps each tick short.
      if (row.status !== "ready" || hour < DIGEST_DELIVER_UTC_HOUR) return;
    }
    if (row.status === "ready" && hour >= DIGEST_DELIVER_UTC_HOUR) {
      const n = await deliverDigest(env, row);
      console.log(`[digest] ${code} ${day} delivered to ${n}`);
    }
  }
}

export async function listDigests(env: Env, limit = 60): Promise<Omit<DigestRow, "content">[]> {
  await ensureDigestTables(env);
  return all(env.DB, "SELECT id, country_code, day, status, attempts, error, created_at, written_at, delivered_at FROM daily_digests ORDER BY day DESC, country_code LIMIT ?", [limit]);
}
export async function getDigest(env: Env, id: string): Promise<DigestRow | null> {
  await ensureDigestTables(env);
  return first<DigestRow>(env.DB, "SELECT * FROM daily_digests WHERE id = ?", [id]);
}
export async function digestCountries(env: Env): Promise<string[]> {
  await ensureDigestTables(env);
  return (await all<{ country_code: string }>(env.DB, "SELECT country_code FROM digest_countries ORDER BY added_at")).map((r) => r.country_code);
}
export async function setDigestCountry(env: Env, code: string, on: boolean): Promise<void> {
  await ensureDigestTables(env);
  if (on) await run(env.DB, "INSERT OR IGNORE INTO digest_countries (country_code, added_at) VALUES (?, ?)", [code, nowIso()]);
  else await run(env.DB, "DELETE FROM digest_countries WHERE country_code = ?", [code]);
}
export async function setFollowing(env: Env, userId: string, code: string, following: boolean): Promise<void> {
  await ensureDigestTables(env);
  await run(env.DB, "INSERT INTO digest_followers (user_id, country_code, following) VALUES (?,?,?) ON CONFLICT (user_id, country_code) DO UPDATE SET following = excluded.following", [userId, code, following ? 1 : 0]);
}
export async function isFollowing(env: Env, userId: string, code: string): Promise<boolean> {
  return (await digestRecipients(env, code)).includes(userId);
}

// ── The page ─────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const SECTION_COLOR: Record<DigestSection, string> = { security: "#b3261e", politics: "#1f4e8c", humanitarian: "#0f7b6c", neighbours: "#7a5a12" };
const SECTION_ICON: Record<DigestSection, string> = {
  security: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z"/>',
  politics: '<path d="M3 21h18M5 21V10m4 11V10m6 11V10m4 11V10M2 10l10-6 10 6"/>',
  humanitarian: '<path d="M12 21s-7-4.4-9.3-9A5.3 5.3 0 0 1 12 6.6 5.3 5.3 0 0 1 21.3 12C19 16.6 12 21 12 21z"/>',
  neighbours: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
};

/** The digest as one self-contained page: read in the app, printed or saved as PDF. */
export function digestHtml(c: DigestContent): string {
  const counts = SECTION_ORDER.map((s) => ({ s, n: c.entries.filter((e) => e.section === s).length }));
  let n = 0;
  const entry = (e: DigestEntry) => {
    n++;
    const where = [e.place, e.country ? reviewCountryName(e.country) : null].filter(Boolean).join(" · ");
    const srcs = e.sources
      .map((s, i) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${i + 1}. ${esc(s.outlet)}${s.published ? ` <span>${fmtTime(s.published)}</span>` : ""}</a>`)
      .join("");
    return `<article><div class="num">${n}</div><div class="body"><h3>${esc(e.title)}</h3>${where ? `<div class="where">${esc(where)}</div>` : ""}<p>${esc(e.summary)}</p><div class="src"><b>Sources</b>${srcs}</div></div></article>`;
  };
  const section = (s: DigestSection) => {
    const list = c.entries.filter((e) => e.section === s);
    let inner: string;
    if (!list.length) inner = `<p class="none">No major ${s === "neighbours" ? "developments in neighbouring countries" : `${SECTION_TITLES[s].toLowerCase()} developments`} reported on this day.</p>`;
    else if (s === "neighbours") {
      const byCountry = new Map<string, DigestEntry[]>();
      for (const e of list) byCountry.set(e.country ?? "", [...(byCountry.get(e.country ?? "") ?? []), e]);
      inner = [...byCountry].map(([code, es]) => `<h4>${esc(reviewCountryName(code))}</h4>${es.map(entry).join("")}`).join("");
    } else inner = list.map(entry).join("");
    return `<section style="--c:${SECTION_COLOR[s]}"><h2><svg viewBox="0 0 24 24">${SECTION_ICON[s]}</svg>${esc(SECTION_TITLES[s])}<span>${list.length}</span></h2>${inner}</section>`;
  };
  const issued = new Date(Date.parse(`${c.day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.countryName)} Daily Digest — ${esc(longDay(c.day))}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#eef0f3;font-family:"Segoe UI",system-ui,-apple-system,Arial,sans-serif;color:#1b1f24;line-height:1.5}
.page{max-width:860px;margin:0 auto;background:#fff;box-shadow:0 2px 18px rgba(0,0,0,.08)}
header{background:#0f1b2d;color:#fff;padding:26px 36px 22px;border-bottom:4px solid #d4af37}
.kicker{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#d4af37;font-weight:700}
h1{margin:6px 0 4px;font-size:30px;letter-spacing:-.01em}
.meta{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px;color:#c6cfdb}
.glance{padding:22px 36px;border-bottom:1px solid #e3e6ea;background:#fafbfc}
.glance h2{margin:0 0 8px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#5b6573}
.glance p{margin:0 0 14px;font-size:15.5px}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.tile{border:1px solid #e3e6ea;border-top:3px solid var(--c);border-radius:6px;padding:8px 10px;background:#fff}
.tile b{display:block;font-size:22px;color:var(--c)}.tile span{font-size:12px;color:#5b6573}
section{padding:22px 36px 8px;border-bottom:1px solid #eceef1}
section h2{display:flex;align-items:center;gap:10px;margin:0 0 14px;font-size:18px;color:var(--c);text-transform:uppercase;letter-spacing:.04em}
section h2 svg{width:22px;height:22px;fill:none;stroke:var(--c);stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
section h2 span{margin-left:auto;font-size:12px;background:var(--c);color:#fff;border-radius:10px;padding:1px 9px}
h4{margin:16px 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.1em;color:#5b6573;border-bottom:1px dashed #d5d9de;padding-bottom:4px}
article{display:flex;gap:14px;margin:0 0 16px;page-break-inside:avoid}
.num{flex:0 0 28px;height:28px;border-radius:50%;background:var(--c);color:#fff;font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center;margin-top:2px}
.body{flex:1;border-left:2px solid #eceef1;padding-left:14px}
h3{margin:0;font-size:16.5px;line-height:1.3}
.where{font-size:12px;color:#5b6573;margin-top:2px;font-weight:600}
.body p{margin:6px 0 8px;font-size:14.5px}
.src{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px}.src b{color:#5b6573;font-weight:600}
.src a{color:#1f4e8c;text-decoration:none}.src a span{color:#8a93a0}
.none{color:#6b7480;font-style:italic;font-size:14px;margin:0 0 14px}
footer{padding:16px 36px 22px;font-size:11.5px;color:#6b7480}
@media print{body{background:#fff}.page{box-shadow:none;max-width:none}header,.tile,.num,section h2 span{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
@media(max-width:600px){header,.glance,section,footer{padding-left:18px;padding-right:18px}.tiles{grid-template-columns:repeat(2,1fr)}}
</style></head><body><div class="page">
<header><div class="kicker">Afrilens · The Lens</div><h1>${esc(c.countryName)} Daily Digest</h1>
<div class="meta"><span>Developments of ${esc(longDay(c.day))}</span><span>Issued ${esc(longDay(issued).replace(/^\w+, /, ""))}, 06:00 EAT</span></div></header>
<div class="glance"><h2>At a glance</h2>${c.overview ? `<p>${esc(c.overview)}</p>` : ""}<div class="tiles">${counts.map(({ s, n }) => `<div class="tile" style="--c:${SECTION_COLOR[s]}"><b>${n}</b><span>${esc(SECTION_TITLES[s])}</span></div>`).join("")}</div></div>
${SECTION_ORDER.map(section).join("")}
<footer>Covers only news published on ${esc(longDay(c.day))} (00:00–24:00 Nairobi time), from ${c.itemsScanned} reports in the outlets, wires and news searches the platform reads. Summaries are machine-written from those reports; check the sources before acting on them.</footer>
</div></body></html>`;
}
