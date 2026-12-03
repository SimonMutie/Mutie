import { useState } from "react";
import * as XLSX from "xlsx";
import { api, ApiError, type IncidentRow } from "../api";

interface Props {
  onUploaded: () => void;
}

// Maps every expected spreadsheet column to its canonical backend field name.
// Keys here are already normalized (see normalizeHeader) so matching is
// tolerant of case, extra spaces, and "-" vs " " in the source header.
const HEADER_MAP: Record<string, keyof IncidentRow> = {
  date: "date",
  time: "time",
  country: "country",
  province: "province",
  county: "county",
  district: "district",
  city: "city",
  suburb: "suburb",
  "precise location": "precise_location",
  latitude: "latitude",
  longitude: "longitude",
  sector: "sector",
  actor: "actor",
  operation: "operation",
  tactic: "tactic",
  severity: "severity",
  details: "details",
  target: "target",
  "interest group": "interest_group",
  "actual main victim": "actual_main_victim",
  "civilian death child": "civilian_death_child",
  "civilian death female": "civilian_death_female",
  "civilian death male": "civilian_death_male",
  "civilian death unknown": "civilian_death_unknown",
  "civilian injury female": "civilian_injury_female",
  "civilian injury male": "civilian_injury_male",
  "civilian injury unknown": "civilian_injury_unknown",
  "intended primary target": "intended_primary_target",
  "kidnappings ngo": "kidnappings_ngo",
};

const NUMERIC_FIELDS = new Set<keyof IncidentRow>([
  "latitude",
  "longitude",
  "civilian_death_child",
  "civilian_death_female",
  "civilian_death_male",
  "civilian_death_unknown",
  "civilian_injury_female",
  "civilian_injury_male",
  "civilian_injury_unknown",
  "kidnappings_ngo",
]);

function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cellToText(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) {
    // The spreadsheet's own date and time, as written (SheetJS gives them in this computer's local time): not the
    // UTC conversion, which in Nairobi (UTC+3) put every date a day early. Rounded to the minute, as Excel stores
    // times as fractions that come back a millisecond short.
    const d = new Date(Math.round(value.getTime() / 60_000) * 60_000);
    const p2 = (n: number) => String(n).padStart(2, "0");
    // A time on its own (Excel's day zero, 30 December 1899): HH:MM.
    if (d.getFullYear() < 1901) return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  }
  return String(value).trim() || null;
}

function cellToNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

interface ParsedResult {
  rows: IncidentRow[];
  unmatchedHeaders: string[];
  missingLatLng: number;
  missingDate: number;
}

/** Runs the whole parse in small bursts rather than one unbroken loop —
 *  for tens of thousands of rows, each with ~30 columns to normalize and
 *  match against HEADER_MAP, the previous synchronous version blocked the
 *  main thread long enough (multiple seconds, for a truly large file) to
 *  trigger the browser's own "page unresponsive" warning. Worse, a frozen
 *  main thread also can't process the response of any *other* in-flight
 *  request (a live-feed poll, a health check, anything unrelated to this
 *  upload) — so those started timing out too, surfacing as an unrelated
 *  "failed to fetch" once the thread finally freed up. Yielding back to the
 *  browser every ROWS_PER_TICK rows via a 0ms setTimeout keeps the tab
 *  responsive throughout, at effectively no cost to total parse time. */
