import { recordXCollection } from "../lib/xSearch";
import { readFollowed } from "../lib/xAccounts";
import { xAccountLean } from "../data/xAccountLeans";
import { isProtestText, sanitizeXQuery } from "../lib/xPolicy";
import type { Env } from "../bindings";
import { PAN_AFRICAN, INSTITUTION } from "../data/africaSources";
import { wireSource, isWireIndex, WIRE_SOURCE_TOTAL, isGlobalSourceCountry } from "../data/wireSources";
import { AFRICA_CENTROIDS } from "../lib/africaGeo";
import { discoverFeed } from "../lib/feedDiscovery";
import { extractArticleLinks, extractSectionLinks } from "../lib/pageLinks";
import { parseRSSItems, hashId, scoreRisk } from "../lib/osintFeed";
import { evaluate, parseBooleanQuery, type ParsedQuery } from "../booleanQuery";
import { detectNonEnglish, translateToEnglish } from "../lib/translate";
import { isCandidateText, candidatePriority } from "../lib/escalationKeywords";
import { titleIsRelevant } from "../lib/titleGate";
import { triageHeadlines } from "../lib/headlineTriage";

/** Headlines screened by the AI per request for candidates (sixty to a call). */
const TRIAGE_PER_CALL = 600;
import { loadAiSettings } from "../lib/aiSettings";

/**
 * Crawls the ~260 African country/pan-African/institutional homepages in
 * data/africaSources.ts, discovering each one's RSS feed (see
 * lib/feedDiscovery.ts) and pulling its recent items — Simon's own source
 * list, added for country-by-country African coverage beyond the global
 * Telegram/wire OSINT feed in lib/osintFeed.ts.
 *
 * Why a Durable Object rather than doing this on request: fetching and
 * parsing 260 sites can't happen inside one HTTP request/response cycle
 * without either timing it out or hammering all 260 at once on every page
 * load. Each source is instead processed individually via /process-source,
 * fed by messages on the "africa-wire-crawl" Cloudflare Queue (producer in
 * index.ts's scheduled(), consumer also in index.ts) — the queue is what
 * fans the crawl out across many invocations and paces it (see
 * max_batch_size/max_batch_timeout in wrangler.toml) rather than a single
 * Durable Object invocation looping through a fixed batch. This actor
 * remembers each source's discovered feed URL (or that it has none) in
 * Durable Object storage so a full recrawl doesn't repeat that lookup
 * every time. /snapshot then just reads back whatever's accumulated,
 * instantly.
 *
 * Previously this ran as a self-contained cursor-batched loop (a fixed
 * BATCH_SIZE processed per 5-minute cron tick, cycling through the list
 * via a persisted cursor) entirely inside one DO invocation's Promise.all.
 * Moving the fan-out to a real queue means every source gets a fresh
 * attempt each tick (no more 20-25 minute cursor lag to cycle through all
 * ~260), with the queue's own per-message retry handling a source that
 * fails transiently, instead of that being this actor's job.
 *
 * A source that has no discoverable feed is recorded as "no_feed" and
 * contributes nothing — never a guessed or fabricated feed URL.
 */

const ITEMS_PER_SOURCE = 50;
/** An outlet's own pages (homepage and news sections) are opened this often, on top of its feed (12 Dec 2026): a
 *  feed lists only its latest few items, the pages list everything the outlet is showing. */
const PAGES_EVERY_MS = 10 * 60_000;
/** The section pages found on a homepage are looked for again daily. */
const SECTIONS_EVERY_MS = 24 * 3_600_000;
/** Items kept per source once its pages are read too. */
const ITEMS_WITH_PAGES = 150;
const MAX_ITEM_AGE_MS = 5 * 24 * 3_600_000; // country papers publish far less often than a wire service
// scoreRisk() (lib/osintFeed.ts) matches English keywords only, so a
// French/Portuguese/Arabic item currently scores near zero regardless of
// actual severity — a real blind spot across the Francophone/Lusophone/
// Arabic-press share of the 260 sources. Translating the top few items per
// source (not all ITEMS_PER_SOURCE) bounds worst-case Workers AI calls to
// BATCH_SIZE * this, keeping one tick's translation cost/latency bounded
// even if every source in a batch turns out to be non-English — a quick,
// representative sample rather than exhaustively translating every item,
// which can be raised later once real Workers AI latency/cost is observed.
const TRANSLATE_TOP_N_PER_SOURCE = 5;
/** Re-run discovery for a source (rather than trusting its last discovered
 *  feedUrl) after this long, in case a site restructures. */
