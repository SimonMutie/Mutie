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
      areas: { place: string; country: string; level: string; week: number; lastWeek: number; threat: string; threats?: string[]; advice?: string }[];
    };
  };
  roads?: string | null;
  threat?: string;
  regional?: DigestPdfData["map"];
  /** The published link, for the animated online version. */
  shareUrl?: string | null;
  warnings?: DigestPdfData["map"];
  map: { svg: string; w: number; h: number; spots: { id: string; kind: string; x: number; y: number; r: number; title: string; lines: string[]; url: string | null; color: string; meta?: string[]; full?: string }[] } | null;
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

/**
 * The map's MapTiler base-map tiles put into the SVG itself: an SVG drawn as an image loads nothing from the web, so
 * each tile is fetched and written in as data. A tile that fails leaves that square of the map plain.
 */
async function inlineTiles(svg: string): Promise<string> {
  const urls = [...new Set([...svg.matchAll(/<image class="mtile"[^>]*? href="([^"]+)"/g)].map((m) => m[1]))];
  if (!urls.length) return svg;
  const data = new Map<string, string>();
  await Promise.all(
    urls.map(async (u) => {
      try {
        const r = await fetch(u);
        if (!r.ok) return;
        const b = await r.blob();
        data.set(u, await new Promise<string>((ok, fail) => {
          const fr = new FileReader();
          fr.onload = () => ok(String(fr.result));
          fr.onerror = () => fail(fr.error);
          fr.readAsDataURL(b);
        }));
      } catch {
        /* that tile stays out */
      }
    })
  );
  return svg.replace(/<image class="mtile"[^>]*?\/>/g, (tag) => {
    const u = /href="([^"]+)"/.exec(tag)?.[1];
    const d = u ? data.get(u) : undefined;
    return d ? tag.split(u!).join(d) : "";
  });
}

