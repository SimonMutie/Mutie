import { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import StagingScriptPanel from "./StagingScriptPanel";
import { api, type IncidentRow, type ReviewExtras, type StagedIncident, type StagingBatch, type StagingStatus } from "../api";
import ReviewCollectPanel from "./ReviewCollectPanel";
import SheetGrid, { type SheetColumn, type SheetEdit } from "./SheetGrid";

type Row = IncidentRow & ReviewExtras;
type Getter = (r: Row, it: StagedIncident) => string | number | null | undefined;

/** Combatant casualties as the collector writes them: "General Service Unit (paramilitary police): 2 killed, 1 injured; ...". */
function combatants(r: Row): { name: string; type: string; killed: number; injured: number }[] {
  return (r.combatant_detail ?? "").split(/;\s*/).flatMap((part) => {
    const m = part.match(/^(.*) \(([^)]*)\): (\d+) killed, (\d+) injured$/);
    return m ? [{ name: m[1], type: m[2], killed: Number(m[3]), injured: Number(m[4]) }] : [];
  });
}
/** The template's Kenyan force columns, filled from the combatant casualties of incidents in Kenya. */
const KENYA_FORCE: [string, (g: { name: string; type: string }) => boolean][] = [
  ["Ap", (g) => /administration police|\bAP\b/i.test(g.name) || g.type === "administration police"],
  ["Gsu", (g) => /general service unit|\bGSU\b/i.test(g.name)],
  ["Kws", (g) => /wildlife|\bKWS\b/i.test(g.name) || g.type === "wildlife rangers"],
  ["Kpr", (g) => /reservist|\bKPR\b|\bNPR\b/i.test(g.name) || g.type === "reservists auxiliaries"],
  ["Gok-secfor", (g) => /defen[cs]e forces|\bKDF\b|army|military|soldier/i.test(g.name) || g.type === "military"],
  ["Gok-police", (g) => g.type === "police" && !/administration|general service|\bGSU\b|\bAP\b/i.test(g.name)],
  ["Gok-civ", (g) => g.type === "government official"],
  ["Hasm", (g) => /shabaab|shabab/i.test(g.name)],
  ["Media", (g) => g.type === "journalist"],
];
const kenyaForce = (key: string, what: "killed" | "injured"): Getter => (r) => {
  if (r.country !== "Kenya") return null;
  const test = KENYA_FORCE.find(([k]) => k === key)?.[1];
  const hits = test ? combatants(r).filter(test) : [];
  return hits.length ? hits.reduce((a, g) => a + g[what], 0) : null;
};
const f = (k: keyof Row): Getter => (r) => r[k] as string | number | null | undefined;
const blank: Getter = () => null;
const humanitarian = (r: Row) =>
  !!(r.infrastructure_affected || r.aid_workers_killed || r.aid_workers_injured || r.aid_workers_detained || r.kidnappings_ngo || r.access_constraints || r.aid_organisations || r.humanitarian_impact);

/** The analyst's spreadsheet layout, in order, followed by the review's own columns. Columns the reporting cannot
 *  give (the numbered codes) stay blank for the analyst. */
