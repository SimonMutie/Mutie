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
import { resolvePlace, type GeocodeBudget } from "./geocoder";
import { digestMapSvg, type MapRisk } from "./digestMap";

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
 * Every section carries developments: what the first searches miss is searched for again by section, and when a
 * section has no major development the most significant ones of that kind are taken. Nothing is recycled: a report
 * used in an earlier digest of the country is never used again, and a development already told is left out unless
 * there is something new in it. Each development is located and rated for risk, for the day's risk map.
 *
 * It is written from 05:00 Nairobi time and goes to the bell of everyone who follows the country at 06:00. An
 * admin can also write one at any time for any country, for yesterday or for today so far.
 */

export const DIGEST_WRITE_FROM_UTC_HOUR = 2; // 05:00 EAT
export const DIGEST_DELIVER_UTC_HOUR = 3; // 06:00 EAT
const EAT_MS = 3 * 3_600_000;
const MAX_WORDS = 150;
const MAX_ATTEMPTS = 3;
const MAX_FOCUS_ITEMS = 160;
const MAX_NEIGHBOUR_ITEMS = 90;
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
/** Further searches by section, for a section the first searches left empty (and to widen every digest). */
const SECTION_BOOST: Record<Exclude<DigestSection, "neighbours">, string> = {
  security: "police OR arrested OR crime OR security OR gunmen OR shooting OR robbery OR cattle OR raid OR checkpoint OR soldiers",
  politics: "government OR ministry OR governor OR statement OR meeting OR visit OR delegation OR party OR budget OR appointed OR sacked OR envoy",
  humanitarian: "UNHCR OR WFP OR UNICEF OR OCHA OR IOM OR \"Red Cross\" OR MSF OR health OR food OR returnees OR malnutrition OR measles OR flooding OR relief",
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
  // Every report a digest used, so no later digest of the country uses it again.
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS digest_sources (country_code TEXT NOT NULL, day TEXT NOT NULL, url TEXT NOT NULL, title_key TEXT NOT NULL)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_digest_sources ON digest_sources (country_code, url)`).run();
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
  risk?: MapRisk;
  lat?: number | null;
  lon?: number | null;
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

async function gather(env: Env, code: string, day: string, used: { urls: Set<string>; titles: Set<string> }): Promise<Item[]> {
  const name = reviewCountryName(code);
  const neighbours = NEIGHBOURS[code] ?? [];
  const places = searchPlaces(code, 10);
  const items: Item[] = [];
  const add = (focus: boolean, title: string, snippet: string, url: string, published: string | null) => {
    if (!/^https?:\/\//i.test(url) || !title || !onDay(published, day)) return;
    // Never recycled: a report an earlier digest of the country used is not used again.
    if (used.urls.has(url) || used.titles.has(titleKey(title))) return;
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
    ...Object.values(SECTION_BOOST).map((t) => ({ q: `"${name}" (${t})`, focus: true })),
    { q: `"${places[0] ?? name}" (${SECTION_BOOST.politics})`, focus: true },
    ...neighbours.map((n) => ({ q: `"${reviewCountryName(n)}" (${NEIGHBOUR_TERMS})`, focus: false })),
    ...neighbours.map((n) => ({ q: `"${reviewCountryName(n)}"`, focus: false })),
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
  entries: { n: number; title: string; place: string; state?: string; risk: MapRisk; summary: string }[];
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
          place: { type: "string", description: "where, e.g. 'Nasir' or 'Juba'; the capital for a national development" },
          state: { type: "string", description: "the state, province or region it is in, if known" },
          risk: { type: "string", enum: ["Extreme", "High", "Moderate", "Low"], description: "the risk it signals for people and operations in the area" },
          summary: { type: "string", description: `at most ${MAX_WORDS} words` },
        },
        required: ["n", "title", "place", "risk", "summary"],
      },
    },
  },
  required: ["overview", "entries"],
};

const fmtTime = (iso: string) => new Date(Date.parse(iso) + EAT_MS).toISOString().slice(11, 16);

type Dev = Selected["developments"][number];

async function select(env: Env, system: string, user: string): Promise<Dev[] | null> {
  const r = await callStructured<Selected>(env, {
    role: "analyst",
    feature: "digests",
    toolName: "select_developments",
    toolDescription: "Group the day's headlines into distinct developments and sort them into digest sections",
    maxTokens: 3000,
    system,
    user,
    schema: SELECT_SCHEMA,
  });
  return r ? r.data.developments ?? [] : null;
}

async function compose(env: Env, code: string, day: string, items: Item[], earlier: string[]): Promise<DigestContent> {
  const name = reviewCountryName(code);
  const neighbourNames = (NEIGHBOURS[code] ?? []).map((n) => `${reviewCountryName(n)} (${n})`).join(", ");
  const list = items.map((it, i) => `[${i + 1}] ${fmtTime(it.published)} EAT | ${it.outlet} | ${it.title}${it.snippet ? ` | ${it.snippet}` : ""}`).join("\n");
  const sections =
    `"security" (fighting, attacks, killings, armed groups, security forces, crime of note, inside ${name}); ` +
    `"politics" (government, leaders, parties, appointments, elections, peace process, diplomacy, courts, inside ${name}); ` +
    `"humanitarian" (displacement, refugees, food, health, disease, floods, aid and access, inside ${name}); ` +
    `"neighbours" (the main security, conflict or political developments in ${neighbourNames})`;
  const told = earlier.length
    ? `\n\nAlready reported in earlier digests (do NOT repeat these; use a headline about the same story only if it reports a new event or new facts):\n${earlier.map((t) => `- ${t}`).join("\n")}`
    : "";
  const user = `Headlines published on ${day} (Nairobi time):\n${list}${told}`;

  const first = await select(
    env,
    `You edit the ${name} Daily Digest for a security and conflict analysis firm. The digest covers ONLY what happened or was reported on ${longDay(day)}. ` +
      `Group the numbered headlines into distinct developments (several headlines often report one development). Sections: ${sections}. ` +
      `EVERY section must carry developments: aim for 3 to 6 in each of the first three and 4 to 8 for neighbours; when a section has no major development, take the most significant developments of that kind that the headlines report. ` +
      `Leave out: anything that happened before that day and is only recalled; opinion and features without news; sport, business and entertainment; developments already reported in earlier digests. Use only the headlines given.`,
    user
  );
  if (!first) throw new Error("the analyst model did not answer");
  let picked = first.filter((d) => SECTION_ORDER.includes(d.section) && d.items?.some((n) => items[n - 1]));

  // A section still empty: ask for it alone, taking whatever of that kind the day's headlines report.
  for (const sec of SECTION_ORDER) {
    if (picked.some((d) => d.section === sec)) continue;
    const more = await select(
      env,
      `You edit the ${name} Daily Digest for ${longDay(day)}. Find developments for ONE section only: "${sec}" — ${sections.split("; ").find((x) => x.startsWith(`"${sec}"`))}. ` +
        `Take the 2 to 4 most significant developments of that kind the headlines report, even if they are smaller or procedural (a statement, a meeting, an agency update, an arrest). ` +
        `Set section to "${sec}" for each. Use only the headlines given; leave out developments already reported in earlier digests.`,
      user
    );
    picked = picked.concat((more ?? []).filter((d) => d.items?.some((n) => items[n - 1])).map((d) => ({ ...d, section: sec })));
  }
  // One headline belongs to one development.
  const taken = new Set<number>();
  picked = picked
    .sort((a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section) || b.importance - a.importance)
    .map((d) => ({ ...d, items: d.items.filter((n) => items[n - 1] && !taken.has(n) && (taken.add(n), true)) }))
    .filter((d) => d.items.length > 0);

  // Read the leading articles of each development.
  const reads = new Map<number, string>();
  const toRead = [...new Set(picked.flatMap((d) => d.items.slice(0, 2)))].slice(0, MAX_READS);
  for (let i = 0; i < toRead.length; i += 6) {
    await Promise.all(
      toRead.slice(i, i + 6).map(async (n) => {
        const a = await readArticle(items[n - 1].url).catch(() => null);
        if (a?.text) reads.set(n, a.text.replace(/\s+/g, " ").slice(0, 2400));
      })
    );
  }

  const blocks = picked.map((d, i) => {
    const body = d.items
      .slice(0, 4)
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
        toolDescription: "Write the digest's titles, summaries, places, risk ratings and overview",
        maxTokens: 8000,
        system:
          `You write the ${name} Daily Digest for ${longDay(day)}. For each numbered development write a clear news title (at most 12 words, no colon-led labels) and a factual summary of at most ${MAX_WORDS} words: ` +
          `what happened, where, who was involved, figures as reported (attributed: "according to ..."), and why it matters in one sentence. ` +
          `Give the place (town or area; the capital for a national development) and its state or region, and rate the risk it signals for people and operations there: ` +
          `Extreme (mass-casualty violence, major offensive, coup), High (deadly attacks, armed clashes, serious unrest), Moderate (tension, isolated violence, significant disruption), Low (political or humanitarian developments without violence). ` +
          `Use only the material given; never add facts, dates or numbers that are not in it; say "reportedly" where sources are unconfirmed. Plain, neutral British English. ` +
          `Then a two- or three-sentence overview of the day's most important developments.`,
        user: blocks.join("\n\n"),
        schema: WRITE_SCHEMA,
      })
    : null;

  // Locate each development for the map: the gazetteer first, then the geocoder for a few.
  const budget: GeocodeBudget = { remaining: 8 };
  const entries: DigestEntry[] = [];
  for (const [i, d] of picked.entries()) {
    const w = written?.data.entries.find((e) => e.n === i + 1);
    if (!w?.title || !w.summary) continue;
    const where = d.section === "neighbours" ? d.country : code;
    let lat: number | null = null;
    let lon: number | null = null;
    try {
      const loc = await resolvePlace(env, { countryCode: where, place: w.place?.trim() || null, admin1: w.state?.trim() || null, modelLat: null, modelLon: null }, budget);
      if (loc.precision !== "country") [lat, lon] = [loc.lat, loc.lon];
    } catch {
      /* unlocated: listed, not pinned */
    }
    entries.push({
      section: d.section,
      country: d.section === "neighbours" ? d.country : null,
      title: w.title.trim().replace(/\.$/, ""),
      place: [w.place?.trim(), w.state?.trim()].filter((x, j, a) => x && a.indexOf(x) === j).join(", ") || null,
      summary: capWords(w.summary),
      sources: d.items.slice(0, 5).map((n) => items[n - 1]).map((s) => ({ title: s.title, outlet: s.outlet, url: s.url, published: s.published })),
      risk: ["Extreme", "High", "Moderate", "Low"].includes(w.risk) ? w.risk : "Moderate",
      lat,
      lon,
    });
  }

  return {
    country: code,
    countryName: name,
    day,
    overview: written?.data.overview?.trim() ?? "",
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
    // What earlier digests of the country (other days) used and told: never recycled.
    const usedRows = await all<{ url: string; title_key: string }>(env.DB, "SELECT url, title_key FROM digest_sources WHERE country_code = ? AND day != ?", [code, day]);
    const used = { urls: new Set(usedRows.map((r) => r.url)), titles: new Set(usedRows.map((r) => r.title_key)) };
    const earlierRows = await all<{ content: string }>(env.DB, "SELECT content FROM daily_digests WHERE country_code = ? AND day < ? AND content IS NOT NULL ORDER BY day DESC LIMIT 4", [code, day]);
    const earlier = earlierRows.flatMap((r) => (JSON.parse(r.content) as DigestContent).entries.map((e) => e.title)).slice(0, 80);
    const items = await gather(env, code, day, used);
    const content = await compose(env, code, day, items, earlier);
    await run(env.DB, "UPDATE daily_digests SET status = CASE WHEN status = 'delivered' THEN 'delivered' ELSE 'ready' END, content = ?, error = NULL, written_at = ? WHERE country_code = ? AND day = ?", [
      JSON.stringify(content), nowIso(), code, day,
    ]);
    await run(env.DB, "DELETE FROM digest_sources WHERE country_code = ? AND day = ?", [code, day]);
    for (const e of content.entries)
      for (const src of e.sources) await run(env.DB, "INSERT INTO digest_sources (country_code, day, url, title_key) VALUES (?,?,?,?)", [code, day, src.url, titleKey(src.title)]);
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

/** Sends a digest to the bell: to everyone who follows the country (marking it delivered), or to one person. */
export async function deliverDigest(env: Env, row: DigestRow, onlyTo?: string): Promise<number> {
  const content = row.content ? (JSON.parse(row.content) as DigestContent) : null;
  if (!content) return 0;
  const counts = SECTION_ORDER.map((s) => [s, content.entries.filter((e) => e.section === s).length] as const).filter(([, n]) => n > 0);
  const body = content.entries.length
    ? `${content.entries.length} developments on ${longDay(row.day)}: ${counts.map(([s, n]) => `${SECTION_TITLES[s].toLowerCase()} ${n}`).join(", ")}.`
    : `The digest for ${longDay(row.day)} is ready.`;
  const users = onlyTo ? [onlyTo] : await digestRecipients(env, row.country_code);
  const partial = row.day === eatDay(Date.now());
  for (const u of users) await notify(env, u, { kind: "daily_digest", title: `${content.countryName} Daily Digest${partial ? " (today so far)" : ""}`, body, linkKind: "daily_digest", linkId: row.id });
  if (!onlyTo) await run(env.DB, "UPDATE daily_digests SET status = 'delivered', delivered_at = ? WHERE id = ?", [nowIso(), row.id]);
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
    // Written during the day itself (an admin's "today so far"): written again now the day is over.
    const partial = !!row && row.status === "ready" && !!row.written_at && eatDay(Date.parse(row.written_at)) <= row.day;
    if (partial) await run(env.DB, "UPDATE daily_digests SET status = 'pending', attempts = 0 WHERE id = ?", [row!.id]);
    if (!row || partial || (row.status === "pending" && row.attempts < MAX_ATTEMPTS)) {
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
const SHORT: Record<DigestSection, string> = { security: "Security", politics: "Politics", humanitarian: "Humanitarian", neighbours: "Neighbours" };
const SECTION_ICON: Record<DigestSection, string> = {
  security: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z"/>',
  politics: '<path d="M3 21h18M5 21V10m4 11V10m6 11V10m4 11V10M2 10l10-6 10 6"/>',
  humanitarian: '<path d="M12 21s-7-4.4-9.3-9A5.3 5.3 0 0 1 12 6.6 5.3 5.3 0 0 1 21.3 12C19 16.6 12 21 12 21z"/>',
  neighbours: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
};

/** The digest as one self-contained page: read in the app, printed or saved as PDF. */
export function digestHtml(c: DigestContent): string {
  const counts = SECTION_ORDER.map((s) => ({ s, n: c.entries.filter((e) => e.section === s).length }));
  // Numbered in reading order, the same numbers as on the map.
  const ordered = SECTION_ORDER.flatMap((s) => {
    const list = c.entries.filter((e) => e.section === s);
    if (s !== "neighbours") return list;
    const byC = new Map<string, DigestEntry[]>();
    for (const e of list) byC.set(e.country ?? "", [...(byC.get(e.country ?? "") ?? []), e]);
    return [...byC.values()].flat();
  });
  const numOf = new Map(ordered.map((e, i) => [e, i + 1]));
  const pins = ordered
    .filter((e) => e.lat != null && e.lon != null)
    .map((e) => ({ n: numOf.get(e)!, title: e.title, place: e.place?.split(",")[0] ?? null, lat: e.lat!, lon: e.lon!, risk: e.risk ?? "Moderate", color: SECTION_COLOR[e.section], section: e.section, countryName: e.country ? reviewCountryName(e.country) : null }));
  const map = digestMapSvg({ country: c.country, countryName: c.countryName, dayLabel: longDay(c.day).replace(/^\w+, /, ""), pins, legend: SECTION_ORDER.map((s) => ({ label: SHORT[s], color: SECTION_COLOR[s] })) });
  const entry = (e: DigestEntry) => {
    const n = numOf.get(e)!;
    const risk = e.risk ? `<span class="risk r${e.risk}">${e.risk} risk</span>` : "";
    const where = [e.place, e.country ? reviewCountryName(e.country) : null].filter(Boolean).join(" · ");
    const srcs = e.sources
      .map((s, i) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${i + 1}. ${esc(s.outlet)}${s.published ? ` <span>${fmtTime(s.published)}</span>` : ""}</a>`)
      .join("");
    return `<article><div class="num">${n}</div><div class="body"><h3>${esc(e.title)}</h3><div class="where">${esc(where)}${risk}</div><p>${esc(e.summary)}</p><div class="src"><b>Sources</b>${srcs}</div></div></article>`;
  };
  const section = (s: DigestSection) => {
    const list = c.entries.filter((e) => e.section === s);
    let inner: string;
    if (!list.length) return "";
    if (s === "neighbours") {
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
.where{font-size:12px;color:#5b6573;margin-top:2px;font-weight:600;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.risk{font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;border-radius:9px;padding:1px 8px;border:1px solid}
.rExtreme{color:#b3261e;background:#fdecea;border-color:#f3b4ae}.rHigh{color:#b45309;background:#fff4e5;border-color:#f6c98f}.rModerate{color:#8a6d00;background:#fff9db;border-color:#f0dc8a}.rLow{color:#1e7a46;background:#eaf7ef;border-color:#a9dcbc}
.map{padding:18px 36px 22px;border-bottom:1px solid #e3e6ea}.map h2{margin:0 0 10px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#5b6573}.map .frame{border-radius:8px;overflow:hidden;box-shadow:0 4px 18px rgba(11,22,38,.25)}
.body p{margin:6px 0 8px;font-size:14.5px}
.src{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px}.src b{color:#5b6573;font-weight:600}
.src a{color:#1f4e8c;text-decoration:none}.src a span{color:#8a93a0}
.none{color:#6b7480;font-style:italic;font-size:14px;margin:0 0 14px}
footer{padding:16px 36px 22px;font-size:11.5px;color:#6b7480}
@media print{.map{page-break-inside:avoid}body{background:#fff}.page{box-shadow:none;max-width:none}header,.tile,.num,section h2 span{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
@media(max-width:600px){header,.glance,section,footer{padding-left:18px;padding-right:18px}.tiles{grid-template-columns:repeat(2,1fr)}}
</style></head><body><div class="page">
<header><div class="kicker">Afrilens · The Lens</div><h1>${esc(c.countryName)} Daily Digest</h1>
<div class="meta"><span>Developments of ${esc(longDay(c.day))}</span><span>Issued ${esc(longDay(issued).replace(/^\w+, /, ""))}, 06:00 EAT</span></div></header>
<div class="glance"><h2>At a glance</h2>${c.overview ? `<p>${esc(c.overview)}</p>` : ""}<div class="tiles">${counts.filter(({ n }) => n > 0).map(({ s, n }) => `<div class="tile" style="--c:${SECTION_COLOR[s]}"><b>${n}</b><span>${esc(SECTION_TITLES[s])}</span></div>`).join("")}</div></div>
${map ? `<div class="map"><h2>Risk map of the day</h2><div class="frame">${map}</div></div>` : ""}
${SECTION_ORDER.map(section).join("")}
<footer>Covers only news published on ${esc(longDay(c.day))} (00:00–24:00 Nairobi time), from ${c.itemsScanned} reports in the outlets, wires and news searches the platform reads. Summaries are machine-written from those reports; check the sources before acting on them.</footer>
</div></body></html>`;
}
