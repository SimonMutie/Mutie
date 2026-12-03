import { useEffect, useMemo, useRef, useState } from "react";
import { GeoJSON, useMap } from "react-leaflet";
import L, { circleMarker } from "leaflet";
import { GROUP_ORDER, LAYER_DEFS, type GlobePoint, type LayerDef, type LayerGroup } from "./liveLayerDefs";
import { useRainViewer, WeatherTiles } from "./WeatherTiles";
import { loadDataset, type MapTilerDataset } from "./globeExtras";
import { maptilerExtras, useMapTilerKey } from "../mapProvider";

/**
 * The Live OSINT map's layers for any other flat map (Trends & Patterns, dashboards): the same data layers, drawn
 * from the same definitions (liveLayerDefs.tsx), plus the rain radar and infrared clouds and the admin's MapTiler
 * datasets. A choice is a list of keys: a layer's key, "ds:<dataset id>" for a dataset.
 *
 *   useLiveLayers     loads and refreshes the chosen layers (each once a minute)
 *   LiveLayersOverlay draws them inside a react-leaflet map, on one canvas so thousands of points stay fast
 *   LiveLayersPicker  the grouped, searchable list to choose them, with counts
 */

/** Layers the Live map draws from its own state rather than points, or that duplicate the host map's incidents. */
const NOT_HERE = new Set(["active-conflicts", "my-incidents"]);
const WEATHER = new Set(["rain-radar", "live-clouds"]);
export const KIT_LAYERS: LayerDef[] = LAYER_DEFS.filter((d) => !NOT_HERE.has(d.key));
const POLL_MS = 60_000;
/** Most points drawn per layer (satellites and aircraft can run to tens of thousands). */
const MAX_POINTS = 12_000;

export interface KitLayerState {
  points: GlobePoint[] | null;
  loading: boolean;
  error: string | null;
}

/**
 * Every layer's last points, shared by all maps on the page: a layer switched on again (here or on another map)
 * appears at once from what was loaded, and is fetched again only when it is more than a minute old. A layer being
 * fetched is fetched once, however many maps ask for it.
 */
const layerCache = new Map<string, { points: GlobePoint[]; at: number }>();
const inFlight = new Map<string, Promise<GlobePoint[]>>();
function fetchLayer(d: LayerDef): Promise<GlobePoint[]> {
  const running = inFlight.get(d.key);
  if (running) return running;
  const p = d
    .fetcher()
    .then((points) => {
      layerCache.set(d.key, { points, at: Date.now() });
      return points;
    })
    .finally(() => inFlight.delete(d.key));
  inFlight.set(d.key, p);
  return p;
}

/** Loads the chosen layers and keeps them fresh; layers no longer chosen are dropped. Switching one on fetches only
 *  that one, and shows its last points straight away while it does. */
