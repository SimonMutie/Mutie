import { useRef, useState } from "react";
import type { AiCommandResult } from "../api";

/**
 * The AI command for the review table: an instruction in any words, run over the rows in scope. Preview shows what
 * would change on a sample of rows; Apply runs it over every row in scope, a few rows per request, with progress
 * and a Stop button. Coding uses the Afrilens taxonomy unless another written taxonomy is chosen.
 */

export interface AiCommandProps {
  taxonomies: string[];
  run: (a: { prompt: string; rowIds: string[]; taxonomy: string | null; apply: boolean }) => Promise<AiCommandResult>;
  onApplied: () => Promise<void> | void;
  /** Every row in scope that can be changed (unlocked), in grid order. */
  scopeIds: string[];
  filtersOn: boolean;
  visibleOnly: boolean;
  onVisibleOnly: (v: boolean) => void;
  unsavedCount: number;
}

/** How many rows one request reads (the server's limit); Apply sends the rows in scope in runs of this size. */
const PER_RUN = 6;

const btn = { padding: "5px 11px", fontSize: 12, cursor: "pointer", border: "1px solid #bbb", background: "#f6f6f6", borderRadius: 4 } as const;
const KIND_LABEL: Record<string, string> = { update: "Update", insert: "Update + new rows", reject: "Reject", none: "No change" };
const KIND_COLOR: Record<string, string> = { update: "#166534", insert: "#166534", reject: "#991b1b", none: "#6b7280" };

