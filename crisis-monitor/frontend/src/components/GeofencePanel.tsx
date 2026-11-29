import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { api, type Geofence, type GeofenceHit } from "../api";
import AlertDeliveryPanel from "./AlertDeliveryPanel";
import { parsePoint } from "./coords";

/**
 * Geofences: pick a point (click the map, type coordinates, or use this device's location), set a distance, and
 * get alerts on this device, by email or on Signal when anything happens inside the circle. The circles are drawn
 * on the map while this panel is open.
 */

const C = { text: "#E8E6E0", muted: "#9B978E", faint: "#6f6c64", gold: "#D4AF37", border: "rgba(255,255,255,0.12)", raised: "rgba(255,255,255,0.04)", red: "#FF3D3D", orange: "#FF9500", green: "#00E676", cyan: "#3fd0ff" };
const LEVEL_COLOR: Record<string, string> = { critical: C.red, elevated: C.orange, watch: "#ffd54a", hybrid: C.cyan };

/** The delivery panel is styled for the light pages; these give it the map's dark colours. */
const DARK_VARS = {
  "--text-primary": C.text,
  "--text-muted": C.muted,
  "--text-faint": C.faint,
  "--border": "rgba(255,255,255,0.18)",
  "--border-soft": C.border,
  "--panel": "rgba(12,15,26,0.95)",
  "--panel-raised": C.raised,
  "--positive": C.green,
  "--elevated": C.orange,
  "--critical": C.red,
  "--signal": C.gold,
  "--signal-dim": "rgba(212,175,55,0.16)",
  color: C.text,
} as CSSProperties;

const input: CSSProperties = { width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 12.5, fontFamily: "inherit", background: "rgba(0,0,0,0.35)", color: C.text, border: `1px solid ${C.border}`, borderRadius: 6 };
const btn: CSSProperties = { padding: "5px 10px", fontSize: 11.5, fontFamily: "inherit", cursor: "pointer", background: "rgba(255,255,255,0.06)", color: C.text, border: `1px solid ${C.border}`, borderRadius: 6 };
const primary: CSSProperties = { ...btn, background: "rgba(212,175,55,0.18)", borderColor: C.gold, color: C.gold, fontWeight: 700 };
const label: CSSProperties = { fontSize: 10.5, letterSpacing: "0.07em", textTransform: "uppercase", color: C.muted, fontWeight: 700 };

// The distance slider runs on a log scale from 100 m to 1,000 km.
const MIN_KM = 0.1;
const MAX_KM = 1000;
const toSlider = (km: number) => Math.round((Math.log10(km / MIN_KM) / Math.log10(MAX_KM / MIN_KM)) * 1000);
const fromSlider = (v: number) => {
  const km = MIN_KM * 10 ** ((v / 1000) * Math.log10(MAX_KM / MIN_KM));
  return km < 1 ? Math.round(km * 20) / 20 : km < 10 ? Math.round(km * 2) / 2 : km < 100 ? Math.round(km) : Math.round(km / 5) * 5;
};
export const fmtFenceKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : km < 10 ? `${km.toFixed(1).replace(/\.0$/, "")} km` : `${Math.round(km).toLocaleString()} km`);

export interface FenceDraft { lat: number; lng: number; radius_km: number }