async function parseSheet(rawRows: Record<string, unknown>[]): Promise<ParsedResult> {
  const unmatchedHeaders = new Set<string>();
  const rows: IncidentRow[] = [];
  let missingLatLng = 0;
  let missingDate = 0;
  const ROWS_PER_TICK = 1000;

  for (let i = 0; i < rawRows.length; i++) {
    const rawRow = rawRows[i];
    const isBlank = Object.values(rawRow).every((v) => v === null || v === undefined || v === "");
    if (!isBlank) {
      const row: IncidentRow = { raw: rawRow };
      for (const [header, value] of Object.entries(rawRow)) {
        const normalized = normalizeHeader(header);
        const canonical = HEADER_MAP[normalized];
        if (!canonical) {
          if (normalized) unmatchedHeaders.add(header);
          continue;
        }
        (row as Record<string, unknown>)[canonical] = NUMERIC_FIELDS.has(canonical) ? cellToNumber(value) : cellToText(value);
      }

      if (row.latitude == null || row.longitude == null) missingLatLng++;
      if (!row.date) missingDate++;
      rows.push(row);
    }

    if (i > 0 && i % ROWS_PER_TICK === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  return { rows, unmatchedHeaders: [...unmatchedHeaders], missingLatLng, missingDate };
}

type Stage = "idle" | "parsing" | "parsed" | "uploading" | "done" | "error";

export default function IncidentUpload({ onUploaded }: Props) {
  const [stage, setStage] = useState<Stage>("idle");
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedResult | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [insertedCount, setInsertedCount] = useState(0);
  // Both null until an upload starts, then persist across a failure — a
  // retry needs the *same* batch id (so the D1-side upload record stays one
  // coherent unit) and needs to pick up from where it actually stopped, not
  // row 0, since re-sending already-inserted rows would create duplicates.
  const [uploadBatchId, setUploadBatchId] = useState<string | null>(null);
  const [resumeFromIndex, setResumeFromIndex] = useState(0);

  async function handleFile(file: File) {
    setError(null);
    setFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error("This file doesn't have any sheets.");
      const sheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
      if (rawRows.length === 0) throw new Error("No rows found in the first sheet.");

      setStage("parsing");
      const result = await parseSheet(rawRows);
      if (result.rows.length === 0) throw new Error("Every row was blank after parsing.");
      setParsed(result);
      setStage("parsed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read this file.");
      setStage("error");
    }
  }

  /** Retries a single chunk a few times with a short backoff before giving
   *  up — absorbs the transient network hiccups a sequential upload of many
   *  requests over several minutes will realistically hit sometimes, rather
   *  than letting one blip take down an entire large upload that had
   *  otherwise been working fine. */
  async function uploadChunkWithRetry(chunk: IncidentRow[], batchLabel: string | undefined, batchId: string, maxAttempts = 3): Promise<number> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const result = await api.uploadIncidentsBulk(chunk, batchLabel, batchId);
        return result.inserted;
      } catch (err) {
        lastError = err;
        // A 4xx here means the server understood the request and rejected
        // it on purpose (e.g. rows outside a country-restricted account's
        // allowed countries) — retrying won't change that outcome, it just
        // delays showing the actual reason by a few seconds for nothing.
        // Only genuinely transient failures (network drop, 5xx, timeout)
        // are worth retrying.
        const status = err instanceof ApiError ? err.status : undefined;
        const isClientError = typeof status === "number" && status >= 400 && status < 500;
        if (isClientError || attempt >= maxAttempts) break;
        await new Promise((resolve) => setTimeout(resolve, attempt * 1200));
      }
    }
    throw lastError;
  }

  async function handleUpload(startIndex = 0) {
    if (!parsed) return;
    setStage("uploading");
    setError(null);
    // 200 rather than something larger — this is the exact size the old
    // version of this upload flow successfully completed well over a
    // hundred times in a row before ever failing, so it's a size D1
    // reliably handles in this app specifically, not just a number that
    // sounds reasonable. Matching it here means each request now maps to
    // exactly one D1 batch() call server-side (see incidents.ts) rather
    // than several — which is what makes a failed request safe to retry
    // without risking duplicate rows: D1 batch() is atomic, so a failed
    // request is guaranteed to have inserted nothing at all.
    const CHUNK = 200;
    let done = startIndex;
    setProgress({ done, total: parsed.rows.length });
    // One batch ID for the whole file, reused across every chunk call (and
    // across a resume after a failure) — without this, each chunk got its
    // own random batch server-side, so a >500-row file ended up split into
    // disconnected batches with no shared identity, making "delete this
    // whole upload" impossible for anything but the smallest files.
    const batchId = uploadBatchId ?? crypto.randomUUID();
    setUploadBatchId(batchId);
    try {
      for (let i = startIndex; i < parsed.rows.length; i += CHUNK) {
        const chunk = parsed.rows.slice(i, i + CHUNK);
        const inserted = await uploadChunkWithRetry(chunk, fileName ?? undefined, batchId);
        done += inserted;
        setProgress({ done, total: parsed.rows.length });
        // Tracked after every successful chunk, not just on failure — if
        // the *next* chunk fails, resuming should start there, not back at
        // wherever the upload originally began.
        setResumeFromIndex(i + CHUNK);
      }
      setInsertedCount(done);
      setStage("done");
      onUploaded();
    } catch (err) {
      setError(
        (err instanceof Error ? err.message : "Upload failed partway through.") +
          ` — ${done.toLocaleString()} of ${parsed.rows.length.toLocaleString()} rows are in already; use Resume to continue from there without re-sending them.`
      );
      setStage("error");
    }
  }

  function reset() {
    setStage("idle");
    setParsed(null);
    setFileName(null);
    setError(null);
    setUploadBatchId(null);
    setResumeFromIndex(0);
  }

  return (
    <div style={{ maxWidth: 640 }}>
      {stage === "parsing" && (
        <div className="panel" style={{ padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 13.5 }}>
          Reading {fileName}… this can take a moment for a large file, and the tab stays responsive while it works.
        </div>
      )}

      {stage === "idle" && (
        <label
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: "40px 24px",
            border: "1.5px dashed var(--border)",
            borderRadius: 10,
            cursor: "pointer",
            background: "var(--panel)",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600 }}>Click to choose an Excel file</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>.xlsx or .xls — first sheet is used</div>
          <input
            type="file"
            accept=".xlsx,.xls"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
            }}
          />
        </label>
      )}

      {stage === "error" && (
        <div>
          <div style={{ fontSize: 13, color: "var(--critical)", background: "color-mix(in srgb, var(--critical) 8%, transparent)", padding: "10px 12px", borderRadius: 8, marginBottom: 12 }}>
            {error}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {parsed && resumeFromIndex > 0 && resumeFromIndex < parsed.rows.length && (
              <button onClick={() => handleUpload(resumeFromIndex)} style={primaryBtnStyle}>
                Resume — continue from row {resumeFromIndex.toLocaleString()}
              </button>
            )}
            <button onClick={reset} style={secondaryBtnStyle}>
              Try another file
            </button>
          </div>
        </div>
      )}

      {stage === "parsed" && parsed && (
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{fileName}</div>
          <div style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 12 }}>
            {parsed.rows.length.toLocaleString()} row{parsed.rows.length === 1 ? "" : "s"} ready to upload
          </div>

          {parsed.missingLatLng > 0 && (
            <div style={warningStyle}>
              {parsed.missingLatLng} row{parsed.missingLatLng === 1 ? "" : "s"} missing latitude/longitude — they'll still be stored, but won't appear on the map.
            </div>
          )}
          {parsed.missingDate > 0 && (
            <div style={warningStyle}>
              {parsed.missingDate} row{parsed.missingDate === 1 ? "" : "s"} missing a date — they'll be excluded from time-series charts.
            </div>
          )}
          {parsed.unmatchedHeaders.length > 0 && (
            <div style={warningStyle}>
              Column{parsed.unmatchedHeaders.length === 1 ? "" : "s"} not recognized (stored as-is, but not charted): {parsed.unmatchedHeaders.join(", ")}
            </div>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <button onClick={() => handleUpload()} style={primaryBtnStyle}>
              Upload {parsed.rows.length.toLocaleString()} incidents
            </button>
            <button onClick={reset} style={secondaryBtnStyle}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {stage === "uploading" && (
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ fontSize: 13.5, marginBottom: 8 }}>
            Uploading… {progress.done.toLocaleString()} / {progress.total.toLocaleString()}
          </div>
          <div style={{ height: 6, background: "var(--panel-raised)", borderRadius: 3, overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%`,
                background: "var(--signal)",
                transition: "width 0.2s",
              }}
            />
          </div>
        </div>
      )}

      {stage === "done" && (
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--signal)", marginBottom: 4 }}>Upload complete</div>
          <div style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 16 }}>
            {insertedCount.toLocaleString()} incidents added. They're now on the map and in the dashboard.
          </div>
          <button onClick={reset} style={secondaryBtnStyle}>
            Upload another file
          </button>
        </div>
      )}
    </div>
  );
}

const warningStyle: React.CSSProperties = {
  fontSize: 12,
  color: "var(--elevated)",
  background: "color-mix(in srgb, var(--elevated) 8%, transparent)",
  padding: "8px 10px",
  borderRadius: 6,
  marginBottom: 6,
};

const primaryBtnStyle: React.CSSProperties = {
  padding: "9px 14px",
  background: "var(--signal-dim)",
  border: "1px solid var(--signal)",
  color: "var(--text-primary)",
  borderRadius: 6,
  cursor: "pointer",
  fontWeight: 600,
  fontSize: 13.5,
};

const secondaryBtnStyle: React.CSSProperties = {
  padding: "9px 14px",
  background: "transparent",
  border: "1px solid var(--border)",
  color: "var(--text-muted)",
  borderRadius: 6,
  cursor: "pointer",
  fontSize: 13.5,
};
