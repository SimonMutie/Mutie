import { esc } from "./taskMap";

/**
 * Small, print-ready SVG charts for AfrIntel's analysis reports: no chart library, so they render in the report,
 * in a PDF and in an email alike. Muted gridlines, direct labels, the current period strong and the previous one
 * pale, so the reader sees the change at a glance.
 */

const AXIS = "#8a8f98";
const GRID = "#e6e8ec";
const INK = "#1f2937";
const FONT = `font-family="Helvetica, Arial, sans-serif"`;

/** A top for the axis that divides into four round steps. */
function niceMax(v: number): number {
  const raw = Math.max(1, v) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return Math.max(4, Math.ceil(m * p) * 4);
  return 40 * p;
}

/** This period against the previous, day by day: pale bars for the previous, strong for this one. */
export function dailyBars(opts: { labels: string[]; current: number[]; previous: number[]; color: string; title: string; unit: string }): string {
  const W = 520, H = 250, L = 38, R = 12, T = 34, B = 40;
  const max = niceMax(Math.max(1, ...opts.current, ...opts.previous));
  const n = opts.labels.length;
  const band = (W - L - R) / n;
  const bw = Math.min(26, band * 0.34);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" ${FONT} role="img" aria-label="${esc(opts.title)}">`];
  out.push(`<text x="0" y="14" font-size="13" font-weight="700" fill="${INK}">${esc(opts.title)}</text>`);
  out.push(`<rect x="${W - 196}" y="5" width="10" height="10" fill="${opts.color}" fill-opacity="0.25"/><text x="${W - 182}" y="14" font-size="11" fill="#555">Previous 7 days</text>`);
  out.push(`<rect x="${W - 88}" y="5" width="10" height="10" fill="${opts.color}"/><text x="${W - 74}" y="14" font-size="11" fill="#555">This week</text>`);
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    out.push(`<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${GRID}"/>`);
    out.push(`<text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" font-size="10" fill="${AXIS}" text-anchor="end">${Math.round(v)}</text>`);
  }
  opts.labels.forEach((lab, i) => {
    const cx = L + band * i + band / 2;
    const p = opts.previous[i] ?? 0, c = opts.current[i] ?? 0;
    out.push(`<rect x="${(cx - bw - 1).toFixed(1)}" y="${y(p).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(0) - y(p)).toFixed(1)}" fill="${opts.color}" fill-opacity="0.25" rx="2"/>`);
    out.push(`<rect x="${(cx + 1).toFixed(1)}" y="${y(c).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(0) - y(c)).toFixed(1)}" fill="${opts.color}" rx="2"/>`);
    if (c) out.push(`<text x="${(cx + 1 + bw / 2).toFixed(1)}" y="${(y(c) - 4).toFixed(1)}" font-size="10" font-weight="700" fill="${INK}" text-anchor="middle">${c}</text>`);
    out.push(`<text x="${cx.toFixed(1)}" y="${H - B + 16}" font-size="10.5" fill="#555" text-anchor="middle">${esc(lab)}</text>`);
  });
  out.push(`<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="${AXIS}"/>`);
  out.push(`<text x="${L}" y="${H - 6}" font-size="10" fill="${AXIS}">${esc(opts.unit)}</text>`);
  out.push(`</svg>`);
  return out.join("");
}

