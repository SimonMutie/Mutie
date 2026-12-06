import { PDFDocument, PDFFont, PDFHexString, PDFName, PDFPage, PDFRef, PDFString, PageSizes, StandardFonts, rgb, type RGB } from "pdf-lib";

/**
 * The daily digest as an interactive PDF, built in the browser (like an InDesign interactive export): selectable
 * text, every source a live link, the executive summary linked to its developments, and the conflict and security
 * map on its own landscape page where each marker shows a details card when the pointer is over it and the
 * numbered developments open their source when clicked.
 *
 * The hover cards are hidden form buttons that the marker shows and hides (the way InDesign's "show/hide" buttons
 * work): Adobe Acrobat and Reader show them; every viewer gets the tooltip text and the links.
 */

type Priority = "Critical" | "High" | "Medium" | "Low";
interface Source { title: string; outlet: string; url: string; published: string | null }
interface Entry {
  section: "security" | "politics" | "humanitarian" | "neighbours";
  country: string | null;
  title: string;
  place: string | null;
  summary: string;
  sources: Source[];
  risk?: string;
  priority?: Priority;
  confidence?: string;
  outlets?: number;
  eventType?: string;
  isUpdate?: boolean;
  significance?: string;
  conflicting?: string | null;
}
interface Spotlight { severity: "high" | "medium" | "info"; title: string; detail: string; basis: string }
interface Escalation { level: string; headline: string; summary: string; place: string; country: string }
export interface DigestPdfData {
  content: {
    country: string;
    countryName: string;
    day: string;
    overview: string;
    entries: Entry[];
    executive?: { n: number; significance: string }[];
    outlook?: string;
    earlyWarnings?: { indicator: string; evidence: string; geography: string; implications: string; confidence: string; watch: string }[];
    watch?: string[];
    coverage?: { searches: number; searchesFailed: number; feeds: boolean; itemsScanned: number; outlets: number; languages: string[]; thinSections: string[]; unlocated: number; conflicting: number; notes: string[] };
    picture?: { spotlights: Spotlight[]; escalations: Escalation[] };
    travel?: {
      overall: string;
      basis: string;
      corridors: { name: string; level: string; trend: string; week: number; lastWeek: number; lengthKm: number; approximate: boolean; advice: string }[];
      areas: { place: string; country: string; level: string; week: number; lastWeek: number; threat: string }[];
    };
  };
  roads?: string | null;
  threat?: string;
  regional?: DigestPdfData["map"];
  warnings?: DigestPdfData["map"];
  map: { svg: string; w: number; h: number; spots: { id: string; kind: string; x: number; y: number; r: number; title: string; lines: string[]; url: string | null; color: string }[] } | null;
  dashboard: string | null;
}

const hex = (h: string): RGB => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(h) ?? ["", "88", "88", "88"];
  return rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255);
};
const NAVY = hex("#0f1b2d");
const GOLD = hex("#d4af37");
const INK = hex("#1b1f24");
const MUTE = hex("#5b6573");
const LINK = hex("#1f4e8c");
const SECTION_COLOR: Record<Entry["section"], string> = { security: "#b3261e", politics: "#1f4e8c", humanitarian: "#0f7b6c", neighbours: "#7a5a12" };
const PRI_COLOR: Record<Priority, string> = { Critical: "#b3261e", High: "#c2410c", Medium: "#a16207", Low: "#3f6212" };
const SEV_COLOR = { high: "#b3261e", medium: "#c2410c", info: "#475569" };
const LEVEL_COLOR: Record<string, string> = { Extreme: "#b42318", High: "#e2611b", Moderate: "#d99a0b", Low: "#3f8f5f" };
const svgSize = (svg: string): [number, number] => {
  const m = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(svg);
  return m ? [Number(m[1]), Number(m[2])] : [1200, 600];
};

// The standard PDF fonts cover Western European text: anything else is spelled without its accents, or dropped.
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
function safe(s: string): string {
  return [...(s ?? "")]
    .map((ch) => {
      const c = ch.codePointAt(0)!;
      if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN_ANSI_EXTRA.includes(ch)) return ch;
      if (ch === "\n") return " ";
      if (ch === "→" || ch === "↗") return ">";
      const plain = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "");
      return /^[\x20-\x7e]$/.test(plain) ? plain : "";
    })
    .join("");
}

