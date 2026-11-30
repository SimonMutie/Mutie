import { lazy, Suspense, useCallback, useEffect, useState, type CSSProperties } from "react";
import { api, type Poi } from "../../api";
import { parsePoint } from "../coords";
import { DrawTabs } from "../DrawTabs";
import { fmtKm, RING_COLORS } from "./PoiCharts";

const PoiDashboard = lazy(() => import("./PoiDashboard"));

/**
 * Points of interest on the Live map (Draw → POI): place a point (click the map, type coordinates or use this
 * device's location), name it, choose its rings, and open its dashboard. Turning on alerts keeps a geofence of the
 * chosen ring in step with the point, so the alert channels set in the Fence tab cover it.
 */

const C = { text: "#E8E6E0", muted: "#9B978E", gold: "#D4AF37", border: "rgba(255,255,255,0.12)", red: "#FF5D5D" };
const input: CSSProperties = { width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 12.5, fontFamily: "inherit", background: "rgba(0,0,0,0.35)", color: C.text, border: `1px solid ${C.border}`, borderRadius: 6 };
const btn: CSSProperties = { padding: "5px 10px", fontSize: 11.5, fontFamily: "inherit", cursor: "pointer", background: "rgba(255,255,255,0.06)", color: C.text, border: `1px solid ${C.border}`, borderRadius: 6 };
const primary: CSSProperties = { ...btn, background: "rgba(212,175,55,0.18)", borderColor: C.gold, color: C.gold, fontWeight: 700 };
const label: CSSProperties = { fontSize: 10.5, letterSpacing: "0.07em", textTransform: "uppercase", color: C.muted, fontWeight: 700 };
const PRESETS = [1, 2, 5, 10, 25, 50, 100, 250];
const CATEGORIES = ["Office", "Residence", "Warehouse", "Project site", "Health facility", "School", "Hotel", "Airport", "Border crossing", "Checkpoint", "Camp", "Other"];

export interface PoiRingsDraw {
  lat: number;
  lng: number;
  km: number;
  label: string;
  color: string;
}

type Draft = { id: string | null; name: string; category: string; lat: number | null; lng: number | null; rings: number[]; notes: string; alert_km: number | null };

