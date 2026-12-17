import { useState } from "react";
import { COUNTIES } from "../data/kenyaElection";
import { api } from "../api";
import { MediaPicker, PendingList, type PendingFile } from "./IncidentMedia";

/**
 * Adds an incident the collection missed (backend POST /api/election-reports/incidents): into the curated store, so
 * the Kenya Election spotlight's live map shows it, and into the open election report when there is one.
 */
export const INCIDENT_KINDS: [string, string][] = [
  ["political_violence", "Political clashes"],
  ["protest_policing", "Protests"],
  ["abduction", "Abductions"],
  ["hate_speech", "Calls for violence"],
  ["incitement_arrest", "Incitement & arrests"],
];
export interface NewIncident {
  day: string;
  category: string;
  county: string;
  place: string;
  title: string;
  summary: string;
  deaths: number;
  injured: number;
  sourceUrl: string;
}

export default function ElectionIncidentForm({ onAdd, onCancel, dark = false }: { onAdd: (x: NewIncident) => Promise<string | void | { message: string; id?: string }>; onCancel: () => void; dark?: boolean }) {
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [f, setF] = useState<NewIncident>({ day: new Date().toISOString().slice(0, 10), category: "abduction", county: "Nairobi", place: "", title: "", summary: "", deaths: 0, injured: 0, sourceUrl: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const set = <K extends keyof NewIncident>(k: K) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: typeof f[k] === "number" ? Math.max(0, Number(e.target.value) || 0) : e.target.value });
  const field: React.CSSProperties = dark
    ? { background: "#0b111c", color: "#e6e9ef", border: "1px solid rgba(255,255,255,0.16)", borderRadius: 6, padding: "7px 9px", fontSize: 13, fontFamily: "inherit", width: "100%", boxSizing: "border-box" }
    : { background: "var(--panel)", color: "var(--text-primary)", border: "1px solid var(--border)", borderRadius: 6, padding: "7px 9px", fontSize: 13, fontFamily: "inherit", width: "100%", boxSizing: "border-box" };
  const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 600, color: dark ? "#9fb2c8" : "var(--text-muted)" };
  const submit = async () => {
    if (f.title.trim().length < 4 || f.summary.trim().length < 4) return setMsg("Give a title and what happened.");
    setBusy(true);
    setMsg("");
    try {
      const r = await onAdd({ ...f, title: f.title.trim(), summary: f.summary.trim(), sourceUrl: f.sourceUrl.trim() });
      const text = typeof r === "object" && r ? r.message : r;
      const id = typeof r === "object" && r ? r.id : undefined;
      let failed = 0;
      if (id) for (const x of files) { try { await api.uploadIncidentMedia({ election: id }, x.blob, x.name); } catch { failed++; } URL.revokeObjectURL(x.url); }
      setMsg((text || "Added. The map and figures now include it.") + (files.length && id ? (failed ? ` ${failed} file(s) did not upload.` : ` ${files.length} file(s) attached.`) : ""));
      setFiles([]);
      setF({ ...f, place: "", title: "", summary: "", deaths: 0, injured: 0, sourceUrl: "" });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 10, alignItems: "end" }}>
      <label style={label}>Date<input type="date" value={f.day} onChange={set("day")} style={field} /></label>
      <label style={{ ...label, gridColumn: "span 2" }}>Kind<select value={f.category} onChange={set("category")} style={field}>{INCIDENT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label style={label}>County<select value={f.county} onChange={set("county")} style={field}>{[...COUNTIES].sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.code} value={c.name}>{c.name}</option>)}</select></label>
      <label style={{ ...label, gridColumn: "span 2" }}>Place<input value={f.place} onChange={set("place")} placeholder="Town, estate, road" style={field} /></label>
      <label style={{ ...label, gridColumn: "span 3" }}>Title<input value={f.title} onChange={set("title")} placeholder="Activist abducted by armed men in Ruai" style={field} /></label>
      <label style={{ ...label, gridColumn: "span 3" }}>Source link<input value={f.sourceUrl} onChange={set("sourceUrl")} placeholder="https://…" style={field} /></label>
      <label style={{ ...label, gridColumn: "span 4" }}>What happened<textarea value={f.summary} onChange={set("summary")} rows={2} placeholder="Who, what, where, by whom; facts as reported" style={{ ...field, resize: "vertical" }} /></label>
      <label style={label}>Killed<input type="number" min={0} value={f.deaths} onChange={set("deaths")} style={field} /></label>
      <label style={label}>Injured<input type="number" min={0} value={f.injured} onChange={set("injured")} style={field} /></label>
      <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={label}>Photos, video or a voice note (optional)</span>
        <PendingList files={files} onRemove={(i) => setFiles((x) => { URL.revokeObjectURL(x[i].url); return x.filter((_, k) => k !== i); })} />
        <MediaPicker onFiles={(fs, errs) => { setFiles((x) => [...x, ...fs].slice(0, 10)); if (errs.length) setMsg(errs.join(" · ")); }} />
      </div>
      <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10, alignItems: "center" }}>
        <button type="button" disabled={busy} onClick={() => void submit()} style={{ background: dark ? "rgba(212,175,55,0.16)" : "var(--text-primary)", color: dark ? "#f3d77a" : "var(--base)", border: dark ? "1px solid rgba(212,175,55,0.6)" : "none", borderRadius: 6, padding: "7px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>{busy ? "Adding…" : "Add incident"}</button>
        <button type="button" onClick={onCancel} style={{ background: "none", border: "none", color: dark ? "#9fb2c8" : "var(--text-muted)", cursor: "pointer", fontSize: 13, fontFamily: "inherit" }}>Close</button>
        {msg && <span style={{ fontSize: 12.5, color: dark ? "#f3d77a" : "var(--signal)" }}>{msg}</span>}
      </div>
    </div>
  );
}