const dayLong = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const regionName = (() => {
  try {
    const d = new Intl.DisplayNames(["en"], { type: "region" });
    return (c: string | null) => (c ? d.of(c) ?? c : "");
  } catch {
    return (c: string | null) => c ?? "";
  }
})();
const countryName = (c: string | null) => (c === "AFR" ? "Africa" : regionName(c));

async function svgToPng(svg: string, w: number, h: number, scale = 2.2): Promise<Uint8Array> {
  const sized = svg.replace(/<svg /, `<svg width="${Math.round(w * scale)}" height="${Math.round(h * scale)}" `);
  const url = URL.createObjectURL(new Blob([sized], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise<void>((ok, fail) => {
      img.onload = () => ok();
      img.onerror = () => fail(new Error("The map could not be drawn"));
      img.src = url;
    });
    const c = document.createElement("canvas");
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("The map could not be drawn"))), "image/png"));
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

class Writer {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  readonly M = 46;
  readonly W: number;
  readonly H: number;
  /** Links inside the document, resolved once every development has its page. */
  internal: { page: PDFPage; rect: [number, number, number, number]; n: number }[] = [];
  anchors = new Map<number, { page: PDFPage; y: number }>();
  constructor(public doc: PDFDocument, public reg: PDFFont, public bold: PDFFont, public title: string) {
    [this.W, this.H] = PageSizes.A4;
  }
  get width() {
    return this.W - 2 * this.M;
  }
  newPage(running = true) {
    this.page = this.doc.addPage(PageSizes.A4);
    this.pages.push(this.page);
    this.y = this.H - this.M;
    if (running) {
      this.page.drawRectangle({ x: 0, y: this.H - 22, width: this.W, height: 22, color: NAVY });
      this.page.drawRectangle({ x: 0, y: this.H - 24, width: this.W, height: 2, color: GOLD });
      this.page.drawText(safe(this.title), { x: this.M, y: this.H - 15, size: 8, font: this.bold, color: rgb(1, 1, 1) });
      this.y = this.H - 48;
    }
  }
  ensure(h: number) {
    if (this.y - h < this.M + 14) this.newPage();
  }
  lines(text: string, font: PDFFont, size: number, width: number): string[] {
    const out: string[] = [];
    for (const para of safe(text).split(/\s*\n\s*/)) {
      let line = "";
      for (const w of para.split(/\s+/).filter(Boolean)) {
        const t = line ? `${line} ${w}` : w;
        if (font.widthOfTextAtSize(t, size) > width && line) {
          out.push(line);
          line = w;
        } else line = t;
      }
      if (line) out.push(line);
    }
    return out;
  }
  /** Wrapped text, page by page. */
  text(text: string, o: { size?: number; font?: PDFFont; color?: RGB; x?: number; width?: number; gap?: number; lead?: number } = {}) {
    const size = o.size ?? 9.5;
    const font = o.font ?? this.reg;
    const x = o.x ?? this.M;
    const width = o.width ?? this.width - (x - this.M);
    const lead = o.lead ?? size * 1.38;
    for (const l of this.lines(text, font, size, width)) {
      this.ensure(lead);
      this.page.drawText(l, { x, y: this.y - size, size, font, color: o.color ?? INK });
      this.y -= lead;
    }
    this.y -= o.gap ?? 4;
  }
  heading(no: string, title: string, color: string) {
    // With room for the first item under it, so a heading never sits alone at the foot of a page.
    this.ensure(140);
    this.y -= 8;
    this.page.drawRectangle({ x: this.M, y: this.y - 18, width: 20, height: 20, color: hex(color) });
    this.page.drawText(safe(no), { x: this.M + 10 - this.bold.widthOfTextAtSize(safe(no), 10) / 2, y: this.y - 12, size: 10, font: this.bold, color: rgb(1, 1, 1) });
    this.page.drawText(safe(title.toUpperCase()), { x: this.M + 28, y: this.y - 13.5, size: 12.5, font: this.bold, color: hex(color) });
    this.y -= 26;
    this.page.drawLine({ start: { x: this.M, y: this.y }, end: { x: this.W - this.M, y: this.y }, thickness: 0.6, color: hex("#e3e6ea") });
    this.y -= 10;
  }
  sub(t: string, color = "#3b4552") {
    // With room for the first development under it, so a heading never sits alone at the foot of a page.
    this.ensure(110);
    this.y -= 4;
    this.page.drawText(safe(t.toUpperCase()), { x: this.M, y: this.y - 9, size: 8.5, font: this.bold, color: hex(color) });
    this.y -= 16;
  }
  link(page: PDFPage, rect: [number, number, number, number], url: string) {
    const ctx = this.doc.context;
    const ref = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(url) } }));
    page.node.addAnnot(ref);
  }
  /** A row of linked words ("1. Outlet  2. Outlet"), wrapping. */
  links(label: string, items: { text: string; url: string }[], x = this.M) {
    const size = 8.3;
    this.ensure(12);
    let cx = x;
    this.page.drawText(safe(label), { x: cx, y: this.y - size, size, font: this.bold, color: MUTE });
    cx += this.bold.widthOfTextAtSize(safe(label), size) + 6;
    for (const it of items) {
      const t = safe(it.text);
      const w = this.reg.widthOfTextAtSize(t, size);
      if (cx + w > this.W - this.M) {
        this.y -= 12;
        this.ensure(12);
        cx = x;
      }
      this.page.drawText(t, { x: cx, y: this.y - size, size, font: this.reg, color: LINK });
      this.link(this.page, [cx, this.y - size - 2, cx + w, this.y + 1], it.url);
      cx += w + 10;
    }
    this.y -= 15;
  }
  tag(text: string, x: number, color: RGB, fill: boolean): number {
    const t = safe(text.toUpperCase());
    const w = this.bold.widthOfTextAtSize(t, 6.6) + 8;
    this.page.drawRectangle({ x, y: this.y - 10, width: w, height: 11, color: fill ? color : rgb(0.95, 0.96, 0.97), borderColor: fill ? undefined : color, borderWidth: fill ? 0 : 0.5 });
    this.page.drawText(t, { x: x + 4, y: this.y - 7.6, size: 6.6, font: this.bold, color: fill ? rgb(1, 1, 1) : color });
    return x + w + 4;
  }
}