const REDISCOVER_AFTER_MS = 7 * 24 * 3_600_000;

interface SourceState {
  url: string;
  country: string;
  status: "ok" | "no_feed" | "error";
  feedUrl?: string;
  lastCheckedAt: string;
  lastError?: string;
  /** A source with no feed is read from its homepage's article links instead (lib/pageLinks.ts). */
  mode?: "page";
  pageItems?: number;
}

/** A source with no feed is checked for one again daily, not every tick; in between its homepage is read. */
const REDISCOVER_NO_FEED_MS = 24 * 3_600_000;

interface WireItem {
  id: string;
  index: number;
  country: string;
  domain: string;
  title: string;
  link: string;
  published: string;
  description: string;
  /** Set only when title+description were detected as likely non-English
   *  and successfully translated (see lib/translate.ts) — the combined
   *  English text buildSnapshot() risk-scores against instead of the raw
   *  (untranslated) title+description when present. Original title/
   *  description are kept as-is for display either way. */
  riskTextEn?: string;
  /** Set once a translation has been attempted for this item (whether or
   *  not it produced text), so the same item is never sent to the
   *  translation model again on a later crawl tick. */
  translationTried?: boolean;
}

/** One crawled item that is worth reading in full for the escalation
 *  pipeline (escalationIncidents.ts). `sourceCountry` is where the OUTLET is
 *  based — it says nothing about where the reported event happened, and the
 *  pipeline never uses it for attribution. */
export interface EscalationCandidate {
  id: string;
  title: string;
  description: string;
  /** English translation of title+description when the crawl produced one. */
  textEn: string | null;
  link: string;
  published: string;
  domain: string;
  sourceCountry: string;
  priority: number;
}

/** One crawled item that matched a monitoring query (see search()). */
export interface FeedSearchHit {
  title: string;
  /** Feed summary plus, where one exists, its English translation. */
  text: string;
  link: string;
  published: string;
  domain: string;
}

/**
 * A news search feed (Bing News RSS) as a source: it gathers reports from every outlet and blog that mention its
 * terms. Its links go through Bing; the outlet's own address is inside, and the item is credited to that outlet.
 */
const SEARCH_EVERY_MS = 15 * 60_000;
function isSearchFeed(url: string): boolean {
  return /(^|\.)bing\.com$/.test(domainOf(url));
}
/**
 * Watched X accounts as a source: "https://x.com/search?q=from:a OR from:b" is read through the X API (lib/xSearch.ts,
 * with the admin's token and daily read limit) every 15 minutes (X's own search results are kept that long), each post an item credited to its author. Without a
 * token set in Settings it reads nothing and shows as such under collection health.
 */
const X_EVERY_MS = 15 * 60_000;
function isXSource(url: string): boolean {
  return /(^|\.)(x|twitter)\.com$/.test(domainOf(url));
}