export default function GeofencePanel({
  picked,
  onDraft,
  onFences,
  onFocus,
}: {
  /** The last point clicked on the map while this panel is open. */
  picked: { lat: number; lng: number; seq: number } | null;
  /** The circle being drawn or edited, for the map to show; null when there is none. */
  onDraft: (d: FenceDraft | null) => void;
  /** The saved fences, for the map to draw. */
  onFences: (f: Geofence[]) => void;
  onFocus: (lat: number, lng: number, km: number) => void;
}) {
  const [fences, setFences] = useState<Geofence[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; name: string; lat: number | null; lng: number | null; radius_km: number } | null>(null);
  const [coordText, setCoordText] = useState("");
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<GeofenceHit[] | null>(null);

  const load = useCallback(() => {
    api
      .listGeofences()
      .then((r) => (setFences(r.geofences), setError(null)))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load your geofences."));
  }, []);
  useEffect(load, [load]);
  useEffect(() => onFences(fences ?? []), [fences, onFences]);

  // A click on the map sets the centre of the fence being drawn, or starts a new one.
  useEffect(() => {
    if (!picked) return;
    setEditing((e) => (e ? { ...e, lat: picked.lat, lng: picked.lng } : { id: null, name: "", lat: picked.lat, lng: picked.lng, radius_km: 10 }));
    setCoordText(`${picked.lat.toFixed(5)}, ${picked.lng.toFixed(5)}`);
  }, [picked]);

  useEffect(() => {
    onDraft(editing && editing.lat !== null && editing.lng !== null ? { lat: editing.lat, lng: editing.lng, radius_km: editing.radius_km } : null);
  }, [editing, onDraft]);
  useEffect(() => () => onDraft(null), [onDraft]);

  const current = useMemo(() => fences?.find((f) => f.id === selected) ?? null, [fences, selected]);
  useEffect(() => {
    setHits(null);
    if (!current) return;
    let live = true;
    api.getGeofenceHits(current.id).then((r) => live && setHits(r.hits)).catch(() => live && setHits([]));
    return () => { live = false; };
  }, [current]);

  function startNew() {
    setSelected(null);
    setEditing({ id: null, name: "", lat: null, lng: null, radius_km: 10 });
    setCoordText("");
  }
  function startEdit(f: Geofence) {
    setEditing({ id: f.id, name: f.name, lat: f.lat, lng: f.lng, radius_km: f.radius_km });
    setCoordText(`${f.lat.toFixed(5)}, ${f.lng.toFixed(5)}`);
  }
  function typed(text: string) {
    setCoordText(text);
    const p = parsePoint(text);
    if (p && editing) setEditing({ ...editing, lat: p.lat, lng: p.lng });
  }
  function useMyLocation() {
    if (!navigator.geolocation) return setError("This browser cannot share its location.");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setEditing((e) => ({ ...(e ?? { id: null, name: "", radius_km: 10 }), lat, lng }));
        setCoordText(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
        onFocus(lat, lng, 10);
      },
      () => setError("The location could not be read. Allow location for this site, or click the map instead.")
    );
  }

  async function save() {
    if (!editing || editing.lat === null || editing.lng === null) return;
    const name = editing.name.trim() || `${editing.lat.toFixed(3)}, ${editing.lng.toFixed(3)}`;
    setBusy(true);
    setError(null);
    try {
      const body = { name, lat: editing.lat, lng: editing.lng, radius_km: editing.radius_km };
      const f = editing.id ? await api.updateGeofence(editing.id, body) : await api.createGeofence(body);
      setEditing(null);
      setSelected(f.id);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the geofence.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(f: Geofence) {
    if (!window.confirm(`Delete the geofence "${f.name}" and its alerts?`)) return;
    try {
      await api.deleteGeofence(f.id);
      if (selected === f.id) setSelected(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete it.");
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, color: C.text, fontSize: 12.5 }}>
      <div style={{ color: C.muted, lineHeight: 1.5 }}>
        Watch an area: choose a point and a distance, and get an alert when an incident or hybrid activity is reported inside it, with how far from the point and in which direction it happened.
      </div>
      {error && <div style={{ color: C.red }}>{error}</div>}

      {editing ? (
        <div style={{ border: `1px solid ${C.gold}`, borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 8, background: "rgba(212,175,55,0.05)" }}>
          <div style={label}>{editing.id ? "Edit geofence" : "New geofence"}</div>
          <input style={input} placeholder="Name, e.g. Nairobi office" value={editing.name} maxLength={80} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
          <div>
            <div style={{ ...label, marginBottom: 4 }}>Centre</div>
            <input style={input} placeholder="Click the map, or type -1.2864, 36.8172 or an MGRS grid" value={coordText} onChange={(e) => typed(e.target.value)} />
            <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
              <button type="button" style={btn} onClick={useMyLocation}>Use my location</button>
              <span style={{ color: editing.lat === null ? C.orange : C.faint, fontSize: 11.5 }}>{editing.lat === null ? "Click the map to place the centre." : "Click the map again to move it."}</span>
            </div>
          </div>
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
              <span style={label}>Alert within</span>
              <span style={{ fontWeight: 700, color: C.gold }}>{fmtFenceKm(editing.radius_km)}</span>
            </div>
            <input type="range" min={0} max={1000} value={toSlider(editing.radius_km)} onChange={(e) => setEditing({ ...editing, radius_km: fromSlider(Number(e.target.value)) })} style={{ width: "100%" }} aria-label="Distance" />
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
              {[0.5, 1, 5, 10, 25, 50, 100, 250].map((km) => (
                <button key={km} type="button" style={{ ...btn, padding: "2px 7px", fontSize: 10.5, borderColor: editing.radius_km === km ? C.gold : C.border }} onClick={() => setEditing({ ...editing, radius_km: km })}>
                  {fmtFenceKm(km)}
                </button>
              ))}
              <input
                type="number"
                min={MIN_KM}
                max={MAX_KM}
                step="any"
                value={editing.radius_km}
                onChange={(e) => { const v = Number(e.target.value); if (v >= MIN_KM && v <= MAX_KM) setEditing({ ...editing, radius_km: v }); }}
                style={{ ...input, width: 80, padding: "2px 6px" }}
                aria-label="Distance in km"
              />
              <span style={{ color: C.faint, alignSelf: "center" }}>km</span>
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" style={primary} disabled={busy || editing.lat === null} onClick={save}>{busy ? "Saving…" : editing.id ? "Save changes" : "Save geofence"}</button>
            <button type="button" style={btn} onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div><button type="button" style={primary} onClick={startNew}>+ New geofence</button></div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={label}>Your geofences</div>
        {fences === null && <div style={{ color: C.faint }}>Loading…</div>}
        {fences?.length === 0 && <div style={{ color: C.faint }}>None yet.</div>}
        {fences?.map((f) => {
          const on = f.id === selected;
          return (
            <div key={f.id} style={{ border: `1px solid ${on ? C.gold : C.border}`, borderRadius: 8, padding: "7px 9px", background: on ? "rgba(212,175,55,0.07)" : C.raised }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  onClick={() => { setSelected(on ? null : f.id); if (!on) onFocus(f.lat, f.lng, f.radius_km); }}
                  style={{ flex: 1, textAlign: "left", background: "none", border: "none", color: C.text, cursor: "pointer", padding: 0, fontFamily: "inherit" }}
                >
                  <div style={{ fontWeight: 700 }}>{f.name}</div>
                  <div style={{ color: C.muted, fontSize: 11.5 }}>{fmtFenceKm(f.radius_km)} around {f.lat.toFixed(4)}, {f.lng.toFixed(4)}</div>
                </button>
                <button type="button" style={{ ...btn, padding: "2px 7px" }} onClick={() => startEdit(f)}>Edit</button>
                <button type="button" style={{ ...btn, padding: "2px 7px", color: C.red }} onClick={() => void remove(f)}>Delete</button>
              </div>
            </div>
          );
        })}
      </div>

      {current && (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <div style={label}>Inside {current.name} now</div>
            {hits === null && <div style={{ color: C.faint }}>Checking…</div>}
            {hits?.length === 0 && <div style={{ color: C.faint }}>Nothing active inside it at the moment.</div>}
            {hits?.slice(0, 30).map((h) => (
              <button
                key={`${h.kind}-${h.id}`}
                type="button"
                onClick={() => onFocus(h.lat, h.lng, Math.max(2, current.radius_km / 4))}
                style={{ textAlign: "left", background: C.raised, border: `1px solid ${C.border}`, borderLeft: `3px solid ${LEVEL_COLOR[h.level] ?? C.muted}`, borderRadius: 6, padding: "5px 8px", color: C.text, cursor: "pointer", fontFamily: "inherit" }}
              >
                <div style={{ fontSize: 10.5, color: LEVEL_COLOR[h.level] ?? C.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  {h.level === "hybrid" ? "Hybrid" : h.level} · {fmtFenceKm(h.distance_km)} {h.direction}{h.approximate ? " (approx.)" : ""}
                </div>
                <div style={{ fontSize: 12 }}>{h.title}</div>
                {(h.place || h.date) && <div style={{ fontSize: 11, color: C.faint }}>{[h.place, h.date?.slice(0, 10)].filter(Boolean).join(" · ")}</div>}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={label}>Alerts for {current.name}</div>
            <div style={DARK_VARS}>
              <AlertDeliveryPanel key={current.id} target={{ scope: "geofence", fenceId: current.id, label: current.name }} compact />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
