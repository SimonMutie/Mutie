import { ACTOR_COLOR, type ActorGroup, type ConflictPicture } from "./conflictPicture";
import type { TravelRisk } from "./travelRisk";

/**
 * The digest's charts, drawn as SVG so the page, its print and the PDF show the same thing.
 *
 *   dashboardSvg: the past two weeks of conflict from the Lens's monitoring: incidents day by day by actor with
 *   civilian deaths, this week against last; a hotspot calendar of the busiest areas day by day; who (actors week
 *   on week) and how (tactics week on week).
 *
 *   travelSvg: each key road as a strip from town to town, coloured along its length by the incidents near it in
 *   the past week, with those incidents where they happened, older ones fainter, and the road's rating and trend.
 */

const SERIF = "'Source Serif 4','Source Serif Pro',Georgia,'Times New Roman',serif";
const SANS = "Inter,'Segoe UI',system-ui,-apple-system,Arial,sans-serif";
const INK = "#0d1b2a";
const MUTE = "#64707d";
const FAINT = "#e7e3da";
const PAPER = "#fbfaf6";
const GOLD = "#b8902b";
const UP = "#b42318";
const DOWN = "#2e7d4f";
export const LEVEL_COLOR: Record<string, string> = { Extreme: "#b42318", High: "#e2611b", Moderate: "#d99a0b", Low: "#3f8f5f" };
const f = (n: number) => n.toFixed(1);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const dm = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const wd = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" });

function panel(o: string[], x: number, y: number, w: number, h: number, kicker: string, title: string) {
  o.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#fff" stroke="${FAINT}"/>`);
  o.push(`<rect x="${x}" y="${y}" width="${w}" height="3" fill="${INK}"/>`);
  o.push(`<text x="${x + 22}" y="${y + 28}" font-family="${SANS}" font-size="10.5" font-weight="700" letter-spacing="2" fill="${GOLD}">${esc(kicker.toUpperCase())}</text>`);
  o.push(`<text x="${x + 22}" y="${y + 52}" font-family="${SERIF}" font-size="19" font-weight="600" fill="${INK}">${esc(title)}</text>`);
}
/** "▲ 45%" / "▼ 12%" / "■ 0%" against the week before. */
function delta(o: string[], x: number, y: number, label: string, now: number, before: number, anchor = "start") {
  const d = now - before;
  const pct = before ? Math.round((d / before) * 100) : now ? 100 : 0;
  const c = d > 0 ? UP : d < 0 ? DOWN : MUTE;
  const arrow = d > 0 ? "▲" : d < 0 ? "▼" : "■";
  o.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${SANS}" font-size="11.5" fill="${MUTE}">${esc(label)} <tspan font-weight="700" fill="${INK}">${now}</tspan> <tspan fill="${c}" font-weight="700">${arrow} ${Math.abs(pct)}%</tspan></text>`);
}

/** Animation, played as each chart comes into view where the browser can tie it to scrolling, else on opening;
 *  never in print or in the PDF (which draws the finished state). */
export const CHART_ANIM = `<style>
@keyframes anGrow{from{transform:scaleY(0)}}@keyframes anGrowX{from{transform:scaleX(0)}}@keyframes anDraw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes anPop{0%{transform:scale(0);opacity:0}70%{transform:scale(1.15)}100%{transform:scale(1);opacity:1}}@keyframes anFade{from{opacity:0}}
.an-bar{transform-box:fill-box;transform-origin:50% 100%;animation:anGrow .8s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*45ms)}
.an-barx{transform-box:fill-box;transform-origin:0 50%;animation:anGrowX .9s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*60ms)}
.an-line{stroke-dasharray:1;animation:anDraw 1.6s ease-out .3s both}
.an-dot,.an-cell{transform-box:fill-box;transform-origin:center;animation:anPop .5s ease-out both;animation-delay:calc(var(--i,0)*25ms + .2s)}
.an-fade{animation:anFade .8s ease-out both;animation-delay:calc(var(--i,0)*40ms)}
@supports (animation-timeline: view()){.an-bar,.an-barx,.an-line,.an-dot,.an-cell,.an-fade{animation-timeline:view();animation-range:entry 0% cover 30%;animation-delay:0s}}
@media print,(prefers-reduced-motion:reduce){.an-bar,.an-barx,.an-line,.an-dot,.an-cell,.an-fade{animation:none}}
</style>`;

