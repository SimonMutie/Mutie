import puppeteer from "@cloudflare/puppeteer";
import type { Env } from "../bindings";

/**
 * A report as a real PDF, printed by a browser (Cloudflare Browser Rendering): the page as designed, A4, colours kept,
 * every map tile and font loaded first, with the report's name and page numbers in the margin. Sections the analyst
 * hid print closed (their heading only). Null when the browser is not available, so the caller can say so.
 */
export async function renderPdf(env: Env, html: string, o: { title: string; brand?: string }): Promise<Uint8Array | null> {
  if (!env.BROWSER) return null;
  const browser = await puppeteer.launch(env.BROWSER);
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1240, height: 1754 });
    await page.emulateMediaType("print");
    await page.setContent(html, { waitUntil: "load", timeout: 45_000 });
    // Map tiles and fonts still on their way: wait for the network to settle (or 15 s).
    await page.waitForNetworkIdle({ idleTime: 600, timeout: 15_000 }).catch(() => undefined);
    await page.evaluateHandle("document.fonts.ready");
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const foot = `<div style="width:100%;font:8px Inter,Arial,sans-serif;color:#64748b;padding:0 12mm;display:flex;justify-content:space-between"><span>${esc(o.brand ?? "Afrilens Consulting · The Lens")} · ${esc(o.title)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: false,
      displayHeaderFooter: true,
      headerTemplate: "<div></div>",
      footerTemplate: foot,
      margin: { top: "10mm", bottom: "14mm", left: "0mm", right: "0mm" },
    });
    return pdf;
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/** A file name for a report: letters, digits and dashes. */
export const pdfName = (s: string) => `${s.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 90) || "report"}.pdf`;
