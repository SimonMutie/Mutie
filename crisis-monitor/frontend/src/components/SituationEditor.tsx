import { useEffect, useState } from "react";
import { api } from "../api";
import { CATEGORIES } from "../categories";

/** The layers drawn from editable records, reloaded after an edit. */
export const SITUATION_LAYERS = ["humanitarian-events", "political-events", "security-events", "hazard-events", "conflict-escalation", "terrorist-attacks"];
export const PINS_CHANGED = "lens:pins-changed";
export const reloadSituationLayers = () => {
  for (const key of SITUATION_LAYERS) window.dispatchEvent(new CustomEvent("lens:reload-layer", { detail: key }));
  window.dispatchEvent(new CustomEvent("lens:reload-waves"));
  // The risk picture (riskMap.tsx) reloads on this.
  window.dispatchEvent(new CustomEvent(PINS_CHANGED));
};
/** The record reference of a non-armed event pin ("sit:" + the row id), from the map point's id, or null. */
export const situationRowId = (pointId: string | undefined | null) => (pointId && pointId.startsWith("sit:") ? pointId.slice(4) : null);
export const situationRef = (pointId: string | undefined | null) => {
  const row = situationRowId(pointId);
  return row ? `sit:${row}` : null;
};

/** Opens the pin editor (shown by LiveIntelView) for any teardrop pin. */
export const EDIT_PIN = "lens:edit-pin";
export interface EditPinDetail {
  ref: string;
  title: string;
  summary?: string | null;
  date?: string | null;
}
export const openPinEditor = (d: EditPinDetail) => window.dispatchEvent(new CustomEvent(EDIT_PIN, { detail: d }));

/** Moves a pin to where it was dropped, after the analyst confirms. */
export async function dropPin(ref: string, title: string, lat: number, lng: number): Promise<boolean> {
  if (!window.confirm(`Move "${title}" here (${lat.toFixed(4)}, ${lng.toFixed(4)})?`)) {
    reloadSituationLayers();
    return false;
  }
  try {
    await api.movePin(ref, { lat, lon: lng });
    reloadSituationLayers();
    return true;
  } catch (e) {
    window.alert((e as Error).message);
    reloadSituationLayers();
    return false;
  }
}
export const dropSituationPin = (rowId: string, title: string, lat: number, lng: number) => dropPin(`sit:${rowId}`, title, lat, lng);

let subcategories: Promise<{ code: string; label: string }[]> | null = null;

/** Admin: correct any teardrop pin — its category, subcategory, date, description and place — or delete it. */
export function PinEditor({ pinRef, summary, date, startOpen = false, onClose }: { pinRef: string; summary?: string | null; date?: string | null; startOpen?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(startOpen);
  const [subs, setSubs] = useState<{ code: string; label: string }[]>([]);
  const [cat, setCat] = useState("");
  const [sub, setSub] = useState("");
  const [text, setText] = useState(summary ?? "");
  const [day, setDay] = useState((date ?? "").slice(0, 10));
  const [place, setPlace] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    subcategories ??= api.getSituationSubcategories().then((r) => r.items).catch(() => []);
    subcategories.then(setSubs);
  }, [open]);
  const btn = { background: "rgba(96,165,250,0.12)", border: "1px solid rgba(96,165,250,0.45)", color: "#bfdbfe", borderRadius: 6, padding: "4px 10px", fontSize: 12, cursor: "pointer" } as const;
  const input = { padding: "4px 7px", fontSize: 12, borderRadius: 5, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(0,0,0,0.3)", color: "inherit", width: "100%", boxSizing: "border-box" } as const;
  const act = (p: Promise<unknown>, done: string, close = false) => {
    setBusy(true);
    setMsg(null);
    p.then(
      () => {
        setBusy(false);
        setMsg({ ok: true, text: done });
        reloadSituationLayers();
        if (close) onClose?.();
      },
      (e: Error) => {
        setBusy(false);
        setMsg({ ok: false, text: e.message });
      }
    );
  };
  if (!open)
    return (
      <div style={{ marginTop: 8 }}>
        {msg && <div style={{ fontSize: 11.5, color: msg.ok ? "#86efac" : "#fca5a5", marginBottom: 4 }}>{msg.text}</div>}
        <button style={btn} onClick={() => setOpen(true)}>Edit, move or delete</button>
        <div style={{ fontSize: 11, color: "#8a93a6", marginTop: 3 }}>Or drag the pin and drop it where it happened.</div>
      </div>
    );
  const shownSubs = subs.filter((s) => !cat || s.code.startsWith(`${cat}-`));
  return (
    <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
      <label>
        Category
        <select style={input} value={cat} onChange={(e) => { setCat(e.target.value); setSub(""); }}>
          <option value="">(unchanged)</option>
          {CATEGORIES.map((c) => (
            <option key={c.code} value={c.code}>{c.label}</option>
          ))}
        </select>
      </label>
      <label>
        Subcategory
        <select style={input} value={sub} onChange={(e) => setSub(e.target.value)}>
          <option value="">(unchanged)</option>
          {shownSubs.map((s) => (
            <option key={s.code} value={s.code}>{s.code} {s.label}</option>
          ))}
        </select>
      </label>
      <label>
        Date
        <input type="date" style={input} value={day} onChange={(e) => setDay(e.target.value)} />
      </label>
      <label>
        What happened (who, what, where, when, why, how)
        <textarea style={{ ...input, minHeight: 90, resize: "vertical" }} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button
        style={btn}
        disabled={busy}
        onClick={() =>
          act(
            api.editPin(pinRef, {
              ...(cat ? { masterCategory: cat } : {}),
              ...(sub ? { incidentType: sub } : {}),
              ...(text.trim() && text.trim() !== (summary ?? "").trim() ? { summary: text.trim() } : {}),
              ...(day && day !== (date ?? "").slice(0, 10) ? { eventDate: day } : {}),
            }),
            "Saved."
          )
        }
      >
        {busy ? "Saving…" : "Save changes"}
      </button>
      <div style={{ display: "flex", gap: 6 }}>
        <input style={input} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Move to a town, or lat, lon" />
        <button style={btn} disabled={busy || !place.trim()} onClick={() => act(api.movePin(pinRef, { place: place.trim() }), `Moved to ${place.trim()}.`)}>
          Move
        </button>
      </div>
      <button
        style={{ ...btn, background: "rgba(255,80,80,0.12)", borderColor: "rgba(255,80,80,0.45)", color: "#fca5a5" }}
        disabled={busy}
        onClick={() => window.confirm("Delete this incident from the map?") && act(api.deletePin(pinRef), "Deleted.", true)}
      >
        Delete incident
      </button>
      {!startOpen && (
        <button style={{ ...btn, background: "transparent", borderColor: "rgba(255,255,255,0.2)", color: "#aaa" }} onClick={() => setOpen(false)}>
          Close
        </button>
      )}
      {msg && <div style={{ fontSize: 11.5, color: msg.ok ? "#86efac" : "#fca5a5" }}>{msg.text}</div>}
    </div>
  );
}

/** Kept for the event pins' panels: the editor for a non-armed event row. */
export function SituationEditor({ rowId, summary, date }: { rowId: string; summary?: string | null; date?: string | null }) {
  return <PinEditor pinRef={`sit:${rowId}`} summary={summary} date={date} />;
}
