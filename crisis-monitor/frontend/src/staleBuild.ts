/**
 * After a deploy, a page opened before it still asks for the previous version's files, which are gone ("Failed to
 * fetch dynamically imported module"). The cure is a reload, which fetches the new version. It is done on its own,
 * once for each missing file: two deploys in quick succession each get their reload, while a file that is still
 * missing after its reload (a real fault) shows its message instead of looping.
 */
const KEY = "lens.staleBuildReloaded";

export function isStaleBuildError(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e ?? "");
  return /dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading chunk [\w-]+ failed/i.test(m);
}

/** Reloads to the new version; false when this missing file already had its reload. */
export function reloadForNewVersion(e?: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e ?? "");
  const file = (/\/assets\/\S+?\.(?:js|css)/.exec(m)?.[0] ?? "unknown").replace(/\?.*$/, "");
  try {
    const seen: Record<string, number> = JSON.parse(sessionStorage.getItem(KEY) || "{}");
    if (seen[file] && Date.now() - seen[file] < 10 * 60_000) return false;
    seen[file] = Date.now();
    sessionStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    /* storage unavailable: reload anyway */
  }
  location.reload();
  return true;
}
