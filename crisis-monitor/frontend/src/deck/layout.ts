import { mix, onColor, SLIDE_H, SLIDE_W, type Anim, type Brand, type ChartSpec, type DeckData, type El, type RiskLevel, type Run, type Slide } from "./types";

/**
 * Lays a deck out as slides: 16:9, in inches, in the brand's colours and fonts. Every slide is a list of elements
 * (shapes, text, pictures, charts) with an entrance animation each, which the preview draws as HTML and the export
 * writes as PowerPoint, so what is previewed is what downloads. Text is sized to fit its box here, once, for both.
 * Slides with nothing to say (no scenarios, no actors named) are left out.
 */

export interface DeckImages {
  riskMap: Img | null;
  incidentMap: Img | null;
  logo: Img | null;
  logoDark: Img | null;
}
export interface Img {
  src: string;
  w: number;
  h: number;
}

const RISK_ORDER: RiskLevel[] = ["Extreme", "High", "Moderate", "Low"];
const PRIORITY_COLOR = { Immediate: "#b71c1c", "Short term": "#ef6c00", "Medium term": "#2e7d32" } as const;

// ── Text fitting ──

/** Lines a text takes in a box `w` inches wide at `size` points (an average glyph is about half an em wide). */
function lineCount(text: string, w: number, size: number, charW: number): number {
  const perLine = Math.max(4, Math.floor(w / ((size * charW) / 72)));
  let lines = 0;
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines++;
      continue;
    }
    let cur = 0;
    lines++;
    for (const word of words) {
      const len = word.length + (cur ? 1 : 0);
      if (cur + len > perLine && cur) {
        lines++;
        cur = word.length;
      } else cur += len;
    }
  }
  return lines;
}
/** The largest size from `max` down to `min` at which the text fits the box. */
export function fitSize(text: string, w: number, h: number, max: number, min = 9, lineH = 1.18, charW = 0.52): number {
  for (let s = max; s > min; s -= 0.5) {
    const paras = text.split("\n").length;
    const height = (lineCount(text, w, s, charW) * s * lineH + (paras - 1) * s * 0.45) / 72;
    if (height <= h) return s;
  }
  return min;
}
/** A logo on a dark slide: as it is when it is made for dark backgrounds, otherwise on a white badge. */
function darkLogo(s: SlideBuilder, logo: Img, badge: boolean, x: number, y: number, w: number, h: number) {
  if (!badge) return s.image(logo, x, y, w, h, "fade", { contain: true });
  const k = Math.min((w - 0.3) / logo.w, (h - 0.2) / logo.h);
  const bw = logo.w * k + 0.3, bh = logo.h * k + 0.2;
  s.rect(x, y + (h - bh) / 2, bw, bh, { fill: "#ffffff", radius: 0.08 }, "fade");
  return s.image(logo, x + 0.15, y + (h - bh) / 2 + 0.1, logo.w * k, logo.h * k, "fade");
}

/** A bar chart's height from its bars, so a few bars are not drawn fat. */
const barH = (labels: number, series: number, max: number) => Math.min(max, 0.75 + labels * series * 0.3);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);

// ── Builder ──

class SlideBuilder {
  els: El[] = [];
  constructor(public b: Brand) {}
  add(el: El, anim: Anim = "none"): this {
    this.els.push({ ...el, anim } as El);
    return this;
  }
  rect(x: number, y: number, w: number, h: number, o: { fill?: string; alpha?: number; line?: string; lineW?: number; radius?: number; ellipse?: boolean } = {}, anim: Anim = "none") {
    return this.add({ t: "rect", x, y, w, h, ...o }, anim);
  }
  text(
    x: number, y: number, w: number, h: number, text: string | Run[],
    o: { size: number; color: string; font?: string; bold?: boolean; italic?: boolean; align?: "left" | "center" | "right"; valign?: "top" | "middle" | "bottom"; lineH?: number; spacing?: number; bullets?: boolean; fit?: number; heading?: boolean },
    anim: Anim = "none"
  ) {
    const runs = typeof text === "string" ? [{ text }] : text;
    const plain = runs.map((r) => r.text + (r.br ? "\n" : "")).join("");
    const font = o.font ?? (o.heading ? this.b.headingFont : this.b.bodyFont);
    const size = o.fit ? fitSize(plain, o.bullets ? w - 0.25 : w, h, o.size, o.fit, o.lineH ?? 1.18, o.heading ? 0.55 : 0.52) : o.size;
    return this.add({ t: "text", x, y, w, h, runs, size, color: o.color, font, bold: o.bold, italic: o.italic, align: o.align, valign: o.valign ?? "top", lineH: o.lineH, spacing: o.spacing, bullets: o.bullets }, anim);
  }
  image(img: Img, x: number, y: number, w: number, h: number, anim: Anim = "none", o: { contain?: boolean; alpha?: number; cover?: boolean } = {}) {
    let [dx, dy, dw, dh] = [x, y, w, h];
    if (o.contain) {
      const k = Math.min(w / img.w, h / img.h);
      dw = img.w * k;
      dh = img.h * k;
      dx = x + (w - dw) / 2;
      dy = y + (h - dh) / 2;
    }
    return this.add({ t: "image", x: dx, y: dy, w: dw, h: dh, src: img.src, alpha: o.alpha, natural: { w: img.w, h: img.h }, cover: o.cover }, anim);
  }
  chart(x: number, y: number, w: number, h: number, chart: Omit<ChartSpec, "font" | "axis" | "grid">, anim: Anim = "wipe") {
    const muted = mix(this.b.text, this.b.background, 0.4);
    return this.add({ t: "chart", x, y, w, h, chart: { ...chart, font: this.b.bodyFont, axis: muted, grid: mix(this.b.text, this.b.background, 0.88) } }, anim);
  }
  line(x: number, y: number, w: number, h: number, color: string, width: number, anim: Anim = "none", dash = false) {
    return this.add({ t: "line", x, y, w, h, color, width, dash }, anim);
  }
}