export function dashboardSvg(p: ConflictPicture): string | null {
  const fn0 = p.fortnight;
  if (!fn0 || !fn0.days.some((d) => d.n)) return null;
  // Heights follow the content, so no panel is left half empty.
  const areaRows = Math.max(3, fn0.areas.length);
  const actorRows = Math.max(2, fn0.actors.length);
  const row2 = Math.max(120 + areaRows * 24, 120 + actorRows * 34);
  const W = 1200;
  const H = 10 + 320 + 10 + row2 + 10 + 220 + 10;
  const o: string[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="The past two weeks of conflict" style="width:100%;height:auto;display:block;font-family:${SANS}">`);
  o.push(CHART_ANIM, `<rect width="${W}" height="${H}" fill="${PAPER}"/>`);
  const fn = fn0;
  const groups = (Object.keys(ACTOR_COLOR) as ActorGroup[]).filter((g) => fn.days.some((d) => d.byActor[g]));

  // 1. Two weeks, day by day, by actor; deaths as a line.
  {
    const [x, y, w, h] = [10, 10, 1180, 320];
    panel(o, x, y, w, h, "The fortnight", "Incidents day by day, by actor");
    delta(o, x + w - 22, y + 28, "Incidents this week", fn.week.incidents, fn.lastWeek.incidents, "end");
    delta(o, x + w - 22, y + 46, "Civilian deaths", fn.week.deaths, fn.lastWeek.deaths, "end");
    delta(o, x + w - 22, y + 64, "Areas affected", fn.week.areas, fn.lastWeek.areas, "end");
    const cx = x + 56, cy = y + 92, cw = w - 90, ch = h - 146;
    const maxN = Math.max(4, ...fn.days.map((d) => d.n));
    const step = Math.ceil(maxN / 4);
    const top = step * 4;
    const maxD = Math.max(4, ...fn.days.map((d) => d.deaths));
    const bw = cw / fn.days.length;
    o.push(`<rect x="${f(cx + bw * 7)}" y="${cy - 16}" width="${f(bw * 7)}" height="${ch + 16}" fill="#f4efe2"/>`);
    o.push(`<text x="${f(cx + bw * 3.5)}" y="${cy - 4}" text-anchor="middle" font-size="10" letter-spacing="1.5" fill="${MUTE}">THE WEEK BEFORE</text><text x="${f(cx + bw * 10.5)}" y="${cy - 4}" text-anchor="middle" font-size="10" letter-spacing="1.5" font-weight="700" fill="${INK}">THIS WEEK</text>`);
    for (let g = 0; g <= 4; g++) {
      const gy = cy + ch - (ch * g) / 4;
      o.push(`<line x1="${cx}" y1="${f(gy)}" x2="${cx + cw}" y2="${f(gy)}" stroke="${FAINT}"/><text x="${cx - 10}" y="${f(gy + 4)}" text-anchor="end" font-size="10.5" fill="${MUTE}">${step * g}</text>`);
    }
    fn.days.forEach((d, i) => {
      let base = cy + ch;
      for (const g of groups) {
        const n = d.byActor[g] ?? 0;
        if (!n) continue;
        const bh = (n / top) * ch;
        o.push(`<rect class="an-bar" style="--i:${i}" x="${f(cx + i * bw + bw * 0.18)}" y="${f(base - bh)}" width="${f(bw * 0.64)}" height="${f(bh)}" fill="${ACTOR_COLOR[g]}"><title>${esc(dm(d.day))} · ${esc(g)}: ${n}</title></rect>`);
        base -= bh;
      }
      const last = i === fn.days.length - 1;
      o.push(`<text x="${f(cx + i * bw + bw / 2)}" y="${cy + ch + 16}" text-anchor="middle" font-size="10" fill="${last ? INK : MUTE}" font-weight="${last ? 700 : 400}">${esc(wd(d.day))}</text>`);
      if (i % 7 === 0 || last) o.push(`<text x="${f(cx + i * bw + bw / 2)}" y="${cy + ch + 30}" text-anchor="middle" font-size="10" fill="${MUTE}">${esc(dm(d.day))}</text>`);
      if (d.n) o.push(`<text class="an-fade" style="--i:${i + 8}" x="${f(cx + i * bw + bw / 2)}" y="${f(base - 5)}" text-anchor="middle" font-size="10" font-weight="700" fill="${INK}">${d.n}</text>`);
    });
    const pts = fn.days.map((d, i) => `${f(cx + i * bw + bw / 2)},${f(cy + ch - (d.deaths / maxD) * ch * 0.92)}`);
    o.push(`<polyline class="an-line" pathLength="1" points="${pts.join(" ")}" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`);
    fn.days.forEach((d, i) => o.push(`<circle class="an-dot" style="--i:${i + 10}" cx="${f(cx + i * bw + bw / 2)}" cy="${f(cy + ch - (d.deaths / maxD) * ch * 0.92)}" r="3" fill="#fff" stroke="${INK}" stroke-width="1.6"><title>${d.deaths} civilian deaths</title></circle>`));
    let lx = x + 22;
    const ly = y + h - 12;
    for (const g of groups) {
      o.push(`<rect x="${lx}" y="${ly - 9}" width="10" height="10" fill="${ACTOR_COLOR[g]}"/><text x="${lx + 15}" y="${ly}" font-size="11" fill="${INK}">${esc(g)}</text>`);
      lx += g.length * 6.4 + 34;
    }
    o.push(`<line x1="${lx}" y1="${ly - 4}" x2="${lx + 18}" y2="${ly - 4}" stroke="${INK}" stroke-width="2"/><circle cx="${lx + 9}" cy="${ly - 4}" r="3" fill="#fff" stroke="${INK}" stroke-width="1.6"/><text x="${lx + 24}" y="${ly}" font-size="11" fill="${INK}">Civilian deaths (own scale)</text>`);
  }

  // 2. Hotspot calendar.
  {
    const [x, y, w, h] = [10, 340, 700, row2];
    panel(o, x, y, w, h, "Where", "Hotspot calendar: the busiest areas, day by day");
    const areas = fn.areas;
    const gx = x + 200, gy = y + 84, cell = Math.min(30, (w - 290) / 14);
    const max = Math.max(1, ...areas.flatMap((a) => a.days));
    const rowH = 24;
    fn.days.forEach((d, i) => o.push(`<text x="${f(gx + i * cell + cell / 2)}" y="${gy - 7}" text-anchor="middle" font-size="9.5" fill="${i === 13 ? INK : MUTE}" font-weight="${i === 13 ? 700 : 400}">${esc(wd(d.day))}</text>`));
    areas.forEach((a, r) => {
      const ry = gy + r * rowH;
      o.push(`<text x="${x + 22}" y="${f(ry + rowH * 0.68)}" font-size="11.5" fill="${INK}">${esc(clip(a.place, 24))}</text>`);
      a.days.forEach((n, i) => {
        const t = n / max;
        const fill = n ? `rgb(${Math.round(250 - t * 70)},${Math.round(220 - t * 185)},${Math.round(190 - t * 165)})` : "#f1eee6";
        o.push(`<rect class="an-cell" style="--i:${r * 3 + i}" x="${f(gx + i * cell + 1.5)}" y="${f(ry + 1.5)}" width="${f(cell - 3)}" height="${f(rowH - 3)}" rx="2.5" fill="${fill}"><title>${esc(a.place)}, ${esc(dm(fn.days[i].day))}: ${n}</title></rect>`);
      });
      const tx = gx + 14 * cell + 10;
      const up = a.week > a.lastWeek, dn = a.week < a.lastWeek;
      o.push(`<text x="${tx}" y="${f(ry + rowH * 0.68)}" font-size="11.5" font-weight="700" fill="${INK}">${a.week}<tspan fill="${up ? UP : dn ? DOWN : MUTE}"> ${up ? "▲" : dn ? "▼" : "■"}</tspan></text>`);
      if (a.isNew) o.push(`<rect x="${tx + 34}" y="${f(ry + rowH / 2 - 7)}" width="32" height="14" rx="7" fill="${UP}"/><text x="${tx + 50}" y="${f(ry + rowH / 2 + 3.5)}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#fff">NEW</text>`);
    });
    if (!areas.length) o.push(`<text x="${x + 22}" y="${y + 100}" font-size="12.5" fill="${MUTE}">No located incidents in the past two weeks.</text>`);
    o.push(`<text x="${x + 22}" y="${y + h - 14}" font-size="10.5" fill="${MUTE}">Cells: incidents that day · figure: this week · arrow: against last week · NEW: first seen this fortnight</text>`);
  }

  // 3. Who: actors week on week.
  {
    const [x, y, w, h] = [720, 340, 470, row2];
    panel(o, x, y, w, h, "Who", "Actors, this week against last");
    const list = fn.actors;
    const max = Math.max(1, ...list.flatMap((a) => [a.week, a.lastWeek]));
    const sx = x + 165, sw = w - 240;
    const rowH = Math.min(38, (h - 130) / Math.max(1, list.length));
    list.forEach((a, i) => {
      const ry = y + 96 + i * rowH;
      const x1 = sx + (a.lastWeek / max) * sw, x2 = sx + (a.week / max) * sw;
      o.push(`<text x="${x + 22}" y="${f(ry + 4)}" font-size="11.5" fill="${INK}">${esc(a.group)}</text>`);
      o.push(`<line x1="${sx}" y1="${f(ry)}" x2="${sx + sw}" y2="${f(ry)}" stroke="${FAINT}"/>`);
      o.push(`<line class="an-barx" style="--i:${i}" x1="${f(Math.min(x1, x2))}" y1="${f(ry)}" x2="${f(Math.max(x1, x2))}" y2="${f(ry)}" stroke="${a.color}" stroke-width="3" stroke-opacity="0.5"/>`);
      o.push(`<circle class="an-dot" style="--i:${i * 2}" cx="${f(x1)}" cy="${f(ry)}" r="5" fill="#fff" stroke="${MUTE}" stroke-width="1.6"/><circle class="an-dot" style="--i:${i * 2 + 6}" cx="${f(x2)}" cy="${f(ry)}" r="7" fill="${a.color}" stroke="#fff" stroke-width="1.5"/>`);
      o.push(`<text x="${x + w - 22}" y="${f(ry + 4)}" text-anchor="end" font-size="11.5" font-weight="700" fill="${INK}">${a.lastWeek} → ${a.week}</text>`);
    });
    if (!list.length) o.push(`<text x="${x + 22}" y="${y + 100}" font-size="12.5" fill="${MUTE}">No incidents recorded.</text>`);
    o.push(`<circle cx="${x + 26}" cy="${y + h - 18}" r="4.5" fill="#fff" stroke="${MUTE}" stroke-width="1.6"/><text x="${x + 36}" y="${y + h - 14}" font-size="10.5" fill="${MUTE}">last week</text><circle cx="${x + 110}" cy="${y + h - 18}" r="6" fill="${INK}"/><text x="${x + 121}" y="${y + h - 14}" font-size="10.5" fill="${MUTE}">this week</text>`);
  }

  // 4. How: tactics week on week.
  {
    const [x, y, w, h] = [10, 350 + row2, 1180, 220];
    panel(o, x, y, w, h, "How", "Tactics, this week against last");
    const list = fn.tactics;
    const max = Math.max(1, ...list.flatMap((t) => [t.week, t.lastWeek]));
    const colW = (w - 44) / Math.max(1, Math.min(7, list.length));
    const base = y + h - 46, ch = 100;
    list.forEach((t, i) => {
      const cx = x + 22 + i * colW + colW / 2;
      const h1 = (t.lastWeek / max) * ch, h2 = (t.week / max) * ch;
      o.push(`<rect class="an-bar" style="--i:${i * 2}" x="${f(cx - 22)}" y="${f(base - h1)}" width="18" height="${f(h1)}" fill="#cfc8b8"/><rect class="an-bar" style="--i:${i * 2 + 1}" x="${f(cx + 2)}" y="${f(base - h2)}" width="22" height="${f(h2)}" fill="${INK}"/>`);
      o.push(`<text x="${f(cx + 13)}" y="${f(base - h2 - 5)}" text-anchor="middle" font-size="11" font-weight="700" fill="${INK}">${t.week}</text>`);
      if (t.lastWeek) o.push(`<text x="${f(cx - 13)}" y="${f(base - h1 - 5)}" text-anchor="middle" font-size="10" fill="${MUTE}">${t.lastWeek}</text>`);
      o.push(`<text x="${f(cx)}" y="${base + 18}" text-anchor="middle" font-size="11" fill="${INK}">${esc(clip(t.tactic, Math.floor(colW / 7)))}</text>`);
    });
    o.push(`<line x1="${x + 22}" y1="${base}" x2="${x + w - 22}" y2="${base}" stroke="${INK}" stroke-width="1"/>`);
    if (!list.length) o.push(`<text x="${x + 22}" y="${y + 100}" font-size="12.5" fill="${MUTE}">No incidents recorded.</text>`);
    o.push(`<rect x="${x + w - 230}" y="${y + 20}" width="11" height="11" fill="#cfc8b8"/><text x="${x + w - 214}" y="${y + 30}" font-size="10.5" fill="${MUTE}">last week</text><rect x="${x + w - 140}" y="${y + 20}" width="11" height="11" fill="${INK}"/><text x="${x + w - 124}" y="${y + 30}" font-size="10.5" fill="${MUTE}">this week</text>`);
  }
  o.push(`</svg>`);
  return o.join("");
}

/** The roads as strips, town to town, coloured along their length by nearby incidents. */
export function travelSvg(t: TravelRisk): string | null {
  // The roads with recorded risk; when every road is quiet, the first few, so the section still shows the network.
  const risky = t.corridors.filter((r) => r.level !== "Low");
  const roads = risky.length ? risky : t.corridors.slice(0, 3);
  if (!roads.length) return null;
  const W = 1200;
  const rowH = 92;
  const H = 34 + roads.length * rowH + 36;
  const o: string[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Travel risk on the key roads" style="width:100%;height:auto;display:block;font-family:${SANS}">`);
  o.push(CHART_ANIM, `<rect width="${W}" height="${H}" fill="#fff"/>`);
  const SX = 330, SW = 680;
  o.push(`<text x="20" y="22" font-size="10" letter-spacing="1.8" font-weight="700" fill="${MUTE}">ROAD</text><text x="${SX}" y="22" font-size="10" letter-spacing="1.8" font-weight="700" fill="${MUTE}">INCIDENTS ALONG THE ROAD, PAST 7 DAYS · FAINTER = OLDER</text><text x="${W - 20}" y="22" text-anchor="end" font-size="10" letter-spacing="1.8" font-weight="700" fill="${MUTE}">RISK</text>`);
  roads.forEach((r, idx) => {
    const y = 34 + idx * rowH;
    const mid = y + 46;
    if (idx % 2 === 0) o.push(`<rect x="0" y="${y}" width="${W}" height="${rowH}" fill="${PAPER}"/>`);
    o.push(`<text x="20" y="${y + 30}" font-family="${SERIF}" font-size="17" font-weight="600" fill="${INK}">${esc(clip(r.name, 30))}</text>`);
    o.push(`<text x="20" y="${y + 50}" font-size="11.5" fill="${MUTE}">${r.lengthKm} km${r.approximate ? " (approx.)" : ""} · ${r.week} incident${r.week === 1 ? "" : "s"} this week${r.deaths ? ` · ${r.deaths} killed` : ""}</text>`);
    if (r.threats.length) o.push(`<text x="20" y="${y + 68}" font-size="11" fill="${INK}">${esc(clip(r.threats.slice(0, 3).join(" · "), 46))}</text>`);
    const L = Math.max(1, r.lengthKm);
    const bins = 40;
    for (let b = 0; b < bins; b++) {
      const k0 = (b / bins) * L, k1 = ((b + 1) / bins) * L;
      const heat = r.events.filter((e) => e.at >= k0 - 15 && e.at <= k1 + 15).reduce((s, e) => s + (1 + e.deaths / 4) * (1 - e.age * 0.08), 0);
      const c = heat >= 4 ? LEVEL_COLOR.Extreme : heat >= 2 ? LEVEL_COLOR.High : heat > 0.5 ? LEVEL_COLOR.Moderate : "#cdd5cf";
      o.push(`<rect class="an-fade" style="--i:${idx * 3 + b * 0.5}" x="${f(SX + (b / bins) * SW)}" y="${mid - 4}" width="${f(SW / bins + 0.6)}" height="8" fill="${c}"/>`);
    }
    o.push(`<circle cx="${SX}" cy="${mid}" r="4" fill="#cdd5cf"/><circle cx="${SX + SW}" cy="${mid}" r="4" fill="#cdd5cf"/>`);
    for (const tw of r.towns) {
      const tx = SX + Math.min(1, tw.at / L) * SW;
      o.push(`<circle cx="${f(tx)}" cy="${mid}" r="6.5" fill="#fff" stroke="${INK}" stroke-width="2.2"/><text x="${f(tx)}" y="${mid + 24}" text-anchor="middle" font-size="11" font-weight="600" fill="${INK}">${esc(tw.name)}</text>`);
    }
    const placed: number[] = [];
    for (const e of r.events) {
      const ex = SX + Math.min(1, e.at / L) * SW;
      const lift = placed.filter((p) => Math.abs(p - ex) < 8).length;
      placed.push(ex);
      const ey = mid - 9 - lift * 7;
      o.push(`<g opacity="${f(Math.max(0.35, 1 - e.age * 0.1))}"><g class="an-dot" style="--i:${idx * 4 + 20}"><path transform="translate(${f(ex)},${f(ey)}) scale(0.55)" d="M0,0 c-3,-7 -11,-11 -11,-19 a11,11 0 1 1 22,0 c0,8 -8,12 -11,19z" fill="${ACTOR_COLOR[e.actor]}" stroke="#fff" stroke-width="2"/><title>${esc(`${e.tactic} · ${e.actor} · km ${e.at}${e.deaths ? ` · ${e.deaths} killed` : ""} · ${e.age === 0 ? "on the day" : `${e.age} days earlier`}`)}</title></g></g>`);
    }
    const c = LEVEL_COLOR[r.level];
    o.push(`<rect x="${W - 140}" y="${y + 22}" width="120" height="30" rx="15" fill="${c}"/><text x="${W - 80}" y="${y + 42}" text-anchor="middle" font-size="12.5" font-weight="800" letter-spacing="1" fill="#fff">${r.level.toUpperCase()}</text>`);
    const tr = r.trend === "up" ? ["▲ rising", UP] : r.trend === "down" ? ["▼ easing", DOWN] : ["■ steady", MUTE];
    o.push(`<text x="${W - 80}" y="${y + 72}" text-anchor="middle" font-size="11" font-weight="700" fill="${tr[1]}">${tr[0]}</text>`);
  });
  const ly = H - 14;
  let lx = 20;
  for (const [k, c] of Object.entries(LEVEL_COLOR)) {
    o.push(`<rect x="${lx}" y="${ly - 8}" width="22" height="6" rx="3" fill="${c}"/><text x="${lx + 28}" y="${ly}" font-size="10.5" fill="${MUTE}">${k}</text>`);
    lx += k.length * 6.5 + 46;
  }
  o.push(`<rect x="${lx}" y="${ly - 8}" width="22" height="6" rx="3" fill="#cdd5cf"/><text x="${lx + 28}" y="${ly}" font-size="10.5" fill="${MUTE}">No recorded incident nearby</text>`);
  o.push(`</svg>`);
  return o.join("");
}
