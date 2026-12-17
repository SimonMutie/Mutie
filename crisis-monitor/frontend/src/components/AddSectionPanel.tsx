import { useState } from "react";

/**
 * Adds a section to a report from the analyst's prompt: a topic analysed, an infographic, or both. The report's
 * route writes it from the report's own material; it lands before the outlook and behaves like any other section.
 */
export default function AddSectionPanel({ onAdd, onClose }: { onAdd: (prompt: string, mode: "analysis" | "infographic" | "both") => Promise<string>; onClose: () => void }) {
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<"analysis" | "infographic" | "both">("analysis");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const chip = (on: boolean): React.CSSProperties => ({ background: on ? "#c9a227" : "transparent", color: on ? "#0b1220" : "#c9d1dd", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 6, padding: "4px 10px", fontSize: 12, cursor: "pointer", fontWeight: on ? 700 : 500 });
  return (
    <div style={{ padding: "10px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", background: "#0b1220", display: "flex", flexDirection: "column", gap: 8, color: "#c9d1dd" }}>
      <span style={{ fontSize: 11, letterSpacing: "0.12em", fontWeight: 700, color: "#8b93a3" }}>ADD A SECTION · WHAT SHOULD IT COVER?</span>
      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} placeholder="e.g. An analysis of how the fighting around the capital affects aid access; or: an infographic of incidents by region and kind" style={{ width: "100%", background: "#0f172a", color: "#e6e9ef", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 6, padding: 8, fontSize: 13, fontFamily: "inherit" }} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {(["analysis", "infographic", "both"] as const).map((m) => (
          <button key={m} style={chip(mode === m)} onClick={() => setMode(m)}>{m === "analysis" ? "Written analysis" : m === "infographic" ? "Infographic" : "Analysis with infographic"}</button>
        ))}
        {note && <span style={{ fontSize: 12, color: "#f3d77a" }}>{note}</span>}
        <button style={{ ...chip(false), marginLeft: "auto" }} onClick={onClose}>Cancel</button>
        <button
          style={{ ...chip(true) }}
          disabled={prompt.trim().length < 8 || busy}
          onClick={async () => {
            setBusy(true);
            setNote("Writing the section from the report's material…");
            try {
              const title = await onAdd(prompt.trim(), mode);
              setNote(`Added “${title}” before the outlook.`);
              setPrompt("");
              onClose();
            } catch (e) {
              setNote(e instanceof Error ? e.message : String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Writing…" : "Write and add the section"}
        </button>
      </div>
    </div>
  );
}
