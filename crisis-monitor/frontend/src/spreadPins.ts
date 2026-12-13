/**
 * No incident drawn on top of another (13 Dec 2026, "as a matter of principle"). Pins that sit on the same spot, or
 * within about 300 m of each other, are drawn a little apart: the first stays where it is and the rest are set on a
 * small spiral around it (golden angle, about 1.2 km out for the second, widening gently), so every pin can be seen,
 * hovered and clicked. The stored coordinates are not changed; only where the pin is drawn. The same points always
 * get the same offsets (ordered by id), so pins do not jump between refreshes.
 */
const CELL = 0.003; // about 300 m
const STEP = 0.011; // about 1.2 km
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** `taken`: pins another layer already draws at these spots (they keep their places, and these go around them). */
export function spreadOverlaps<T>(
  items: T[],
  get: (t: T) => { lat: number; lng: number; id: string } | null,
  set: (t: T, lat: number, lng: number) => T,
  taken: { lat: number; lng: number }[] = []
): T[] {
  const held = new Map<string, { lat: number; lng: number; n: number }>();
  for (const p of taken) {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
    const k = `${Math.round(p.lat / CELL)}:${Math.round(p.lng / CELL)}`;
    const h = held.get(k);
    if (h) h.n++;
    else held.set(k, { lat: p.lat, lng: p.lng, n: 1 });
  }
  const groups = new Map<string, number[]>();
  items.forEach((t, i) => {
    const p = get(t);
    if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return;
    const k = `${Math.round(p.lat / CELL)}:${Math.round(p.lng / CELL)}`;
    const g = groups.get(k);
    if (g) g.push(i);
    else groups.set(k, [i]);
  });
  const out = items.slice();
  for (const [k, idx] of groups) {
    const h = held.get(k);
    if (idx.length < 2 && !h) continue;
    const sorted = idx.map((i) => ({ i, p: get(items[i])! })).sort((a, b) => a.p.id.localeCompare(b.p.id));
    const { lat: lat0, lng: lng0 } = h ?? sorted[0].p;
    const skip = h ? h.n : 0; // the spiral's first places are the other layer's pins
    const cos = Math.max(0.2, Math.cos((lat0 * Math.PI) / 180));
    sorted.forEach(({ i }, m) => {
      const n = m + skip;
      if (n === 0) return;
      const r = STEP * Math.sqrt(n);
      const a = n * GOLDEN;
      out[i] = set(items[i], lat0 + r * Math.sin(a), lng0 + (r * Math.cos(a)) / cos);
    });
  }
  return out;
}