const EXPORT_COLUMNS: [string, Getter][] = [
  ["Date", f("date")], ["Time", f("time")], ["Country", f("country")], ["Province", f("province")], ["County", f("county")], ["District", f("district")],
  ["City", f("city")], ["Suburb", f("suburb")], ["Precise Location", f("precise_location")], ["Latitude", f("latitude")], ["Longitude", f("longitude")],
  ["Sector", f("sector")], ["Actor", f("actor")], ["Operation", f("operation")], ["Tactic", f("tactic")], ["Severity", f("severity")], ["Details", f("details")],
  ["Target", f("target")], ["Interest Group", f("interest_group")], ["Actual Main Victim", f("actual_main_victim")],
  ["Civilian Death - 1006", blank], ["Civilian Death - 1117", blank], ["Civilian Death - Child", f("civilian_death_child")], ["Civilian Death - Child-nationality", blank],
  ["Civilian Death - Country Of Origin", blank], ["Civilian Death - Female", f("civilian_death_female")], ["Civilian Death - Female-nationality", blank],
  ["Civilian Death - Foreign-national", f("civilian_death_foreign")], ["Civilian Death - Foreign-national-nationality", (r) => (r.civilian_death_foreign ? r.foreign_nationality : null)],
  ["Civilian Death - Male", f("civilian_death_male")], ["Civilian Death - Male-nationality", blank], ["Civilian Death - Unknown", f("civilian_death_unknown")], ["Civilian Death - Unknown-nationality", blank],
  ["Civilian Injury - 1047", blank], ["Civilian Injury - 109", blank], ["Civilian Injury - 1158", blank], ["Civilian Injury - 1224", blank],
  ["Civilian Injury - Child", f("civilian_injury_child")], ["Civilian Injury - Child-nationality", blank], ["Civilian Injury - Country Of Origin", blank],
  ["Civilian Injury - Female", f("civilian_injury_female")], ["Civilian Injury - Female-nationality", blank], ["Civilian Injury - Foreign-national", f("civilian_injury_foreign")],
  ["Civilian Injury - Foreign-national-nationality", (r) => (r.civilian_injury_foreign ? r.foreign_nationality : null)], ["Civilian Injury - Male", f("civilian_injury_male")], ["Civilian Injury - Male-nationality", blank],
  ["Civilian Injury - Unknown", f("civilian_injury_unknown")], ["Civilian Injury - Unknown-nationality", blank],
  ...["17", "Ap", "Ap-nationality", "Gok-civ", "Gok-civ-nationality", "Gok-police", "Gok-police-nationality", "Gok-secfor", "Gok-secfor-nationality", "Gsu", "Gsu-nationality", "Hasm", "Hasm-nationality", "Kpr", "Kpr-nationality", "Kws", "Kws-nationality", "Myc"].map(
    (k) => [`Combatant Death - ${k}`, k.endsWith("-nationality") || k === "17" || k === "Myc" ? blank : kenyaForce(k, "killed")] as [string, Getter]
  ),
  ...["17", "Ap", "Ap-nationality", "Gok-civ", "Gok-civ-nationality", "Gok-police", "Gok-police-nationality", "Gok-secfor", "Gok-secfor-nationality", "Gsu", "Gsu-nationality", "Hasm", "Kpr", "Kpr-nationality", "Kws", "Kws-nationality", "Media", "Media-nationality"].map(
    (k) => [`Combatant Injury - ${k}`, k.endsWith("-nationality") || k === "17" ? blank : kenyaForce(k, "injured")] as [string, Getter]
  ),
  ["Intended Primary Target", f("intended_primary_target")], ["Kidnappings - Case #", blank],
  ["Kidnappings - Civilian", f("kidnappings_civilian")], ["Kidnappings - Civilian-nationality", (r) => (r.kidnappings_civilian ? r.kidnap_nationality : null)],
  ["Kidnappings - Duration (days)", f("kidnap_duration_days")], ["Kidnappings - Gok-civ", (r) => (r.country === "Kenya" ? r.kidnappings_official : null)], ["Kidnappings - Gok-civ-nationality", blank],
  ["Kidnappings - Gok-sf", (r) => (r.country === "Kenya" ? r.kidnappings_security : null)], ["Kidnappings - Myc", blank], ["Kidnappings - Myc-nationality", blank],
  ["Kidnappings - Nationality (ngo Only)", (r) => (r.kidnappings_ngo ? r.kidnap_nationality : null)],
  ["Kidnappings - Ngo", f("kidnappings_ngo")], ["Kidnappings - Political", f("kidnappings_political")], ["Kidnappings - Status", f("kidnap_status")],
  ["Other Death - Diplomatic", f("other_death_diplomatic")], ["Other Death - Politician", f("other_death_politician")], ["Other Death - Un", f("other_death_un")],
  // ── The review's own columns ──
  ["Incident Category", f("category")], ["Sub-category", f("sub_category")], ["Other Categories", f("other_categories")], ["Perpetrator Type", f("perpetrator_type")], ["Weapon", f("weapon")],
  ["Total Killed", f("total_killed")], ["Total Injured", f("total_injured")], ["Security Forces Killed", f("security_killed")], ["Security Forces Injured", f("security_injured")],
  ["Armed Group / Militia Killed", f("armed_group_killed")], ["Armed Group / Militia Injured", f("armed_group_injured")], ["Combatant Casualties (detail)", f("combatant_detail")],
  ["Kidnappings - Government Officials", f("kidnappings_official")], ["Kidnappings - Security Forces", f("kidnappings_security")], ["Kidnappings - Nationality", f("kidnap_nationality")],
  ["Arrests", f("arrests")], ["Displaced", f("displaced")],
  ["Humanitarian Relevance", (r) => (humanitarian(r) ? "Yes" : "")], ["Critical Infrastructure Affected", f("infrastructure_affected")], ["Infrastructure Detail", f("infrastructure_detail")],
  ["Aid Workers Killed", f("aid_workers_killed")], ["Aid Workers Injured", f("aid_workers_injured")], ["Aid Workers Kidnapped", f("kidnappings_ngo")], ["Aid Workers Detained", f("aid_workers_detained")],
  ["Aid Organisations Involved", f("aid_organisations")], ["Aid Staff (national / international)", f("aid_staff_type")], ["Humanitarian Access Constraints", f("access_constraints")],
  ["Humanitarian Impact", f("humanitarian_impact")], ["Claims and Attribution", f("source_claims")],
  ["Reliability (Admiralty)", f("reliability_code")], ["Reliability Assessment", f("reliability")], ["Source Type", f("source_type")], ["Number of Sources", f("source_count")],
  ["Corroborating Sources", f("corroborating_sources")],
  ["Source URL", (_r, it) => it.source_url], ["Source", (_r, it) => it.source_domain], ["Source Title", (_r, it) => it.source_title], ["Confidence", (_r, it) => it.confidence],
  ["Location Precision", (_r, it) => it.geo_precision], ["Key Quote", (_r, it) => it.quote], ["Review Status", (_r, it) => it.status],
];

