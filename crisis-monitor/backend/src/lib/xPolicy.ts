/**
 * The rules The Lens follows for X data (Dec 2026), as set out in the use case Afrilens gave X (the X API
 * use-case doc). X's developer terms forbid tracking, alerting or monitoring protests, rallies and organising,
 * tracking unions and activist groups, and surveillance of people. So:
 *
 *  - X searches never ask for protest or political-organising terms, and X posts about protests are set aside
 *    before they reach collection: protest incidents come from news only.
 *  - Social listening reads X only for topics and places, never for an account or a person (from:, to:, @):
 *    the accounts The Lens follows are a reviewed list of organisations and public figures (data/africaSources.ts).
 *  - Logins of a client marked as a government, law-enforcement, military or intelligence body receive no X data.
 */

/** Protest, rally and organising words in the languages The Lens searches. */
const PROTEST_WORDS = [
  // Words with another common meaning in conflict reporting ("drone strike", "African Union", "march on the city")
  // are only listed in phrases.
  "protest", "protests", "protester", "protesters", "protestors", "demonstration", "demonstrations", "demonstrators", "rally", "rallies",
  "sit-in", "general strike", "labour strike", "labor strike", "workers' strike", "teachers' strike", "doctors' strike", "picket", "boycott",
  "activist", "activists", "trade union", "trade unions", "opposition supporters", "protest march", "street march",
  "manifestation", "manifestations", "manifestants", "grève", "greve", "rassemblement",
  "maandamano", "mgomo", "مظاهرة", "مظاهرات", "احتجاج", "احتجاجات", "اعتصام", "إضراب", "موكب", "مواكب", "lanqayn", "bannaanbax", "ሰልፍ", "የተቃውሞ",
];
const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PROTEST_RE = new RegExp(`(^|[^\\p{L}])(${PROTEST_WORDS.map(escape).join("|")})(?=$|[^\\p{L}])`, "iu");

/** True when a post or headline is about a protest, rally, strike or organising. */
export function isProtestText(text: string): boolean {
  return PROTEST_RE.test(text);
}

/**
 * Takes protest and organising terms out of an X query: from each OR group, the alternatives that are such terms
 * ("protest", "\"political rally\"", maandamano) are dropped, and an OR group left empty is removed.
 */
export function sanitizeXQuery(query: string): string {
  const term = /"[^"]*"|\S+/g;
  const isProtest = (t: string) => isProtestText(t.replace(/^-?\(?|\)?$/g, "").replace(/"/g, ""));
  const cleanGroup = (inner: string): string => {
    const parts = inner.split(/\s+OR\s+/);
    const kept = parts.filter((p) => !isProtest(p.trim()));
    return kept.join(" OR ");
  };
  // Bracketed OR groups first, then the bare terms between them.
  let out = query.replace(/\(([^()]*)\)/g, (_m, inner: string) => {
    const g = cleanGroup(inner);
    return g.trim() ? `(${g})` : "";
  });
  out = (out.match(term) ?? []).filter((t) => t === "OR" || !(isProtest(t) && !t.startsWith("("))).join(" ");
  return out.replace(/\(\s*OR\s+/g, "(").replace(/\s+OR\s*\)/g, ")").replace(/(^|\s)OR(\s+OR)+/g, " OR").replace(/^\s*OR\s+|\s+OR\s*$/g, "").replace(/\s{2,}/g, " ").trim();
}

/** Why a social-listening query may not be run against X (null: it may). */
export function listeningQueryProblem(query: string): string | null {
  if (/(^|[\s(])(from:|to:|@|retweets_of:|url:x\.com|url:twitter\.com)/i.test(query)) return "X is only searched by topic and place here, not by account or person.";
  if (isProtestText(query)) return "X is not searched for protests, rallies or organising; that reporting comes from news sources.";
  return null;
}

const X_URL = /^https?:\/\/(www\.|mobile\.)?(x|twitter)\.com\//i;
const URL_KEYS = ["url", "link", "source_url", "sourceUrl", "sourceURL", "href"];

/** True when a JSON object is an X post or carries one as its address. */
function isXObject(v: Record<string, unknown>): boolean {
  return URL_KEYS.some((k) => typeof v[k] === "string" && X_URL.test(v[k] as string)) || (typeof v.domain === "string" && /^(x|twitter)\.com$/i.test(v.domain));
}

/**
 * Removes X content from a JSON answer, for logins that may not receive X data: list entries that are X posts
 * or carry an X address are dropped, and a lone object that is one is blanked to null. `changed` says whether
 * anything was removed.
 */
export function scrubXContent(value: unknown): { value: unknown; changed: boolean } {
  let changed = false;
  const walk = (v: unknown, depth: number): unknown => {
    if (depth > 12 || v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) {
      const out: unknown[] = [];
      for (const x of v) {
        if (x && typeof x === "object" && !Array.isArray(x) && isXObject(x as Record<string, unknown>)) {
          changed = true;
          continue;
        }
        out.push(walk(x, depth + 1));
      }
      return out;
    }
    const o = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) {
      if (k === "xPosts" && Array.isArray(x)) {
        changed = changed || x.length > 0;
        out[k] = [];
      } else if (x && typeof x === "object" && !Array.isArray(x) && isXObject(x as Record<string, unknown>)) {
        changed = true;
        out[k] = null;
      } else out[k] = walk(x, depth + 1);
    }
    return out;
  };
  return { value: walk(value, 0), changed };
}
