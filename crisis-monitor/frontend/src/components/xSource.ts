/** X (Twitter) sources, named as such wherever an alert shows its sources (Dec 2026). */
const X_POST = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:\/|$)/i;

/** "X @handle" for a link to a post on X, else the domain as given. */
export function sourceLabel(url: string | null | undefined, domain: string): string {
  // The server already names X sources with who the account is ("X @handle (journalist)").
  if (/^X( @|$)/.test(domain)) return domain;
  const m = url ? X_POST.exec(url) : null;
  if (!m) return domain;
  return ["i", "search", "home"].includes(m[1].toLowerCase()) ? "X" : `X @${m[1]}`;
}

export const isXSource = (url: string | null | undefined, domain?: string) => (!!url && X_POST.test(url)) || /^(x|twitter)\.com$/i.test(domain ?? "") || /^X( @|$)/.test(domain ?? "");

/** A short tag for an alert by how much of its reporting comes from X: none, some, or all. */
export function xTag(sources: { url: string | null; domain: string }[]): string | null {
  const n = sources.filter((s) => isXSource(s.url, s.domain)).length;
  if (!n) return null;
  return n === sources.length ? "FROM X ONLY · UNCONFIRMED" : "INCLUDES X POSTS";
}
