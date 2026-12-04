import { htmlToText } from "./telegram";

/**
 * Article links read straight from an outlet's homepage, for outlets that publish no RSS or Atom feed (the
 * Djibouti news agency ADI, for one). A link counts as an article when it stays on the outlet's own site, its
 * text reads like a headline (several words, not a menu label) and its address looks like a story (a long slug,
 * a number or a dated path), not a section, tag, author or account page. The date is taken from the address when
 * it carries one; otherwise the crawler dates the story from when it first appeared on the homepage.
 */

export interface PageLink {
  title: string;
  link: string;
  /** From a dated address (/2026/12/03/…); null when the address carries no date. */
  published: string | null;
}

const ANCHOR_RX = /<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
const NOT_ARTICLE_RX =
  /\/(?:tag|tags|category|categories|categorie|rubrique|section|author|auteur|page|search|recherche|login|register|account|contact|about|a-propos|privacy|terms|feed|rss|wp-admin|wp-login|cart|shop|subscribe|abonnement|newsletter|video|videos|photos|gallery|galerie)(?:\/|$)/i;
const FILE_RX = /\.(?:jpe?g|png|gif|webp|svg|pdf|mp3|mp4|zip|docx?|xlsx?)(?:\?|$)/i;

function dateFromPath(path: string): string | null {
  const m = /\/(20\d{2})[/-](0[1-9]|1[0-2])[/-](0[1-9]|[12]\d|3[01])(?:\/|-|$)/.exec(path);
  return m ? `${m[1]}-${m[2]}-${m[3]}T12:00:00Z` : null;
}

function looksLikeStory(path: string): boolean {
  if (NOT_ARTICLE_RX.test(path) || FILE_RX.test(path)) return false;
  const segs = path.split("/").filter(Boolean);
  if (!segs.length) return false;
  const last = segs[segs.length - 1];
  return /\d{3,}/.test(path) || last.split("-").length >= 4 || !!dateFromPath(path);
}

export function extractArticleLinks(html: string, pageUrl: string, max = 40): PageLink[] {
  let base: URL;
  try {
    base = new URL(pageUrl);
  } catch {
    return [];
  }
  const host = base.hostname.replace(/^www\./, "");
  const out: PageLink[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(ANCHOR_RX)) {
    let url: URL;
    try {
      url = new URL(htmlToText(m[1]).trim(), base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || url.hostname.replace(/^www\./, "") !== host) continue;
    url.hash = "";
    const link = url.toString();
    if (seen.has(link) || !looksLikeStory(url.pathname)) continue;
    const title = htmlToText(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    const words = title.split(" ").length;
    if (title.length < 25 || title.length > 220 || words < 4) continue;
    seen.add(link);
    out.push({ title, link, published: dateFromPath(url.pathname) });
    if (out.length >= max) break;
  }
  return out;
}
