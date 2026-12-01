import type { Env } from "../bindings";
import type { UserRole } from "../types";
import { first } from "../db";

/**
 * Someone opening a published dashboard or point-of-interest link has no account. The link's page sends its token
 * (header X-Lens-Share), and for the few read-only feeds a published page needs to draw itself — the live map layers,
 * the basemap key, boundaries, and the points of interest it shows — the request is served as the item's owner would
 * see it. Nothing else: no writes, no other routes, and only while the item is still published.
 */

export interface ShareViewer {
  ownerId: string;
  role: UserRole;
  /** Points of interest the shared item shows; a viewer sees only these. */
  poiIds: string[];
}

/** What a link's viewer may read. Everything is GET. */
const SHARE_READABLE: RegExp[] = [
  /^\/api\/live-layers\//,
  /^\/api\/map-settings\/provider(\/extras)?$/,
  /^\/api\/boundaries(\/|$)/,
  /^\/api\/pois\/?$/,
  /^\/api\/pois\/[^/]+\/incidents$/,
];

export function shareMayRead(method: string, path: string): boolean {
  const m = method.toUpperCase();
  return (m === "GET" || m === "HEAD") && SHARE_READABLE.some((re) => re.test(path));
}

const cache = new Map<string, { at: number; v: ShareViewer | null }>();

export async function resolveShareViewer(env: Env, token: string): Promise<ShareViewer | null> {
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(token)) return null;
  const hit = cache.get(token);
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  let v: ShareViewer | null = null;
  const dash = await first<{ owner_id: string | null; widgets: string | null; share_expires_at: string | null }>(
    env.DB,
    "SELECT owner_id, widgets, share_expires_at FROM custom_dashboards WHERE share_token = ? AND is_public = 1",
    [token]
  ).catch(() => null);
  if (dash?.owner_id && (!dash.share_expires_at || dash.share_expires_at > new Date().toISOString())) {
    let widgets: { poiId?: string }[] = [];
    try {
      widgets = JSON.parse(dash.widgets ?? "[]");
    } catch {
      widgets = [];
    }
    const poiIds = Array.isArray(widgets) ? widgets.map((w) => w?.poiId).filter((x): x is string => typeof x === "string") : [];
    v = { ownerId: dash.owner_id, role: "client", poiIds };
  } else {
    const poi = await first<{ id: string; owner_id: string }>(env.DB, "SELECT id, owner_id FROM pois WHERE share_token = ? AND is_public = 1", [token]).catch(() => null);
    if (poi?.owner_id) v = { ownerId: poi.owner_id, role: "client", poiIds: [poi.id] };
  }
  if (v) {
    const u = await first<{ role: UserRole }>(env.DB, "SELECT role FROM users WHERE id = ?", [v.ownerId]).catch(() => null);
    if (!u) v = null;
    else v.role = u.role;
  }
  cache.set(token, { at: Date.now(), v });
  return v;
}

/** Tests: forget what was looked up. */
export function resetShareViewerCache(): void {
  cache.clear();
}