export function useLiveLayers(keys: string[]): Record<string, KitLayerState> {
  const [state, setState] = useState<Record<string, KitLayerState>>(() =>
    Object.fromEntries(keys.filter((k) => layerCache.has(k)).map((k) => [k, { points: layerCache.get(k)!.points, loading: false, error: null }]))
  );
  const wanted = useMemo(() => KIT_LAYERS.filter((d) => keys.includes(d.key) && !WEATHER.has(d.key)), [keys]);
  const sig = wanted.map((d) => d.key).sort().join(",");
  useEffect(() => {
    let live = true;
    const load = (d: LayerDef, force: boolean) => {
      const hit = layerCache.get(d.key);
      if (hit && !force && Date.now() - hit.at < POLL_MS) {
        setState((s) => (s[d.key]?.points === hit.points ? s : { ...s, [d.key]: { points: hit.points, loading: false, error: null } }));
        return;
      }
      setState((s) => ({ ...s, [d.key]: { points: s[d.key]?.points ?? hit?.points ?? null, loading: true, error: null } }));
      fetchLayer(d)
        .then((points) => live && setState((s) => ({ ...s, [d.key]: { points, loading: false, error: null } })))
        .catch((e) => live && setState((s) => ({ ...s, [d.key]: { points: s[d.key]?.points ?? null, loading: false, error: e instanceof Error ? e.message : "Unavailable" } })));
    };
    // Layers already showing keep their points; only new or stale ones are fetched.
    wanted.forEach((d) => load(d, false));
    const id = setInterval(() => wanted.forEach((d) => load(d, true)), POLL_MS);
    setState((s) => Object.fromEntries(Object.entries(s).filter(([k]) => wanted.some((d) => d.key === k))));
    return () => {
      live = false;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return state;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
function popupHtml(p: GlobePoint): string {
  const when = p.time ? new Date(p.time) : null;
  const time = when && !Number.isNaN(when.getTime()) ? when.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  return `<div style="font-size:12.5px;line-height:1.45;max-width:280px"><div style="font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:${p.color};filter:brightness(.8)">${esc(p.layerKey)}</div><div style="font-weight:700;margin:2px 0">${esc(p.title)}</div>${
    p.subtitle ? `<div style="color:#444">${esc(p.subtitle.slice(0, 400))}</div>` : ""
  }${time ? `<div style="color:#777;font-size:11px;margin-top:3px">${esc(time)}</div>` : ""}${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noreferrer" style="font-size:11.5px">Source ↗</a>` : ""}</div>`;
}

/** One layer's points, drawn straight onto the map's canvas. */
function PointsLayer({ points }: { points: GlobePoint[] }) {
  const map = useMap();
  const renderer = useRef(L.canvas({ padding: 0.3 }));
  useEffect(() => {
    // One group with one hover and one click handler, not a tooltip and a popup per point: a layer of thousands of
    // points then draws as soon as its data is there.
    const group = L.featureGroup();
    const pointOf = new WeakMap<L.Layer, GlobePoint>();
    for (const p of points.slice(0, MAX_POINTS)) {
      // A feed without a size still draws, at the middle size.
      const r = Number.isFinite(p.size) ? Math.max(3, Math.min(9, 2.5 + p.size * 22)) : 5;
      const m = circleMarker([p.lat, p.lng], { renderer: renderer.current, radius: r, color: "rgba(0,0,0,0.55)", weight: 0.8, fillColor: p.color, fillOpacity: 0.9 });
      pointOf.set(m, p);
      group.addLayer(m);
    }
    group.on("mouseover", (e: L.LeafletMouseEvent) => {
      const m = e.propagatedFrom as L.CircleMarker;
      const p = pointOf.get(m);
      // The point's details on hover (the same as its popup), not just its title.
      if (p && !m.getTooltip()) m.bindTooltip(popupHtml(p), { sticky: true, direction: "top", opacity: 0.97, className: "lens-point-tip" }).openTooltip(e.latlng);
    });
    group.on("click", (e: L.LeafletMouseEvent) => {
      const p = pointOf.get(e.propagatedFrom as L.Layer);
      if (p) L.popup({ maxWidth: 300 }).setLatLng([p.lat, p.lng]).setContent(popupHtml(p)).openOn(map);
    });
    group.addTo(map);
    return () => {
      group.remove();
    };
  }, [map, points]);
  return null;
}

function DatasetLayer({ dataset }: { dataset: MapTilerDataset }) {
  const [fc, setFc] = useState<GeoJSON.FeatureCollection | null>(null);
  useEffect(() => {
    let live = true;
    loadDataset(dataset.id).then((d) => live && setFc(d), () => undefined);
    return () => {
      live = false;
    };
  }, [dataset.id]);
  if (!fc) return null;
  return (
    <GeoJSON
      key={dataset.color}
      data={fc}
      style={{ color: dataset.color, weight: 1.6, fillColor: dataset.color, fillOpacity: 0.22 }}
      pointToLayer={(_f, latlng) => circleMarker(latlng, { radius: 4.5, color: "rgba(0,0,0,0.45)", weight: 1, fillColor: dataset.color, fillOpacity: 0.95 })}
      onEachFeature={(f, layer) => {
        const p = (f.properties ?? {}) as Record<string, unknown>;
        const name = p.name ?? p.Name ?? p.title ?? p.label;
        layer.bindTooltip(`${dataset.label}${name ? `: ${String(name)}` : ""}`, { sticky: true });
      }}
    />
  );
}

/** Draws the chosen layers inside a react-leaflet map. Pass the state from useLiveLayers. */
export function LiveLayersOverlay({ keys, state }: { keys: string[]; state: Record<string, KitLayerState> }) {
  useMapTilerKey();
  const rain = keys.includes("rain-radar");
  const clouds = keys.includes("live-clouds");
  const weather = useRainViewer(rain || clouds);
  const datasets = maptilerExtras().datasets.filter((d) => keys.includes(`ds:${d.id}`));
  return (
    <>
      {weather.frames && (rain || clouds) && <WeatherTiles frames={weather.frames} rain={rain} clouds={clouds} />}
      {datasets.map((d) => (
        <DatasetLayer key={d.id} dataset={d} />
      ))}
      {KIT_LAYERS.filter((d) => keys.includes(d.key) && state[d.key]?.points?.length).map((d) => (
        <PointsLayer key={d.key} points={state[d.key]!.points!} />
      ))}
    </>
  );
}

const TONE = {
  light: { text: "var(--text, #1f2937)", muted: "var(--text-muted, #6b7280)", line: "var(--border-soft, #e5e7eb)", on: "rgba(13,148,136,0.12)", accent: "#0d9488", input: "var(--bg-elevated, #fff)" },
  dark: { text: "#e8e6e0", muted: "#8b93a3", line: "rgba(255,255,255,0.1)", on: "rgba(212,175,55,0.14)", accent: "#d4af37", input: "rgba(255,255,255,0.05)" },
};

/** The grouped list of everything the Live map can lay over a flat map: data layers, weather and MapTiler datasets. */
export function LiveLayersPicker({
  value,
  onChange,
  state,
  tone = "light",
  extraRows = {},
}: {
  value: string[];
  onChange: (keys: string[]) => void;
  state: Record<string, KitLayerState>;
  tone?: "light" | "dark";
  /** More rows for a group, after its own (Threats & Intel → Territorial Control: Sudan, …). */
  extraRows?: Record<string, { key: string; label: string; color: string; note?: string }[]>;
}) {
  useMapTilerKey();
  const t = TONE[tone];
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const on = new Set(value);
  const toggle = (k: string) => onChange(on.has(k) ? value.filter((x) => x !== k) : [...value, k]);
  const needle = q.trim().toLowerCase();
  const datasets = maptilerExtras().datasets;
  const groups: { name: string; rows: { key: string; label: string; color: string; note?: string }[] }[] = [
    ...GROUP_ORDER.map((g: LayerGroup) => ({ name: g as string, rows: [...KIT_LAYERS.filter((d) => d.group === g).map((d) => ({ key: d.key, label: d.label, color: d.color })), ...(extraRows[g] ?? [])] })),
    ...(datasets.length ? [{ name: "MapTiler datasets", rows: datasets.map((d) => ({ key: `ds:${d.id}`, label: d.label, color: d.color })) }] : []),
  ]
    .map((g) => ({ ...g, rows: g.rows.filter((r) => !needle || r.label.toLowerCase().includes(needle) || g.name.toLowerCase().includes(needle)) }))
    .filter((g) => g.rows.length);
  const count = (k: string) => {
    const s = state[k];
    if (!on.has(k) || WEATHER.has(k) || k.startsWith("ds:")) return null;
    if (s?.error) return <span title={s.error} style={{ color: "#dc2626", fontWeight: 700, fontSize: 10 }}>ERR</span>;
    return <span style={{ color: t.muted, fontSize: 10.5, fontVariantNumeric: "tabular-nums" }}>{s?.loading && !s.points ? "…" : (s?.points?.length ?? 0).toLocaleString()}</span>;
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, color: t.text }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a layer…" aria-label="Find a layer" style={{ flex: 1, minWidth: 0, height: 28, padding: "0 8px", fontSize: 12, borderRadius: 6, border: `1px solid ${t.line}`, background: t.input, color: t.text }} />
        {value.length > 0 && (
          <button onClick={() => onChange([])} style={{ fontSize: 11, padding: "4px 8px", borderRadius: 6, border: `1px solid ${t.line}`, background: "transparent", color: t.muted, cursor: "pointer" }}>
            Clear {value.length}
          </button>
        )}
      </div>
      {groups.map((g) => {
        const n = g.rows.filter((r) => on.has(r.key)).length;
        const expanded = open[g.name] || !!needle;
        return (
          <div key={g.name} style={{ borderTop: `1px solid ${t.line}`, paddingTop: 4 }}>
            <button onClick={() => setOpen((o) => ({ ...o, [g.name]: !o[g.name] }))} aria-expanded={expanded} style={{ width: "100%", display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", padding: "3px 0", cursor: "pointer", color: t.text, fontSize: 12, fontWeight: 700, textAlign: "left" }}>
              <span style={{ width: 10, color: t.muted }}>{expanded ? "▾" : "▸"}</span>
              <span style={{ flex: 1 }}>{g.name}</span>
              {n > 0 && <span style={{ fontSize: 10.5, color: t.accent }}>{n} on</span>}
            </button>
            {expanded &&
              g.rows.map((r) => (
                <label key={r.key} style={{ display: "flex", alignItems: "center", gap: 7, padding: "3px 0 3px 16px", fontSize: 12, cursor: "pointer", borderRadius: 4, background: on.has(r.key) ? t.on : "transparent" }}>
                  <input type="checkbox" checked={on.has(r.key)} onChange={() => toggle(r.key)} />
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: r.color, flex: "0 0 auto" }} />
                  <span style={{ flex: 1 }}>{r.label}</span>
                  {r.note ? <span style={{ color: t.muted, fontSize: 10.5 }}>{r.note}</span> : count(r.key)}
                </label>
              ))}
          </div>
        );
      })}
    </div>
  );
}

/** A remembered layer choice for one map (by name), kept in the browser. */
export function useSavedLayerChoice(name: string): [string[], (k: string[]) => void] {
  const storeKey = `lens.liveLayers.${name}`;
  const [keys, setKeys] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(storeKey) ?? "[]");
      return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  });
  const set = (k: string[]) => {
    setKeys(k);
    try {
      localStorage.setItem(storeKey, JSON.stringify(k));
    } catch {
      /* private browsing: kept for this visit only */
    }
  };
  return [keys, set];
}