export async function buildDigestPdf(data: DigestPdfData): Promise<Uint8Array> {
  const c = data.content;
  const continent = c.country === "AFR";
  const docTitle = continent ? "Africa Daily Intelligence Brief" : `${c.countryName} Daily Intelligence Brief`;
  const doc = await PDFDocument.create();
  doc.setTitle(`${docTitle} - ${dayLong(c.day)}`);
  doc.setAuthor("Afrilens - The Lens");
  doc.setSubject("Daily digest");
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const w = new Writer(doc, reg, bold, `${docTitle} - ${dayLong(c.day)}`);
  const entries = c.entries;

  // Cover band.
  w.newPage(false);
  const band = 150;
  w.page.drawRectangle({ x: 0, y: w.H - band, width: w.W, height: band, color: NAVY });
  w.page.drawRectangle({ x: 0, y: w.H - band - 4, width: w.W, height: 4, color: GOLD });
  w.page.drawText("AFRILENS  ·  THE LENS", { x: w.M, y: w.H - 40, size: 8.5, font: bold, color: GOLD });
  let ty = w.H - 64;
  for (const l of w.lines(docTitle, bold, 24, w.width - (data.threat ? 230 : 40))) {
    w.page.drawText(l, { x: w.M, y: ty, size: 24, font: bold, color: rgb(1, 1, 1) });
    ty -= 28;
  }
  const meta = `Developments of ${dayLong(c.day)}  ·  Reporting period 00:00-23:59 Nairobi time (21:00-20:59 UTC)${c.coverage ? `  ·  Languages monitored: ${c.coverage.languages.join(", ")}` : ""}`;
  for (const l of w.lines(meta, reg, 8.5, w.width)) {
    w.page.drawText(l, { x: w.M, y: ty - 4, size: 8.5, font: reg, color: hex("#c6cfdb") });
    ty -= 12;
  }
  // Threat outlook and travel risk, on the band's right.
  if (data.threat) {
    const gx = w.W - w.M - 200;
    w.page.drawText("THREAT OUTLOOK", { x: gx, y: w.H - 40, size: 7, font: bold, color: GOLD });
    ["Low", "Moderate", "High", "Extreme"].forEach((l, i) => {
      const on = l === data.threat;
      w.page.drawRectangle({ x: gx + i * 50, y: w.H - 54, width: 47, height: on ? 6 : 3, color: hex(LEVEL_COLOR[l]), opacity: on ? 1 : 0.35 });
      w.page.drawText(l.toUpperCase(), { x: gx + i * 50, y: w.H - 66, size: 6, font: on ? bold : reg, color: on ? rgb(1, 1, 1) : hex("#8ea0b6") });
    });
    if (c.travel) {
      w.page.drawText("TRAVEL RISK", { x: gx, y: w.H - 84, size: 7, font: bold, color: GOLD });
      w.page.drawText(c.travel.overall.toUpperCase(), { x: gx + 60, y: w.H - 84, size: 7.5, font: bold, color: hex(LEVEL_COLOR[c.travel.overall] ?? "#ffffff") });
    }
  }
  w.y = w.H - band - 26;

  // 1. Executive summary.
  w.heading("1", "Executive Intelligence Summary", "#0f1b2d");
  if (c.overview) w.text(c.overview, { size: 10.5, gap: 8 });
  for (const x of c.executive ?? []) {
    const e = entries[x.n - 1];
    if (!e) continue;
    w.ensure(40);
    const top = w.y;
    const nx = w.tag(e.priority ?? "Medium", w.M + 8, hex(PRI_COLOR[e.priority ?? "Medium"]), true);
    const tl = w.lines(e.title, bold, 10.5, w.width - (nx - w.M) - 10);
    tl.forEach((l, i) => w.page.drawText(l, { x: nx, y: w.y - 9 - i * 13, size: 10.5, font: bold, color: INK }));
    w.internal.push({ page: w.page, rect: [nx, w.y - 12 - (tl.length - 1) * 13, nx + bold.widthOfTextAtSize(tl[0], 10.5), w.y + 2], n: x.n });
    w.y -= 14 + (tl.length - 1) * 13;
    w.text(`${countryName(e.country ?? c.country)} - ${x.significance}`, { x: w.M + 8, size: 9, color: hex("#334155"), gap: 2 });
    w.page.drawRectangle({ x: w.M, y: w.y, width: 2.5, height: top - w.y, color: hex(PRI_COLOR[e.priority ?? "Medium"]) });
    w.y -= 6;
  }
  if (c.outlook) {
    w.ensure(50);
    w.y -= 4;
    const top = w.y;
    w.page.drawText("ASSESSMENT · OUTLOOK", { x: w.M + 10, y: w.y - 9, size: 7.5, font: bold, color: hex("#8a6d00") });
    w.y -= 14;
    w.text(c.outlook, { x: w.M + 10, size: 10, gap: 4 });
    w.page.drawRectangle({ x: w.M, y: w.y, width: 3, height: top - w.y, color: GOLD });
  }

  // A map on its own landscape page, with hover cards and links.
  const mapPage = async (m: NonNullable<DigestPdfData["map"]>, caption: string) => {
    const png = await doc.embedPng(await svgToPng(m.svg, m.w, m.h));
    const [LW, LH] = [PageSizes.A4[1], PageSizes.A4[0]];
    const page = doc.addPage([LW, LH]);
    w.pages.push(page);
    const mw = LW - 40;
    const mh = (mw * m.h) / m.w;
    const mx = 20;
    const my = Math.max(46, (LH - mh) / 2 + 8);
    page.drawImage(png, { x: mx, y: my, width: mw, height: mh });
    page.drawText(safe(caption), { x: mx, y: my - 13, size: 8, font: reg, color: MUTE });
    addHoverSpots(doc, page, reg, bold, m, { mx, my, mw, mh });
  };
  if (data.map) await mapPage(data.map, "Conflict and security, past 7 days. Hover a marker or road for details (Adobe Acrobat / Reader); click a numbered pin to open its source.");

  // The conflict picture.
  if (c.picture) {
    w.newPage();
    w.heading("•", "The fortnight in conflict - past 14 days, from the Lens conflict monitoring", "#0f1b2d");
    for (const sp of c.picture.spotlights.slice(0, 6)) {
      w.ensure(34);
      const top = w.y;
      w.text(sp.title, { x: w.M + 10, font: bold, size: 10, gap: 1 });
      w.text(sp.detail, { x: w.M + 10, size: 9, color: hex("#334155"), gap: 3 });
      w.page.drawRectangle({ x: w.M, y: w.y + 2, width: 3, height: top - w.y - 2, color: hex(SEV_COLOR[sp.severity]) });
      w.y -= 4;
    }
    if (c.picture.spotlights.length) w.text(`Key patterns, measured - not forecasts. Basis: ${[...new Set(c.picture.spotlights.map((s) => s.basis))].join("; ")}.`, { size: 7.8, color: MUTE, gap: 8 });
    if (data.dashboard) {
      const [dw0, dh0] = svgSize(data.dashboard);
      const png = await doc.embedPng(await svgToPng(data.dashboard, dw0, dh0, 1.8));
      const dh = (w.width * dh0) / dw0;
      w.ensure(dh + 6);
      w.page.drawImage(png, { x: w.M, y: w.y - dh, width: w.width, height: dh });
      w.y -= dh + 10;
    }
    if (c.picture.escalations.length) {
      w.sub("Escalations flagged by the Lens");
      for (const e of c.picture.escalations.slice(0, 10)) {
        w.text(`${e.level.toUpperCase()} - ${e.headline} (${[e.place, e.country].filter(Boolean).join(", ")})`, { font: bold, size: 9, gap: 1 });
        if (e.summary) w.text(e.summary, { size: 8.8, color: hex("#334155"), gap: 5 });
      }
    }
  }

  // Travel risk.
  if (c.travel) {
    const t = c.travel;
    w.newPage();
    w.heading("•", `Travel risk - ${t.overall}`, "#7a3b0c");
    w.text(t.basis, { size: 8.5, color: MUTE, gap: 8 });
    if (data.roads) {
      const [rw, rh] = svgSize(data.roads);
      const png = await doc.embedPng(await svgToPng(data.roads, rw, rh, 1.8));
      const ih = (w.width * rh) / rw;
      w.ensure(Math.min(ih, 600) + 6);
      w.page.drawImage(png, { x: w.M, y: w.y - ih, width: w.width, height: ih });
      w.y -= ih + 12;
    }
    for (const r of t.corridors.filter((x) => x.level !== "Low")) {
      w.ensure(46);
      const top = w.y;
      w.text(`${r.name}  -  ${r.level.toUpperCase()}  (${r.trend === "up" ? "rising" : r.trend === "down" ? "easing" : "steady"}; ${r.week} incidents this week, ${r.lastWeek} the week before)`, { x: w.M + 10, font: bold, size: 9.5, gap: 1 });
      w.text(r.advice, { x: w.M + 10, size: 9, color: hex("#26313d"), gap: 4 });
      w.page.drawRectangle({ x: w.M, y: w.y + 2, width: 3, height: top - w.y - 2, color: hex(LEVEL_COLOR[r.level]) });
      w.y -= 4;
    }
    const quiet = t.corridors.filter((x) => x.level === "Low");
    if (quiet.length) w.text(`No incident recorded near these roads in the past two weeks: ${quiet.map((q) => q.name).join(", ")}. Normal precautions; avoid night travel.`, { size: 9, gap: 8 });
    if (t.areas.length) {
      w.sub("Areas, past 7 days");
      for (const a of t.areas) w.text(`${a.level.toUpperCase()}  ${a.place}, ${a.country}: ${a.week} incidents (${a.lastWeek} the week before)${a.threat ? `, mainly ${a.threat.toLowerCase()}` : ""}`, { size: 9, gap: 2, color: hex(a.level === "Low" ? "#26313d" : LEVEL_COLOR[a.level]) });
    }
  }

  // The four pillars.
  const titles: Record<Entry["section"], string> = {
    security: "Security & Conflict",
    politics: "Politics, Governance & Diplomacy",
    humanitarian: "Humanitarian",
    neighbours: continent ? "International Developments Affecting Africa" : "Regional & Neighbouring Countries",
  };
  let no = 1;
  w.newPage();
  for (const sec of ["security", "politics", "humanitarian", "neighbours"] as const) {
    const list = entries.map((e, i) => ({ e, n: i + 1 })).filter((x) => x.e.section === sec);
    if (!list.length) continue;
    if (sec === "neighbours" && data.regional) {
      await mapPage(data.regional, continent ? "Developments beyond Africa. Hover a marker for details; click to open its source." : "The neighbours' developments. Hover a marker for details; click to open its source. Dashed lines: distance to the border.");
      w.newPage();
    }
    w.heading(String(++no), titles[sec], SECTION_COLOR[sec]);
    let group = "";
    for (const { e, n } of list) {
      const g = continent || sec === "neighbours" ? countryName(e.country) : "";
      if (g && g !== group) {
        w.sub(g, SECTION_COLOR[sec]);
        group = g;
      }
      w.ensure(70);
      w.anchors.set(n, { page: w.page, y: w.y + 4 });
      const top = w.y;
      w.page.drawCircle({ x: w.M + 9, y: w.y - 8, size: 9, color: hex(SECTION_COLOR[sec]) });
      w.page.drawText(String(n), { x: w.M + 9 - bold.widthOfTextAtSize(String(n), 8.5) / 2, y: w.y - 11, size: 8.5, font: bold, color: rgb(1, 1, 1) });
      const x = w.M + 26;
      let tx = x;
      if (e.priority) tx = w.tag(e.priority, tx, hex(PRI_COLOR[e.priority]), true);
      if (e.confidence) tx = w.tag(`${e.confidence} confidence`, tx, hex("#334155"), false);
      tx = w.tag(e.isUpdate ? "Update" : "New", tx, hex(e.isUpdate ? "#8a6d00" : "#1e7a46"), false);
      if (e.eventType) w.tag(e.eventType, tx, hex("#4c3d8f"), false);
      w.y -= 15;
      w.text(e.title, { x, font: bold, size: 11.5, gap: 1 });
      w.text([e.place, e.country ? countryName(e.country) : null, e.risk ? `${e.risk} risk` : null].filter(Boolean).join("  ·  "), { x, size: 8.3, color: MUTE, font: bold, gap: 3 });
      w.text(e.summary, { x, size: 9.5, gap: 3 });
      if (e.significance) w.text(`Why it matters. ${e.significance}`, { x, size: 9, color: hex("#26313d"), gap: 3 });
      if (e.conflicting) w.text(`Conflicting accounts. ${e.conflicting}`, { x, size: 9, color: hex("#7c2d12"), gap: 3 });
      w.links(`Sources${e.outlets ? ` (${e.outlets} outlet${e.outlets === 1 ? "" : "s"})` : ""}:`, e.sources.map((s, i) => ({ text: `${i + 1}. ${s.outlet}`, url: s.url })), x);
      if (w.page === w.pages[w.pages.length - 1] && top > w.y) w.page.drawLine({ start: { x: w.M + 18, y: top - 18 }, end: { x: w.M + 18, y: w.y + 8 }, thickness: 0.6, color: hex("#e3e6ea") });
      w.y -= 4;
    }
  }

  if (c.earlyWarnings?.length) {
    if (data.warnings) {
      await mapPage(data.warnings, "Early warnings: assessments, not confirmed events. Zone size shows the reach of the risk, colour the confidence. Hover a zone for details.");
      w.newPage();
    }
    w.heading(String(++no), "Early Warning & Emerging Risks", "#7c2d12");
    w.text("Assessments and possible developments, not confirmed events.", { size: 8.8, font: bold, color: hex("#7c2d12"), gap: 8 });
    for (const [i, ew] of c.earlyWarnings.entries()) {
      w.ensure(70);
      w.text(`${i + 1}. ${ew.indicator}  (${ew.confidence} confidence)`, { font: bold, size: 10.5, gap: 2 });
      for (const [k, v] of [["Evidence", ew.evidence], ["Where", ew.geography], ["Could mean", ew.implications], ["Watch next", ew.watch]] as const) {
        w.ensure(12);
        w.page.drawText(k.toUpperCase(), { x: w.M + 6, y: w.y - 8, size: 7, font: bold, color: hex("#7c2d12") });
        w.text(v, { x: w.M + 78, size: 9, gap: 1 });
      }
      w.y -= 8;
    }
  }
  if (c.watch?.length) {
    w.heading(String(++no), "Developments to Watch (next 24-72 hours)", "#334155");
    for (const x of c.watch) w.text(`•  ${x}`, { size: 9.5, gap: 3 });
  }
  if (c.coverage) {
    const cv = c.coverage;
    w.heading(String(++no), "Collection & Coverage Gaps", "#475569");
    const items = [
      `${cv.itemsScanned} reports of the day read from ${cv.outlets} outlets, through the platform's feeds${cv.feeds ? "" : " (unavailable today)"} and ${cv.searches} news searches${cv.searchesFailed ? `, of which ${cv.searchesFailed} returned nothing` : ""}.`,
      `Languages found in the day's reports: ${cv.languages.join(", ")}.`,
      ...(cv.thinSections.length ? [`Thin coverage: ${cv.thinSections.join(", ")}.`] : []),
      ...(cv.unlocated ? [`${cv.unlocated} security developments could not be placed precisely on the map.`] : []),
      ...(cv.conflicting ? [`${cv.conflicting} developments have conflicting accounts, marked in the text.`] : []),
      ...cv.notes,
      "A lack of reporting is never confirmation that nothing happened.",
    ];
    for (const x of items) w.text(`•  ${x}`, { size: 9.2, gap: 3 });
  }
  w.y -= 8;
  w.text("Summaries and assessments are machine-written from the reports listed and the Lens's own conflict monitoring; check the sources before acting on them. Confidence ratings describe the claims, not the outlets.", { size: 7.8, color: MUTE });

  // Links from the executive summary to the developments.
  for (const l of w.internal) {
    const a = w.anchors.get(l.n);
    if (!a) continue;
    const ctx = doc.context;
    const ref = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: l.rect, Border: [0, 0, 0], Dest: [a.page.ref, PDFName.of("XYZ"), null, a.y, null] }));
    l.page.node.addAnnot(ref);
  }
  // Page numbers.
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const t = `${i + 1} / ${pages.length}`;
    const { width } = p.getSize();
    p.drawText(t, { x: width - 46 - reg.widthOfTextAtSize(t, 7.5), y: 22, size: 7.5, font: reg, color: MUTE });
    p.drawText("Afrilens · The Lens", { x: 46, y: 22, size: 7.5, font: reg, color: MUTE });
  });
  // Our own appearances (hover cards, invisible markers) are kept as drawn.
  return doc.save({ updateFieldAppearances: false });
}