export default function PoiPanel({ picked, onRings, onFocus }: { picked: { lat: number; lng: number; seq: number } | null; onRings: (r: PoiRingsDraw[]) => void; onFocus: (lat: number, lng: number, km: number) => void }) {
  const [pois, setPois] = useState<Poi[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [coordText, setCoordText] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Poi | null>(null);
  const [customKm, setCustomKm] = useState("");
  const [ringNote, setRingNote] = useState<string | null>(null);

  const load = useCallback(() => {
    api.listPois().then((r) => (setPois(r.pois), setError(null))).catch((e) => setError(e instanceof Error ? e.message : "Could not load your points of interest."));
  }, []);
  useEffect(load, [load]);

  // Every point's rings on the map while this tab is open, the one being edited in gold.
  useEffect(() => {
    const out: PoiRingsDraw[] = [];
    for (const p of pois ?? []) if (p.id !== draft?.id) p.rings.forEach((km, r) => out.push({ lat: p.lat, lng: p.lng, km, label: r === p.rings.length - 1 ? `${p.name} · ${fmtKm(km)}` : fmtKm(km), color: RING_COLORS[Math.min(r + 1, RING_COLORS.length - 1)] }));
    if (draft && draft.lat !== null && draft.lng !== null) draft.rings.forEach((km) => out.push({ lat: draft.lat!, lng: draft.lng!, km, label: fmtKm(km), color: C.gold }));
    onRings(out);
  }, [pois, draft, onRings]);
  useEffect(() => () => onRings([]), [onRings]);

  useEffect(() => {
    if (!picked) return;
    setDraft((d) => (d ? { ...d, lat: picked.lat, lng: picked.lng } : { id: null, name: "", category: "Office", lat: picked.lat, lng: picked.lng, rings: [2, 5, 10], notes: "", alert_km: null }));
    setCoordText(`${picked.lat.toFixed(5)}, ${picked.lng.toFixed(5)}`);
  }, [picked]);

  const startNew = () => {
    setDraft({ id: null, name: "", category: "Office", lat: null, lng: null, rings: [2, 5, 10], notes: "", alert_km: null });
    setCoordText("");
  };
  const startEdit = (p: Poi) => {
    setDraft({ id: p.id, name: p.name, category: p.category, lat: p.lat, lng: p.lng, rings: p.rings, notes: p.notes ?? "", alert_km: p.alert_km });
    setCoordText(`${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`);
    onFocus(p.lat, p.lng, p.rings[p.rings.length - 1]);
  };
  const toggleRing = (km: number) => {
    if (!draft) return;
    const has = draft.rings.includes(km);
    const rings = has ? draft.rings.filter((x) => x !== km) : [...draft.rings, km].sort((a, b) => a - b).slice(0, 6);
    if (!rings.length) return;
    setDraft({ ...draft, rings, alert_km: draft.alert_km && !rings.includes(draft.alert_km) ? null : draft.alert_km });
  };
  const myLocation = () => {
    if (!navigator.geolocation) return setError("This browser cannot share its location.");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        setDraft((d) => ({ ...(d ?? { id: null, name: "", category: "Office", rings: [2, 5, 10], notes: "", alert_km: null }), lat, lng }));
        setCoordText(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
        onFocus(lat, lng, 10);
      },
      () => setError("The location could not be read. Allow location for this site, or click the map instead.")
    );
  };
  const save = async () => {
    if (!draft || draft.lat === null || draft.lng === null) return;
    setBusy(true);
    setError(null);
    try {
      const body = { name: draft.name.trim() || `${draft.lat.toFixed(3)}, ${draft.lng.toFixed(3)}`, category: draft.category, lat: draft.lat, lng: draft.lng, rings: draft.rings, notes: draft.notes.trim() || null, alert_km: draft.alert_km };
      if (draft.id) await api.updatePoi(draft.id, body);
      else await api.createPoi(body);
      setDraft(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the point.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async (p: Poi) => {
    if (!window.confirm(`Delete "${p.name}"? Its alerts stop too.`)) return;
    await api.deletePoi(p.id).catch(() => undefined);
    load();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, color: C.text, fontSize: 12.5 }}>
      <DrawTabs />
      <div style={{ color: C.muted, lineHeight: 1.45 }}>A place you care about, with rings around it. Its dashboard breaks down every incident nearby by ring, kind and toll.</div>
      {error && <div style={{ color: C.red }}>{error}</div>}

      {draft ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: 8, border: `1px solid ${C.gold}55`, background: "rgba(212,175,55,0.05)" }}>
          <div style={label}>{draft.id ? "Edit point" : "New point"}</div>
          <input style={input} placeholder="Name (e.g. Nairobi office)" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={80} />
          <select style={input} value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              style={input}
              placeholder="Click the map, or type lat, lng"
              value={coordText}
              onChange={(e) => {
                setCoordText(e.target.value);
                const p = parsePoint(e.target.value);
                if (p) setDraft({ ...draft, lat: p.lat, lng: p.lng });
              }}
            />
            <button style={btn} onClick={myLocation} title="Use this device's location">📍</button>
          </div>
          <div style={label}>Rings</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {[...new Set([...PRESETS, ...draft.rings])].sort((a, b) => a - b).map((km) => (
              <button key={km} onClick={() => toggleRing(km)} aria-pressed={draft.rings.includes(km)} style={{ ...btn, padding: "3px 9px", ...(draft.rings.includes(km) ? { borderColor: C.gold, color: C.gold, background: "rgba(212,175,55,0.15)" } : {}) }}>{fmtKm(km)}</button>
            ))}
            <form onSubmit={(e) => { e.preventDefault(); const v = Number(customKm); setRingNote(null); if (v > 0 && v <= 1000) { if (draft.rings.length >= 6 && !draft.rings.includes(v)) setRingNote("Up to six rings: untick one first."); else toggleRing(Math.round(v * 10) / 10); } else setRingNote("Rings go from 0.1 km up to 1,000 km."); setCustomKm(""); }}>
              <input value={customKm} onChange={(e) => setCustomKm(e.target.value)} placeholder="+ km" inputMode="decimal" title="Type any distance up to 1,000 km and press Enter" style={{ ...input, width: 60, padding: "3px 6px" }} />
            </form>
          </div>
          {ringNote ? <div style={{ color: C.red, fontSize: 11 }}>{ringNote}</div> : <div style={{ color: C.muted, fontSize: 11 }}>Type any distance up to 1,000 km in "+ km" and press Enter.</div>}
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={label}>Alert me</span>
            <select style={input} value={draft.alert_km ?? ""} onChange={(e) => setDraft({ ...draft, alert_km: e.target.value ? Number(e.target.value) : null })}>
              <option value="">No alerts (dashboard only)</option>
              {draft.rings.map((km) => <option key={km} value={km}>When something happens within {fmtKm(km)}</option>)}
            </select>
          </label>
          {draft.alert_km && <div style={{ color: C.muted, fontSize: 11 }}>Alerts go to the channels you set in the Fence tab (this device, email, Signal), for "{draft.name || "this point"} (point of interest)".</div>}
          <textarea style={{ ...input, minHeight: 44, resize: "vertical" }} placeholder="Notes (optional)" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} maxLength={1000} />
          <div style={{ display: "flex", gap: 6 }}>
            <button style={primary} disabled={busy || draft.lat === null} onClick={save}>{busy ? "Saving…" : draft.id ? "Save" : "Add point"}</button>
            <button style={btn} onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button style={primary} onClick={startNew}>+ New point of interest</button>
      )}

      <div style={label}>Your points ({pois?.length ?? 0})</div>
      {pois === null ? (
        <div style={{ color: C.muted }}>Loading…</div>
      ) : pois.length === 0 ? (
        <div style={{ color: C.muted }}>None yet. Add one, then click the map to place it.</div>
      ) : (
        pois.map((p) => (
          <div key={p.id} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
              <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={p.name}>{p.name}</b>
              <span style={{ fontSize: 10.5, color: C.muted }}>{p.category}</span>
            </div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
              {p.rings.map((km, r) => <span key={km} style={{ fontSize: 10.5, padding: "1px 7px", borderRadius: 9, background: RING_COLORS[Math.min(r + 1, RING_COLORS.length - 1)], color: "#fff" }}>{fmtKm(km)}</span>)}
              {p.alert_km && <span style={{ fontSize: 10.5, color: C.gold }}>🔔 {fmtKm(p.alert_km)}</span>}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button style={primary} onClick={() => setOpen(p)}>Dashboard</button>
              <button style={btn} onClick={() => onFocus(p.lat, p.lng, p.rings[p.rings.length - 1])}>Show</button>
              <button style={btn} onClick={() => startEdit(p)}>Edit</button>
              <button style={{ ...btn, color: C.red }} onClick={() => remove(p)}>Delete</button>
            </div>
          </div>
        ))
      )}
      {open && (
        <Suspense fallback={null}>
          <PoiDashboard poi={open} onClose={() => (setOpen(null), load())} />
        </Suspense>
      )}
    </div>
  );
}
