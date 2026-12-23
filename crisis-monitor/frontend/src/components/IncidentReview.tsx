import { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import StagingScriptPanel from "./StagingScriptPanel";
import { api, type IncidentRow, type ReviewExtras, type ReviewJob, type StagedIncident, type StagingBatch, type StagingStatus } from "../api";
import ReviewCollectPanel from "./ReviewCollectPanel";
import SheetGrid, { type CellTone, type SheetColumn, type SheetEdit } from "./SheetGrid";
import IncidentMedia from "./IncidentMedia";

type Row = IncidentRow & ReviewExtras;
type Getter = (r: Row, it: StagedIncident) => string | number | null | undefined;

const f = (k: keyof Row): Getter => (r) => r[k] as string | number | null | undefined;
const blank: Getter = () => null;
const humanitarian = (r: Row) =>
  !!(r.infrastructure_affected || r.aid_workers_killed || r.aid_workers_injured || r.aid_workers_detained || r.kidnappings_ngo || r.access_constraints || r.aid_organisations || r.humanitarian_impact);

const sum = (...xs: (number | null | undefined)[]): number | null => (xs.some((x) => x != null) ? xs.reduce<number>((a, x) => a + (x ?? 0), 0) : null);

/** The incident spreadsheet, in order. Casualties are counted by who was hit: civilians (by sex and age, foreign
 *  nationals, aid workers), state security forces and non-state combatants. A figure the reporting does not give
 *  stays blank. */
const EXPORT_COLUMNS: [string, Getter][] = [
  ["Date", f("date")], ["Time", f("time")], ["Country", f("country")], ["Province / State", f("province")], ["County / District", f("county")], ["Sub-district", f("district")],
  ["City / Town", f("city")], ["Suburb / Village", f("suburb")], ["Precise Location", f("precise_location")], ["Latitude", f("latitude")], ["Longitude", f("longitude")],
  ["Sub-category", f("sub_category")], ["Other Categories", f("other_categories")], ["Sector", f("sector")],
  ["Actor", f("actor")], ["Perpetrator Type", f("perpetrator_type")], ["Operation", f("operation")], ["Tactic", f("tactic")], ["Incident Category", f("category")], ["Severity", f("severity")], ["Weapon", f("weapon")],
  ["Target", f("target")], ["Intended Primary Target", f("intended_primary_target")], ["Actual Main Victim", f("actual_main_victim")], ["Interest Group", f("interest_group")],
  ["Details", f("details")],
  ["Total Killed", f("total_killed")], ["Total Injured", f("total_injured")],
  ["Civilian Death - Man", f("civilian_death_male")], ["Civilian Death - Woman", f("civilian_death_female")], ["Civilian Death - Child", f("civilian_death_child")],
  ["Civilian Death - Sex/Age Not Stated", f("civilian_death_unknown")], ["Civilian Death - Foreign National", f("civilian_death_foreign")], ["Foreign National - Nationality", f("foreign_nationality")],
  ["Civilian Death - NGO/Humanitarian", f("aid_workers_killed")],
  ["Combatant Death - State Security", f("security_killed")], ["Combatant Death - Non-State", f("armed_group_killed")],
  ["Injury - Civilian", (r) => sum(r.civilian_injury_male, r.civilian_injury_female, r.civilian_injury_child, r.civilian_injury_unknown)],
  ["Injury - NGO/Humanitarian", f("aid_workers_injured")], ["Injury - State Security", f("security_injured")], ["Injury - Non-State Combatant", f("armed_group_injured")],
  ["Combatant Casualties (detail)", f("combatant_detail")],
  ["Abduction - Civilian", f("kidnappings_civilian")], ["Abduction - NGO/Humanitarian", f("kidnappings_ngo")], ["Abduction - State Security", f("kidnappings_security")],
  ["Abduction - Government Official", f("kidnappings_official")], ["Abduction - Political", f("kidnappings_political")], ["Abduction - Nationality", f("kidnap_nationality")],
  ["Abduction - Status", f("kidnap_status")], ["Abduction - Duration (days)", f("kidnap_duration_days")],
  ["Death - Diplomat", f("other_death_diplomatic")], ["Death - Politician", f("other_death_politician")], ["Death - UN Staff", f("other_death_un")],
  ["Arrests", f("arrests")], ["NGO/Humanitarian Detained", f("aid_workers_detained")], ["Displaced", f("displaced")],
  ["Humanitarian Relevance", (r) => (humanitarian(r) ? "Yes" : "")], ["Critical Infrastructure Affected", f("infrastructure_affected")], ["Infrastructure Detail", f("infrastructure_detail")],
  ["Aid Organisations Involved", f("aid_organisations")], ["Aid Staff (national / international)", f("aid_staff_type")], ["Humanitarian Access Constraints", f("access_constraints")],
  ["Humanitarian Impact", f("humanitarian_impact")], ["Claims and Attribution", f("source_claims")],
  ["Reliability Assessment", f("reliability")], ["Source Type", f("source_type")], ["Number of Sources", f("source_count")],
  ["Corroborating Sources", f("corroborating_sources")],
  ["Source URL", (_r, it) => it.source_url], ["Source", (_r, it) => it.source_domain], ["Reliability (Admiralty)", f("reliability_code")], ["Source Title", (_r, it) => it.source_title], ["Confidence", (_r, it) => it.confidence],
  ["Location Precision", (_r, it) => it.geo_precision], ["Key Quote", (_r, it) => it.quote], ["Review Status", (_r, it) => it.status],
  ["Completeness %", (r) => r._completeness ?? null], ["Still Missing", (r) => r._gaps?.join("; ") || null], ["Sources Disagree", (r) => r._conflicts?.map((c) => `${c.field}: ${c.note}`).join(" | ") || null],
];

function exportBatch(name: string, items: StagedIncident[]) {
  const data = items.map((it) => Object.fromEntries(EXPORT_COLUMNS.map(([h, get]) => [h, get(it.row, it) ?? ""])));
  const ws = XLSX.utils.json_to_sheet(data, { header: EXPORT_COLUMNS.map(([h]) => h) });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Incidents");
  XLSX.writeFile(wb, `incidents-${name}.xlsx`);
}

function exportCsv(name: string, items: StagedIncident[]) {
  const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [EXPORT_COLUMNS.map(([h]) => q(h)).join(","), ...items.map((it) => EXPORT_COLUMNS.map(([, get]) => q(get(it.row, it))).join(","))];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv" }));
  a.download = `incidents-${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const EDIT_FIELDS: (SheetColumn & { key: keyof Row })[] = [
  { key: "date", label: "Date", width: 96 }, { key: "time", label: "Time", width: 64 }, { key: "country", label: "Country", width: 100 },
  { key: "province", label: "Province / state", width: 110 }, { key: "county", label: "County / district", width: 110 }, { key: "district", label: "Sub-district", width: 100 },
  { key: "city", label: "City / town", width: 100 }, { key: "suburb", label: "Suburb / village", width: 100 }, { key: "precise_location", label: "Precise location", width: 140 },
  { key: "latitude", label: "Lat", width: 76, num: true }, { key: "longitude", label: "Lon", width: 76, num: true },
  { key: "details", label: "Narrative", width: 360 },
  { key: "sub_category", label: "Sub-category", width: 140 }, { key: "sector", label: "Sector", width: 100 }, { key: "actor", label: "Actor", width: 130 },
  { key: "perpetrator_type", label: "Perpetrator type", width: 120 }, { key: "operation", label: "Operation", width: 110 }, { key: "tactic", label: "Tactic", width: 120 }, { key: "category", label: "Category", width: 170 }, { key: "severity", label: "Severity", width: 76 }, { key: "weapon", label: "Weapon", width: 110 },
  { key: "target", label: "Target", width: 110 }, { key: "interest_group", label: "Interest group", width: 120 }, { key: "actual_main_victim", label: "Main victim", width: 110 },
  { key: "intended_primary_target", label: "Intended target", width: 120 },
  { key: "total_killed", label: "Killed (all)", width: 70, num: true }, { key: "total_injured", label: "Injured (all)", width: 70, num: true },
  { key: "civilian_death_male", label: "Civilian death: man", width: 80, num: true }, { key: "civilian_death_female", label: "Civilian death: woman", width: 80, num: true },
  { key: "civilian_death_child", label: "Civilian death: child", width: 80, num: true }, { key: "civilian_death_unknown", label: "Civilian death: not stated", width: 80, num: true },
  { key: "civilian_injury_male", label: "Civ. injured: men", width: 80, num: true }, { key: "civilian_injury_female", label: "Civ. injured: women", width: 80, num: true },
  { key: "civilian_injury_child", label: "Civ. injured: children", width: 80, num: true }, { key: "civilian_injury_unknown", label: "Civ. injured: unknown", width: 80, num: true },
  { key: "security_killed", label: "Combatant death: state security", width: 80, num: true }, { key: "armed_group_killed", label: "Combatant death: non-state", width: 80, num: true },
  { key: "civilian_death_foreign", label: "Civilian death: foreign national", width: 80, num: true }, { key: "security_injured", label: "Injury: state security", width: 80, num: true },
  { key: "armed_group_injured", label: "Injury: non-state combatant", width: 80, num: true }, { key: "kidnappings_security", label: "Abduction: state security", width: 80, num: true },
  { key: "combatant_detail", label: "Combatant casualties", width: 200 }, { key: "arrests", label: "Arrests", width: 64, num: true },
  { key: "kidnappings_civilian", label: "Abduction: civilian", width: 80, num: true }, { key: "kidnappings_ngo", label: "Abduction: NGO/humanitarian", width: 80, num: true },
  { key: "kidnap_status", label: "Kidnap status", width: 90 }, { key: "displaced", label: "Displaced", width: 76, num: true },
  { key: "infrastructure_affected", label: "Infrastructure hit", width: 140 }, { key: "infrastructure_detail", label: "Infrastructure detail", width: 180 },
  { key: "aid_workers_killed", label: "Death: NGO/humanitarian", width: 76, num: true }, { key: "aid_workers_injured", label: "Injury: NGO/humanitarian", width: 76, num: true },
  { key: "aid_workers_detained", label: "Aid workers detained", width: 76, num: true }, { key: "aid_organisations", label: "Aid organisations", width: 130 },
  { key: "access_constraints", label: "Access constraints", width: 160 }, { key: "humanitarian_impact", label: "Humanitarian impact", width: 240 },
  { key: "source_claims", label: "Claims & attribution", width: 200 }, { key: "reliability", label: "Reliability assessment", width: 280 },
  { key: "source_type", label: "Source type", width: 100 }, { key: "source_count", label: "Sources", width: 60, num: true }, { key: "corroborating_sources", label: "Corroborating sources", width: 240 },
  // After the Sources column (the grid's tail, placed in front of it): reliability.
  { key: "reliability_code", label: "Reliab.", width: 56 },
];
/** The Sources column sits just before Reliab. */
const SOURCES_BEFORE = EDIT_FIELDS.findIndex((c) => c.key === "reliability_code");

/** Gaps the server reports for groups of columns, and the columns each covers (lib/incidentVerify.ts COMPOSITE). */
const GAP_COLUMNS: Record<string, string[]> = {
  "death breakdown": ["civilian_death_male", "civilian_death_female", "civilian_death_child", "civilian_death_unknown", "security_killed", "armed_group_killed"],
  "injury breakdown": ["civilian_injury_male", "civilian_injury_female", "civilian_injury_child", "civilian_injury_unknown", "security_injured", "armed_group_injured"],
  "people abducted": ["kidnappings_civilian", "kidnappings_ngo", "kidnappings_security"],
};

/** How a cell is marked: amber where the incident calls for a value and none has been found yet, red where sources
 *  disagree, a faint blue where the AI filled it from a source (the tooltip says which, with a quote). */
function cellInfo(it: StagedIncident, key: string): { tone?: CellTone; title?: string } | null {
  const r = it.row;
  const conflict = r._conflicts?.find((c) => c.field === key);
  if (conflict) return { tone: "conflict", title: `Sources disagree: ${conflict.note}` };
  const v = r[key as keyof Row];
  const isBlank = v == null || v === "";
  if (isBlank) {
    if (r._notReported?.includes(key) || Object.entries(GAP_COLUMNS).some(([g, cols]) => cols.includes(key) && r._notReported?.includes(g))) return { tone: "none", title: "No source reports this" };
    if (r._gaps?.includes(key) || Object.entries(GAP_COLUMNS).some(([g, cols]) => cols.includes(key) && r._gaps?.includes(g))) return { tone: "gap", title: "This incident calls for a value here; none found yet" };
    return null;
  }
  const e = r._evidence?.[key];
  if (!e) return null;
  const src = e.s > 0 ? r._sources?.[e.s - 1] : null;
  const from = e.s > 0 ? `From source ${e.s}${src ? ` (${src.name})` : ""}` : e.s === 0 ? "From the place's geography" : e.s === -2 ? "Set by a fixed rule (coordinates, totals)" : "Worked out from the sources";
  return { tone: "ai", title: `${from}${e.q ? `: “${e.q}”` : ""}` };
}

function scoreColor(n: number): string {
  return n >= 90 ? "#166534" : n >= 70 ? "#a16207" : "#991b1b";
}

const STATUS_COLOR: Record<StagingStatus, string> = { pending: "#a16207", approved: "#166534", rejected: "#991b1b", pushed: "#475569" };

/** The Monday of a date's week (YYYY-MM-DD). */
function mondayOf(d: string): string {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}
function plusDays(d: string, n: number): string {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Session key naming the day the Daily Review should open on (set by the notification bell). */
export const REVIEW_DATE_KEY = "lens-review-date";

export default function IncidentReview({ onPushed }: { onPushed: () => void }) {
  const [batches, setBatches] = useState<StagingBatch[]>([]);
  // Opened from the "refined collection is ready" notice: that day's batch.
  const [date, setDate] = useState<string | null>(() => {
    try {
      const d = sessionStorage.getItem(REVIEW_DATE_KEY);
      sessionStorage.removeItem(REVIEW_DATE_KEY);
      return d;
    } catch {
      return null;
    }
  });
  const [items, setItems] = useState<StagedIncident[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [mediaFor, setMediaFor] = useState<{ id: string; title: string } | null>(null);
  const [filter, setFilter] = useState<StagingStatus | "all">("all");
  const [country, setCountry] = useState<string>("all");
  /** A country collection being reviewed, instead of a day's batch. */
  const [job, setJob] = useState<ReviewJob | null>(null);
  /** A week's review (Monday's date), instead of a day's batch (13 Dec 2026). */
  const [week, setWeek] = useState<string | null>(null);
  const weeks = useMemo(() => [...new Set(batches.map((b) => mondayOf(b.batch_date)))].sort().reverse(), [batches]);

  const loadBatches = useCallback(async () => {
    const b = await api.stagingBatches();
    setBatches(b);
    setDate((d) => d ?? b[0]?.batch_date ?? null);
  }, []);
  useEffect(() => { loadBatches().catch((e) => setMessage(String(e.message ?? e))); }, [loadBatches]);
  useEffect(() => {
    if (job) {
      api.stagingListJob(job.id).then(setItems).catch((e) => setMessage(String(e.message ?? e)));
      return;
    }
    if (week) {
      api.stagingRange(week, plusDays(week, 6)).then(setItems).catch((e) => setMessage(String(e.message ?? e)));
      return;
    }
    if (!date) { setItems([]); return; }
    api.stagingList(date).then(setItems).catch((e) => setMessage(String(e.message ?? e)));
  }, [date, job, week]);

  const countries = useMemo(() => [...new Set(items.map((i) => i.row.country).filter(Boolean) as string[])].sort(), [items]);
  const shown = useMemo(() => items.filter((i) => (filter === "all" || i.status === filter) && (country === "all" || i.row.country === country)), [items, filter, country]);
  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0, pushed: 0 };
    for (const i of items) c[i.status]++;
    return c;
  }, [items]);

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true); setMessage(null);
    try { await fn(); if (done) setMessage(done); } catch (e) { setMessage(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  const [taxNames, setTaxNames] = useState<string[]>([]);
  useEffect(() => {
    api.stagingTaxonomies().then((t) => setTaxNames(t.map((x) => x.name))).catch(() => setTaxNames([]));
  }, []);
  const reload = async () => { await loadBatches(); if (job) setItems(await api.stagingListJob(job.id)); else if (week) setItems(await api.stagingRange(week, plusDays(week, 6))); else if (date) setItems(await api.stagingList(date)); };

  function setStatus(it: StagedIncident, status: StagingStatus) {
    setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, status } : x)));
    api.stagingPatch(it.id, { status }).catch((e) => setMessage(String(e.message ?? e)));
  }
  /** Edits from the grid: shown on screen here, stored by saveEdits when the person saves them. */
  function applyEdits(edits: SheetEdit[]) {
    const byId = new Map<string, Record<string, string | number | null>>();
    for (const e of edits) byId.set(e.id, { ...(byId.get(e.id) ?? {}), [e.key]: e.value });
    setItems((prev) => prev.map((x) => (byId.has(x.id) ? { ...x, row: { ...x.row, ...byId.get(x.id) } } : x)));
  }
  async function saveEdits(edits: SheetEdit[]) {
    const byId = new Map<string, Record<string, string | number | null>>();
    for (const e of edits) byId.set(e.id, { ...(byId.get(e.id) ?? {}), [e.key]: e.value });
    const entries = [...byId];
    for (let i = 0; i < entries.length; i += 10) await Promise.all(entries.slice(i, i + 10).map(([id, row]) => api.stagingPatch(id, { row: row as Partial<IncidentRow> })));
  }
  const pendingIds = items.filter((i) => i.status === "pending").map((i) => i.id);
  const quality = useMemo(() => {
    const scored = shown.filter((i) => i.row._completeness != null);
    const verified = shown.filter((i) => (i.row.source_count ?? 0) >= 2).length;
    return { scored: scored.length, avg: scored.length ? Math.round(scored.reduce((a, i) => a + (i.row._completeness ?? 0), 0) / scored.length) : null, verified, waiting: shown.filter((i) => i.status === "pending" && !i.row._enriched).length };
  }, [shown]);
  /** Verify and complete the pending rows on screen, three at a time, until none is left. */
  async function verifyShown(all: boolean) {
    const ids = shown.filter((i) => i.status === "pending" && (all || !i.row._enriched)).map((i) => i.id);
    let done = 0;
    let sources = 0;
    let filled = 0;
    for (let k = 0; k < ids.length; ) {
      setMessage(`Verifying and completing… ${done} of ${ids.length} done, ${sources} source${sources === 1 ? "" : "s"} added, ${filled} cell${filled === 1 ? "" : "s"} filled.`);
      const chunk = ids.slice(k, k + 3);
      const r = await api.reviewVerify(chunk);
      done += r.done;
      sources += r.sources;
      filled += r.filled;
      if (r.stopped) { setMessage(`Stopped: ${r.stopped}. ${done} row${done === 1 ? "" : "s"} done.`); await reload(); return; }
      // Rows a call could not reach in its time are sent again; a call that did none moves on.
      k += r.done ? r.done : chunk.length;
    }
    await reload();
    setMessage(`${done} row${done === 1 ? "" : "s"} verified and completed: ${sources} further source${sources === 1 ? "" : "s"} found, ${filled} cell${filled === 1 ? "" : "s"} filled.`);
  }

  const btn = { padding: "5px 11px", fontSize: 12, cursor: "pointer", border: "1px solid #bbb", background: "#f6f6f6", borderRadius: 4 } as const;

  const onNewRows = useCallback(
    (batch: string | null) => {
      void (async () => {
        const b = await api.stagingBatches();
        setBatches(b);
        if (job) {
          setItems(await api.stagingListJob(job.id));
          return;
        }
        const d = date ?? batch ?? b[0]?.batch_date ?? null;
        if (!date && d) setDate(d);
        if (d) setItems(await api.stagingList(d));
      })().catch(() => undefined);
    },
    [date, job]
  );
  const fileName = job ? `${job.country_name.replace(/\W+/g, "-")}-${job.batch_date}` : `${week ? `week-${week}` : date ?? "review"}${country === "all" ? "" : `-${country.replace(/\W+/g, "-")}`}`;
  const approvedShown = items.filter((i) => i.status === "approved");

  return (
    <div style={{ fontSize: 13 }}>
      <ReviewCollectPanel onNewRows={onNewRows} viewing={job?.id ?? null} onView={(j) => { setJob(j); setCountry("all"); setFilter("all"); setMessage(null); }} />
      {job && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", marginBottom: 10, background: "#eef2ff", border: "1px solid #c7d2fe", borderRadius: 6 }}>
          <b>{job.country_name}</b>
          <span style={{ color: "#444" }}>collection of {job.created_at.slice(0, 10)}, last {job.hours >= 48 ? `${job.hours / 24} days` : `${job.hours} hours`} — {items.length} incident{items.length === 1 ? "" : "s"}</span>
          <span style={{ flex: 1 }} />
          <button style={{ padding: "4px 10px", fontSize: 12, cursor: "pointer", border: "1px solid #bbb", background: "#fff", borderRadius: 4 }} onClick={() => setJob(null)}>← Back to daily batches</button>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        {!job && (
          <select value={week ? "week" : "day"} onChange={(e) => setWeek(e.target.value === "week" ? weeks[0] ?? null : null)} style={{ padding: 4 }}>
            <option value="day">Daily review</option>
            <option value="week">Weekly review</option>
          </select>
        )}
        {!job && week && (
          <select value={week} onChange={(e) => setWeek(e.target.value)} style={{ padding: 4 }}>
            {weeks.map((w) => {
              const days = batches.filter((b) => mondayOf(b.batch_date) === w);
              return <option key={w} value={w}>Week of {w} — {days.reduce((n, b) => n + b.total, 0)} found, {days.reduce((n, b) => n + b.pending, 0)} to review</option>;
            })}
          </select>
        )}
        {!job && !week && <select value={date ?? ""} onChange={(e) => setDate(e.target.value || null)} style={{ padding: 4 }}>
          {batches.length === 0 && <option value="">No collections yet</option>}
          {batches.map((b) => (
            <option key={b.batch_date} value={b.batch_date}>{b.batch_date} — {b.total} found, {b.pending} to review</option>
          ))}
        </select>}
        {!job && <button style={btn} disabled={busy} onClick={() => run(async () => { const r = await api.stagingCollect(24);
          await loadBatches();
          setDate(r.batchDate);
          setItems(await api.stagingList(r.batchDate));
          // Escalation-feed rows arrive bare: fill their taxonomy, locations and the rest straight away.
          let filled = 0;
          for (;;) {
            setMessage(`${r.staged} new incident${r.staged === 1 ? "" : "s"} collected. Filling the blank columns… ${filled} done.`);
            const f = await api.reviewTaxonomyFill({ date: r.batchDate }).catch(() => null);
            if (!f) break;
            filled += f.coded;
            if (!f.coded || !f.remaining) break;
          }
          setItems(await api.stagingList(r.batchDate));
          setMessage(r.staged || filled ? `${r.staged} new incident${r.staged === 1 ? "" : "s"} collected; ${filled} row${filled === 1 ? "" : "s"} filled from the Afrilens taxonomy.` : "Nothing new in the last 24 hours."); })}>
          Collect from escalation feed
        </button>}
        <button style={btn} disabled={shown.length === 0} onClick={() => exportBatch(fileName, shown)}>Download Excel ({shown.length})</button>
        <button style={btn} disabled={shown.length === 0} onClick={() => exportCsv(fileName, shown)}>Download CSV ({shown.length})</button>
        <span style={{ flex: 1 }} />
        <select value={country} onChange={(e) => setCountry(e.target.value)} style={{ padding: 4 }}>
          <option value="all">All countries</option>
          {countries.map((c) => <option key={c} value={c}>{c} ({items.filter((i) => i.row.country === c).length})</option>)}
        </select>
        <select value={filter} onChange={(e) => setFilter(e.target.value as StagingStatus | "all")} style={{ padding: 4 }}>
          <option value="all">All ({items.length})</option>
          <option value="pending">To review ({counts.pending})</option>
          <option value="approved">Approved ({counts.approved})</option>
          <option value="rejected">Rejected ({counts.rejected})</option>
          <option value="pushed">In database ({counts.pushed})</option>
        </select>
      </div>

      <div style={{ color: "#555", marginBottom: 8, lineHeight: 1.45 }}>
        Headlines are screened first, so the reading goes on real incidents and reports of the same incident are read together. Each incident is then verified: if only one independent source has it, the news, the platform's own feeds and the Telegram channels are searched for another, and the AI confirms each match (copies of the same wire story don't count). Then the AI reads every source together and fills each column the incident calls for, citing its source. Hover a cell to see where a value came from. <span style={{ background: "rgba(245, 158, 11, 0.16)", padding: "0 4px" }}>Amber</span> cells are still missing, <span style={{ background: "rgba(220, 38, 38, 0.13)", padding: "0 4px" }}>red</span> cells are where sources disagree, and blank cells with no colour are ones no source reports.{" "}
        Each report is read in full and coded into the spreadsheet's columns: location to the finest level named, casualties by sex, age and nationality, security-force and armed-group losses, kidnappings, humanitarian impact and access, and a full narrative. Several reports of one incident become one row with all its sources; incidents seen only on Telegram are searched for in the news. The reliability column grades the source (A–F) and the information (1–6). Figures the reporting does not give stay blank. Nothing goes into your incident database until you approve it and press Push.
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
        <button style={btn} disabled={busy || pendingIds.length === 0} onClick={() => run(async () => { await api.stagingSetStatus(pendingIds, "approved"); await reload(); })}>Approve all to-review ({pendingIds.length})</button>
        <button style={{ ...btn, borderColor: "#1d4ed8", color: "#1d4ed8" }} disabled={busy || !shown.some((i) => i.status === "pending")} title="Find further sources for single-source incidents and fill every column from all sources" onClick={() => run(() => verifyShown(quality.waiting === 0))}>
          {quality.waiting ? `Verify & complete (${quality.waiting})` : "Verify & complete again"}
        </button>
        {quality.avg != null && (
          <span style={{ alignSelf: "center", color: "#444" }}>
            Completeness <b style={{ color: scoreColor(quality.avg) }}>{quality.avg}%</b> · {quality.verified} of {shown.length} with 2+ independent sources{quality.waiting ? ` · ${quality.waiting} waiting to be verified (runs by itself every few minutes)` : ""}
          </span>
        )}
        <button
          style={{ ...btn, background: counts.approved ? "#166534" : "#f6f6f6", color: counts.approved ? "#fff" : "#888", borderColor: "#166534" }}
          disabled={busy || counts.approved === 0 || (!date && !job && !week)}
          onClick={() => {
            if (!window.confirm(`Push ${counts.approved} approved incident${counts.approved === 1 ? "" : "s"} into the database?`)) return;
            run(async () => { const r = job || week ? await api.stagingPush(undefined, approvedShown.map((i) => i.id)) : await api.stagingPush(date ?? undefined); await reload(); onPushed(); setMessage(`${r.pushed} incident${r.pushed === 1 ? "" : "s"} pushed to the database.`); });
          }}
        >
          Push {counts.approved} approved to database
        </button>
      </div>
      {message && <div style={{ margin: "6px 0", color: "#0b5" }}>{message}</div>}

      <SheetGrid
        rows={shown}
        rowId={(it) => it.id}
        aiCommand={{
          taxonomies: taxNames,
          run: (a) => api.stagingAiCommand({ prompt: a.prompt, row_ids: a.rowIds, taxonomy: a.taxonomy, apply: a.apply }),
          onApplied: reload,
        }}
        columns={EDIT_FIELDS}
        getValue={(it, key) => it.row[key as keyof Row] as string | number | null | undefined}
        onEdit={applyEdits}
        onSave={saveEdits}
        rowStyle={(it) => ({ opacity: it.status === "rejected" ? 0.5 : 1 })}
        cellInfo={cellInfo}
        maxHeight="58vh"
        empty={date ? "Nothing here." : "No collections yet — press “Collect now”."}
        lead={{
          header: "Review",
          width: 132,
          cell: (it) =>
            it.status === "pushed" ? (
              <span style={{ color: STATUS_COLOR.pushed }}>In database</span>
            ) : (
              <>
                <button title="Approve" style={{ ...btn, padding: "2px 7px", background: it.status === "approved" ? "#166534" : "#f6f6f6", color: it.status === "approved" ? "#fff" : "#166534" }} onClick={() => setStatus(it, it.status === "approved" ? "pending" : "approved")}>✓</button>{" "}
                <button title="Reject" style={{ ...btn, padding: "2px 7px", background: it.status === "rejected" ? "#991b1b" : "#f6f6f6", color: it.status === "rejected" ? "#fff" : "#991b1b" }} onClick={() => setStatus(it, it.status === "rejected" ? "pending" : "rejected")}>✕</button>
                {it.row._completeness != null && (
                  <span
                    title={`${it.row._completeness}% of the columns this incident calls for are filled${it.row._gaps?.length ? `. Still missing: ${it.row._gaps.join(", ")}` : ""}${it.row._conflicts?.length ? `. Sources disagree on: ${it.row._conflicts.map((c) => c.field).join(", ")}` : ""}`}
                    style={{ marginLeft: 6, fontSize: 11, fontWeight: 600, color: scoreColor(it.row._completeness) }}
                  >
                    {it.row._completeness}%{it.row._conflicts?.length ? " ⚠" : ""}
                  </span>
                )}
              </>
            ),
        }}
        tail={{
          header: "Sources",
          width: 170,
          before: SOURCES_BEFORE,
          cell: (it) => {
            const list = it.row._sources?.length ? it.row._sources : it.source_url ? [{ url: it.source_url, name: it.source_domain ?? "link", grade: "", kind: "news" }] : [];
            const files = <button title="Photos, video and voice notes" style={{ ...btn, padding: "1px 6px", marginRight: 4 }} onClick={() => setMediaFor({ id: it.id, title: [it.row.date, it.row.country, it.row.tactic || it.row.operation].filter(Boolean).join(" · ") })}>📎</button>;
            if (!list.length) return <>{files}{it.source_domain === "Vigilens field report" ? "Field report" : "—"}</>;
            return (
              <span title={it.row.reliability ?? ""}>
                {files}
                {list.map((s, i) => (
                  <span key={s.url}>
                    {i > 0 && " · "}
                    <a href={s.url} target="_blank" rel="noreferrer" title={"copyOf" in s && s.copyOf ? `Copies ${s.copyOf}: not counted as independent` : "title" in s ? s.title ?? undefined : undefined} style={"copyOf" in s && s.copyOf ? { opacity: 0.6 } : undefined}>{s.name.replace(/^Telegram: /, "TG: ")}</a>
                    {s.grade && <sup style={{ color: "#666" }}> {s.grade}</sup>}
                  </span>
                ))}
                {it.row._corroboration === "checked" && <span style={{ color: "#a16207" }}> · no other report found</span>}
              </span>
            );
          },
        }}
      />
      <StagingScriptPanel />
      {mediaFor && (
        <div role="dialog" aria-label="Files on this report" onClick={() => setMediaFor(null)} style={{ position: "fixed", inset: 0, zIndex: 9000, background: "rgba(0,0,0,.45)", display: "grid", placeItems: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "min(760px, 96vw)", maxHeight: "88vh", overflow: "auto", background: "var(--panel, #fff)", borderRadius: 10, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}><b style={{ flex: 1 }}>{mediaFor.title || "Report"}</b><button style={btn} onClick={() => setMediaFor(null)}>Close</button></div>
            <IncidentMedia staging={mediaFor.id} canEdit title="Photos, video and voice notes on this report" />
            <span style={{ fontSize: 12, color: "#666" }}>Files stay with the incident when it is pushed to the database.</span>
          </div>
        </div>
      )}
    </div>
  );
}