/** For each map marker: an invisible button over it (tooltip, click link, and the actions that show and hide its
 *  card) and the card itself, a hidden read-only button drawn as a dark panel. */
function addHoverSpots(
  doc: PDFDocument,
  page: PDFPage,
  reg: PDFFont,
  bold: PDFFont,
  map: NonNullable<DigestPdfData["map"]>,
  box: { mx: number; my: number; mw: number; mh: number }
) {
  const ctx = doc.context;
  const form = doc.getForm();
  const k = box.mw / map.w;
  const fonts = ctx.obj({ Font: { Helv: reg.ref, HeBo: bold.ref } });
  const spots = [...map.spots.filter((s) => s.kind !== "incident"), ...map.spots.filter((s) => s.kind === "incident").slice(0, 180)];
  const empty = (w: number, h: number) => ctx.register(ctx.stream("", { Type: "XObject", Subtype: "Form", BBox: [0, 0, w, h] }));
  const add = (ref: PDFRef) => {
    page.node.addAnnot(ref);
    form.acroForm.addField(ref);
  };
  const enc = (font: PDFFont, t: string) => font.encodeText(safe(t)).toString();

  for (const s of spots) {
    const px = box.mx + s.x * k;
    const py = box.my + box.mh - s.y * k;
    const r = Math.max(6, s.r * k);
    const name = s.id.replace(/[^a-z0-9]/gi, "");
    const tooltip = [s.title, ...s.lines, s.url ? "Click to open the source." : ""].filter(Boolean).map(safe).join("\n");

    // The card: wrapped lines, a dark panel with a coloured edge, placed beside the marker inside the map.
    const cw = 210;
    const titleLines: string[] = [];
    let line = "";
    for (const word of safe(s.title).split(/\s+/)) {
      const t = line ? `${line} ${word}` : word;
      if (bold.widthOfTextAtSize(t, 8.6) > cw - 20 && line) {
        titleLines.push(line);
        line = word;
      } else line = t;
    }
    if (line) titleLines.push(line);
    const body = s.lines.map(safe).filter(Boolean);
    const ch = 14 + titleLines.length * 11 + body.length * 9.6 + (s.url ? 12 : 0) + 6;
    let cx = px + r + 6;
    if (cx + cw > box.mx + box.mw - 4) cx = px - r - 6 - cw;
    const cy = Math.min(Math.max(box.my + 4, py - ch / 2), box.my + box.mh - ch - 4);
    const col = hex(s.color);
    const ops: string[] = [
      "q 0.035 0.075 0.14 rg 0 0 " + `${cw} ${ch} re f Q`,
      `q ${col.red} ${col.green} ${col.blue} rg 0 0 4 ${ch} re f Q`,
      `q ${col.red} ${col.green} ${col.blue} RG 1 w 0.5 0.5 ${cw - 1} ${ch - 1} re S Q`,
      "BT",
    ];
    let ly = ch - 14;
    for (const t of titleLines) {
      ops.push(`/HeBo 8.6 Tf 1 1 1 rg 1 0 0 1 10 ${ly.toFixed(1)} Tm ${enc(bold, t)} Tj`);
      ly -= 11;
    }
    ly -= 1;
    for (const t of body) {
      ops.push(`/Helv 7.4 Tf 0.79 0.84 0.91 rg 1 0 0 1 10 ${ly.toFixed(1)} Tm ${enc(reg, t)} Tj`);
      ly -= 9.6;
    }
    if (s.url) ops.push(`/HeBo 7.4 Tf 0.95 0.84 0.48 rg 1 0 0 1 10 ${(ly - 2).toFixed(1)} Tm ${enc(bold, "Click the marker to open the source >")} Tj`);
    ops.push("ET");
    const ap = ctx.register(ctx.stream(ops.join("\n"), { Type: "XObject", Subtype: "Form", BBox: [0, 0, cw, ch], Resources: fonts }));
    const card = ctx.register(
      ctx.obj({
        Type: "Annot", Subtype: "Widget", FT: "Btn", Ff: 65536, T: PDFString.of(`c${name}`), Rect: [cx, cy, cx + cw, cy + ch],
        F: 2, P: page.ref, AP: { N: ap }, MK: {},
      })
    );
    add(card);

    // The marker's button.
    const show = `var f=this.getField("c${name}"); if(f) f.display=display.visible;`;
    const hide = `var f=this.getField("c${name}"); if(f) f.display=display.hidden;`;
    const btn = ctx.register(
      ctx.obj({
        Type: "Annot", Subtype: "Widget", FT: "Btn", Ff: 65536, T: PDFString.of(`m${name}`), TU: PDFHexString.fromText(tooltip),
        Rect: [px - r, py - r, px + r, py + r], F: 4, P: page.ref, H: PDFName.of("N"), MK: {}, AP: { N: empty(2 * r, 2 * r) },
        ...(s.url ? { A: { S: "URI", URI: PDFString.of(s.url) } } : {}),
        AA: { E: { S: "JavaScript", JS: PDFHexString.fromText(show) }, X: { S: "JavaScript", JS: PDFHexString.fromText(hide) } },
      })
    );
    add(btn);
  }
}