export default function AiCommandPanel(p: AiCommandProps) {
  const [prompt, setPrompt] = useState("");
  const [taxonomy, setTaxonomy] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AiCommandResult | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; updated: number; inserted: number; rejected: number; skipped: number } | null>(null);
  const stop = useRef(false);

  const sample = p.scopeIds.slice(0, PER_RUN);
  const all = p.scopeIds;

  async function preview() {
    setMsg(null);
    if (!prompt.trim()) return setMsg("Say what you want done.");
    if (sample.length === 0) return setMsg("No rows are in scope.");
    setBusy(true);
    try {
      const r = await p.run({ prompt, rowIds: sample, taxonomy: taxonomy || null, apply: false });
      if (r.error) {
        setMsg(r.error);
        setResult(null);
        return;
      }
      setResult(r);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "The AI command did not run.");
    } finally {
      setBusy(false);
    }
  }

  /** Runs the instruction over every row in scope, PER_RUN rows at a time, and writes as it goes. */
  async function applyAll() {
    setMsg(null);
    if (!prompt.trim()) return setMsg("Say what you want done.");
    if (all.length === 0) return setMsg("No rows are in scope.");
    if (p.unsavedCount > 0) return setMsg("Save your unsaved changes first, so the AI does not overwrite them.");
    if (!window.confirm(`Run this on ${all.length} row${all.length === 1 ? "" : "s"} and save the changes? It writes straight to the review table and cannot be undone from the grid.`)) return;
    stop.current = false;
    setBusy(true);
    setResult(null);
    const t = { done: 0, total: all.length, updated: 0, inserted: 0, rejected: 0, skipped: 0 };
    setProgress({ ...t });
    const failed: string[] = [];
    try {
      for (let i = 0; i < all.length && !stop.current; i += PER_RUN) {
        const chunk = all.slice(i, i + PER_RUN);
        let r: AiCommandResult | null = null;
        for (let attempt = 0; attempt < 2 && !r; attempt++) r = await p.run({ prompt, rowIds: chunk, taxonomy: taxonomy || null, apply: true }).catch(() => null);
        if (!r || r.error) {
          if (r?.error) return setMsg(r.error);
          failed.push(...chunk);
        } else {
          t.updated += r.updated;
          t.inserted += r.inserted;
          t.rejected += r.rejected;
          for (const it of r.plan) if (/did not answer/.test(it.note)) failed.push(it.rowId);
        }
        t.done = Math.min(all.length, i + chunk.length);
        t.skipped = failed.length;
        setProgress({ ...t });
      }
      await p.onApplied();
      setMsg(
        `${stop.current ? "Stopped" : "Done"}: ${t.done} of ${t.total} rows read · ${t.updated} updated · ${t.inserted} new row${t.inserted === 1 ? "" : "s"} · ${t.rejected} rejected` +
          (failed.length ? ` · ${failed.length} got no answer (run again: rows already done are quick to pass over).` : "."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ margin: "0 0 8px", padding: "8px 10px", border: "1px solid var(--border-soft, #ddd)", borderRadius: 8, background: "var(--panel, #fff)", fontSize: 12.5 }}>
      <textarea
        value={prompt}
        onChange={(e) => { setPrompt(e.target.value); setResult(null); }}
        rows={3}
        placeholder="Say what to do, in any words. e.g. Read each article. If it is a security or conflict incident, code its country, city, sector, actor and tactic from the taxonomy. If it reports more than one incident, add each one as its own row."
        aria-label="AI instruction"
        style={{ width: "100%", boxSizing: "border-box", padding: "6px 9px", fontSize: 13, border: "1px solid var(--border, #ccc)", borderRadius: 6, background: "transparent", color: "inherit", resize: "vertical" }}
      />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 6 }}>
        <select value={taxonomy} onChange={(e) => { setTaxonomy(e.target.value); setResult(null); }} aria-label="Taxonomy" style={{ fontSize: 12, padding: 4 }}>
          <option value="">Afrilens taxonomy (default)</option>
          {p.taxonomies.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <button type="button" style={btn} disabled={busy || !prompt.trim()} onClick={() => void preview()}>{busy && !progress ? "Working…" : `Preview on ${sample.length} row${sample.length === 1 ? "" : "s"}`}</button>
        <button type="button" style={{ ...btn, background: prompt.trim() && all.length ? "#166534" : "#f6f6f6", color: prompt.trim() && all.length ? "#fff" : "inherit" }} disabled={busy || !prompt.trim() || !all.length} onClick={() => void applyAll()}>
          Run and save on all {all.length} row{all.length === 1 ? "" : "s"}
        </button>
        {busy && progress && <button type="button" style={btn} onClick={() => { stop.current = true; }}>Stop</button>}
        {progress && busy && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 140, height: 6, background: "#e5e7eb", borderRadius: 3, overflow: "hidden" }}>
              <span style={{ display: "block", height: "100%", width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`, background: "#166534" }} />
            </span>
            {progress.done}/{progress.total} · {progress.updated} updated
          </span>
        )}
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 6, color: "var(--text-muted, #555)" }}>
        <input type="checkbox" checked={p.visibleOnly} disabled={!p.filtersOn} onChange={(e) => { p.onVisibleOnly(e.target.checked); setResult(null); }} />
        {p.filtersOn ? "Only the rows I can see" : "All rows (no filters are on)"}
      </label>
      <div style={{ marginTop: 4, color: "var(--text-faint, #888)" }}>
        {all.length} row{all.length === 1 ? "" : "s"} in scope. Preview shows what would change on the first {sample.length}; nothing is saved until you press Run and save. Rows are only rejected when the instruction asks for it. Examples: “Fill sector, operation, tactic and severity from the taxonomy”, “Fill every location level from the narrative”, “Set the actor to INTERNAL SECURITY FORCES where police made arrests”, “Read each article and fill everything that is blank”, “Reject rows that are not incidents”.
      </div>

      {msg && <div role="status" style={{ marginTop: 6, color: "#b91c1c" }}>{msg}</div>}
      {result && (
        <div style={{ marginTop: 8 }}>
          <div style={{ marginBottom: 4 }}>
            <b>Preview:</b> {result.rows_seen} read · {result.updated} to update · {result.inserted} new row{result.inserted === 1 ? "" : "s"} · {result.rejected} to reject
          </div>
          {result.warnings.map((w, i) => (
            <div key={i} style={{ color: "#92400e", marginBottom: 2 }}>{w}</div>
          ))}
          <ul style={{ margin: "6px 0 0", paddingLeft: 0, listStyle: "none", maxHeight: 280, overflowY: "auto" }}>
            {result.plan.slice(0, 100).map((it) => (
              <li key={it.rowId} style={{ padding: "6px 0", borderTop: "1px solid var(--border-soft, #eee)" }}>
                <span style={{ fontWeight: 700, color: KIND_COLOR[it.kind] }}>{KIND_LABEL[it.kind]}</span>{" "}
                <span>{it.note}</span>
                {it.changes.length > 0 && (
                  <div style={{ marginTop: 2, paddingLeft: 10, fontFamily: "ui-monospace, Menlo, monospace", fontSize: 11.5 }}>
                    {it.changes.map((c) => (
                      <div key={c.field}>
                        <b>{c.field}</b>: {c.before ? <s style={{ color: "#888" }}>{c.before}</s> : <i style={{ color: "#888" }}>empty</i>} → {c.after}
                      </div>
                    ))}
                  </div>
                )}
                {it.inserts.map((n, k) => (
                  <div key={k} style={{ marginTop: 2, paddingLeft: 10, fontSize: 11.5 }}>
                    + new row: {Object.entries(n.fields).map(([f, v]) => `${f} = ${v}`).join(" · ")}
                  </div>
                ))}
              </li>
            ))}
          </ul>
          {result.plan.length > 100 && <div style={{ color: "var(--text-faint, #888)" }}>Showing the first 100 of {result.plan.length} rows.</div>}
        </div>
      )}
      <div style={{ marginTop: 8, color: "var(--text-faint, #888)" }}>
        Applied changes are saved on the server straight away, so they are not in the Undo list. Use the review table to correct any row afterwards.
      </div>
    </div>
  );
}