async function svgToPng(svg0: string, w: number, h: number, scale = 2.2): Promise<Uint8Array> {
  const svg = await inlineTiles(svg0);
  // The finished state of every chart and map: animations off (a PDF cannot play them; the online version does).
  const sized = svg
    .replace(/<svg ([^>]*)>/, `<svg width="${Math.round(w * scale)}" height="${Math.round(h * scale)}" $1><style>*{animation:none!important;transition:none!important}</style>`);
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
  /** Called before each new portrait page: queued map pages go in there, at a natural break. */
  beforeNewPage: (() => void) | null = null;
  newPage(running = true) {
    this.beforeNewPage?.();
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
      w.page.drawText((TRAVEL_LABEL[c.travel.overall] ?? c.travel.overall).toUpperCase(), { x: gx + 60, y: w.H - 84, size: 7.5, font: bold, color: hex(LEVEL_COLOR[c.travel.overall] ?? "#ffffff") });
    }
  }
  if (data.shareUrl) {
    const t = "Animated online version  >";
    const tw = bold.widthOfTextAtSize(t, 8.5);
    w.page.drawText(t, { x: w.W - w.M - tw, y: w.H - band + 14, size: 8.5, font: bold, color: GOLD });
    w.link(w.page, [w.W - w.M - tw, w.H - band + 10, w.W - w.M, w.H - band + 24], data.shareUrl);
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

  // Maps on their own landscape pages, placed at the next natural page break so the text runs on without gaps; their
  // details in an appendix at the end. Every marker carries a PDF comment with its details, which hover-capable
  // viewers (Adobe Acrobat and Reader, Firefox, Foxit, PDF-XChange, most web viewers) show as a pop-up; under the
  // comment, a link to the marker's entry in the appendix, so a tap or click works in every viewer.
  type Placed = { page: PDFPage; spots: Spot[]; keyTitle: string; LH: number };
  const placed: Placed[] = [];
  const pending: { png: Awaited<ReturnType<typeof doc.embedPng>>; m: NonNullable<DigestPdfData["map"]>; caption: string; keyTitle: string }[] = [];
  const flushMaps = () => {
    for (const q of pending.splice(0)) {
      const [LW, LH] = [PageSizes.A4[1], PageSizes.A4[0]];
      const page = doc.addPage([LW, LH]);
      w.pages.push(page);
      const mw = LW - 40;
      const mh = (mw * q.m.h) / q.m.w;
      const mx = 20;
      const my = Math.max(46, (LH - mh) / 2 + 8);
      page.drawImage(q.png, { x: mx, y: my, width: mw, height: mh });
      page.drawText(safe(q.caption), { x: mx, y: my - 13, size: 8, font: reg, color: MUTE });
      placed.push({ page, spots: mapSpots(q.m, { mx, my, mw, mh }), keyTitle: q.keyTitle, LH });
    }
  };
  w.beforeNewPage = flushMaps;
  const mapPage = async (m: NonNullable<DigestPdfData["map"]>, caption: string, keyTitle: string) => {
    pending.push({ png: await doc.embedPng(await svgToPng(m.svg, m.w, m.h)), m, caption, keyTitle });
  };
  /** The appendix: every map's markers in full, and the markers' comments and links. */
  const writeMapDetails = () => {
    flushMaps();
    for (const [i, pl] of placed.entries()) {
      if (i === 0) w.ensure(220);
      else w.newPage();
      const backY = w.y;
      w.heading("•", pl.keyTitle, "#0f1b2d");
      const bt = "< Back to the map";
      w.page.drawText(bt, { x: w.W - w.M - bold.widthOfTextAtSize(bt, 8.5), y: backY - 12, size: 8.5, font: bold, color: LINK });
      internalLink(w.page, [w.W - w.M - bold.widthOfTextAtSize(bt, 8.5), backY - 15, w.W - w.M, backY - 2], pl.page, pl.LH);
      const anchors = new Map<string, { page: PDFPage; y: number }>();
      const groups: [string, string][] = [["development", "Developments"], ["escalation", "Escalations and warnings"], ["road", "Roads"], ["incident", "Incidents, past 7 days"]];
      for (const [kind, label] of groups) {
        const num = (t: string) => Number(/^(?:Early warning )?(\d+)/.exec(t)?.[1] ?? 999);
        const list = pl.spots.filter((s) => s.kind === kind).sort((a, b) => num(a.title) - num(b.title));
        if (!list.length) continue;
        w.sub(label);
        for (const s of list) {
          w.ensure(kind === "incident" ? 26 : 44);
          anchors.set(s.id, { page: w.page, y: w.y + 6 });
          const top = w.y;
          w.text(s.title, { x: w.M + 10, font: bold, size: kind === "incident" ? 8.8 : 9.8, gap: 1 });
          w.text(s.meta.join("  ·  "), { x: w.M + 10, size: kind === "incident" ? 7.8 : 8.3, font: bold, color: MUTE, gap: 1 });
          if (s.full) w.text(s.full, { x: w.M + 10, size: kind === "incident" ? 8 : 8.8, color: hex("#26313d"), gap: 2 });
          if (s.url) w.links("Source:", [{ text: s.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70), url: s.url }], w.M + 10);
          w.page.drawRectangle({ x: w.M, y: w.y + 3, width: 3, height: Math.max(4, top - w.y - 3), color: hex(s.color) });
          w.y -= 3;
        }
      }
      // Markers first, then every card above them, so a card is never covered by another marker.
      const cards = pl.spots.map((s) => addMarker(pl.page, s, anchors.get(s.id) ?? null));
      for (const c of cards) addCard(pl.page, c);
    }
  };
  const internalLink = (from: PDFPage, rect: [number, number, number, number], to: PDFPage, y: number) => {
    const ctx = doc.context;
    from.node.addAnnot(ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], Dest: [to.ref, PDFName.of("XYZ"), null, y, null] })));
  };
  // Hover cards. Each marker is an invisible button whose pointer-enter and pointer-exit actions show and hide its
  // card, a hidden form button drawn as a styled panel: the way InDesign builds interactive PDFs. Tested to work in
  // Chrome's and Edge's built-in viewers and in Adobe Acrobat and Reader. A click on the marker jumps to its entry
  // in the map details at the end, with the source.
  const ctx = doc.context;
  const fonts = ctx.obj({ Font: { Helv: reg.ref, HeBo: bold.ref } });
  const form = doc.getForm();
  let fieldNo = 0;
  type Card = { name: string; rect: [number, number, number, number]; ap: PDFRef };
  const addMarker = (page: PDFPage, s: Spot, dest: { page: PDFPage; y: number } | null): Card => {
    const name = `m${++fieldNo}`;
    const [x1, y1, x2, y2] = s.rect;
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    // The card: kicker, title, facts, text, and what a click does; beside the marker, inside the page.
    const cw = 236;
    const wrapTo = (t: string, f: PDFFont, size: number, max: number, lines: number) => {
      const out = w.lines(t, f, size, max);
      if (out.length > lines) {
        out.length = lines;
        out[lines - 1] = out[lines - 1].replace(/\s+\S*$/, "") + "...";
      }
      return out;
    };
    const title = wrapTo(s.title, bold, 9.2, cw - 26, 3);
    const meta = wrapTo(s.meta.join("  ·  "), bold, 6.8, cw - 26, 2);
    const body = s.full ? wrapTo(s.full, reg, 7.4, cw - 26, 7) : [];
    const foot = dest ? (s.url ? "Click the marker for the entry and its source" : "Click the marker for the full entry") : "";
    const ch = 16 + 9 + title.length * 11.5 + meta.length * 9 + 4 + body.length * 9.6 + (foot ? 14 : 0) + 8;
    const { width: PW, height: PH } = page.getSize();
    let bx = x2 + 8;
    if (bx + cw > PW - 12) bx = x1 - 8 - cw;
    const by = Math.min(Math.max(14, cy - ch / 2), PH - ch - 14);
    const col = hex(s.color);
    const rr = (x: number, y: number, w2: number, h2: number, r: number) =>
      `${x + r} ${y} m ${x + w2 - r} ${y} l ${x + w2} ${y} ${x + w2} ${y} ${x + w2} ${y + r} c ${x + w2} ${y + h2 - r} l ${x + w2} ${y + h2} ${x + w2} ${y + h2} ${x + w2 - r} ${y + h2} c ${x + r} ${y + h2} l ${x} ${y + h2} ${x} ${y + h2} ${x} ${y + h2 - r} c ${x} ${y + r} l ${x} ${y} ${x} ${y} ${x + r} ${y} c h`;
    const ops = [
      `q 0 0 0 rg /GS0 gs ${rr(3, 0, cw - 3, ch - 3, 7)} f Q`,
      `q 0.04 0.08 0.14 rg ${rr(0, 3, cw - 3, ch - 3, 7)} f Q`,
      `q ${col.red} ${col.green} ${col.blue} RG 1.2 w ${rr(0.6, 3.6, cw - 4.2, ch - 4.2, 6.5)} S Q`,
      `q ${col.red} ${col.green} ${col.blue} rg 0.6 ${3.6 + 6} 3.4 ${ch - 4.2 - 12} re f Q`,
      "BT",
    ];
    let ly = ch - 16;
    ops.push(`/HeBo 6.6 Tf ${col.red} ${col.green} ${col.blue} rg 1 0 0 1 12 ${ly.toFixed(1)} Tm ${bold.encodeText(s.kicker.toUpperCase()).toString()} Tj`);
    ly -= 12;
    for (const t of title) {
      ops.push(`/HeBo 9.2 Tf 1 1 1 rg 1 0 0 1 12 ${ly.toFixed(1)} Tm ${bold.encodeText(t).toString()} Tj`);
      ly -= 11.5;
    }
    for (const t of meta) {
      ops.push(`/HeBo 6.8 Tf 0.62 0.7 0.8 rg 1 0 0 1 12 ${ly.toFixed(1)} Tm ${bold.encodeText(t).toString()} Tj`);
      ly -= 9;
    }
    ly -= 4;
    for (const t of body) {
      ops.push(`/Helv 7.4 Tf 0.86 0.9 0.95 rg 1 0 0 1 12 ${ly.toFixed(1)} Tm ${reg.encodeText(t).toString()} Tj`);
      ly -= 9.6;
    }
    if (foot) ops.push(`/HeBo 6.8 Tf 0.95 0.84 0.48 rg 1 0 0 1 12 ${(ly - 3).toFixed(1)} Tm ${bold.encodeText(foot).toString()} Tj`);
    ops.push("ET");
    const res = ctx.obj({ Font: { Helv: reg.ref, HeBo: bold.ref }, ExtGState: { GS0: { Type: "ExtGState", ca: 0.35 } } });
    const ap = ctx.register(ctx.stream(ops.join("\n"), { Type: "XObject", Subtype: "Form", BBox: [0, 0, cw, ch], Resources: res }));
    void fonts;
    // The marker: invisible, shows its card while the pointer is over it.
    const show = `var f=this.getField("c${name}"); if(f) f.display=display.visible;`;
    const hide = `var f=this.getField("c${name}"); if(f) f.display=display.hidden;`;
    const emptyAp = ctx.register(ctx.stream("", { Type: "XObject", Subtype: "Form", BBox: [0, 0, x2 - x1, y2 - y1] }));
    const btn = ctx.register(
      ctx.obj({
        Type: "Annot", Subtype: "Widget", FT: "Btn", Ff: 65536, T: PDFString.of(name), TU: PDFHexString.fromText(`${s.title}`),
        Rect: s.rect, F: 4, P: page.ref, H: PDFName.of("N"), MK: {}, AP: { N: emptyAp },
        ...(dest ? { A: { S: "GoTo", D: [dest.page.ref, PDFName.of("XYZ"), null, dest.y, null] } } : {}),
        AA: { E: { S: "JavaScript", JS: PDFHexString.fromText(show) }, X: { S: "JavaScript", JS: PDFHexString.fromText(hide) } },
      })
    );
    page.node.addAnnot(btn);
    form.acroForm.addField(btn);
    return { name: `c${name}`, rect: [bx, by, bx + cw, by + ch], ap };
  };
  const addCard = (page: PDFPage, c: Card) => {
    const ref = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Widget", FT: "Btn", Ff: 65536 | 1, T: PDFString.of(c.name), Rect: c.rect, F: 2, P: page.ref, AP: { N: c.ap }, MK: {} }));
    page.node.addAnnot(ref);
    form.acroForm.addField(ref);
  };

  if (data.map) await mapPage(data.map, "Conflict and security, past 7 days. Hover a marker for its details, or tap it for the full entry and source.", "Map details - conflict and security, past 7 days");

  // The conflict picture.
  if (c.picture) {
    w.heading("•", "The fortnight in conflict - past 14 days, from the Lens conflict monitoring", "#0f1b2d");
    for (const sp of c.picture.spotlights.slice(0, 6)) {
      w.ensure(34);
      const top = w.y;
      w.text(sp.title, { x: w.M + 10, font: bold, size: 10, gap: 1 });
      w.text(sp.detail, { x: w.M + 10, size: 9, color: hex("#334155"), gap: 3 });
      w.page.drawRectangle({ x: w.M, y: w.y + 2, width: 3, height: top - w.y - 2, color: hex(SEV_COLOR[sp.severity]) });
      w.y -= 4;
    }
    if (!c.picture.spotlights.length && !data.dashboard) w.text("No conflict incident was recorded in the past 14 days by the Lens incident database, its conflict monitor or GDELT. This does not mean none happened.", { size: 9, color: MUTE, gap: 8 });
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
    w.heading("•", `Travel risk - ${TRAVEL_LABEL[t.overall] ?? t.overall}`, "#7a3b0c");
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
      w.text(`${r.name}  -  ${(TRAVEL_LABEL[r.level] ?? r.level).toUpperCase()}  (${r.trend === "up" ? "rising" : r.trend === "down" ? "easing" : "steady"}; ${r.week} incidents this week, ${r.lastWeek} the week before)`, { x: w.M + 10, font: bold, size: 9.5, gap: 1 });
      w.text(r.advice, { x: w.M + 10, size: 9, color: hex("#26313d"), gap: 4 });
      w.page.drawRectangle({ x: w.M, y: w.y + 2, width: 3, height: top - w.y - 2, color: hex(LEVEL_COLOR[r.level]) });
      w.y -= 4;
    }
    const quiet = t.corridors.filter((x) => x.level === "Low");
    if (quiet.length) w.text(`No incident recorded near these roads in the past two weeks: ${quiet.map((q) => q.name).join(", ")}. Normal precautions: keep windows up and doors locked, avoid travel after dark and keep to the main roads.`, { size: 9, gap: 8 });
    if (t.areas.length) {
      w.sub("Areas, past 7 days");
      for (const a of t.areas) {
        w.text(`${(TRAVEL_LABEL[a.level] ?? a.level).toUpperCase()}  ${a.place}, ${a.country}: ${a.week} incidents (${a.lastWeek} the week before)${a.threats?.length ? `; ${a.threats.slice(0, 3).join(", ")}` : a.threat ? `, mainly ${a.threat.toLowerCase()}` : ""}`, { size: 9, gap: 1, color: hex(a.level === "Low" ? "#26313d" : LEVEL_COLOR[a.level]), font: bold });
        if (a.advice) w.text(a.advice, { size: 8.6, gap: 5, color: hex("#334155") });
      }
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
  for (const sec of ["security", "politics", "humanitarian", "neighbours"] as const) {
    const list = entries.map((e, i) => ({ e, n: i + 1 })).filter((x) => x.e.section === sec);
    if (!list.length) continue;
    if (sec === "neighbours" && data.regional) {
      await mapPage(data.regional, continent ? "Developments beyond Africa. Hover a marker for its details, or tap it for the full entry and source." : "The neighbours' developments. Hover a marker for its details, or tap it for the full entry and source. Dashed lines: distance to the border.", "Map details - regional developments");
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
      await mapPage(data.warnings, "Early warnings: assessments, not confirmed events. Zone size shows the reach, colour the confidence. Hover a zone for details, or tap it.", "Map details - early warnings");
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
  w.y -= 8;
  w.text("This report is machine researched and analyst curated to ensure accuracy and alignment with reality.", { size: 9.5, color: MUTE, gap: 4 });

  writeMapDetails();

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

interface Spot { id: string; kind: string; rect: [number, number, number, number]; title: string; kicker: string; lines: string[]; meta: string[]; full: string; url: string | null; color: string }
/** What the travel levels are called in the digest (lib/travelRisk.ts TRAVEL_LABEL). */
const TRAVEL_LABEL: Record<string, string> = { Extreme: "Critical", High: "Elevated", Moderate: "Medium", Low: "Low" };
const KICKER: Record<string, string> = { development: "Development", incident: "Incident", escalation: "Escalation / warning", road: "Road - travel risk" };

/** The map's markers in page coordinates (incidents capped, so the page stays light). */
function mapSpots(map: NonNullable<DigestPdfData["map"]>, box: { mx: number; my: number; mw: number; mh: number }): Spot[] {
  const k = box.mw / map.w;
  const list = [...map.spots.filter((s) => s.kind !== "incident"), ...map.spots.filter((s) => s.kind === "incident").slice(0, 150)];
  return list.map((s) => {
    const px = box.mx + s.x * k;
    const py = box.my + box.mh - s.y * k;
    const r = Math.max(7, s.r * k);
    return {
      id: s.id, kind: s.kind, rect: [px - r, py - r, px + r, py + r] as [number, number, number, number],
      title: safe(s.title), kicker: safe(s.kind === "escalation" && /^Early warning/.test(s.title) ? "Early warning (assessment)" : KICKER[s.kind] ?? "Marker"),
      lines: s.lines.map(safe).filter(Boolean), url: s.url, color: s.color,
      meta: (s.meta ?? s.lines.slice(0, 1)).map(safe).filter(Boolean), full: safe(s.full ?? s.lines.slice(1).join(" ")),
    };
  });
}
