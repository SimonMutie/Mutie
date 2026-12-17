import { AlignmentType, BorderStyle, Document, Footer, HeadingLevel, ImageRun, Packer, PageNumber, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from "docx";

/**
 * A report page (the HTML the platform draws) as a Word document: headings, justified paragraphs, lists, tables, and
 * every chart and map drawn as a picture at print size. Editing handles, buttons and hover cards are left out; a
 * section the analyst hid comes as its heading with a note. Runs in the browser.
 */

type Block = Paragraph | Table;
const SKIP = new Set(["SCRIPT", "STYLE", "BUTTON", "INPUT", "LABEL", "NOSCRIPT", "TEMPLATE"]);
const SKIP_CLASS = /\b(edmv|edfig|edbar|secshow|rmcard|rqcard|fbtn|toc|rqf|lvdot)\b/;
const NAVY = "0F2342", GOLD = "C9A227", INK = "1D2733", MUTE = "64748B";
const MAX_W = 620; // px at 96 dpi: the text width of an A4 page with 2 cm margins

const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

async function svgPng(svg: SVGSVGElement): Promise<{ data: ArrayBuffer; w: number; h: number } | null> {
  const vb = svg.viewBox?.baseVal;
  const w0 = vb && vb.width ? vb.width : Number(svg.getAttribute("width")) || 600;
  const h0 = vb && vb.height ? vb.height : Number(svg.getAttribute("height")) || 400;
  if (w0 < 60 || h0 < 30) return null; // icons and legend swatches
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(w0));
  clone.setAttribute("height", String(h0));
  clone.querySelectorAll(".rmcard,.rqcard,style").forEach((n) => n.remove());
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
  const img = new Image();
  img.crossOrigin = "anonymous";
  const ok = await new Promise<boolean>((res) => {
    img.onload = () => res(true);
    img.onerror = () => res(false);
    img.src = url;
  });
  if (!ok) return null;
  // Print resolution (about 200 dpi at the page's text width), as a compressed picture on white.
  const scale = Math.min(2, 1300 / w0);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w0 * scale);
  canvas.height = Math.round(h0 * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  try {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.86));
    if (!blob) return null;
    const w = Math.min(MAX_W, w0), h = Math.round((h0 / w0) * w);
    return { data: await blob.arrayBuffer(), w, h };
  } catch {
    return null; // a map whose tiles came from elsewhere cannot be read back
  }
}

async function walk(el: Element, out: Block[]): Promise<void> {
  if (SKIP.has(el.tagName) || SKIP_CLASS.test(el.getAttribute("class") ?? "")) return;
  const tag = el.tagName.toLowerCase();
  // A hidden section: its heading only.
  if (tag === "details" && !el.hasAttribute("open") && el.classList.contains("secfold")) {
    const h = el.querySelector("h2");
    if (h) out.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: text(h), color: NAVY })] }));
    out.push(new Paragraph({ children: [new TextRun({ text: "Collapsed in this edition; open it in the online version.", italics: true, color: MUTE, size: 18 })] }));
    return;
  }
  if (tag === "svg") {
    const png = await svgPng(el as SVGSVGElement);
    if (png) out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 160 }, children: [new ImageRun({ type: "jpg", data: png.data, transformation: { width: png.w, height: png.h } })] }));
    return;
  }
  if (tag === "h1" || tag === "h2") {
    const t = text(el);
    if (t) out.push(new Paragraph({ heading: tag === "h1" ? HeadingLevel.TITLE : HeadingLevel.HEADING_1, spacing: { before: 360, after: 120 }, children: [new TextRun({ text: t, color: NAVY, bold: true })] }));
    return;
  }
  if (tag === "h3" || tag === "h4" || tag === "h5") {
    const t = text(el);
    if (t) out.push(new Paragraph({ heading: tag === "h3" ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3, spacing: { before: 240, after: 80 }, children: [new TextRun({ text: t, color: NAVY, bold: true })] }));
    return;
  }
  if (tag === "p" || tag === "figcaption" || tag === "blockquote") {
    const t = text(el);
    if (t) out.push(new Paragraph({ alignment: tag === "p" ? AlignmentType.JUSTIFIED : AlignmentType.LEFT, spacing: { after: 140, line: 300 }, children: [new TextRun({ text: t, color: INK, size: tag === "p" ? 22 : 18, bold: tag === "figcaption" })] }));
    return;
  }
  if (tag === "li") {
    const t = text(el);
    if (t) out.push(new Paragraph({ bullet: { level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { after: 60 }, children: [new TextRun({ text: t, color: INK, size: 21 })] }));
    return;
  }
  if (tag === "table") {
    const rows = [...el.querySelectorAll("tr")].filter((r) => r.closest("table") === el);
    if (!rows.length) return;
    const cols = Math.max(...rows.map((r) => r.children.length));
    out.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: rows.map(
          (r) =>
            new TableRow({
              tableHeader: !!r.closest("thead"),
              children: [...r.children].slice(0, cols).map(
                (c) =>
                  new TableCell({
                    shading: r.closest("thead") ? { fill: NAVY, color: "auto", type: "clear" } : undefined,
                    borders: { top: { style: BorderStyle.SINGLE, size: 2, color: "DFE3EA" }, bottom: { style: BorderStyle.SINGLE, size: 2, color: "DFE3EA" }, left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }, right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" } },
                    children: [new Paragraph({ children: [new TextRun({ text: text(c), size: 16, bold: !!r.closest("thead"), color: r.closest("thead") ? "FFFFFF" : INK })] })],
                  })
              ),
            })
        ),
      })
    );
    out.push(new Paragraph({ text: "" }));
    return;
  }
  // A label above a heading (kicker) or a figure's number.
  if ((tag === "span" || tag === "b") && /\b(kick|akick)\b/.test(el.getAttribute("class") ?? "")) {
    const t = text(el);
    if (t) out.push(new Paragraph({ spacing: { before: 200 }, children: [new TextRun({ text: t.toUpperCase(), color: GOLD, bold: true, size: 16 })] }));
    return;
  }
  // Containers: their children; loose text in them becomes a paragraph.
  const hasBlock = [...el.children].some((c) => /^(P|DIV|SECTION|ARTICLE|HEADER|H[1-5]|UL|OL|LI|TABLE|FIGURE|SVG|DETAILS|SUMMARY|ASIDE|MAIN|NAV|FOOTER)$/i.test(c.tagName));
  if (!hasBlock) {
    const t = text(el);
    if (t && tag !== "span" && tag !== "b" && tag !== "i" && tag !== "em" && tag !== "a") out.push(new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: t, color: INK, size: 20 })] }));
    return;
  }
  for (const c of [...el.children]) await walk(c, out);
}

export async function reportDocx(html: string, title: string): Promise<Blob> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out: Block[] = [];
  const main = doc.querySelector("main") ?? doc.body;
  // Drawn in a hidden frame so the charts measure as they do on screen.
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:1100px";
  host.innerHTML = main.innerHTML;
  document.body.appendChild(host);
  try {
    for (const c of [...host.children]) await walk(c, out);
  } finally {
    host.remove();
  }
  const d = new Document({
    title,
    creator: "Afrilens Consulting · The Lens",
    styles: { default: { document: { run: { font: "Georgia", size: 22 } } } },
    sections: [
      {
        properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
        footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `Afrilens Consulting · ${title} · `, size: 14, color: MUTE }), new TextRun({ children: [PageNumber.CURRENT], size: 14, color: MUTE })] })] }) },
        children: out.length ? out : [new Paragraph({ text: title })],
      },
    ],
  });
  return Packer.toBlob(d);
}