function exportBatch(name: string, items: StagedIncident[]) {
  const data = items.map((it) => Object.fromEntries(EXPORT_COLUMNS.map(([h, get]) => [h, get(it.row, it) ?? ""])));
  const ws = XLSX.utils.json_to_sheet(data, { header: EXPORT_COLUMNS.map(([h]) => h) });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Incidents");
  XLSX.writeFile(wb, `incidents-${name}.xlsx`);
}

const EDIT_FIELDS: (SheetColumn & { key: keyof Row })[] = [
  { key: "reliability_code", label: "Reliab.", width: 56 }, { key: "category", label: "Category", width: 150 }, { key: "severity", label: "Severity", width: 76 },
  { key: "date", label: "Date", width: 96 }, { key: "time", label: "Time", width: 64 }, { key: "country", label: "Country", width: 100 },
  { key: "province", label: "Province / state", width: 110 }, { key: "county", label: "County / district", width: 110 }, { key: "district", label: "Sub-district", width: 100 },
  { key: "city", label: "City / town", width: 100 }, { key: "suburb", label: "Suburb / village", width: 100 }, { key: "precise_location", label: "Precise location", width: 140 },
  { key: "latitude", label: "Lat", width: 76, num: true }, { key: "longitude", label: "Lon", width: 76, num: true },
  { key: "details", label: "Narrative", width: 360 },
  { key: "sub_category", label: "Sub-category", width: 140 }, { key: "sector", label: "Sector", width: 100 }, { key: "actor", label: "Actor", width: 130 },
  { key: "perpetrator_type", label: "Perpetrator type", width: 120 }, { key: "operation", label: "Operation", width: 110 }, { key: "tactic", label: "Tactic", width: 120 }, { key: "weapon", label: "Weapon", width: 110 },
  { key: "target", label: "Target", width: 110 }, { key: "interest_group", label: "Interest group", width: 120 }, { key: "actual_main_victim", label: "Main victim", width: 110 },
  { key: "intended_primary_target", label: "Intended target", width: 120 },
  { key: "total_killed", label: "Killed (all)", width: 70, num: true }, { key: "total_injured", label: "Injured (all)", width: 70, num: true },
  { key: "civilian_death_male", label: "Civ. deaths: men", width: 80, num: true }, { key: "civilian_death_female", label: "Civ. deaths: women", width: 80, num: true },
  { key: "civilian_death_child", label: "Civ. deaths: children", width: 80, num: true }, { key: "civilian_death_unknown", label: "Civ. deaths: unknown", width: 80, num: true },
  { key: "civilian_injury_male", label: "Civ. injured: men", width: 80, num: true }, { key: "civilian_injury_female", label: "Civ. injured: women", width: 80, num: true },
  { key: "civilian_injury_child", label: "Civ. injured: children", width: 80, num: true }, { key: "civilian_injury_unknown", label: "Civ. injured: unknown", width: 80, num: true },
  { key: "security_killed", label: "Security forces killed", width: 80, num: true }, { key: "armed_group_killed", label: "Armed group killed", width: 80, num: true },
  { key: "combatant_detail", label: "Combatant casualties", width: 200 }, { key: "arrests", label: "Arrests", width: 64, num: true },
  { key: "kidnappings_civilian", label: "Kidnapped: civilians", width: 80, num: true }, { key: "kidnappings_ngo", label: "Kidnapped: aid workers", width: 80, num: true },
  { key: "kidnap_status", label: "Kidnap status", width: 90 }, { key: "displaced", label: "Displaced", width: 76, num: true },
  { key: "infrastructure_affected", label: "Infrastructure hit", width: 140 }, { key: "infrastructure_detail", label: "Infrastructure detail", width: 180 },
  { key: "aid_workers_killed", label: "Aid workers killed", width: 76, num: true }, { key: "aid_workers_injured", label: "Aid workers injured", width: 76, num: true },
  { key: "aid_workers_detained", label: "Aid workers detained", width: 76, num: true }, { key: "aid_organisations", label: "Aid organisations", width: 130 },
  { key: "access_constraints", label: "Access constraints", width: 160 }, { key: "humanitarian_impact", label: "Humanitarian impact", width: 240 },
  { key: "source_claims", label: "Claims & attribution", width: 200 }, { key: "reliability", label: "Reliability assessment", width: 280 },
  { key: "source_type", label: "Source type", width: 100 }, { key: "source_count", label: "Sources", width: 60, num: true }, { key: "corroborating_sources", label: "Corroborating sources", width: 240 },
];