/** Ranked horizontal bars with the change from the previous period beside each. */
export function rankedBars(opts: { title: string; items: { label: string; value: number; previous?: number; color: string }[]; unit: string }): string {
  const rowH = 26, W = 520, L = 150, R = 70, T = 30;
  const items = opts.items.slice(0, 10);
  const H = T + Math.max(1, items.length) * rowH + 22;
  const max = niceMax(Math.max(1, ...items.map((i) => Math.max(i.value, i.previous ?? 0))));
  const x = (v: number) => L + (W - L - R) * (v / max);
  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" ${FONT} role="img" aria-label="${esc(opts.title)}">`];
  out.push(`<text x="0" y="14" font-size="13" font-weight="700" fill="${INK}">${esc(opts.title)}</text>`);
  if (!items.length) out.push(`<text x="0" y="${T + 18}" font-size="12" fill="#777">Nothing recorded in the period.</text>`);
  items.forEach((it, i) => {
    const yy = T + i * rowH;
    const label = it.label.length > 24 ? it.label.slice(0, 23) + "…" : it.label;
    out.push(`<text x="${L - 8}" y="${yy + 16}" font-size="11.5" fill="${INK}" text-anchor="end">${esc(label)}</text>`);
    if (it.previous != null) out.push(`<rect x="${L}" y="${yy + 4}" width="${(x(it.previous) - L).toFixed(1)}" height="16" fill="${it.color}" fill-opacity="0.18" rx="2"/>`);
    out.push(`<rect x="${L}" y="${yy + 7}" width="${Math.max(2, x(it.value) - L).toFixed(1)}" height="10" fill="${it.color}" rx="2"/>`);
    out.push(`<text x="${(x(Math.max(it.value, it.previous ?? 0)) + 6).toFixed(1)}" y="${yy + 16}" font-size="11" font-weight="700" fill="${INK}">${it.value}</text>`);
    if (it.previous != null) {
      const d = it.value - it.previous;
      const col = d > 0 ? "#b71c1c" : d < 0 ? "#2e7d32" : "#777";
      out.push(`<text x="${W - 4}" y="${yy + 16}" font-size="11" font-weight="700" fill="${col}" text-anchor="end">${d > 0 ? "▲ +" + d : d < 0 ? "▼ " + d : "= 0"}</text>`);
    }
  });
  out.push(`<text x="${L}" y="${H - 4}" font-size="10" fill="${AXIS}">${esc(opts.unit)}${items.some((i) => i.previous != null) ? " · pale bar: previous 7 days · right: change" : ""}</text>`);
  out.push(`</svg>`);
  return out.join("");
}

/** One line per series over the days, for tolls. */
export function lineChart(opts: { title: string; labels: string[]; series: { name: string; color: string; values: number[]; dashed?: boolean }[]; unit: string }): string {
  const W = 520, H = 230, L = 38, R = 14, T = 34, B = 36;
  const max = niceMax(Math.max(1, ...opts.series.flatMap((s) => s.values)));
  const n = opts.labels.length;
  const x = (i: number) => L + ((W - L - R) * i) / Math.max(1, n - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" ${FONT} role="img" aria-label="${esc(opts.title)}">`];
  out.push(`<text x="0" y="14" font-size="13" font-weight="700" fill="${INK}">${esc(opts.title)}</text>`);
  let lx = W;
  for (const s of [...opts.series].reverse()) {
    lx -= s.name.length * 6 + 30;
    out.push(`<line x1="${lx}" x2="${lx + 16}" y1="10" y2="10" stroke="${s.color}" stroke-width="2.5" ${s.dashed ? `stroke-dasharray="4 3"` : ""}/><text x="${lx + 20}" y="14" font-size="11" fill="#555">${esc(s.name)}</text>`);
  }
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    out.push(`<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${GRID}"/>`);
    out.push(`<text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" font-size="10" fill="${AXIS}" text-anchor="end">${Math.round(v)}</text>`);
  }
  opts.labels.forEach((lab, i) => out.push(`<text x="${x(i).toFixed(1)}" y="${H - B + 16}" font-size="10.5" fill="#555" text-anchor="middle">${esc(lab)}</text>`));
  for (const s of opts.series) {
    const d = s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
    out.push(`<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.dashed ? 2 : 2.8}" ${s.dashed ? `stroke-dasharray="5 4" stroke-opacity="0.6"` : ""} stroke-linejoin="round"/>`);
    if (!s.dashed) s.values.forEach((v, i) => out.push(`<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5" fill="#fff" stroke="${s.color}" stroke-width="2"/>`));
  }
  out.push(`<text x="${L}" y="${H - 4}" font-size="10" fill="${AXIS}">${esc(opts.unit)}</text>`);
  out.push(`</svg>`);
  return out.join("");
}
