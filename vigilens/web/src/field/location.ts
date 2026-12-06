// Location for Vigilens: the phone's GPS works with no internet and no cell network, so every message can carry
// a position even in a total shutdown. While the app is open it keeps a live fix (watchPosition), so pressing SOS
// never waits for a cold GPS start; the last fix is kept on the phone so it survives the app being reopened.

export interface Fix { lat: number; lon: number; acc: number; at: number }

const KEY = 'vg.fix';
let last: Fix | null = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } })();
const listeners = new Set<(f: Fix) => void>();

function save(p: GeolocationPosition) {
  last = { lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.round(p.coords.accuracy), at: p.timestamp || Date.now() };
  try { localStorage.setItem(KEY, JSON.stringify(last)); } catch { /* storage full */ }
  listeners.forEach((l) => l(last!));
}

export const lastFix = () => last;
export const onFix = (l: (f: Fix) => void) => { listeners.add(l); return () => listeners.delete(l); };

let watchId: number | null = null;
/** Keep a live GPS fix while the app is open and visible. */
export function startTracking() {
  if (watchId != null || !('geolocation' in navigator)) return;
  watchId = navigator.geolocation.watchPosition(save, () => undefined, { enableHighAccuracy: true, maximumAge: 30_000, timeout: 60_000 });
}
export function stopTracking() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
}

/**
 * The best position to put in a message: a fix from the last 2 minutes at once; otherwise wait up to `waitMs` for a
 * fresh one; failing that, a fix up to 30 minutes old (better than nothing in an emergency). Null if there is none.
 */
export function getFix(waitMs: number): Promise<Fix | null> {
  if (last && Date.now() - last.at < 2 * 60_000) return Promise.resolve(last);
  return new Promise((res) => {
    if (!('geolocation' in navigator)) return res(stale());
    const t = setTimeout(() => res(stale()), waitMs);
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(t); save(p); res(last); },
      () => { clearTimeout(t); res(stale()); },
      { enableHighAccuracy: true, timeout: waitMs, maximumAge: 60_000 },
    );
  });
}
const stale = () => (last && Date.now() - last.at < 30 * 60_000 ? last : null);

/** Ask for location permission now (at enrollment), so the prompt never gets in the way of an SOS later. */
export function primeLocation() {
  if ('geolocation' in navigator) navigator.geolocation.getCurrentPosition(save, () => undefined, { enableHighAccuracy: true, timeout: 30_000, maximumAge: 0 });
}