const STATUS_COLOR: Record<StagingStatus, string> = { pending: "#a16207", approved: "#166534", rejected: "#991b1b", pushed: "#475569" };

export default function IncidentReview({ onPushed }: { onPushed: () => void }) {
  const [batches, setBatches] = useState<StagingBatch[]>([]);
  const [date, setDate] = useState<string | null>(null);
  const [items, setItems] = useState<StagedIncident[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<StagingStatus | "all">("all");
  const [country, setCountry] = useState<string>("all");

  const loadBatches = useCallback(async () => {
    const b = await api.stagingBatches();
    setBatches(b);
    setDate((d) => d ?? b[0]?.batch_date ?? null);
  }, []);
  useEffect(() => { loadBatches().catch((e) => setMessage(String(e.message ?? e))); }, [loadBatches]);
  useEffect(() => {
    if (!date) { setItems([]); return; }
    api.stagingList(date).then(setItems).catch((e) => setMessage(String(e.message ?? e)));
  }, [date]);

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
  const reload = async () => { await loadBatches(); if (date) setItems(await api.stagingList(date)); };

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

  const btn = { padding: "5px 11px", fontSize: 12, cursor: "pointer", border: "1px solid #bbb", background: "#f6f6f6", borderRadius: 4 } as const;

  const onNewRows = useCallback(
    (batch: string | null) => {
      void (async () => {
        const b = await api.stagingBatches();
        setBatches(b);
        const d = date ?? batch ?? b[0]?.batch_date ?? null;
        if (!date && d) setDate(d);
        if (d) setItems(await api.stagingList(d));
      })().catch(() => undefined);
    },
    [date]
  );

  return (
    <div style={{ fontSize: 13 }}>
      <ReviewCollectPanel onNewRows={onNewRows} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <select value={date ?? ""} onChange={(e) => setDate(e.target.value || null)} style={{ padding: 4 }}>
          {batches.length === 0 && <option value="">No collections yet</option>}
          {batches.map((b) => (
            <option key={b.batch_date} value={b.batch_date}>{b.batch_date} — {b.total} found, {b.pending} to review</option>
          ))}
        </select>
        <button style={btn} disabled={busy} onClick={() => run(async () => { const r = await api.stagingCollect(24); await loadBatches(); setDate(r.batchDate); setItems(await api.stagingList(r.batchDate)); setMessage(r.staged ? `${r.staged} new incident${r.staged === 1 ? "" : "s"} collected.` : "Nothing new in the last 24 hours."); })}>
          Collect from escalation feed
        </button>
        <button style={btn} disabled={!date || shown.length === 0} onClick={() => date && exportBatch(country === "all" ? date : `${date}-${country.replace(/\W+/g, "-")}`, shown)}>Download Excel{country !== "all" ? ` (${country})` : ""}</button>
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
        Each report is read in full and coded into the spreadsheet's columns: location to the finest level named, casualties by sex, age and nationality, security-force and armed-group losses, kidnappings, humanitarian impact and access, and a full narrative. Several reports of one incident become one row with all its sources; incidents seen only on Telegram are searched for in the news. The reliability column grades the source (A–F) and the information (1–6). Figures the reporting does not give stay blank. Nothing goes into your incident database until you approve it and press Push.
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
        <button style={btn} disabled={busy || pendingIds.length === 0} onClick={() => run(async () => { await api.stagingSetStatus(pendingIds, "approved"); await reload(); })}>Approve all to-review ({pendingIds.length})</button>
        <button
          style={{ ...btn, background: counts.approved ? "#166534" : "#f6f6f6", color: counts.approved ? "#fff" : "#888", borderColor: "#166534" }}
          disabled={busy || counts.approved === 0 || !date}
          onClick={() => {
            if (!window.confirm(`Push ${counts.approved} approved incident${counts.approved === 1 ? "" : "s"} into the database?`)) return;
            run(async () => { const r = await api.stagingPush(date ?? undefined); await reload(); onPushed(); setMessage(`${r.pushed} incident${r.pushed === 1 ? "" : "s"} pushed to the database.`); });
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
          run: (a) => api.stagingAiCommand({ prompt: a.prompt, row_ids: a.rowIds.slice(0, 50), taxonomy: a.taxonomy, apply: a.apply }),
          onApplied: reload,
        }}
        columns={EDIT_FIELDS}
        getValue={(it, key) => it.row[key as keyof Row] as string | number | null | undefined}
        onEdit={applyEdits}
        onSave={saveEdits}
        rowStyle={(it) => ({ opacity: it.status === "rejected" ? 0.5 : 1 })}
        maxHeight="58vh"
        empty={date ? "Nothing here." : "No collections yet — press “Collect now”."}
        lead={{
          header: "Review",
          width: 90,
          cell: (it) =>
            it.status === "pushed" ? (
              <span style={{ color: STATUS_COLOR.pushed }}>In database</span>
            ) : (
              <>
                <button title="Approve" style={{ ...btn, padding: "2px 7px", background: it.status === "approved" ? "#166534" : "#f6f6f6", color: it.status === "approved" ? "#fff" : "#166534" }} onClick={() => setStatus(it, it.status === "approved" ? "pending" : "approved")}>✓</button>{" "}
                <button title="Reject" style={{ ...btn, padding: "2px 7px", background: it.status === "rejected" ? "#991b1b" : "#f6f6f6", color: it.status === "rejected" ? "#fff" : "#991b1b" }} onClick={() => setStatus(it, it.status === "rejected" ? "pending" : "rejected")}>✕</button>
              </>
            ),
        }}
        tail={{
          header: "Sources",
          width: 170,
          cell: (it) => {
            const list = it.row._sources?.length ? it.row._sources : it.source_url ? [{ url: it.source_url, name: it.source_domain ?? "link", grade: "", kind: "news" }] : [];
            if (!list.length) return "—";
            return (
              <span title={it.row.reliability ?? ""}>
                {list.map((s, i) => (
                  <span key={s.url}>
                    {i > 0 && " · "}
                    <a href={s.url} target="_blank" rel="noreferrer">{s.name.replace(/^Telegram: /, "TG: ")}</a>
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
    </div>
  );
}