export function layoutDeck(d: DeckData, b: Brand, img: DeckImages): Slide[] {
  const slides: Slide[] = [];
  const bg = b.background;
  const muted = mix(b.text, bg, 0.42);
  const faint = mix(b.text, bg, 0.82);
  const card = mix(b.primary, bg, 0.94);
  const cardLine = mix(b.primary, bg, 0.85);
  const onPrimary = onColor(b.primary);
  const onPrimaryMuted = mix(onPrimary, b.primary, 0.3);
  const risk = d.riskColors;
  const places = d.countries.map((c) => c.name).join(" · ");
  const pct = (a: number, p: number) => (p ? Math.round(((a - p) / p) * 100) : a ? 100 : 0);
  const stepWord = d.series.step === 1 ? "day" : d.series.step === 7 ? "week" : "30 days";
  const trendArrow = d.trend === "Escalating" ? "▲" : d.trend === "De-escalating" ? "▼" : "►";
  const deckTitle = clip(d.title, 80);
  let n = 0;

  /** A content slide: kicker, judgement headline, accent rule, logo and footer. */
  const content = (id: string, name: string, kicker: string, title: string): SlideBuilder => {
    n++;
    const s = new SlideBuilder(b);
    s.rect(0, 0, 0.14, SLIDE_H, { fill: b.primary });
    s.text(0.6, 0.34, 9.5, 0.3, kicker.toUpperCase(), { size: 11, color: b.accent, bold: true, spacing: 2 }, "fade");
    s.text(0.6, 0.64, 10.4, 0.98, title, { size: 27, fit: 18, color: b.primary, bold: true, heading: true, valign: "middle", lineH: 1.08 }, "rise");
    s.rect(0.6, 1.66, 0.9, 0.06, { fill: b.accent }, "wipe");
    if (img.logo) s.image(img.logo, 11.15, 0.32, 1.6, 0.62, "none", { contain: true });
    s.line(0.6, 7.03, SLIDE_W - 1.2, 0, faint, 0.75);
    s.text(0.6, 7.1, 9, 0.26, `${b.orgName ? `${b.orgName}  ·  ` : ""}${deckTitle}`, { size: 9, color: muted });
    s.text(SLIDE_W - 1.6, 7.1, 1.0, 0.26, String(n + 1), { size: 9, color: muted, align: "right", bold: true });
    slides.push({ id, name, bg, els: s.els });
    return s;
  };
  const done = (s: SlideBuilder) => {
    slides[slides.length - 1].els = s.els;
  };

  // ── 1. Cover ──
  {
    const s = new SlideBuilder(b);
    if (img.riskMap) {
      // Split cover: the risk map full-bleed on the right, cut by an accent edge.
      const mx = 7.55, mw = SLIDE_W - mx;
      s.image(img.riskMap, mx, 0, mw, SLIDE_H, "fade", { cover: true });
      s.rect(mx, 0, mw, SLIDE_H, { fill: b.primary, alpha: 0.12 });
      s.rect(mx - 0.06, 0, 0.06, SLIDE_H, { fill: b.accent }, "wipe");
    }
    s.rect(0.7, 1.55, 0.09, 3.35, { fill: b.accent }, "wipe");
    s.text(1.0, 1.5, 6.5, 0.36, d.audience ? `STRATEGIC BRIEFING FOR ${d.audience.toUpperCase()}` : "STRATEGIC BRIEFING", { size: 13, color: b.accent, bold: true, spacing: 3 }, "fade");
    s.text(1.0, 1.95, 6.2, 2.1, d.title, { size: 40, fit: 24, color: onPrimary, bold: true, heading: true, lineH: 1.05, valign: "middle" }, "rise");
    s.text(1.0, 4.08, 5.6, 0.62, d.headline, { size: 15, color: onPrimaryMuted, fit: 11, italic: true, lineH: 1.2 }, "rise");
    s.text(1.0, 4.74, 6.2, 0.36, `${d.focus ? `${places} · ${d.focus} · ` : d.countries.length > 1 ? `${places} · ` : ""}${d.periodText}`, { size: 13, color: onPrimaryMuted, fit: 10 }, "rise");
    s.rect(1.0, 5.3, 3.55, 0.66, { fill: risk[d.level], radius: 0.1 }, "zoom");
    s.text(1.0, 5.3, 3.55, 0.66, [{ text: "RISK OUTLOOK  ", size: 11 }, { text: d.level.toUpperCase(), bold: true, size: 17 }, ...(d.trend ? [{ text: `  ${trendArrow}`, size: 13 }] : [])], { size: 13, color: "#ffffff", align: "center", valign: "middle", spacing: 1 }, "zoom");
    const logo = img.logoDark ?? img.logo;
    if (logo) darkLogo(s, logo, !img.logoDark, 1.0, 6.4, 2.2, 0.7);
    s.text(logo ? 3.5 : 1.0, 6.6, 4, 0.34, `${b.orgName || "Afrilens Consulting"} · ${new Date(d.generated).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`, { size: 11, color: onPrimaryMuted }, "fade");
    slides.push({ id: "cover", name: "Cover", bg: b.primary, els: s.els });
  }

  // ── 2. Executive summary ──
  {
    const s = content("summary", "Executive summary", "Executive summary", d.headline);
    s.text(0.6, 1.98, 0.6, 0.8, "“", { size: 60, color: b.accent, font: "Georgia", bold: true }, "fade");
    s.text(1.1, 2.05, 6.8, 2.45, d.bluf || d.subtitle, { size: 17, fit: 10, color: b.text, lineH: 1.28 }, "rise");
    d.keyMessages.slice(0, 3).forEach((m, i) => {
      const y = 4.72 + i * 0.74;
      s.rect(0.6, y, 0.52, 0.52, { fill: b.accent, ellipse: true }, "zoom");
      s.text(0.6, y, 0.52, 0.52, String(i + 1), { size: 15, bold: true, color: onColor(b.accent), align: "center", valign: "middle" }, "zoom");
      s.text(1.3, y - 0.04, 6.6, 0.62, m, { size: 15, fit: 10.5, bold: true, color: b.primary, valign: "middle" }, "rise");
    });
    s.rect(8.4, 1.98, 4.33, 2.55, { fill: b.primary, radius: 0.12 }, "rise");
    s.rect(8.4, 1.98, 4.33, 0.12, { fill: risk[d.level] }, "rise");
    s.text(8.7, 2.3, 3.8, 0.3, "RISK OUTLOOK", { size: 11, bold: true, color: b.accent, spacing: 2 }, "rise");
    s.text(8.7, 2.62, 3.8, 0.9, d.level.toUpperCase(), { size: 40, bold: true, color: "#ffffff", heading: true }, "rise");
    if (d.trend) s.text(8.7, 3.55, 3.8, 0.4, `${trendArrow}  ${d.trend}`, { size: 16, bold: true, color: d.trend === "Escalating" ? "#ff8a80" : d.trend === "De-escalating" ? "#a5d6a7" : onPrimaryMuted }, "rise");
    s.text(8.7, 4.0, 3.8, 0.35, `for the coming ${d.days >= 60 ? "quarter" : d.days >= 20 ? "month" : "week"}`, { size: 11, color: onPrimaryMuted }, "rise");
    const mini: [string, string][] = [
      [d.totals.events.toLocaleString(), `events (${pct(d.totals.events, d.totals.prevEvents) >= 0 ? "+" : ""}${pct(d.totals.events, d.totals.prevEvents)}%)`],
      [d.totals.deaths.toLocaleString(), "reported deaths"],
      [String(d.areas.length), "areas affected"],
    ];
    mini.forEach(([v, l], i) => {
      const y = 4.8 + i * 0.68;
      s.text(8.4, y, 1.6, 0.6, v, { size: 26, bold: true, color: b.primary, heading: true, valign: "middle" }, "rise");
      s.text(10.05, y, 2.7, 0.6, l, { size: 12.5, color: muted, valign: "middle" }, "rise");
    });
    done(s);
  }

  // ── 3. At a glance ──
  {
    const s = content("glance", "At a glance", "At a glance", `The period in numbers: ${d.periodText}`);
    d.kpis.slice(0, 4).forEach((k, i) => {
      const x = 0.6 + i * 3.08, w = 2.86;
      s.rect(x, 2.0, w, 2.05, { fill: card, radius: 0.1 }, "rise");
      s.rect(x, 2.0, w, 0.07, { fill: b.accent }, "rise");
      s.text(x + 0.25, 2.2, w - 0.5, 0.85, k.value.toLocaleString(), { size: 40, bold: true, color: b.primary, heading: true, valign: "middle" }, "rise");
      s.text(x + 0.25, 3.05, w - 0.5, 0.42, k.label, { size: 12.5, fit: 9, color: muted }, "rise");
      const up = k.delta > 0;
      const col = up ? "#b71c1c" : k.delta < 0 ? "#2e7d32" : muted;
      s.text(x + 0.25, 3.5, w - 0.5, 0.36, `${up ? "▲ +" : k.delta < 0 ? "▼ " : "= "}${k.delta}${k.unit} vs previous ${d.days} days`, { size: 11, bold: true, color: col }, "rise");
    });
    // Severity: one proportional bar.
    s.text(0.6, 4.4, 6, 0.32, "SEVERITY OF EVENTS", { size: 11, bold: true, color: b.primary, spacing: 1.5 }, "fade");
    const sevTotal = Math.max(1, Object.values(d.severity).reduce((a, c) => a + c, 0));
    const sevCol = { Critical: "#7f1d1d", High: "#c2410c", Medium: "#eab308", Low: "#94a3b8" } as const;
    let sx = 0.6;
    (["Critical", "High", "Medium", "Low"] as const).forEach((k) => {
      const v = d.severity[k];
      if (!v) return;
      const w = (12.13 * v) / sevTotal;
      s.rect(sx, 4.8, Math.max(0.02, w - 0.03), 0.62, { fill: sevCol[k] }, "wipe");
      if (w > 1.0) s.text(sx + 0.12, 4.8, w - 0.2, 0.62, `${k} ${v}`, { size: 12, bold: true, color: onColor(sevCol[k]), valign: "middle" }, "wipe");
      sx += w;
    });
    const top = d.areas.slice(0, 3);
    s.text(0.6, 5.7, 12.13, 1.1, [
      { text: "Most affected: ", bold: true, color: b.primary },
      { text: top.length ? top.map((a) => `${a.name} (${a.events} events${a.deaths ? `, ${a.deaths} killed` : ""})`).join(" · ") : "no area-level locations this period." },
      ...(d.totals.lens || d.totals.database ? [{ text: "", br: true }, { text: `Sources: ${d.totals.lens} events from the Lens's open-source monitoring, ${d.totals.database} from your incident database.`, color: muted, size: 11 }] : []),
    ], { size: 14, fit: 10, color: b.text, lineH: 1.3 }, "rise");
    done(s);
  }

  // ── 4. Risk map ──
  if (img.riskMap) {
    const s = content("riskmap", "Risk map", "Risk map", d.slideTitles.risk_map || `Risk by area across ${places}`);
    s.rect(0.6, 1.95, 6.12, 4.94, { fill: "#ffffff", line: cardLine, lineW: 0.75 });
    s.image(img.riskMap, 0.62, 1.97, 6.08, 4.9, "fade", { contain: true });
    const lx = 7.1;
    s.text(lx, 1.95, 5.6, 0.3, "RISK LEVEL", { size: 10.5, bold: true, color: muted, spacing: 1.5 }, "fade");
    [...RISK_ORDER, "No reported incidents" as const].forEach((l, i) => {
      const x = lx + (i % 3) * 1.9, y = 2.3 + Math.floor(i / 3) * 0.34;
      s.rect(x, y + 0.05, 0.22, 0.22, { fill: l === "No reported incidents" ? "#eef1ee" : { Extreme: "#d9534f", High: "#f39a4a", Moderate: "#f8d66d", Low: "#a8d5a2" }[l], line: "#9ca3af", lineW: 0.5 }, "fade");
      s.text(x + 0.3, y, 1.6, 0.32, l, { size: 10.5, color: b.text, valign: "middle" }, "fade");
    });
    s.text(lx, 3.15, 5.6, 0.34, "HIGHEST-RISK AREAS", { size: 12, bold: true, color: b.primary, spacing: 1.5 }, "fade");
    const rows = d.areas.slice(0, 6);
    rows.forEach((a, i) => {
      const y = 3.55 + i * 0.55;
      s.rect(lx, y + 0.08, 1.15, 0.36, { fill: risk[a.level], radius: 0.06 }, "rise");
      s.text(lx, y + 0.08, 1.15, 0.36, a.level.toUpperCase(), { size: 9.5, bold: true, color: "#ffffff", align: "center", valign: "middle", spacing: 0.5 }, "rise");
      s.text(lx + 1.3, y, 2.6, 0.52, [{ text: a.name, bold: true, color: b.primary }, ...(a.isNew ? [{ text: "  NEW", bold: true, color: b.accent, size: 9 }] : [])], { size: 13, fit: 10, color: b.text, valign: "middle" }, "rise");
      s.text(lx + 3.9, y, 1.73, 0.52, `${a.events} events${a.deaths ? ` · ${a.deaths} killed` : ""}`, { size: 10.5, color: muted, align: "right", valign: "middle" }, "rise");
      if (i < rows.length - 1) s.line(lx, y + 0.55, 5.63, 0, faint, 0.5);
    });
    if (!rows.length) s.text(lx, 3.6, 5.6, 1, "No area-level locations in this period.", { size: 13, color: muted });
    done(s);
  }

  // ── 5. Incident map ──
  if (img.incidentMap && d.callouts.length) {
    const s = content("incidentmap", "Major incidents", "Major incidents", d.slideTitles.incident_map || "Where the most serious events happened");
    s.rect(0.6, 1.95, 9.26, 4.66, { fill: "#ffffff", line: cardLine, lineW: 0.75 });
    s.image(img.incidentMap, 0.62, 1.97, 9.22, 4.62, "fade", { contain: true });
    s.text(10.15, 1.95, 2.6, 0.3, "KINDS OF INCIDENT", { size: 10.5, bold: true, color: muted, spacing: 1.5 }, "fade");
    d.presentKinds.slice(0, 9).forEach((k, i) => {
      const y = 2.32 + i * 0.36;
      s.rect(10.15, y + 0.08, 0.18, 0.18, { fill: k.color, ellipse: true }, "fade");
      s.text(10.45, y, 2.3, 0.34, k.label, { size: 10.5, color: b.text, valign: "middle" }, "fade");
    });
    const ny = 2.4 + Math.min(9, d.presentKinds.length) * 0.36 + 0.2;
    s.text(10.15, ny, 2.6, 1.2, "Size shows severity. Diamonds: the Lens's monitoring; circles: your incident database. Numbered cards: the most serious events.", { size: 10, fit: 8, color: muted, lineH: 1.25 }, "fade");
    done(s);
  }

  // ── 6. Trend ──
  {
    const s = content("trend", "Trend", "Trend", d.slideTitles.trend || "How the period unfolded");
    // Many daily points read better as weeks.
    const weekly = d.series.step === 1 && d.series.labels.length > 16;
    // Weeks counted back from the last day, so the latest week is a whole one.
    const lead = d.series.labels.length % 7;
    const starts = weekly ? [...(lead ? [0] : []), ...Array.from({ length: Math.floor(d.series.labels.length / 7) }, (_, i) => lead + i * 7)] : [];
    const group = (v: number[]) => (weekly ? starts.map((st, i) => v.slice(st, starts[i + 1] ?? v.length).reduce((a, c) => a + c, 0)) : v);
    const labels = weekly ? starts.map((st, i) => (lead && i === 0 ? (lead > 1 ? `${d.series.labels[0]}–${d.series.labels[lead - 1]}` : d.series.labels[0]) : `w/c ${d.series.labels[st]}`)) : d.series.labels;
    const ser = { events: group(d.series.events), eventsPrev: group(d.series.eventsPrev), deaths: group(d.series.deaths), deathsPrev: group(d.series.deathsPrev) };
    const unit = weekly ? "week" : stepWord;
    s.text(0.6, 1.98, 6, 0.32, `EVENTS PER ${unit.toUpperCase()}`, { size: 11, bold: true, color: b.primary, spacing: 1.5 }, "fade");
    s.chart(0.6, 2.3, 6.0, 3.7, { type: "bar", labels, series: [{ name: "This period", values: ser.events, color: b.primary }, { name: "Previous period", values: ser.eventsPrev, color: mix(b.secondary, bg, 0.35) }], legend: true });
    s.text(6.9, 1.98, 5.8, 0.32, `REPORTED DEATHS PER ${unit.toUpperCase()}`, { size: 11, bold: true, color: b.primary, spacing: 1.5 }, "fade");
    s.chart(6.9, 2.3, 5.83, 3.7, { type: "line", labels, series: [{ name: "This period", values: ser.deaths, color: "#b71c1c" }, { name: "Previous period", values: ser.deathsPrev, color: mix("#b71c1c", bg, 0.6) }], legend: true });
    s.rect(0.6, 6.18, 12.13, 0.66, { fill: mix(b.accent, bg, 0.82), radius: 0.08 }, "rise");
    const pe = pct(d.totals.events, d.totals.prevEvents), pd = pct(d.totals.deaths, d.totals.prevDeaths);
    s.text(0.85, 6.18, 11.7, 0.66, [
      { text: `${d.totals.events} events `, bold: true },
      { text: `(${pe >= 0 ? "+" : ""}${pe}% on the previous ${d.days} days)  ·  ` },
      { text: `${d.totals.deaths} reported deaths `, bold: true },
      { text: `(${pd >= 0 ? "+" : ""}${pd}%)` },
    ], { size: 14, color: b.primary, valign: "middle" }, "rise");
    done(s);
  }

  // ── 7. Kinds ──
  if (d.kinds.length) {
    const s = content("kinds", "Nature of violence", "Nature of violence", d.slideTitles.kinds || "What kinds of incident drove the period");
    s.text(0.6, 1.98, 5, 0.32, "SHARE OF EVENTS", { size: 11, bold: true, color: b.primary, spacing: 1.5 }, "fade");
    s.chart(0.6, 2.3, 5.2, 4.55, { type: "doughnut", labels: d.kinds.map((k) => k.label), series: [{ name: "Events", values: d.kinds.map((k) => k.value), color: b.primary }], colors: d.kinds.map((k) => k.color), legend: true, values: true, hole: 58 }, "zoom");
    s.text(6.2, 1.98, 6.5, 0.32, "THIS PERIOD AGAINST THE PREVIOUS", { size: 11, bold: true, color: b.primary, spacing: 1.5 }, "fade");
    const ks = d.kinds.slice(0, 8);
    s.chart(6.2, 2.3, 6.53, barH(ks.length, 2, 4.55), { type: "barH", labels: ks.map((k) => k.label), series: [{ name: "This period", values: ks.map((k) => k.value), color: b.primary }, { name: "Previous period", values: ks.map((k) => k.previous), color: mix(b.secondary, bg, 0.35) }], legend: true, values: true });
    done(s);
  }

  // ── 8. Hotspots ──
  if (d.areas.length) {
    const s = content("hotspots", "Hotspots", "Hotspots", d.slideTitles.hotspots || "Where violence concentrated");
    const top = d.areas.slice().sort((p, q) => q.events - p.events).slice(0, 8);
    s.text(0.6, 1.98, 7, 0.32, "EVENTS BY AREA", { size: 11, bold: true, color: b.primary, spacing: 1.5 }, "fade");
    s.chart(0.6, 2.3, 7.3, barH(top.length, 2, 4.55), { type: "barH", labels: top.map((a) => a.name), series: [{ name: "This period", values: top.map((a) => a.events), color: b.accent }, { name: "Previous period", values: top.map((a) => a.previous), color: mix(b.secondary, bg, 0.35) }], legend: true, values: true });
    const nx = 8.25, nw = 4.48;
    s.rect(nx, 1.98, nw, 4.87, { fill: card, radius: 0.1 }, "rise");
    const fresh = d.areas.filter((a) => a.isNew).slice(0, 6);
    s.text(nx + 0.3, 2.15, nw - 0.6, 0.32, "EMERGING HOTSPOTS", { size: 11, bold: true, color: b.accent, spacing: 1.5 }, "rise");
    s.text(nx + 0.3, 2.5, nw - 0.6, 0.85, fresh.length ? fresh.map((a) => a.name).join(" · ") : "No new areas: violence stayed where it was in the previous period.", { size: 14, fit: 10, bold: !!fresh.length, color: b.primary }, "rise");
    s.line(nx + 0.3, 3.45, nw - 0.6, 0, cardLine, 0.75);
    s.text(nx + 0.3, 3.6, nw - 0.6, 3.1, d.geography || "", { size: 14.5, fit: 9, color: b.text, lineH: 1.3 }, "rise");
    done(s);
  }

  // ── 9. Key developments ──
  if (d.developments.length) {
    const s = content("developments", "Key developments", "Key developments", "What happened, in order");
    const devs = d.developments.slice(0, 6);
    const x0 = 0.9, x1 = SLIDE_W - 0.9;
    s.line(x0, 2.32, x1 - x0, 0, b.accent, 2.25, "wipe");
    const cols = devs.length <= 3 ? devs.length : 3;
    const cw = (12.13 - (cols - 1) * 0.25) / cols;
    devs.forEach((dv, i) => {
      const px = x0 + ((x1 - x0) * (i + 0.5)) / devs.length;
      s.rect(px - 0.2, 2.12, 0.4, 0.4, { fill: b.primary, line: b.accent, lineW: 2, ellipse: true }, "zoom");
      s.text(px - 0.2, 2.12, 0.4, 0.4, String(i + 1), { size: 11, bold: true, color: "#ffffff", align: "center", valign: "middle" }, "zoom");
      const date = /^\d{4}-\d{2}-\d{2}$/.test(dv.date) ? new Date(dv.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : dv.date;
      s.text(px - 0.9, 2.56, 1.8, 0.3, date, { size: 11, bold: true, color: b.primary, align: "center" }, "fade");
      const row = Math.floor(i / cols), col = i % cols;
      const rows = Math.ceil(devs.length / cols);
      const ch = rows === 1 ? 3.7 : 1.86;
      const cx = 0.6 + col * (cw + 0.25), cy = 3.05 + row * (ch + 0.12);
      s.rect(cx, cy, cw, ch, { fill: card, radius: 0.08 }, "rise");
      s.rect(cx, cy, 0.07, ch, { fill: b.accent }, "rise");
      s.text(cx + 0.25, cy + 0.12, cw - 0.4, 0.5, [{ text: `${i + 1}  `, color: b.accent, bold: true }, { text: dv.title, bold: true }], { size: 14, fit: 10, color: b.primary, heading: false }, "rise");
      s.text(cx + 0.25, cy + 0.6, cw - 0.4, 0.28, dv.location, { size: 10, color: muted, italic: true }, "rise");
      s.text(cx + 0.25, cy + 0.9, cw - 0.4, ch - 1.0, dv.detail, { size: 13.5, fit: 8.5, color: b.text, lineH: 1.22 }, "rise");
    });
    done(s);
  }

  // ── 10. Patterns ──
  if (d.patterns.length) {
    const s = content("patterns", "Patterns", "Patterns that stand out", d.patterns.length === 1 ? d.patterns[0].title : `${d.patterns.length} patterns that stand out`);
    const ps = d.patterns.slice(0, 4);
    const two = ps.length > 2;
    ps.forEach((p, i) => {
      const col = two ? i % 2 : i, row = two ? Math.floor(i / 2) : 0;
      const w = two ? 5.97 : (12.13 - (ps.length - 1) * 0.2) / ps.length;
      const h = two ? 2.33 : 4.85;
      const x = 0.6 + col * (w + 0.19), y = 2.0 + row * (h + 0.19);
      s.rect(x, y, w, h, { fill: card, radius: 0.1 }, "rise");
      s.text(x + 0.25, y + 0.15, 0.9, 0.75, String(i + 1).padStart(2, "0"), { size: 32, bold: true, color: b.accent, heading: true }, "rise");
      s.text(x + 1.15, y + 0.2, w - 1.4, 0.7, p.title, { size: 18, fit: 11, bold: true, color: b.primary, valign: "middle" }, "rise");
      s.text(x + 0.3, y + 1.0, w - 0.6, h - 1.15, p.detail, { size: 16, fit: 9, color: b.text, lineH: 1.27 }, "rise");
    });
    done(s);
  }

  // ── 11. Actors ──
  if (d.actors.length || d.actorsText) {
    const s = content("actors", "Actors", "Actors", d.slideTitles.actors || "Who is driving events");
    if (d.actors.length) {
      s.text(0.6, 1.98, 6, 0.32, "EVENTS NAMING EACH ACTOR", { size: 11, bold: true, color: b.primary, spacing: 1.5 }, "fade");
      s.chart(0.6, 2.3, 6.3, barH(d.actors.length, 1, 4.55), { type: "barH", labels: d.actors.map((a) => a.label), series: [{ name: "Events", values: d.actors.map((a) => a.value), color: b.primary }], values: true });
    }
    const x = d.actors.length ? 7.25 : 0.6, w = d.actors.length ? 5.48 : 12.13;
    s.rect(x, 1.98, w, 4.87, { fill: card, radius: 0.1 }, "rise");
    s.text(x + 0.3, 2.2, w - 0.6, 4.5, d.actorsText, { size: 17, fit: 9, valign: "middle", color: b.text, lineH: 1.3 }, "rise");
    done(s);
  }

  // ── 12. Humanitarian ──
  if (d.humanitarian) {
    const s = content("humanitarian", "Humanitarian implications", "Humanitarian implications", d.slideTitles.humanitarian || "What it means for civilians and aid");
    s.rect(0.6, 1.98, 3.8, 4.87, { fill: b.primary, radius: 0.12 }, "rise");
    s.text(0.9, 2.3, 3.2, 1.0, d.totals.deaths.toLocaleString(), { size: 54, bold: true, color: "#ffffff", heading: true }, "rise");
    s.text(0.9, 3.3, 3.2, 0.4, "reported deaths", { size: 14, color: onPrimaryMuted }, "rise");
    s.line(0.9, 3.9, 3.2, 0, mix(onPrimary, b.primary, 0.7), 0.75);
    s.text(0.9, 4.1, 3.2, 1.0, String(d.areas.length), { size: 44, bold: true, color: b.accent, heading: true }, "rise");
    s.text(0.9, 5.0, 3.2, 0.4, "areas with incidents", { size: 14, color: onPrimaryMuted }, "rise");
    s.text(4.8, 2.0, 7.93, 4.85, d.humanitarian, { size: 21, fit: 10, color: b.text, lineH: 1.35, valign: "middle" }, "rise");
    done(s);
  }

  // ── 13. Scenarios ──
  if (d.scenarios.length) {
    const s = content("scenarios", "Scenarios", `Outlook: the next ${d.days >= 60 ? "quarter" : d.days >= 20 ? "30 days" : "7 days"}`, `${d.scenarios.length} scenarios, most likely first`);
    const sc = d.scenarios.slice(0, 3);
    const w = (12.13 - (sc.length - 1) * 0.25) / sc.length;
    sc.forEach((c, i) => {
      const x = 0.6 + i * (w + 0.25), y = 2.05, h = 4.8;
      const col = i === 0 ? b.accent : i === 1 ? b.primary : mix(b.secondary, b.primary, 0.3);
      s.rect(x, y, w, h, { fill: i === 0 ? mix(b.accent, bg, 0.9) : card, line: i === 0 ? b.accent : undefined, lineW: i === 0 ? 2 : undefined, radius: 0.1 }, "rise");
      if (i === 0) {
        s.rect(x + 0.25, y - 0.17, 1.45, 0.34, { fill: b.primary, radius: 0.05 }, "rise");
        s.text(x + 0.25, y - 0.17, 1.45, 0.34, "MOST LIKELY", { size: 9.5, bold: true, color: "#ffffff", align: "center", valign: "middle", spacing: 1 }, "rise");
      }
      s.chart(x + 0.15, y + 0.25, 1.35, 1.35, { type: "doughnut", labels: ["Probability", ""], series: [{ name: "Probability", values: [c.probability, 100 - c.probability], color: col }], colors: [col, mix(b.text, bg, 0.88)], hole: 70 }, "zoom");
      s.text(x + 0.15, y + 0.25, 1.35, 1.35, `${c.probability}%`, { size: 18, bold: true, color: b.primary, align: "center", valign: "middle" }, "zoom");
      s.text(x + 1.6, y + 0.3, w - 1.8, 1.25, c.name, { size: 16, fit: 11, bold: true, color: b.primary, valign: "middle", heading: true }, "rise");
      s.text(x + 0.3, y + 1.75, w - 0.6, 1.45, c.description, { size: 14, fit: 9, color: b.text, lineH: 1.25 }, "rise");
      s.text(x + 0.3, y + 3.25, w - 0.6, 0.28, "SIGNPOSTS", { size: 9.5, bold: true, color: muted, spacing: 1.5 }, "rise");
      s.text(x + 0.3, y + 3.55, w - 0.6, 1.15, c.signposts.join("\n"), { size: 12.5, fit: 8, color: b.text, bullets: true, lineH: 1.15 }, "rise");
    });
    done(s);
  }

  // ── 14. Implications ──
  if (d.implications.length) {
    const s = content("implications", "Strategic implications", "Strategic implications", `What this means${d.audience ? ` for ${d.audience}` : ""}`);
    const im = d.implications.slice(0, 4);
    const w = (12.13 - (im.length - 1) * 0.22) / im.length;
    im.forEach((p, i) => {
      const x = 0.6 + i * (w + 0.22);
      s.rect(x, 2.0, w, 4.85, { fill: card, radius: 0.1 }, "rise");
      s.rect(x, 2.0, w, 0.08, { fill: b.accent }, "rise");
      s.rect(x + 0.3, 2.35, 0.62, 0.62, { fill: b.primary, ellipse: true }, "zoom");
      s.text(x + 0.3, 2.35, 0.62, 0.62, String(i + 1), { size: 18, bold: true, color: "#ffffff", align: "center", valign: "middle" }, "zoom");
      s.text(x + 0.3, 3.15, w - 0.6, 0.95, p.title, { size: 18, fit: 11, bold: true, color: b.primary, heading: true }, "rise");
      s.text(x + 0.3, 4.15, w - 0.6, 2.55, p.detail, { size: 15, fit: 9, color: b.text, lineH: 1.27 }, "rise");
    });
    done(s);
  }

  // ── 15. Recommendations ──
  if (d.recommendations.length) {
    const s = content("recommendations", "Recommendations", "Recommendations", "What we recommend");
    const rs = d.recommendations.slice(0, 6);
    const rh = Math.min(0.95, 4.55 / rs.length);
    ["PRIORITY", "ACTION", "WHY AND HOW", "WHO"].forEach((h, i) => s.text([0.6, 2.4, 6.4, 11.1][i], 1.98, [1.7, 3.85, 4.55, 1.63][i], 0.3, h, { size: 9.5, bold: true, color: muted, spacing: 1.5 }, "fade"));
    rs.forEach((r, i) => {
      const y = 2.32 + i * rh;
      if (i % 2 === 0) s.rect(0.6, y, 12.13, rh, { fill: card }, "rise");
      s.rect(0.7, y + rh / 2 - 0.17, 1.5, 0.34, { fill: PRIORITY_COLOR[r.priority], radius: 0.06 }, "rise");
      s.text(0.7, y + rh / 2 - 0.17, 1.5, 0.34, r.priority.toUpperCase(), { size: 9, bold: true, color: "#ffffff", align: "center", valign: "middle", spacing: 0.5 }, "rise");
      s.text(2.4, y + 0.04, 3.85, rh - 0.08, r.title, { size: 14.5, fit: 9, bold: true, color: b.primary, valign: "middle" }, "rise");
      s.text(6.4, y + 0.04, 4.55, rh - 0.08, r.detail, { size: 12.5, fit: 8, color: b.text, valign: "middle", lineH: 1.15 }, "rise");
      s.text(11.1, y + 0.04, 1.6, rh - 0.08, r.owner, { size: 10.5, fit: 8, color: muted, valign: "middle", italic: true }, "rise");
    });
    done(s);
  }

  // ── 16. Indicators to watch ──
  if (d.watch.length) {
    const s = content("watch", "Indicators to watch", "Indicators to watch", "What would change our assessment");
    const ws = d.watch.slice(0, 8);
    const half = Math.ceil(ws.length / 2);
    ws.forEach((w, i) => {
      const col = i < half ? 0 : 1, row = i < half ? i : i - half;
      const x = 0.6 + col * 6.15, y = 2.05 + row * 1.15;
      s.rect(x, y, 5.95, 1.0, { fill: card, radius: 0.08 }, "rise");
      s.rect(x + 0.25, y + 0.33, 0.34, 0.34, { fill: b.background, line: b.accent, lineW: 2, radius: 0.04 }, "zoom");
      s.text(x + 0.8, y + 0.05, 5.0, 0.9, w, { size: 16, fit: 9, color: b.primary, valign: "middle" }, "rise");
    });
    done(s);
  }

  // ── 17. Method ──
  {
    const s = content("method", "Method and sources", "Method and sources", "About this briefing");
    s.text(0.6, 2.0, 7.4, 4.8, [
      { text: d.method, br: true },
      ...(d.caveats ? [{ text: d.caveats, br: true }] : []),
      { text: `Request: “${clip(d.request, 260)}”`, italic: true, color: muted },
    ], { size: 14, fit: 9, color: b.text, lineH: 1.35 }, "rise");
    s.rect(8.4, 2.0, 4.33, 4.8, { fill: card, radius: 0.1 }, "rise");
    const facts: [string, string][] = [
      [d.periodText, "period"],
      [`${d.totals.events} / ${d.totals.prevEvents}`, "events this period / previous"],
      [`${d.totals.lens} · ${d.totals.database}`, "from Lens monitoring · your database"],
      [new Date(d.generated).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }) + " EAT", "prepared with AfrIntel, The Lens"],
    ];
    facts.forEach(([v, l], i) => {
      s.text(8.7, 2.25 + i * 1.12, 3.8, 0.55, v, { size: 16, fit: 10, bold: true, color: b.primary, valign: "bottom" }, "rise");
      s.text(8.7, 2.8 + i * 1.12, 3.8, 0.36, l, { size: 11, color: muted }, "rise");
    });
    done(s);
  }

  // ── 18. Close ──
  {
    const s = new SlideBuilder(b);
    s.rect(0, SLIDE_H - 0.14, SLIDE_W, 0.14, { fill: b.accent });
    const logo = img.logoDark ?? img.logo;
    if (logo) darkLogo(s, logo, !img.logoDark, SLIDE_W / 2 - 1.6, 1.4, 3.2, 1.3);
    s.text(1, 3.0, SLIDE_W - 2, 1.0, "Thank you", { size: 44, bold: true, color: onPrimary, align: "center", heading: true }, "rise");
    s.rect(SLIDE_W / 2 - 0.5, 4.1, 1.0, 0.06, { fill: b.accent }, "wipe");
    s.text(1, 4.35, SLIDE_W - 2, 0.5, b.orgName || "Afrilens Consulting", { size: 18, color: onPrimary, align: "center", bold: true }, "fade");
    s.text(1, 4.9, SLIDE_W - 2, 0.8, b.footer || "", { size: 13, color: onPrimaryMuted, align: "center" }, "fade");
    slides.push({ id: "close", name: "Close", bg: b.primary, els: s.els });
  }
  return slides;
}
