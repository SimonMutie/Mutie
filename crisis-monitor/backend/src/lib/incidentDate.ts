/**
 * The day an incident happened, as YYYY-MM-DD, from what the incidents table holds: occurred_at (an ISO timestamp,
 * when the upload's date could be read) or occurred_date (the date text as entered or uploaded, in whatever format:
 * "2026-11-30", "30/11/2026", "30-11-2026", "30 Nov 2026"). Day-first is assumed for slashed dates, as across the
 * region, unless the second number cannot be a month. Comparing occurred_date as text, as some code did, silently
 * dropped every incident whose date was not written year first.
 */
export function incidentDay(occurredAt: string | null | undefined, occurredDate: string | null | undefined): string | null {
  if (occurredAt && /^\d{4}-\d{2}-\d{2}/.test(occurredAt)) return occurredAt.slice(0, 10);
  const s = (occurredDate ?? "").trim();
  if (!s) return null;
  // An Excel date serial (days since 30 December 1899), from a spreadsheet read without its date formatting.
  if (/^[1-9]\d{4}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86_400_000).toISOString().slice(0, 10);
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
  if (m) {
    let [a, b] = [+m[1], +m[2]];
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    if (b > 12 && a <= 12) [a, b] = [b, a]; // month first after all
    return ymd(y, b, a);
  }
  // A month written as a name: "28 Sep 2026", "28-Sep-26", "Sep 28, 2026", "28 September 2026".
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const named = /^(\d{1,2})[\s\-./]+([a-z]{3,9})\.?[\s\-./,]+(\d{2,4})\b/i.exec(s) ?? null;
  const namedUs = named ? null : /^([a-z]{3,9})\.?[\s\-./]+(\d{1,2})(?:st|nd|rd|th)?,?[\s\-./]+(\d{2,4})\b/i.exec(s);
  if (named || namedUs) {
    const [d, mon, yr] = named ? [+named[1], named[2], +named[3]] : [+namedUs![2], namedUs![1], +namedUs![3]];
    const mo = MONTHS.indexOf(mon.slice(0, 3).toLowerCase()) + 1;
    if (mo > 0) return ymd(yr < 100 ? 2000 + yr : yr, mo, d);
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

function ymd(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
  if (new Date(Date.UTC(y, mo - 1, d)).getUTCDate() !== d) return null; // 31 February is not a day
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
