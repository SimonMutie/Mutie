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
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

function ymd(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
