/**
 * After a deploy, a page opened before it still asks for the previous version's files, which are gone ("Failed to
 * fetch dynamically imported module"). The cure is a reload, which fetches the new version. It is done on its own.
 *
 * While a new version is still reaching every Cloudflare server (a minute or so), a reload can be handed the previous
 * start page again, which asks for the same missing file. So each missing file gets up to four reloads, the later
 * ones after a short wait, and every reload asks the server for a fresh start page (a "__v" mark in the address,
 * removed again once the page opens). A file still missing after that is a real fault and shows its message.
 */
const KEY = "lens.staleBuildReloaded";
const WAITS = [0, 4_000, 12_000, 30_000];
const PARAM = "__v";

export function isStaleBuildError(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e ?? "");
  return /dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading chunk [\w-]+ failed/i.test(m);
}

/** Reloads with a fresh start page, bypassing any copy the browser or a server kept. */
export function freshReload(): void {
  const u = new URL(location.href);
  u.searchParams.set(PARAM, String(Date.now()));
  location.replace(u.toString());
}

/** Removes the reload mark from the address once the page has opened. */
export function clearReloadMark(): void {
  const u = new URL(location.href);
  if (!u.searchParams.has(PARAM)) return;
  u.searchParams.delete(PARAM);
  history.replaceState(history.state, "", u.pathname + u.search + u.hash);
}

let pending = false;

/** Reloads to the new version; false when this missing file has had all its reloads. */
export function reloadForNewVersion(e?: unknown): boolean {
  if (pending) return true;
  const m = e instanceof Error ? e.message : String(e ?? "");
  const file = (/\/assets\/\S+?\.(?:js|css)/.exec(m)?.[0] ?? "unknown").replace(/\?.*$/, "");
  let tries = 0;
  try {
    const seen: Record<string, { n: number; t: number } | number> = JSON.parse(sessionStorage.getItem(KEY) || "{}");
    const prev = seen[file];
    const rec = typeof prev === "object" && prev && Date.now() - prev.t < 10 * 60_000 ? prev : { n: 0, t: Date.now() };
    if (rec.n >= WAITS.length) return false;
    tries = rec.n;
    seen[file] = { n: rec.n + 1, t: rec.t };
    sessionStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    /* storage unavailable: reload anyway */
  }
  pending = true;
  setTimeout(freshReload, WAITS[tries] ?? 0);
  return true;
}