function unwrapSearchLink(link: string): string {
  try {
    const u = new URL(link);
    return u.hostname.endsWith("bing.com") ? u.searchParams.get("url") ?? link : link;
  } catch {
    return link;
  }
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export class AfricaWireActor implements DurableObject {
  constructor(
    private readonly state: DurableObjectState,
    private readonly env: Env
  ) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // The admin's extra words and the keywords analysts taught (Training) reach the headline gate here too.
    await loadAiSettings(this.env).catch(() => undefined);

    if (url.pathname === "/process-source") {
      const index = Number(url.searchParams.get("index"));
      if (!isWireIndex(index)) {
        return Response.json({ error: "invalid index" }, { status: 400 });
      }
      await this.processSource(index);
      return Response.json({ processed: index });
    }

    if (url.pathname === "/snapshot") {
      return Response.json(await this.buildSnapshot());
    }

    // Just the tally of how the sources are doing — for the query
    // dashboard's collection-health line, which has no use for the items.
    if (url.pathname === "/health") {
      const sourceEntries = await this.state.storage.list<SourceState>({ prefix: "source:" });
      let ok = 0, noFeed = 0, error = 0;
      for (const s of sourceEntries.values()) {
        // A source read from its homepage (no feed) counts as working when it gave article links.
        if (s.status === "ok" || (s.mode === "page" && (s.pageItems ?? 0) > 0)) ok++;
        else if (s.status === "no_feed") noFeed++;
        else error++;
      }
      return Response.json({ total: WIRE_SOURCE_TOTAL, ok, no_feed: noFeed, error, pending: Math.max(0, WIRE_SOURCE_TOTAL - sourceEntries.size) });
    }

    if (url.pathname === "/escalation-candidates") {
      const maxAgeHours = Number(url.searchParams.get("maxAgeHours")) || 72;
      return Response.json({ candidates: await this.getEscalationCandidates(maxAgeHours) });
    }

    if (url.pathname === "/search" && request.method === "POST") {
      const body = (await request.json().catch(() => ({}))) as { queries?: { id: string; q: string }[]; maxAgeHours?: number; limit?: number };
      return Response.json(await this.search(body.queries ?? [], Number(body.maxAgeHours) || 72, Math.min(Number(body.limit) || 60, 200)));
    }

    return new Response("not found", { status: 404 });
  }

  /** Runs monitoring queries over every already-crawled item from the last
   *  `maxAgeHours` and returns each query's matches, newest first. The
   *  queries are evaluated here, inside the actor, by the same engine that
   *  judges every other article (booleanQuery.ts) — so the caller receives
   *  a handful of matches rather than the whole crawl. Reads storage only;
   *  nothing is re-fetched. Text matched: headline, link, feed summary and,
   *  where one was made, the English translation. */
  private async search(queries: { id: string; q: string }[], maxAgeHours: number, limit: number): Promise<{ results: Record<string, FeedSearchHit[]>; scanned: number }> {
    const compiled: { id: string; parsed: ParsedQuery }[] = [];
    for (const { id, q } of queries) {
      try {
        compiled.push({ id, parsed: parseBooleanQuery(q) });
      } catch {
        // an invalid query simply has no matches
      }
    }
    const results: Record<string, FeedSearchHit[]> = Object.fromEntries(queries.map((q) => [q.id, []]));
    if (compiled.length === 0) return { results, scanned: 0 };

    const cutoff = Date.now() - maxAgeHours * 3_600_000;
    const itemEntries = await this.state.storage.list<WireItem[]>({ prefix: "items:" });
    let scanned = 0;
    for (const items of itemEntries.values()) {
      for (const it of items) {
        if (!it.link || !/^https?:\/\//i.test(it.link)) continue;
        const published = Date.parse(it.published);
        if (!Number.isFinite(published) || published < cutoff) continue;
        scanned++;
        const text = [it.description, it.riskTextEn].filter(Boolean).join(" ");
        const fields = { content: `${it.title} ${it.link} ${text}`, title: it.title, url: it.link, domain: it.domain };
        for (const { id, parsed } of compiled) {
          if (evaluate(parsed, fields)) results[id].push({ title: it.title, text, link: it.link, published: new Date(published).toISOString(), domain: it.domain });
        }
      }
    }
    for (const id of Object.keys(results)) {
      results[id].sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
      results[id] = results[id].slice(0, limit);
    }
    return { results, scanned };
  }

  /** Every already-crawled item from the last `maxAgeHours` whose text
   *  mentions violence, an armed actor or military activity in any of the
   *  crawl's languages — a deliberately loose, high-recall filter (see
   *  lib/escalationKeywords.ts's isCandidateText). This does NOT decide
   *  anything: it only picks what the escalation pipeline should fetch and
   *  read. Reads back DO storage already populated by processSource(); no
   *  re-fetch. Highest reading priority first, then newest. */
  private async getEscalationCandidates(maxAgeHours: number): Promise<EscalationCandidate[]> {
    const cutoff = Date.now() - maxAgeHours * 3_600_000;
    const itemEntries = await this.state.storage.list<WireItem[]>({ prefix: "items:" });
    const out: EscalationCandidate[] = [];
    // Headlines the keyword filter turns away go to the AI's own screening (lib/headlineTriage.ts), once each.
    const triage = (await this.state.storage.get<Record<string, { y: boolean; at: number }>>("headline-triage")) ?? {};
    const unjudged: { id: string; title: string; description: string; item: WireItem }[] = [];
    for (const items of itemEntries.values()) {
      for (const it of items) {
        if (!it.link || !/^https?:\/\//i.test(it.link)) continue;
        const published = Date.parse(it.published);
        if (!Number.isFinite(published) || published < cutoff) continue;
        const text = `${it.title} ${it.description} ${it.riskTextEn ?? ""}`;
        // The same headline gate the pipeline applies (lib/titleGate.ts): every language the Lens reads. What it turns
        // away goes to the AI's screening, and what the AI keeps is read like the rest.
        if (!isCandidateText(text) && !titleIsRelevant(text)) {
          const t = triage[it.id];
          if (!t) unjudged.push({ id: it.id, title: it.title, description: it.description, item: it });
          if (!t?.y) continue;
        }
        out.push({
          id: it.id,
          title: it.title,
          description: it.description,
          textEn: it.riskTextEn ?? null,
          link: it.link,
          published: it.published,
          domain: it.domain,
          sourceCountry: it.country,
          priority: candidatePriority(text),
        });
      }
    }
    if (unjudged.length && (this.env.HEADLINE_TRIAGE ?? "true") !== "false") {
      // Africa and the Middle East first, then the rest of the world; newest first within each.
      const g = (u: { item: WireItem }) => (isGlobalSourceCountry(u.item.country) ? 1 : 0);
      const newest = unjudged.sort((a, b) => g(a) - g(b) || Date.parse(b.item.published) - Date.parse(a.item.published)).slice(0, TRIAGE_PER_CALL);
      const { yes, judged } = await triageHeadlines(this.env, newest).catch(() => ({ yes: new Set<string>(), judged: new Set<string>() }));
      const now = Date.now();
      for (const id of judged) triage[id] = { y: yes.has(id), at: now };
      for (const u of newest) {
        if (!yes.has(u.id)) continue;
        const it = u.item;
        out.push({ id: it.id, title: it.title, description: it.description, textEn: it.riskTextEn ?? null, link: it.link, published: it.published, domain: it.domain, sourceCountry: it.country, priority: 0 });
      }
      // Kept for three days, the longest an item is a candidate.
      // Kept 60 days (no age limit on collection since 13 Dec 2026): an older headline is not judged again each round.
      for (const [id, v] of Object.entries(triage)) if (now - v.at > 60 * 86_400_000) delete triage[id];
      await this.state.storage.put("headline-triage", triage);
    }
    // Africa and the Middle East first, then the rest of the world (lib/globalCoverage.ts).
    const gl = (c: EscalationCandidate) => (isGlobalSourceCountry(c.sourceCountry) ? 1 : 0);
    out.sort((a, b) => gl(a) - gl(b) || b.priority - a.priority || Date.parse(b.published) - Date.parse(a.published));
    return out.slice(0, 2500);
  }

  private async processSource(index: number): Promise<void> {
    const source = wireSource(index);
    if (!source) return;
    const key = `source:${index}`;
    const existing = await this.state.storage.get<SourceState>(key);
    const now = Date.now();
    if (isXSource(source.url)) {
      await this.readX(index, source, existing, now);
      return;
    }
    const needsDiscovery =
      !existing ||
      existing.url !== source.url || // the source's address changed (a news search reworded): start afresh
      existing.status === "error" ||
      now - Date.parse(existing.lastCheckedAt) > (existing.status === "no_feed" ? REDISCOVER_NO_FEED_MS : REDISCOVER_AFTER_MS);

    let feedUrl: string | undefined = existing?.status === "ok" ? existing.feedUrl : undefined;
    let state: SourceState;

    if (needsDiscovery) {
      const discovered = await discoverFeed(source.url);
      if (discovered.status === "ok") {
        feedUrl = discovered.feedUrl;
        state = { url: source.url, country: source.country, status: "ok", feedUrl, lastCheckedAt: new Date(now).toISOString() };
      } else if (discovered.status === "no_feed") {
        state = { url: source.url, country: source.country, status: "no_feed", lastCheckedAt: new Date(now).toISOString() };
      } else {
        state = { url: source.url, country: source.country, status: "error", lastError: discovered.message, lastCheckedAt: new Date(now).toISOString() };
      }
      await this.state.storage.put(key, state);
    } else {
      state = existing!;
    }

    if (state.status === "no_feed") {
      await this.readHomepage(index, source, state, now);
      return;
    }
    if (state.status !== "ok" || !feedUrl) return;
    // A news search is asked every 15 minutes, not every 2: the search engine updates no faster, and asking it
    // dozens of times a minute would get the platform turned away.
    if (isSearchFeed(source.url)) {
      const last = await this.state.storage.get<number>(`fetchedAt:${index}`);
      if (last && now - last < SEARCH_EVERY_MS) return;
      await this.state.storage.put(`fetchedAt:${index}`, now);
    }

    try {
      const res = await fetch(feedUrl, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": "Mozilla/5.0 (compatible; TheLens/1.0)" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const search = isSearchFeed(source.url);
      const items = parseRSSItems(await res.text(), domainOf(source.url))
        .map((it) => (search ? { ...it, link: unwrapSearchLink(it.link) } : it))
        .slice(0, search ? ITEMS_PER_SOURCE * 2 : ITEMS_PER_SOURCE);
      const fresh = items.filter((it) => now - Date.parse(it.pubDate) <= MAX_ITEM_AGE_MS);

      // Each source is re-crawled every 5 minutes, and its feed mostly holds
      // the same items as last time. Translations are therefore carried over
      // from the previous crawl by item id, and only items never seen before
      // are sent to the translation model. (Without this, every non-English
      // item was re-translated on every tick — the same headline translated
      // ~288 times a day — which was by far this app's largest Workers AI cost.)
      const previous = new Map((await this.state.storage.get<WireItem[]>(`items:${index}`))?.map((it) => [it.id, it]) ?? []);
      // Translation is OFF unless TRANSLATION_ENABLED = "true" (see
      // bindings.ts) — switched off at Simon's request to stop its Workers AI
      // cost. With it off no translation model is ever called; items that
      // were translated earlier keep their text. The escalation pipeline
      // does not depend on it (it reads each article in its own language).
      const translationOn = (this.env.TRANSLATION_ENABLED ?? "false") === "true";
      let translateBudget = translationOn ? TRANSLATE_TOP_N_PER_SOURCE : 0;
      const wireItems: WireItem[] = await Promise.all(
        fresh.map(async (it) => {
          const id = hashId(`${index}:${it.link || it.title}`);
          const combined = `${it.title} ${it.description}`;
          const seen = previous.get(id);
          let riskTextEn = seen?.riskTextEn;
          let translationTried = seen?.translationTried ?? riskTextEn !== undefined;
          if (!translationTried && translateBudget > 0 && detectNonEnglish(combined)) {
            translateBudget--;
            translationTried = true;
            const result = await translateToEnglish(this.env, combined);
            if (result.translated) riskTextEn = result.text;
          }
          return {
            id,
            index,
            country: source.country,
            domain: search ? domainOf(it.link) : domainOf(source.url),
            title: it.title,
            link: it.link,
            published: it.pubDate,
            description: it.description,
            riskTextEn,
            translationTried,
          };
        })
      );
      // The outlet's own pages too (not for a news search): every story it is showing, not just the feed's latest.
      const pages = search ? [] : await this.pageItems(index, source, now, false);
      const seenLinks = new Set(wireItems.map((it) => it.link));
      const merged = [...wireItems, ...pages.filter((it) => !seenLinks.has(it.link))];
      await this.state.storage.put(`items:${index}`, merged.slice(0, ITEMS_WITH_PAGES));
    } catch (err) {
      // A working feed that fails on one particular fetch (transient 5xx,
      // timeout) shouldn't flip the source back to "error" and force a
      // rediscovery next cycle — just leave whatever items it last had.
      await this.state.storage.put(key, { ...state, lastError: err instanceof Error ? err.message : "fetch failed" });
    }
  }

  /**
   * A source without a feed: the article links on its homepage become its items. Each story is dated from its
   * address when it carries a date, else from when it first appeared on the homepage. What is on the homepage the
   * first time it is read is noted as already there, so the backlog is not taken for news.
   */
  private async readX(index: number, source: { url: string; country: string }, existing: SourceState | undefined, now: number): Promise<void> {
    const key = `source:${index}`;
    const last = await this.state.storage.get<number>(`fetchedAt:${index}`);
    if (existing?.url === source.url && last && now - last < X_EVERY_MS) return;
    await this.state.storage.put(`fetchedAt:${index}`, now);
    const base: SourceState = { url: source.url, country: source.country, status: "ok", feedUrl: source.url, lastCheckedAt: new Date(now).toISOString() };
    try {
      // No protest or organising terms in X searches, and no X posts about protests (lib/xPolicy.ts).
      const q = sanitizeXQuery(new URL(source.url).searchParams.get("q") ?? "");
      // The X search adds "-is:retweet" itself (wrapping it twice pushed the longest searches past X's 512 characters).
      // Only posts newer than the last one seen are asked for (each post is read and paid for once); the earlier
      // ones stay in this source's items below. A search reworded starts afresh.
      const sinceKey = `xSince:${index}`;
      const since = existing?.url === source.url ? ((await this.state.storage.get<string>(sinceKey)) ?? null) : null;
      let read: Awaited<ReturnType<typeof readFollowed>> = { posts: [], complete: true, newestId: null };
      if (q) {
        try {
          read = await readFollowed(this.env, q, since);
        } catch (err) {
          // X refuses a since_id older than its 7-day window (after a long stop): search again without it.
          if (!since || !/since_id/i.test(err instanceof Error ? err.message : "")) throw err;
          read = await readFollowed(this.env, q, null);
        }
      }
      const found = read?.posts ?? null;
      // The place moves on only once everything newer was read: a page that failed is asked for again next time
      // (posts X already billed today are not billed again, and those already kept are not kept twice).
      if (read?.complete && read.newestId) await this.state.storage.put(sinceKey, read.newestId);
      const posts = found?.filter((p) => !isProtestText(p.text)) ?? null;
      if (!posts) {
        await this.state.storage.put(key, { ...base, status: "error", lastError: "No X API token set in Settings" });
        await recordXCollection(this.env, { error: "No X API token is set in Settings, so nothing is read from X." });
        return;
      }
      const items: WireItem[] = posts
        .filter((p) => now - Date.parse(p.createdAt) <= MAX_ITEM_AGE_MS)
        .map((p) => ({
          id: hashId(`${index}:${p.id}`),
          index,
          country: source.country,
          domain: "x.com",
          // Who the account is (data/xAccountLeans.ts) rides with the post, so the coder can attribute the report.
          title: `@${p.author.username}${xAccountLean(p.author.username) ? ` [${xAccountLean(p.author.username)}]` : ""}: ${p.text.replace(/\s+/g, " ").slice(0, 240)}`,
          link: p.url,
          published: p.createdAt,
          description: p.text,
          translationTried: true,
        }));
      const kept = since ? ((await this.state.storage.get<WireItem[]>(`items:${index}`)) ?? []).filter((it) => now - Date.parse(it.published) <= MAX_ITEM_AGE_MS) : [];
      const fresh = new Set(items.map((it) => it.id));
      await this.state.storage.put(`items:${index}`, [...items, ...kept.filter((it) => !fresh.has(it.id))].slice(0, 200));
      await this.state.storage.put(key, base);
      await recordXCollection(this.env, { posts: items.length });
    } catch (err) {
      const why = err instanceof Error ? err.message : "X read failed";
      await this.state.storage.put(key, { ...base, status: "error", lastError: why });
      await recordXCollection(this.env, { error: why });
    }
  }

  private async readHomepage(index: number, source: { url: string; country: string }, state: SourceState, now: number): Promise<void> {
    const key = `source:${index}`;
    try {
      const items = await this.pageItems(index, source, now, true);
      const count = (await this.state.storage.get<number>(`pageLinks:${index}`)) ?? 0;
      await this.state.storage.put(`items:${index}`, items.slice(0, ITEMS_WITH_PAGES));
      await this.state.storage.put(key, { ...state, mode: "page", pageItems: count, lastError: count ? undefined : "no article links found on the homepage" });
    } catch (err) {
      await this.state.storage.put(key, { ...state, mode: "page", lastError: err instanceof Error ? err.message : "homepage fetch failed" });
    }
  }

  /**
   * The stories an outlet is showing on its homepage and its news sections (News, Crime, Security, Regions…, found on
   * the homepage and looked for again daily). Each story is dated from its address when it carries a date, else from
   * when it first appeared; what is on the pages the first time they are read is noted as already there, so the
   * backlog is not taken for news. Opened every PAGES_EVERY_MS (`always` for an outlet with no feed, every crawl);
   * between openings the stories found last time are returned.
   */
  private async pageItems(index: number, source: { url: string; country: string }, now: number, always: boolean): Promise<WireItem[]> {
    const cacheKey = `pageItems:${index}`;
    const last = await this.state.storage.get<number>(`pagesAt:${index}`);
    if (!always && last && now - last < PAGES_EVERY_MS) return (await this.state.storage.get<WireItem[]>(cacheKey)) ?? [];
    await this.state.storage.put(`pagesAt:${index}`, now);
    const ua = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" };
    const get = async (url: string) => {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: ua });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { html: await res.text(), url: res.url || url };
    };
    let home: { html: string; url: string };
    try {
      home = await get(source.url);
    } catch (err) {
      if (always) throw err;
      return (await this.state.storage.get<WireItem[]>(cacheKey)) ?? [];
    }
    // The news sections: found on the homepage, remembered for a day.
    const sec = await this.state.storage.get<{ at: number; urls: string[] }>(`sections:${index}`);
    let sections = sec?.urls ?? [];
    if (!sec || now - sec.at > SECTIONS_EVERY_MS) {
      sections = extractSectionLinks(home.html, home.url, 4);
      await this.state.storage.put(`sections:${index}`, { at: now, urls: sections });
    }
    const pages = [home, ...(await Promise.all(sections.map((u) => get(u).catch(() => null)))).filter((p): p is { html: string; url: string } => !!p)];
    const links = [...new Map(pages.flatMap((p) => extractArticleLinks(p.html, p.url, 80)).map((l) => [l.link, l])).values()];
    await this.state.storage.put(`pageLinks:${index}`, links.length);

    const seenKey = `pageSeen:${index}`;
    const stored = await this.state.storage.get<Record<string, string>>(seenKey);
    const firstRead = !stored;
    const seenAt: Record<string, string> = {};
    const keepAfter = now - 10 * 24 * 3_600_000;
    for (const [id, at] of Object.entries(stored ?? {})) if (Date.parse(at) >= keepAfter || at.startsWith("1970")) seenAt[id] = at;
    const items: WireItem[] = [];
    for (const l of links) {
      const id = hashId(`${index}:${l.link}`);
      seenAt[id] ??= firstRead ? new Date(0).toISOString() : new Date(now).toISOString();
      const published = l.published ?? seenAt[id];
      if (now - Date.parse(published) > MAX_ITEM_AGE_MS) continue;
      items.push({ id, index, country: source.country, domain: domainOf(source.url), title: l.title, link: l.link, published, description: l.title, translationTried: true });
    }
    // The baseline marks are dropped once those links have left the pages.
    const onPage = new Set(links.map((l) => hashId(`${index}:${l.link}`)));
    for (const [id, at] of Object.entries(seenAt)) if (at.startsWith("1970") && !onPage.has(id)) delete seenAt[id];
    await this.state.storage.put(seenKey, seenAt);
    await this.state.storage.put(cacheKey, items);
    return items;
  }

  private async buildSnapshot(): Promise<{
    alerts: (WireItem & { risk_score: number; risk_keywords: string[]; coords: [number, number] | null; coords_default: boolean })[];
    sourceHealth: { total: number; ok: number; no_feed: number; error: number; pending: number };
    fetchedAt: string;
  }> {
    const sourceEntries = await this.state.storage.list<SourceState>({ prefix: "source:" });
    const itemEntries = await this.state.storage.list<WireItem[]>({ prefix: "items:" });

    let ok = 0, noFeed = 0, error = 0;
    for (const s of sourceEntries.values()) {
      if (s.status === "ok" || (s.mode === "page" && (s.pageItems ?? 0) > 0)) ok++;
      else if (s.status === "no_feed") noFeed++;
      else error++;
    }

    const allItems = [...itemEntries.values()].flat();
    const alerts = allItems.map((it) => {
      const risk = scoreRisk(it.riskTextEn ?? `${it.title} ${it.description}`);
      const centroid = AFRICA_CENTROIDS[it.country];
      return {
        ...it,
        risk_score: risk.score,
        risk_keywords: risk.matched,
        coords: centroid ?? null,
        coords_default: !centroid || it.country === PAN_AFRICAN || it.country === INSTITUTION,
      };
    });
    alerts.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));

    return {
      alerts,
      sourceHealth: { total: WIRE_SOURCE_TOTAL, ok, no_feed: noFeed, error, pending: WIRE_SOURCE_TOTAL - sourceEntries.size },
      fetchedAt: new Date().toISOString(),
    };
  }
}
