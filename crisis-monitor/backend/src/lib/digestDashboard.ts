import type { ConflictPicture } from "./conflictPicture";
import { wrap } from "./digestMap";

/**
 * The digest's conflict dashboard charts, from the Lens's conflict monitoring (lib/conflictPicture.ts), as one SVG
 * so the page, its print and the PDF show the same thing: the 30-day trend with the day picked out, who was behind
 * the day's incidents against their usual share, the tactics against the week before, and the places of the day
 * with those new or persistent marked.
 */

const W = 1200;
const H = 600;
const INK = "#1b1f24";
const MUTE = "#5b6573";
const GRID = "#e6e9ee";
const GOLD = "#c9a227";
const RED = "#b3261e";
const f = (n: number) => n.toFixed(1);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const dm = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function panel(o: string[], x: number, y: number, w: number, h: number, title: string, sub: string) {
  o.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#fff" stroke="#e3e6ea"/>`);
  o.push(`<text x="${x + 18}" y="${y + 26}" font-size="12" font-weight="800" letter-spacing="1.6" fill="${INK}">${esc(title.toUpperCase())}</text>`);
  o.push(`<text x="${x + 18}" y="${y + 43}" font-size="11" fill="${MUTE}">${esc(sub)}</text>`);
}

export function dashboardSvg(p: ConflictPicture): string {
  const o: string[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Conflict dashboard" style="width:100%;height:auto;display:block;font-family:'Segoe UI',system-ui,-apple-system,Arial,sans-serif">`);
  o.push(`<rect width="${W}" height="${H}" fill="#f5f6f8"/>`);

  // 1. The 30-day trend.
  {
    const [x, y, w, h] = [10, 10, 700, 285];
    panel(o, x, y, w, h, "Incidents, last 30 days", `The day against the 7-day average (${p.avg7.incidents}/day) · bars: incidents · line: civilian deaths`);
    const cx = x + 46, cy = y + 62, cw = w - 70, ch = h - 110;
    const maxN = Math.max(4, ...p.series.map((s) => s.n));
    const maxD = Math.max(4, ...p.series.map((s) => s.deaths));
    const bw = cw / p.series.length;
    for (let g = 0; g <= 4; g++) {
      const gy = cy + ch - (ch * g) / 4;
      o.push(`<line x1="${cx}" y1="${f(gy)}" x2="${cx + cw}" y2="${f(gy)}" stroke="${GRID}"/><text x="${cx - 8}" y="${f(gy + 4)}" text-anchor="end" font-size="10" fill="${MUTE}">${Math.round((maxN * g) / 4)}</text>`);
    }
    p.series.forEach((s, i) => {
      const bh = (s.n / maxN) * ch;
      const last = i === p.series.length - 1;
      o.push(`<rect x="${f(cx + i * bw + 2)}" y="${f(cy + ch - bh)}" width="${f(bw - 4)}" height="${f(bh)}" rx="2" fill="${last ? GOLD : "#9fb2c8"}"><title>${esc(dm(s.day))}: ${s.n} incidents, ${s.deaths} deaths</title></rect>`);
      if (i % 5 === 4 || last) o.push(`<text x="${f(cx + i * bw + bw / 2)}" y="${cy + ch + 16}" text-anchor="middle" font-size="10" fill="${last ? INK : MUTE}" font-weight="${last ? 700 : 400}">${esc(dm(s.day))}</text>`);
    });
    const avgY = cy + ch - (p.avg7.incidents / maxN) * ch;
    o.push(`<line x1="${cx}" y1="${f(avgY)}" x2="${cx + cw}" y2="${f(avgY)}" stroke="${INK}" stroke-dasharray="5 4" stroke-width="1.2"/><rect x="${cx + 4}" y="${f(avgY - 17)}" width="78" height="14" rx="3" fill="#fff" fill-opacity="0.9"/><text x="${cx + 8}" y="${f(avgY - 6)}" font-size="10" font-weight="600" fill="${INK}">7-day average</text>`);
    const pts = p.series.map((s, i) => `${f(cx + i * bw + bw / 2)},${f(cy + ch - (s.deaths / maxD) * ch)}`).join(" ");
    o.push(`<polyline points="${pts}" fill="none" stroke="${RED}" stroke-width="2" stroke-linejoin="round"/>`);
    const t = p.series[p.series.length - 1];
    o.push(`<text x="${cx + cw}" y="${y + h - 14}" text-anchor="end" font-size="11.5" fill="${INK}"><tspan font-weight="700">On the day:</tspan> ${t.n} incident${t.n === 1 ? "" : "s"}, ${t.deaths} civilian death${t.deaths === 1 ? "" : "s"}${p.today.awaitingReview ? ` (${p.today.awaitingReview} awaiting review)` : ""}</text>`);
  }

  // 2. Who.
  {
    const [x, y, w, h] = [720, 10, 470, 285];
    panel(o, x, y, w, h, "Who: incidents by actor", "The day's incidents; the tick shows each actor's usual share (30 days)");
    const list = p.actors.length ? p.actors : [];
    const total = Math.max(1, p.today.incidents);
    const rowH = Math.min(34, (h - 80) / Math.max(1, list.length));
    list.forEach((a, i) => {
      const ry = y + 70 + i * rowH;
      const bw = 250;
      const share = (a.today / total) * 100;
      o.push(`<text x="${x + 18}" y="${f(ry + 13)}" font-size="11.5" fill="${INK}">${esc(a.group)}</text>`);
      o.push(`<rect x="${x + 150}" y="${f(ry + 2)}" width="${bw}" height="14" rx="3" fill="#eef1f4"/>`);
      o.push(`<rect x="${x + 150}" y="${f(ry + 2)}" width="${f((share / 100) * bw)}" height="14" rx="3" fill="${a.color}"/>`);
      o.push(`<line x1="${f(x + 150 + (a.share30 / 100) * bw)}" y1="${f(ry - 2)}" x2="${f(x + 150 + (a.share30 / 100) * bw)}" y2="${f(ry + 20)}" stroke="${INK}" stroke-width="2"/>`);
      o.push(`<text x="${x + 150 + bw + 10}" y="${f(ry + 13)}" font-size="11.5" font-weight="700" fill="${INK}">${a.today}</text>`);
    });
    if (!list.length) o.push(`<text x="${x + 18}" y="${y + 90}" font-size="12" fill="${MUTE}">No incidents recorded for the period.</text>`);
  }

  // 3. How.
  {
    const [x, y, w, h] = [10, 305, 580, 285];
    panel(o, x, y, w, h, "How: tactics", "The day (dark) against the 7 days before (light, per-day average)");
    const max = Math.max(1, ...p.tactics.map((t) => Math.max(t.today, t.prior7 / 7)));
    const rowH = Math.min(34, (h - 80) / Math.max(1, p.tactics.length));
    p.tactics.forEach((t, i) => {
      const ry = y + 70 + i * rowH;
      const bw = 300;
      o.push(`<text x="${x + 18}" y="${f(ry + 12)}" font-size="11.5" fill="${INK}">${esc(clip(t.tactic, 30))}</text>`);
      o.push(`<rect x="${x + 220}" y="${f(ry + 1)}" width="${f((t.today / max) * bw)}" height="9" rx="2" fill="#344a63"/>`);
      o.push(`<rect x="${x + 220}" y="${f(ry + 12)}" width="${f((t.prior7 / 7 / max) * bw)}" height="6" rx="2" fill="#b8c6d6"/>`);
      o.push(`<text x="${x + 228 + (t.today / max) * bw}" y="${f(ry + 10)}" font-size="10.5" font-weight="700" fill="${INK}">${t.today}</text>`);
    });
    if (!p.tactics.length) o.push(`<text x="${x + 18}" y="${y + 90}" font-size="12" fill="${MUTE}">No incidents recorded for the day.</text>`);
  }

  // 4. Where.
  {
    const [x, y, w, h] = [600, 305, 590, 285];
    panel(o, x, y, w, h, "Where: places of the day", "Incidents by state or province · NEW: none in the 30 days before · 3 DAYS: violence each day");
    const max = Math.max(1, ...p.hotspots.map((s) => s.today));
    const rowH = Math.min(26, (h - 80) / Math.max(1, p.hotspots.length));
    p.hotspots.forEach((s, i) => {
      const ry = y + 68 + i * rowH;
      const bw = 220;
      o.push(`<text x="${x + 18}" y="${f(ry + 12)}" font-size="11.5" fill="${INK}">${esc(clip(s.place, 22))}<tspan fill="${MUTE}" font-size="10">${s.country ? ` ${esc(clip(s.country, 14))}` : ""}</tspan></text>`);
      o.push(`<rect x="${x + 230}" y="${f(ry + 2)}" width="${f((s.today / max) * bw)}" height="12" rx="3" fill="${RED}" fill-opacity="${0.45 + 0.55 * (s.today / max)}"/>`);
      let bx = x + 238 + (s.today / max) * bw;
      o.push(`<text x="${f(bx)}" y="${f(ry + 12)}" font-size="10.5" font-weight="700" fill="${INK}">${s.today}</text>`);
      bx += 20;
      if (s.prior30 === 0) {
        o.push(`<rect x="${f(bx)}" y="${f(ry + 1)}" width="34" height="14" rx="7" fill="${RED}"/><text x="${f(bx + 17)}" y="${f(ry + 11.5)}" text-anchor="middle" font-size="9" font-weight="800" fill="#fff">NEW</text>`);
        bx += 40;
      }
      if (s.days3 === 3) o.push(`<rect x="${f(bx)}" y="${f(ry + 1)}" width="48" height="14" rx="7" fill="#7a5a12"/><text x="${f(bx + 24)}" y="${f(ry + 11.5)}" text-anchor="middle" font-size="9" font-weight="800" fill="#fff">3 DAYS</text>`);
    });
    if (!p.hotspots.length) o.push(`<text x="${x + 18}" y="${y + 90}" font-size="12" fill="${MUTE}">${esc(wrap("No located incidents for the day in the incident database.", 80, 1)[0])}</text>`);
  }
  o.push(`</svg>`);
  return o.join("");
}
