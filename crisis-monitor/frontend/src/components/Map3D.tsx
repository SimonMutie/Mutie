import { AIRCRAFT_LAYER_KEYS, planeSvg } from "./planeIcon";
import { SituationEditor, dropSituationPin, situationRowId } from "./SituationEditor";
import { CATEGORY_BY_CODE, asCategory, categoryPinSvg } from "../categories";
import { glyphPath, type IconGlyph } from "./IncidentsMap";
import { EscalationMap } from "./EscalationMap";
import { viewerIsAdmin } from "../viewer";
import type { FeatureCollection } from "geojson";
import { ACTIVE_INTENSITY_STYLE, INTENSITY_STYLE } from "./conflictIntensity";
import { NEUTRAL_COUNTRY } from "./worldCountries";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import MapNavPad from "./MapNavPad";
import { Map as MaptilerMap, config as mtConfig } from "@maptiler/sdk";
import { Map as MapLibreMap, Popup, setWorkerUrl, type ExpressionSpecification, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./Map3D.css";
import { liveuamapLink, openLiveuamap } from "../liveuamap";
import { type EscalationCoverage, api, type EscalationIncident } from "../api";
import { HEATMAP_GRADIENTS, type HeatmapStyle } from "./HeatmapLayer";
import { pinSvg } from "./actorTheme";
import EscalationHoverCard from "./EscalationHoverCard";
import { waveImage } from "./waveArt";
import { maptilerKey, setMaptilerSession, maptilerStyle, maptilerTerrain } from "../mapProvider";
import { liveBasemap, type BasemapId } from "../liveBasemaps";
import { DEFAULT_SKY, ensureStrategicBase, STRATEGIC_PREFIX, STRATEGIC_SKY } from "../strategic/strategicBase";
import { DOT, drawWarningIcon, WARNING_COLOR, WARNING_SIZE } from "./mapSymbols";

// MapLibre GL loads its own worker script from a URL it builds internally at
// runtime (not a `new URL(..., import.meta.url)` pattern Vite's asset
// pipeline can statically see), so Vite never bundled maplibre-gl-worker.mjs
// on its own. Worse, that worker file isn't even self-contained — it does
// `import ... from "./maplibre-gl-shared.mjs"` — so copying just the worker
// file (an earlier attempt, via a `?url` import) still 404'd one file deeper
// once the browser tried to load its sibling. vite.config.ts's
// copy-maplibre-worker-assets plugin now copies BOTH files together, as a
// pair, into dist/assets/maplibre-<version>/ so the relative import between
// them keeps working, and __MAPLIBRE_WORKER_URL__ (injected by that same
// config, via `define`) points here at build time.
declare const __MAPLIBRE_WORKER_URL__: string;
setWorkerUrl(__MAPLIBRE_WORKER_URL__);

/**
 * The 3D view, rebuilt on the same engine the reference platform itself actually uses —
 * checked directly against its source (github.com/enzg/lens-live,
 * its map component): plain MapLibre GL JS, styled with CARTO's
 * free "Dark Matter" vector style (basemaps.cartocdn.com/gl/dark-matter-gl-
 * style/style.json — a different, still-keyless CARTO service from the
 * dark_all *raster* tiles that started requiring a key; confirmed live
 * before building this), rendered in MapLibre's native `globe` projection.
 *
 * This replaces the previous react-globe.gl/three-globe implementation,
 * which could only ever show whatever GeoJSON this app fed it (a ~180-
 * shape country outline layer, at coarsest resolution) — it fundamentally
 * cannot render a real vector-tile basemap. That mismatch was the actual
 * cause of the granularity complaint: the reference platform's "3D" is a real slippy map
 * (streets, place names, water, admin boundaries down to the tile's own
 * detail level) wrapped onto a sphere, not a textured globe with a few
 * overlay shapes — the two look categorically different at any city-level
 * zoom, however the overlay layer itself was styled.
 *
 * Everything this app's own live-data layers need (points, paths, a
 * draw-area polygon) is added as ordinary MapLibre GeoJSON sources/layers
 * on top of that same style, which is how its map component itself layers its
 * own live entities over the same base.
 */

export interface Map3DPoint {
  id: string;
  layerKey: string;
  lat: number;
  lng: number;
  color: string;
  size: number;
  title: string;
  subtitle: string;
  time: string | null;
  url: string | null;
  /** An incident's master category (categories.ts): drawn as that category's teardrop pin. */
  category?: string;
  /** Uploaded incidents only: who was involved and what happened. */
  actor?: string;
  details?: string;
  /** Conflict Escalation only — draws a warning-triangle label above the
   *  point instead of just the plain colored dot every other layer gets,
   *  colored by level. Undefined on every other layer. */
  escalationLevel?: "watch" | "elevated" | "critical";
  /** Conflict Escalation only: a terrorist attack, drawn as a black triangle edged in its level's colour. */
  terrorism?: boolean;
  /** Aircraft only: heading in degrees from north; aircraft are drawn as plane symbols turned to it. */
  heading?: number;
  /** Conflict Escalation only — fetches the full evidence/source-link list
   *  for this country when its popup opens. Undefined on every other layer. */
  countryCode?: string;
  /** Conflict Escalation only — how many source links the evidence endpoint
   *  has for this country's current window. Undefined on every other layer. */
  evidenceCount?: number;
  /** Conflict Escalation only — the full incident record. Not copied into
   *  the MapLibre feature (its properties must be flat); looked up by id
   *  when the marker is clicked. */
  incident?: EscalationIncident;
}

export interface Map3DPath {
  points: [number, number][]; // [lat, lng]
  label: string;
  color?: string;
  /** Line thickness in px (default 2). */
  width?: number;
  /** Drawn with a soft glow beneath it (subsea cables). */
  glow?: boolean;
}

/** Approximate territory-change circle — see the backend's
 *  /territory-changes route for exactly what this represents (a
 *  fixed-radius circle around one reported point, not a verified control
 *  boundary). `ring` is already a closed [lat,lng] polygon ring from the
 *  backend, not computed client-side. */
export interface Map3DTerritoryChange {
  id: string;
  ring: [number, number][]; // [lat, lng], closed
  title: string;
  detail: string;
  time: string | null;
  url: string | null;
}

interface Map3DProps {
  points: Map3DPoint[];
  /** When given, the view frames the points once each time this changes
   *  (and never again until it does, so it does not fight the viewer's own
   *  zooming). Used where the map shows one set of items in a panel — the
   *  query dashboard — rather than the whole Live OSINT picture. */
  fitKey?: string;
  paths: Map3DPath[];
  territoryChanges: Map3DTerritoryChange[];
  /** Provinces with active conflict, shaded red. */
  /** Every country outline, shaded by intensity where there is an escalation (null when the layer is off). */
  /** Active conflict countries (UCDP) with no alert, graded 5-8; drawn above the alert shading. */
  activeConflictMap?: FeatureCollection | null;
  /** Rings at escalations getting worse (null when the layer is off). */
  conflictWaves?: FeatureCollection | null;
  /** A closed [lat,lng] ring for the in-progress area-drawing shape, or null. */
  drawAreaRing: [number, number][] | null;
  onMapClick?: (lat: number, lng: number) => void;
  /** Hands the loaded map to whatever draws on top of it (the Map Studio), and null when it is torn down. */
  onMapReady?: (map: MapLibreMap | null) => void;
  /** [lat, lng, weight] points to draw as a heatmap, or null for none. */
  heatPoints?: [number, number, number][] | null;
  heatStyle?: HeatmapStyle;
  /** Fired whenever a point or territory-change shape is clicked (the
   *  feature's full detail, to be rendered by the caller — see
   *  Map3DDetailPanel below), or with null when the selection should clear
   *  (clicking empty map space, or a different mode taking over). Replaces
   *  the old on-map MapLibre Popup: the detail now collapses into a docked
   *  left-side panel the caller renders, per Simon's direction — a floating
   *  bubble anchored to the clicked point could cover nearby markers and
   *  got clipped at the map's edges, where a fixed side panel never does. */
  onFeatureSelect?: (feature: Map3DSelectedFeature | null) => void;
  showDayNight: boolean;
  showBuildings: boolean;
  showTerrain: boolean;
  /** Show the zoom and pan buttons. */
  showNav?: boolean;
  /** The basemap (liveBasemaps.ts): "dark" is the vector style; the others are drawn as imagery beneath every layer. */
  basemap?: BasemapId;
  /** False while another view is on screen: animations pause (the map is kept, so switching back is instant). */
  active?: boolean;
}

/** Everything the detail panel (Map3DDetailPanel) needs to render a
 *  selected feature — carried out of Map3D via onFeatureSelect instead of
 *  being turned into an HTML string for a MapLibre Popup. "territory" is
 *  an approximate territory-change circle; "point" covers every other
 *  layer, including Conflict Escalation's own richer fields (optional,
 *  undefined on every other layer's points). */
export type Map3DSelectedFeature =
  | { kind: "territory"; id: string; title: string; detail: string; time: string | null; url: string | null }
  | {
      kind: "point";
      id: string;
      title: string;
      layerKey: string;
      subtitle: string;
      time: string | null;
      url: string | null;
      actor?: string;
      details?: string;
      lat: number;
      lng: number;
      escalationLevel?: "watch" | "elevated" | "critical";
      countryCode?: string;
      evidenceCount?: number;
      incident?: EscalationIncident;
    };

/** CARTO's free, keyless vector basemap CDN — distinct from the raster
 *  Maps API tiles (cartocdn.com/.../dark_all) that started requiring a key
 *  partway through 2026 (see mapConstants.ts). This is the exact style URL
 *  The reference platform's own its map component uses. */
const CARTO_DARK_MATTER_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

/** AWS Open Data's public-domain Terrarium-encoded elevation tiles
 *  (registry.opendata.aws/terrain-tiles) — free, keyless, the same source
 *  MapLibre's own official terrain examples use. */
const TERRAIN_TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

/**
 * Conflict Escalation's danger marker: a real triangle-and-exclamation-mark
 * icon, not the "⚠" text glyph the layer used before. The text glyph
 * rendered through MapLibre's text-field, which means it's drawn from
 * whatever Unicode warning-sign glyph the browser's/OS's font falls back
 * to — inconsistent in weight and shape across platforms, and on some
 * fonts closer to a thin outline than a solid "danger" symbol. Drawing it
 * once on a <canvas> and registering it as a map image (icon-image) makes
 * it a crisp, identical symbol everywhere, the same way a real pin icon
 * would be shipped as an asset rather than relying on a text character.
 */
function buildWarningIconImageData(fillColor: string, terror = false): ImageData {
  return drawWarningIcon(fillColor, terror).getContext("2d")!.getImageData(0, 0, 64, 64);
}

function toGeoJsonPoints(points: Map3DPoint[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: points.map((p) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      properties: {
        id: p.id,
        layerKey: p.layerKey,
        color: p.color,
        size: p.size,
        title: p.title,
        subtitle: p.subtitle,
        time: p.time,
        url: p.url,
        // Deliberately omitted (not set to null) on every layer except
        // Conflict Escalation: the warning-label symbol layer below filters
        // on ["has", "escalationLevel"], which checks whether the property
        // KEY is present at all — a `null` value still counts as present.
        // Setting it unconditionally made every single layer's points (every
        // earthquake, every GDELT event, every aircraft...) sprout a
        // permanent floating title label across the whole map.
        ...(p.category ? { category: p.category } : {}),
        ...(p.actor ? { actor: p.actor } : {}),
        ...(p.details ? { details: p.details } : {}),
        ...(p.escalationLevel ? { escalationLevel: p.escalationLevel } : {}),
        ...(p.terrorism ? { terrorism: 1 } : {}),
        ...(AIRCRAFT_LAYER_KEYS.has(p.layerKey) ? { aircraft: 1, heading: p.heading ?? 0 } : {}),
        ...(p.countryCode ? { countryCode: p.countryCode } : {}),
        ...(p.evidenceCount != null ? { evidenceCount: p.evidenceCount } : {}),
      },
    })),
  };
}

function toGeoJsonTerritoryChanges(items: Map3DTerritoryChange[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: items.map((t) => ({
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [t.ring.map(([lat, lng]) => [lng, lat])] },
      properties: { id: t.id, title: t.title, detail: t.detail, time: t.time, url: t.url },
    })),
  };
}

function toGeoJsonPaths(paths: Map3DPath[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: paths.map((p) => ({
      type: "Feature",
      geometry: { type: "LineString", coordinates: p.points.map(([lat, lng]) => [lng, lat]) },
      properties: { label: p.label, color: p.color ?? "#3fd0ff", width: p.width ?? 2, glow: p.glow ? 1 : 0 },
    })),
  };
}

function toGeoJsonRing(ring: [number, number][] | null): GeoJSON.FeatureCollection {
  if (!ring || ring.length < 3) return { type: "FeatureCollection", features: [] };
  const coords = ring.map(([lat, lng]) => [lng, lat]);
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [[...coords, coords[0]]] }, properties: {} }],
  };
}

/** The classic terminator-curve formula (the same math behind every
 *  "day/night" map overlay, public-domain astronomy — Leaflet.Terminator
 *  and similar libraries all compute it this way): for the sun's current
 *  declination and subsolar longitude, tan(lat) = -cos(lng - subsolarLng) /
 *  tan(decl) gives the boundary latitude at each longitude. The boundary is
 *  then closed around whichever pole is in permanent darkness right now. */
function nightHemisphereRing(date: Date): [number, number][] {
  const rad = Math.PI / 180;
  const jd = date.getTime() / 86400000 + 2440587.5;
  const d = jd - 2451545.0;
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const RA = (Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / rad + 360) % 360;
  const decl = Math.asin(Math.sin(e) * Math.sin(L)) / rad;
  const gmst = (280.46061837 + 360.98564736629 * d) % 360;
  const subsolarLng = (((RA - gmst) % 360) + 540) % 360 - 180;
  const declRad = decl * rad;

  const ring: [number, number][] = [];
  for (let lng = -180; lng <= 180; lng += 2) {
    const dLng = (lng - subsolarLng) * rad;
    const lat = Math.atan(-Math.cos(dLng) / Math.tan(declRad)) / rad;
    ring.push([lat, lng]);
  }
  // Close the polygon around whichever pole is currently fully dark.
  if (decl > 0) {
    ring.push([-90, 180]);
    ring.push([-90, -180]);
  } else {
    ring.push([90, 180]);
    ring.push([90, -180]);
  }
  return ring;
}

function heatColorRamp(gradient: string): unknown[] {
  const stops = Object.entries((HEATMAP_GRADIENTS[gradient] ?? HEATMAP_GRADIENTS.redFade).stops)
    .map(([k, c]) => [Number(k), c] as [number, string])
    .sort((a, b) => a[0] - b[0]);
  const ramp: unknown[] = ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,0,0,0)"];
  let last = 0;
  for (const [k, c] of stops) {
    const at = Math.max(k, last + 0.01);
    ramp.push(Math.min(at, 1), c);
    last = at;
    if (at >= 1) break;
  }
  return ramp;
}

export function heatPaint(style: HeatmapStyle | undefined) {
  const st = style ?? { radius: 25, blur: 20, max: 1.5, gradient: "redFade", fade: 0.05 };
  const scale = 1.5 / Math.max(0.2, st.max);
  return {
    "heatmap-weight": ["get", "w"],
    "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 0, 0.5 * scale, 9, 2 * scale],
    "heatmap-color": heatColorRamp(st.gradient),
    "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 0, st.radius * 0.5, 9, st.radius * 2.2],
    "heatmap-opacity": 0.88,
  };
}

function toGeoJsonHeat(points: [number, number, number][] | null | undefined): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: (points ?? []).map(([lat, lng, w]) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties: { w } })),
  };
}

export default function Map3D({ points, fitKey, paths, territoryChanges, activeConflictMap, conflictWaves, drawAreaRing, onMapClick, onMapReady, heatPoints, heatStyle, onFeatureSelect, showDayNight, showBuildings, showTerrain, showNav, basemap = "dark", active = true }: Map3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const readyRef = useRef(false);
  // Which way the map is turned, so the compass can follow it.
  const [bearing, setBearing] = useState(0);
  const onClickRef = useRef(onMapClick);
  onClickRef.current = onMapClick;
  const wavesRef = useRef(conflictWaves);
  wavesRef.current = conflictWaves;
  const heatRef = useRef({ points: heatPoints, style: heatStyle });
  heatRef.current = { points: heatPoints, style: heatStyle };
  const onReadyRef = useRef(onMapReady);
  onReadyRef.current = onMapReady;
  const onFeatureSelectRef = useRef(onFeatureSelect);
  onFeatureSelectRef.current = onFeatureSelect;
  // The click handler is registered once, at map load; this keeps the
  // current points reachable from it so a clicked escalation marker can be
  // matched back to its full incident record.
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const hoverCleanupRef = useRef<(() => void) | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  // The vector style's own layers (captured at load, before the Lens's): hidden while an imagery basemap is shown.
  const styleLayerIdsRef = useRef<string[]>([]);
  const basemapRef = useRef(basemap);
  basemapRef.current = basemap;
  /** Shows the chosen basemap: the vector style for Dark, or that basemap's imagery (each loaded once, then toggled). */
  const applyBasemapRef = useRef(() => {});
  applyBasemapRef.current = () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const id = basemapRef.current ?? "dark";
    const vector = id === "dark";
    // Strategic (strategic/strategicBase.ts): the Lens's own navy globe, drawn from its borders, with a bright atmosphere.
    const strategic = id === "strategic";
    if (strategic && !map.getLayer(`${STRATEGIC_PREFIX}ocean`)) {
      void ensureStrategicBase(map).then(() => applyBasemapRef.current());
    }
    map.setSky(strategic ? STRATEGIC_SKY : DEFAULT_SKY);
    for (const lid of styleLayerIdsRef.current) if (map.getLayer(lid)) map.setLayoutProperty(lid, "visibility", vector ? "visible" : "none");
    const layers = map.getStyle().layers ?? [];
    for (const l of layers)
      if (l.id.startsWith("lens-basemap-")) map.setLayoutProperty(l.id, "visibility", l.id === `lens-basemap-${id}` || (strategic && l.id.startsWith(STRATEGIC_PREFIX)) ? "visible" : "none");
    if (vector || strategic) return;
    const lid = `lens-basemap-${id}`;
    if (!map.getLayer(lid)) {
      const b = liveBasemap(id);
      map.addSource(lid, { type: "raster", tiles: b.glTiles, tileSize: b.glTileSize, attribution: b.attribution, maxzoom: 19 });
      // Beneath every Lens layer, above the (hidden) style.
      const firstLens = layers.find((l) => l.id.startsWith("lens-") && !l.id.startsWith("lens-basemap-"))?.id;
      map.addLayer({ id: lid, type: "raster", source: lid, paint: { "raster-fade-duration": 0 } }, firstLens);
    }
  };

  /** Relief with the terrain: hill shading from the elevation model, and, with the MapTiler key, contour lines with
   *  their heights from zoom 10. Added the first time terrain is turned on, then shown or hidden; beneath the Lens's
   *  layers and above the basemap. */
  const showTerrainRef = useRef(showTerrain);
  showTerrainRef.current = showTerrain;
  const applyReliefRef = useRef(() => {});
  applyReliefRef.current = () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const on = showTerrainRef.current;
    if (on && !map.getLayer("lens-relief-hillshade")) {
      const layers = map.getStyle().layers ?? [];
      const firstLens = layers.find((l) => l.id.startsWith("lens-") && !l.id.startsWith("lens-basemap-"))?.id;
      const key = maptilerKey();
      if (key) map.addSource("lens-relief-dem", { type: "raster-dem", tiles: [maptilerTerrain()], tileSize: 512, encoding: "mapbox", maxzoom: 14 });
      else map.addSource("lens-relief-dem", { type: "raster-dem", tiles: [TERRAIN_TILE_URL], tileSize: 256, encoding: "terrarium", maxzoom: 15 });
      map.addLayer({ id: "lens-relief-hillshade", type: "hillshade", source: "lens-relief-dem", paint: { "hillshade-exaggeration": 0.45, "hillshade-shadow-color": "#05080f", "hillshade-highlight-color": "#9fb3c8", "hillshade-accent-color": "#1a2433" } }, firstLens);
      if (key) {
        map.addSource("lens-relief-contours", { type: "vector", url: `https://api.maptiler.com/tiles/contours-v2/tiles.json?key=${key}` });
        const height = ["coalesce", ["get", "height"], ["get", "ele"]] as unknown as ExpressionSpecification;
        const major = ["==", ["%", ["to-number", height], 500], 0] as unknown as ExpressionSpecification;
        map.addLayer({ id: "lens-relief-contour-lines", type: "line", source: "lens-relief-contours", "source-layer": "contour", minzoom: 10, paint: { "line-color": "rgba(214,190,130,0.55)", "line-width": ["case", major, 1.1, 0.5] } }, firstLens);
        map.addLayer({ id: "lens-relief-contour-labels", type: "symbol", source: "lens-relief-contours", "source-layer": "contour", minzoom: 12, filter: major, layout: { "symbol-placement": "line", "text-field": ["concat", ["to-string", height], " m"], "text-size": 10, "text-font": ["Noto Sans Regular"] }, paint: { "text-color": "#d6be82", "text-halo-color": "#05080f", "text-halo-width": 1.2 } }, firstLens);
      }
    }
    for (const id of ["lens-relief-hillshade", "lens-relief-contour-lines", "lens-relief-contour-labels"]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  };

  // Framing the points (see `fitKey`).
  const fitKeyRef = useRef(fitKey);
  fitKeyRef.current = fitKey;
  const fittedRef = useRef<string | null>(null);
  const fitRef = useRef(() => {});
  fitRef.current = () => {
    const map = mapRef.current;
    const key = fitKeyRef.current;
    const pts = pointsRef.current;
    if (!map || !readyRef.current || !key || fittedRef.current === key || pts.length === 0) return;
    fittedRef.current = key;
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    if (north - south < 0.05 && east - west < 0.05) map.jumpTo({ center: [west, south], zoom: 5 });
    else
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding: 70, maxZoom: 5.5, duration: 0 }
      );
  };

  useEffect(() => {
    if (!containerRef.current) return;
    // With the MapTiler key the globe is MapTiler's SDK map (the same MapLibre engine, one copy, shared), so MapTiler
    // bills the Lens per map session rather than per tile. Without the key, plain MapLibre on the free maps.
    const mtKey = maptilerKey();
    const options = {
      container: containerRef.current,
      // MapTiler's dark streets style (richer detail, crisper labels) once the admin has set its key; CARTO otherwise.
      style: mtKey ? maptilerStyle("streets-v2-dark") : CARTO_DARK_MATTER_STYLE,
      // Centered/zoomed on the same Africa/Middle East framing as the
      // reference screenshots, rather than a full whole-earth view — at
      // zoom ~2 the dark-matter style's land color (#0e0e0e) sits so close
      // to this view's own black page background (#000308) that continents
      // barely read against it; this starting view shows real granularity
      // (borders, place labels) immediately instead of requiring the
      // viewer to zoom in first to see anything.
      center: [40, 12] as [number, number],
      zoom: 3.4,
      attributionControl: { compact: true, customAttribution: ["Boundaries: Natural Earth, geoBoundaries (CC BY 4.0)", "Events: GDELT"] },
    };
    let map: MapLibreMap;
    if (mtKey) {
      mtConfig.telemetry = false;
      map = new MaptilerMap({
        ...options,
        style: options.style as string,
        apiKey: mtKey,
        // The Lens keeps its own controls, globe, sky and labels: the SDK's extras are off.
        navigationControl: false,
        geolocateControl: false,
        maptilerLogo: false,
        space: false,
        halo: false,
        globeMercatorSwitchZoom: false,
        logSDKVersion: false,
      }) as unknown as MapLibreMap;
      setMaptilerSession((map as unknown as MaptilerMap).getMaptilerSessionId());
    } else {
      map = new MapLibreMap(options);
    }
    mapRef.current = map;
    map.on("rotate", () => setBearing(map.getBearing()));

    map.on("load", () => {
      styleLayerIdsRef.current = (map.getStyle().layers ?? []).map((l) => l.id);
      map.setProjection({ type: "globe" });
      // Without an explicit sky, the globe's rim has no atmosphere glow and
      // the void beyond it is just the page's own black background — the
      // sphere itself can visually disappear into that black backdrop.
      // These are the same blue tones the old three-globe atmosphere used.
      map.setSky(DEFAULT_SKY);

      map.addImage("warning-icon-critical", buildWarningIconImageData(WARNING_COLOR.critical), { pixelRatio: 2 });
      map.addImage("warning-icon-elevated", buildWarningIconImageData(WARNING_COLOR.elevated), { pixelRatio: 2 });
      map.addImage("warning-icon-watch", buildWarningIconImageData(WARNING_COLOR.watch), { pixelRatio: 2 });
      for (const lv of ["critical", "elevated", "watch"] as const) map.addImage(`warning-icon-terror-${lv}`, buildWarningIconImageData(WARNING_COLOR[lv], true), { pixelRatio: 2 });

      // The points already in hand, not an empty set: data that arrived
      // before the style finished loading would otherwise stay undrawn
      // until the next time it changed.
      map.addSource("lens-heat", { type: "geojson", data: toGeoJsonHeat(heatRef.current.points) });
      map.addLayer({ id: "lens-heat-layer", type: "heatmap", source: "lens-heat", paint: heatPaint(heatRef.current.style) as never });
      map.addSource("lens-points", { type: "geojson", data: toGeoJsonPoints(pointsRef.current) });
      map.addLayer({
        id: "lens-points-circle",
        // Reference points that are not incidents (vessels, satellites, facilities, outages): small squares, never dots.
        type: "symbol",
        source: "lens-points",
        filter: ["all", ["!", ["has", "escalationLevel"]], ["!", ["has", "aircraft"]], ["!", ["has", "category"]], ["!=", ["get", "layerKey"], "My Incidents"]],
        layout: {
          "icon-image": ["concat", "sq-", ["get", "color"]],
          "icon-size": 0.5,
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });

      // The user's uploaded incidents: teardrop pins in the actor theme colours. One image per colour,
      // drawn on demand (see the styleimagemissing handler below).
      map.addLayer({
        id: "lens-incident-pins",
        type: "symbol",
        source: "lens-points",
        // Every categorised incident too (categories.ts): the category's small pin with its symbol.
        filter: ["all", ["!", ["has", "escalationLevel"]], ["any", ["==", ["get", "layerKey"], "My Incidents"], ["has", "category"]]],
        layout: {
          "icon-image": ["case", ["has", "category"], ["concat", "cat-pin-", ["get", "category"]], ["concat", "incident-pin-", ["get", "color"]]],
          "icon-anchor": "bottom",
          // 14 px, the same as the incident pins on the flat map.
          "icon-size": 0.5,
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });
      // Aircraft: small plane symbols turned to their heading, one image per colour (drawn on demand below).
      map.addLayer({
        id: "lens-aircraft",
        type: "symbol",
        source: "lens-points",
        filter: ["has", "aircraft"],
        layout: {
          "icon-image": ["concat", "plane-", ["get", "color"]],
          "icon-size": 0.5,
          "icon-rotate": ["get", "heading"],
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });
      map.on("styleimagemissing", (e) => {
        if (e.id.startsWith("plane-") && !map.hasImage(e.id)) {
          const img = new Image();
          img.onload = () => {
            const c = document.createElement("canvas");
            c.width = 32;
            c.height = 32;
            c.getContext("2d")?.drawImage(img, 0, 0, 32, 32);
            if (!map.hasImage(e.id)) map.addImage(e.id, c.getContext("2d")!.getImageData(0, 0, 32, 32), { pixelRatio: 1 });
          };
          img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(planeSvg(e.id.slice("plane-".length), 32))}`;
          return;
        }
        if (e.id.startsWith("sq-") && !map.hasImage(e.id)) {
          const c = document.createElement("canvas");
          c.width = c.height = 14;
          const g = c.getContext("2d")!;
          g.fillStyle = "rgba(8,12,22,0.8)";
          g.fillRect(0, 0, 14, 14);
          g.fillStyle = e.id.slice(3);
          g.fillRect(2, 2, 10, 10);
          map.addImage(e.id, g.getImageData(0, 0, 14, 14), { pixelRatio: 2 });
          return;
        }
        if (!(e.id.startsWith("incident-pin-") || e.id.startsWith("cat-pin-")) || map.hasImage(e.id)) return;
        const cat = e.id.startsWith("cat-pin-") ? asCategory(e.id.slice("cat-pin-".length)) : null;
        const svg = e.id.startsWith("cat-pin-")
          ? categoryPinSvg(cat, 28, glyphPath((cat ? CATEGORY_BY_CODE[cat].glyph : "other") as IconGlyph))
          : pinSvg(e.id.slice("incident-pin-".length), 28);
        const img = new Image();
        img.onload = () => {
          const c = document.createElement("canvas");
          c.width = 56;
          c.height = 75;
          c.getContext("2d")?.drawImage(img, 0, 0, 56, 75);
          if (!map.hasImage(e.id)) map.addImage(e.id, c.getContext("2d")!.getImageData(0, 0, 56, 75), { pixelRatio: 2 });
        };
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      });

      // Conflict Escalation's danger-icon treatment: a real triangle-and-
      // exclamation-mark icon (registered above via addImage) planted at
      // the country's centroid, sized and colored by severity — distinct
      // from every other layer's plain colored dot.
      map.addLayer({
        id: "lens-points-warning-icon",
        type: "symbol",
        source: "lens-points",
        filter: ["has", "escalationLevel"],
        layout: {
          "icon-image": [
            "case",
            ["has", "terrorism"],
            ["match", ["get", "escalationLevel"], "critical", "warning-icon-terror-critical", "elevated", "warning-icon-terror-elevated", "warning-icon-terror-watch"],
            ["match", ["get", "escalationLevel"], "critical", "warning-icon-critical", "elevated", "warning-icon-elevated", "warning-icon-watch"],
          ],
          // The 64-px drawing at pixel ratio 2 is 32 px; scaled to WARNING_SIZE (the flat map uses the same sizes).
          "icon-size": ["match", ["get", "escalationLevel"], "critical", WARNING_SIZE.critical / 32, "elevated", WARNING_SIZE.elevated / 32, WARNING_SIZE.watch / 32],
          "icon-anchor": "bottom",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });

      // Deliberately NO permanent place-name text label on the danger icon
      // (removed per Simon's "remove the red pop up names of the places" —
      // a bold, always-on, halo'd red label floating over every flagged
      // country was also visually dominating/obscuring the smaller
      // news-aggregation dots from other layers at the same cluster of
      // points, reading as if the danger marker had "replaced" them even
      // though every other layer's own features are still in the shared
      // GeoJSON source untouched (see toGeoJsonPoints below). The full
      // place name/country and its detail are still in the click detail
      // panel (Map3DDetailPanel) — this just stops it from being a
      // permanent, space-consuming map fixture. Only the icon
      // (lens-points-warning-icon above) stays always-visible now.

      // Approximate territory-change circles ("can this automatically plot a
      // polygon of what changed") — dashed amber outline + light fill so it
      // reads as a reported-area marker, not a crisp/precise boundary.
      map.addSource("lens-active-conflicts", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "lens-active-conflicts-fill",
        type: "fill",
        source: "lens-active-conflicts",
        paint: {
          "fill-color": ["match", ["get", "intensity"], 5, ACTIVE_INTENSITY_STYLE[1].fill, 6, ACTIVE_INTENSITY_STYLE[2].fill, 7, ACTIVE_INTENSITY_STYLE[3].fill, 8, ACTIVE_INTENSITY_STYLE[4].fill, NEUTRAL_COUNTRY.fill],
          "fill-opacity": ["match", ["get", "intensity"], 5, ACTIVE_INTENSITY_STYLE[1].opacity, 6, ACTIVE_INTENSITY_STYLE[2].opacity, 7, ACTIVE_INTENSITY_STYLE[3].opacity, 8, ACTIVE_INTENSITY_STYLE[4].opacity, 0],
        },
      });
      map.addLayer({
        id: "lens-active-conflicts-line",
        type: "line",
        source: "lens-active-conflicts",
        paint: {
          "line-color": ["match", ["get", "intensity"], 5, ACTIVE_INTENSITY_STYLE[1].line, 6, ACTIVE_INTENSITY_STYLE[2].line, 7, ACTIVE_INTENSITY_STYLE[3].line, 8, ACTIVE_INTENSITY_STYLE[4].line, NEUTRAL_COUNTRY.line],
          "line-width": ["match", ["get", "intensity"], 7, 1.4, 8, 1.6, 1.2],
          "line-opacity": ["match", ["get", "intensity"], 5, ACTIVE_INTENSITY_STYLE[1].lineOpacity, 6, ACTIVE_INTENSITY_STYLE[2].lineOpacity, 7, ACTIVE_INTENSITY_STYLE[3].lineOpacity, 8, ACTIVE_INTENSITY_STYLE[4].lineOpacity, 0],
        },
      });
      // Escalation waves (waveArt.ts): an animated image per level, lying flat on the ground.
      map.addSource("lens-conflict-waves", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      for (const level of ["critical", "elevated", "watch"] as const) {
        if (!map.hasImage(`lens-wave-${level}`)) map.addImage(`lens-wave-${level}`, waveImage(level, () => activeRef.current, () => map.triggerRepaint()) as never, { pixelRatio: 2 });
      }
      map.addLayer({
        id: "lens-conflict-waves",
        type: "symbol",
        source: "lens-conflict-waves",
        layout: {
          "icon-image": ["concat", "lens-wave-", ["coalesce", ["get", "level"], "critical"]],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "icon-pitch-alignment": "map",
          "icon-rotation-alignment": "map",
          "symbol-sort-key": ["match", ["get", "level"], "critical", 3, "elevated", 2, 1],
        },
      });
      // Beneath every marker, so the warning triangles (and their "!") stay on top.
      if (map.getLayer("lens-points-circle")) map.moveLayer("lens-conflict-waves", "lens-points-circle");
      map.addSource("lens-territory-changes", { type: "geojson", data: toGeoJsonTerritoryChanges([]) });
      map.addLayer({
        id: "lens-territory-changes-fill",
        type: "fill",
        source: "lens-territory-changes",
        paint: { "fill-color": "#ff9d4f", "fill-opacity": 0.12 },
      });
      map.addLayer({
        id: "lens-territory-changes-line",
        type: "line",
        source: "lens-territory-changes",
        paint: { "line-color": "#ff9d4f", "line-width": 1.5, "line-opacity": 0.75, "line-dasharray": [2, 2] },
      });

      map.addSource("lens-paths", { type: "geojson", data: toGeoJsonPaths([]) });
      map.addLayer({
        id: "lens-paths-glow",
        type: "line",
        source: "lens-paths",
        filter: ["==", ["get", "glow"], 1],
        paint: { "line-color": ["get", "color"], "line-width": 5, "line-blur": 4, "line-opacity": 0.35 },
      });
      map.addLayer({
        id: "lens-paths-line",
        type: "line",
        source: "lens-paths",
        paint: { "line-color": ["get", "color"], "line-width": ["coalesce", ["get", "width"], 2], "line-opacity": 0.9 },
      });

      map.addSource("lens-draw-area", { type: "geojson", data: toGeoJsonRing(null) });
      map.addLayer({
        id: "lens-draw-area-fill",
        type: "fill",
        source: "lens-draw-area",
        paint: { "fill-color": "#ffd23f", "fill-opacity": 0.25 },
      });
      map.addLayer({
        id: "lens-draw-area-line",
        type: "line",
        source: "lens-draw-area",
        paint: { "line-color": "#ffd23f", "line-width": 2 },
      });

      map.addSource("lens-daynight", { type: "geojson", data: toGeoJsonRing(nightHemisphereRing(new Date())) });
      map.addLayer(
        {
          id: "lens-daynight-fill",
          type: "fill",
          source: "lens-daynight",
          paint: { "fill-color": "#000010", "fill-opacity": 0.45 },
          layout: { visibility: "none" },
        },
        "lens-points-circle"
      );

      // 3D Buildings — OpenMapTiles' `building` layer (this style's own
      // source-layer, confirmed against the style JSON) carries an optional
      // render_height per OpenMapTiles' documented schema; where a tile
      // doesn't populate it, a flat fallback height still gives the same
      // "city block massing" effect the reference platform's own "City detail" toggle goes
      // for, rather than claiming real per-building heights this free tile
      // source doesn't reliably carry everywhere.
      map.addLayer({
        id: "lens-buildings-3d",
        type: "fill-extrusion",
        source: "carto",
        "source-layer": "building",
        minzoom: 14.5,
        paint: {
          "fill-extrusion-color": "#2a3550",
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 15],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.85,
        },
        layout: { visibility: "none" },
      });

      // MapTiler's elevation model with the key (finer), the open Terrarium tiles otherwise.
      if (maptilerKey()) map.addSource("lens-terrain", { type: "raster-dem", tiles: [maptilerTerrain()], tileSize: 512, encoding: "mapbox", maxzoom: 14 });
      else map.addSource("lens-terrain", { type: "raster-dem", tiles: [TERRAIN_TILE_URL], tileSize: 256, encoding: "terrarium", maxzoom: 15 });

      const POINT_LAYERS = ["lens-points-circle", "lens-incident-pins", "lens-points-warning-icon", "lens-aircraft"];
      const TERRITORY_LAYER = "lens-territory-changes-fill";

      map.on("click", (e) => {
        const hits = map.queryRenderedFeatures(e.point, { layers: [...POINT_LAYERS, TERRITORY_LAYER] });
        if (hits.length > 0) return; // a point's/territory-circle's own click handler below deals with this
        onClickRef.current?.(e.lngLat.lat, e.lngLat.lng);
        onFeatureSelectRef.current?.(null);
      });

      map.on("mouseenter", TERRITORY_LAYER, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", TERRITORY_LAYER, () => {
        map.getCanvas().style.cursor = "";
      });
      map.on("click", TERRITORY_LAYER, (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties as { id: string; title: string; detail: string; time: string | null; url: string | null };
        onFeatureSelectRef.current?.({ kind: "territory", id: props.id, title: props.title, detail: props.detail ?? "", time: props.time, url: props.url });
      });

      // Hover card for escalation markers: resting the pointer on a danger
      // marker shows what is being reported there, with links that can be
      // clicked. It is anchored to the marker (not the cursor) and stays
      // open while the pointer is on the marker or on the card itself, so
      // the pointer can travel from one to the other to reach a link.
      const hoverNode = document.createElement("div");
      const hoverRoot = createRoot(hoverNode);
      const hoverPopup = new Popup({ closeButton: false, closeOnClick: false, focusAfterOpen: false, offset: 30, maxWidth: "none", className: "lens-hover-popup" }).setDOMContent(hoverNode);
      let hoverId: string | null = null;
      let hoverTimer: number | undefined;
      const hideHover = () => {
        window.clearTimeout(hoverTimer);
        hoverId = null;
        hoverPopup.remove();
      };
      const hideHoverSoon = () => {
        window.clearTimeout(hoverTimer);
        hoverTimer = window.setTimeout(hideHover, 350);
      };
      hoverNode.addEventListener("mouseenter", () => window.clearTimeout(hoverTimer));
      hoverNode.addEventListener("mouseleave", hideHoverSoon);
      hoverCleanupRef.current = () => {
        hideHover();
        // Not during React's own commit: unmounting a root from inside one is refused.
        window.setTimeout(() => hoverRoot.unmount(), 0);
      };

      // Hovering a pin shows the incident's date, place, type and details.
      const incidentHover = new Popup({ closeButton: false, closeOnClick: false, focusAfterOpen: false, offset: [0, -22], maxWidth: "340px", className: "lens-hover-popup" });
      const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
      map.on("mousemove", "lens-incident-pins", (e) => {
        const f = e.features?.[0];
        if (!f || f.geometry.type !== "Point") return;
        const p = f.properties as { title?: string; subtitle?: string; time?: string; actor?: string; details?: string; url?: string };
        // The full account on hover (13 Dec 2026), as on every other map.
        const d = p.details ? (p.details.length > 600 ? `${p.details.slice(0, 600)}…` : p.details) : "";
        const host = (() => { try { return p.url ? new URL(p.url).hostname.replace(/^www\./, "") : ""; } catch { return ""; } })();
        incidentHover
          .setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number])
          .setHTML(
            `<div style="font:12px/1.4 system-ui,sans-serif;color:#e8e6e0;max-width:320px"><div style="font-weight:700">${esc(p.title)}</div>` +
              `<div style="opacity:.7">${esc(p.time ? formatIncidentDate(p.time) : "Date not recorded")}</div>` +
              `<div style="color:#F0D060">${esc(p.subtitle || "Type not recorded")}${p.actor ? ` <span style="color:#9B978E">· ${esc(p.actor)}</span>` : ""}</div>` +
              (d ? `<div style="margin-top:3px">${esc(d)}</div>` : "") +
              (host ? `<div style="margin-top:3px;opacity:.65;font-size:10.5px">Source: ${esc(host)}</div>` : "") +
              `<div style="margin-top:3px;opacity:.5;font-size:10.5px">Click for full details${viewerIsAdmin() ? ", to edit, move or delete" : ""}</div></div>`
          )
          .addTo(map);
      });
      map.on("mouseleave", "lens-incident-pins", () => incidentHover.remove());

      // Admins drag escalation markers to where an incident really happened: press on the marker, drag, release.
      // The marker and the waves round it follow the pointer; on release the page asks to confirm and saves the move.
      let drag: { pointId: string; incidentId: string; label: string; x: number; y: number; from: [number, number]; to: [number, number]; moved: boolean } | null = null;
      map.on("mousedown", "lens-points-warning-icon", (e) => {
        if (!viewerIsAdmin() || e.originalEvent.button !== 0) return;
        const f = e.features?.[0];
        const pid = (f?.properties as { id?: string } | undefined)?.id;
        const point = pid ? pointsRef.current.find((p) => p.id === pid) : undefined;
        if (!point?.incident) return;
        e.preventDefault(); // hold the map still while the marker moves
        drag = { pointId: point.id, incidentId: point.incident.id, label: point.title, x: e.point.x, y: e.point.y, from: [point.lng, point.lat], to: [point.lng, point.lat], moved: false };
      });
      map.on("mousemove", (e) => {
        if (!drag) return;
        if (!drag.moved && Math.hypot(e.point.x - drag.x, e.point.y - drag.y) < 6) return;
        if (!drag.moved) {
          drag.moved = true;
          hideHover();
          map.getCanvas().style.cursor = "grabbing";
        }
        drag.to = [e.lngLat.lng, e.lngLat.lat];
        const d = drag;
        (map.getSource("lens-points") as GeoJSONSource | undefined)?.setData(toGeoJsonPoints(pointsRef.current.map((p) => (p.id === d.pointId ? { ...p, lng: d.to[0], lat: d.to[1] } : p))));
        const waves = wavesRef.current;
        if (waves)
          (map.getSource("lens-conflict-waves") as GeoJSONSource | undefined)?.setData({
            ...waves,
            features: waves.features.map((w) => {
              const [lon, lat] = (w.geometry as GeoJSON.Point).coordinates;
              return Math.abs(lon - d.from[0]) < 0.05 && Math.abs(lat - d.from[1]) < 0.05 ? { ...w, geometry: { type: "Point" as const, coordinates: d.to } } : w;
            }),
          });
      });
      map.on("mouseup", () => {
        if (!drag) return;
        const d = drag;
        drag = null;
        if (!d.moved) return; // a click: the marker's click handler opens its card
        map.getCanvas().style.cursor = "";
        if (window.confirm(`Move "${d.label}" here (${d.to[1].toFixed(4)}, ${d.to[0].toFixed(4)})?`)) {
          window.dispatchEvent(new CustomEvent(INCIDENT_DROPPED, { detail: { id: d.incidentId, lat: d.to[1], lng: d.to[0], label: d.label } }));
        } else {
          (map.getSource("lens-points") as GeoJSONSource | undefined)?.setData(toGeoJsonPoints(pointsRef.current));
          (map.getSource("lens-conflict-waves") as GeoJSONSource | undefined)?.setData(wavesRef.current ?? { type: "FeatureCollection", features: [] });
        }
      });

      // Admins drag the teardrop pins (non-armed events) the same way: press, drag, release, confirm.
      let pinDrag: { pointId: string; rowId: string; label: string; x: number; y: number; to: [number, number]; moved: boolean } | null = null;
      map.on("mousedown", "lens-incident-pins", (e) => {
        if (!viewerIsAdmin() || e.originalEvent.button !== 0) return;
        const pid = (e.features?.[0]?.properties as { id?: string } | undefined)?.id;
        const rowId = situationRowId(pid);
        const point = pid ? pointsRef.current.find((p) => p.id === pid) : undefined;
        if (!rowId || !point) return;
        e.preventDefault();
        pinDrag = { pointId: point.id, rowId, label: point.title, x: e.point.x, y: e.point.y, to: [point.lng, point.lat], moved: false };
      });
      map.on("mousemove", (e) => {
        if (!pinDrag) return;
        if (!pinDrag.moved && Math.hypot(e.point.x - pinDrag.x, e.point.y - pinDrag.y) < 6) return;
        if (!pinDrag.moved) {
          pinDrag.moved = true;
          incidentHover.remove();
          map.getCanvas().style.cursor = "grabbing";
        }
        pinDrag.to = [e.lngLat.lng, e.lngLat.lat];
        const d = pinDrag;
        (map.getSource("lens-points") as GeoJSONSource | undefined)?.setData(toGeoJsonPoints(pointsRef.current.map((p) => (p.id === d.pointId ? { ...p, lng: d.to[0], lat: d.to[1] } : p))));
      });
      map.on("mouseup", () => {
        if (!pinDrag) return;
        const d = pinDrag;
        pinDrag = null;
        if (!d.moved) return;
        map.getCanvas().style.cursor = "";
        void dropSituationPin(d.rowId, d.label, d.to[1], d.to[0]).then((ok) => {
          if (!ok) (map.getSource("lens-points") as GeoJSONSource | undefined)?.setData(toGeoJsonPoints(pointsRef.current));
        });
      });

      for (const layerId of POINT_LAYERS) {
        map.on("mousemove", layerId, (e) => {
          const f = e.features?.[0];
          if (!f || f.geometry.type !== "Point") return;
          const props = f.properties as { id: string; escalationLevel?: string };
          if (!props.escalationLevel) return;
          window.clearTimeout(hoverTimer);
          if (hoverId === props.id) return;
          const incident = pointsRef.current.find((p) => p.id === props.id)?.incident;
          if (!incident) return;
          hoverId = props.id;
          hoverRoot.render(<EscalationHoverCard incident={incident} clickHint="CLICK THE MARKER FOR THE CRITERIA AND EVIDENCE" />);
          hoverPopup.setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number]).addTo(map);
        });
        map.on("mouseenter", layerId, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        // Deliberately NOT closing the popup here — it used to remove the
        // popup the instant the cursor left the marker, which meant moving
        // the mouse toward the popup itself (to read it or reach the "Open
        // source" link) closed it before you could. A popup now only closes
        // when you click elsewhere on the map, click its own close button,
        // or open a different point's popup (MapLibre's default
        // closeOnClick, still in effect) — the cursor reset is all that
        // belongs here.
        map.on("mouseleave", layerId, () => {
          map.getCanvas().style.cursor = "";
          hideHoverSoon();
        });
        map.on("click", layerId, (e) => {
          const f = e.features?.[0];
          if (!f || f.geometry.type !== "Point") return;
          hideHover(); // the full card opens in the side panel
          const props = f.properties as {
            id: string;
            title: string;
            layerKey: string;
            subtitle: string;
            time: string | null;
            url: string | null;
            escalationLevel: "watch" | "elevated" | "critical" | null;
            countryCode?: string;
            evidenceCount?: number;
            actor?: string;
            details?: string;
          };
          const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates as [number, number];
          const incident = props.escalationLevel ? pointsRef.current.find((p) => p.id === props.id)?.incident : undefined;
          // An escalation marker also opens Liveuamap's own map of that
          // country, at the marker's position, in a new tab (asked for by
          // Mutua). The incident card below still opens here as before, so
          // the evidence behind the flag is not lost by following the link.
          if (props.escalationLevel) openLiveuamap(liveuamapLink(incident?.countryCode ?? props.countryCode, lat, lng, incident?.geoPrecision));
          // Evidence fetching (Conflict Escalation's "SOURCES" list) now
          // happens inside Map3DDetailPanel itself, keyed off countryCode —
          // this just hands over the feature's own fields.
          onFeatureSelectRef.current?.({
            kind: "point",
            id: props.id,
            title: props.title,
            layerKey: props.layerKey,
            subtitle: props.subtitle ?? "",
            time: props.time,
            url: props.url,
            actor: props.actor,
            details: props.details,
            lat,
            lng,
            escalationLevel: props.escalationLevel ?? undefined,
            countryCode: props.countryCode,
            evidenceCount: props.evidenceCount,
            incident,
          });
        });
      }

      readyRef.current = true;
      applyBasemapRef.current();
      fitRef.current();
      onReadyRef.current?.(map);
    });

    return () => {
      readyRef.current = false;
      onReadyRef.current?.(null);
      hoverCleanupRef.current?.();
      map.remove();
      mapRef.current = null;
    };
    // Mounted once per Map3D instance — all live updates below go through
    // setData/setLayoutProperty on the same map instead of re-creating it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const heatKey = JSON.stringify([heatStyle?.gradient, heatStyle?.radius, heatStyle?.max]);
  // The opening sequence: the screen opens from a point while the globe zooms in from far out to the working view.
  useEffect(() => {
    const onReveal = () => {
      const map = mapRef.current;
      if (!map) return;
      map.jumpTo({ zoom: 0.4, center: [20, 10], pitch: 0, bearing: 0 });
      map.easeTo({ zoom: 3.4, center: [40, 12], duration: 2600, easing: (t) => 1 - Math.pow(1 - t, 3) });
    };
    window.addEventListener("lens:intro-reveal", onReveal);
    return () => window.removeEventListener("lens:intro-reveal", onReveal);
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    (map.getSource("lens-heat") as GeoJSONSource | undefined)?.setData(toGeoJsonHeat(heatPoints));
  }, [heatPoints]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !map.getLayer("lens-heat-layer")) return;
    const p = heatPaint(heatStyle) as Record<string, unknown>;
    for (const [k, v] of Object.entries(p)) map.setPaintProperty("lens-heat-layer", k as never, v as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heatKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    (map.getSource("lens-points") as GeoJSONSource | undefined)?.setData(toGeoJsonPoints(points));
    fitRef.current();
  }, [points]);

  useEffect(() => {
    fitRef.current();
  }, [fitKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    (map.getSource("lens-paths") as GeoJSONSource | undefined)?.setData(toGeoJsonPaths(paths));
  }, [paths]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    (map.getSource("lens-territory-changes") as GeoJSONSource | undefined)?.setData(toGeoJsonTerritoryChanges(territoryChanges));
  }, [territoryChanges]);

  // Active conflict (UCDP) shading, drawn above the alert shading so the purple scale sits where no alert is.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () =>
      (map.getSource("lens-active-conflicts") as GeoJSONSource | undefined)?.setData(activeConflictMap ?? { type: "FeatureCollection", features: [] });
    if (map.getSource("lens-active-conflicts")) apply();
    else map.once("load", apply);
  }, [activeConflictMap]);

  useEffect(() => {
    applyBasemapRef.current();
  }, [basemap]);
  useEffect(() => {
    if (active) mapRef.current?.resize();
  }, [active]);

  // Waves: the escalations' positions; the animation is the map image itself (waveArt.ts).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () =>
      (map.getSource("lens-conflict-waves") as GeoJSONSource | undefined)?.setData(conflictWaves ?? { type: "FeatureCollection", features: [] });
    if (map.getSource("lens-conflict-waves")) apply();
    else map.once("load", apply);
  }, [conflictWaves]);

  // (The waves animate themselves: see waveImage in waveArt.ts.)

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    (map.getSource("lens-draw-area") as GeoJSONSource | undefined)?.setData(toGeoJsonRing(drawAreaRing));
  }, [drawAreaRing]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    map.setLayoutProperty("lens-daynight-fill", "visibility", showDayNight ? "visible" : "none");
    if (!showDayNight) return;
    (map.getSource("lens-daynight") as GeoJSONSource | undefined)?.setData(toGeoJsonRing(nightHemisphereRing(new Date())));
    // The terminator moves on the order of minutes, not frames — refreshing
    // every minute keeps it honest without redrawing constantly.
    const interval = setInterval(() => {
      (map.getSource("lens-daynight") as GeoJSONSource | undefined)?.setData(toGeoJsonRing(nightHemisphereRing(new Date())));
    }, 60_000);
    return () => clearInterval(interval);
  }, [showDayNight]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    map.setLayoutProperty("lens-buildings-3d", "visibility", showBuildings ? "visible" : "none");
  }, [showBuildings]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    if (showTerrain) {
      map.setTerrain({ source: "lens-terrain", exaggeration: 1.3 });
    } else {
      map.setTerrain(null);
    }
    applyReliefRef.current();
  }, [showTerrain]);

  return (
    <>
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
      <button
        type="button"
        className="lens-compass"
        title="Compass — click to face north"
        onClick={() => mapRef.current?.easeTo({ bearing: 0, pitch: 0 })}
        style={{ position: "absolute", left: "var(--lens-pad-left, 10px)", transition: "left 0.2s", bottom: "calc(var(--lens-brand-bottom, 10px) + 40px)", zIndex: 1000, width: 46, height: 46, borderRadius: "50%", background: "rgba(8,10,20,0.88)", border: "1px solid rgba(212,175,55,0.25)", boxShadow: "0 4px 18px rgba(0,0,0,0.4)", cursor: "pointer", padding: 0 }}
      >
        <svg width="37" height="37" viewBox="0 0 32 32" style={{ transform: `rotate(${-bearing}deg)`, transition: "transform 0.15s" }} aria-label="Compass">
          <circle cx="16" cy="16" r="14" fill="none" stroke="#9B978E" strokeWidth="0.6" opacity="0.6" />
          <path d="M16 4 L20 16 L16 14 L12 16 Z" fill="#e34948" />
          <path d="M16 28 L12 16 L16 18 L20 16 Z" fill="#e8e6e0" opacity="0.75" />
          <text x="16" y="3.6" textAnchor="middle" fontSize="5.2" fontWeight="700" fill="#e8e6e0" dominantBaseline="hanging">N</text>
        </svg>
      </button>
      {showNav && (
        <MapNavPad
          onZoomIn={() => mapRef.current?.zoomIn()}
          onZoomOut={() => mapRef.current?.zoomOut()}
          onPan={(dx, dy) => mapRef.current?.panBy([dx, dy])}
        />
      )}
    </>
  );
}

const LEVEL_LABEL: Record<"watch" | "elevated" | "critical", string> = { watch: "WATCH", elevated: "ELEVATED", critical: "CRITICAL" };

/**
 * The clicked feature's detail, docked to the left side of the map instead
 * of floating as a MapLibre Popup anchored to the clicked point — a
 * floating bubble could sit on top of nearby markers and got clipped at the
 * map's own edges (a point near the right edge would push its popup half
 * off-screen); a fixed side panel never does either. Renders nothing when
 * `feature` is null. Conflict Escalation's evidence/"SOURCES" list — up to
 * 100+ links — is fetched here (not in Map3D's click handler) once a
 * country's point is selected, the same lazy load the old popup did, just
 * driven by a real useEffect/useState now instead of patching the popup's
 * DOM node after the fact.
 */
export function Map3DDetailPanel({ feature, onClose }: { feature: Map3DSelectedFeature | null; onClose: () => void }) {
  const incident = feature?.kind === "point" ? feature.incident : undefined;
  // The country-level evidence fetch below only runs against a backend that
  // predates incidents (no `incident` on the feature).
  const countryCode = feature?.kind === "point" && !incident ? feature.countryCode : undefined;
  const [evidence, setEvidence] = useState<EscalationEvidenceItemLike[] | null>(null);
  const [evidenceError, setEvidenceError] = useState(false);

  useEffect(() => {
    setEvidence(null);
    setEvidenceError(false);
    if (!countryCode) return;
    let cancelled = false;
    api
      .getConflictEscalationEvidence(countryCode)
      .then((res) => {
        if (cancelled) return;
        setEvidence(res.items);
      })
      .catch(() => {
        if (cancelled) return;
        setEvidenceError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [countryCode]);

  if (!feature) return null;

  const title = feature.title;
  const url = feature.url;

  return (
    <div className="lens-detail-panel">
      <button className="lens-detail-panel-close" onClick={onClose} aria-label="Close">
        ×
      </button>

      {feature.kind === "territory" ? (
        <div className="lens-popup-card">
          <div className="lens-popup-title lens-popup-title--elevated">◇ {title}</div>
          <div className="lens-popup-layer">TERRITORY CHANGE (APPROXIMATE)</div>
          <div className="lens-popup-desc">{feature.detail}</div>
          {feature.time && <div className="lens-popup-time">{new Date(feature.time).toLocaleString()}</div>}
          {url && (
            <a className="lens-popup-link" href={url} target="_blank" rel="noopener noreferrer">
              [ OPEN SOURCE ↗ ]
            </a>
          )}
        </div>
      ) : incident ? (
        <EscalationIncidentCard incident={incident} />
      ) : feature.escalationLevel ? (
        <div className="lens-popup-card lens-popup-card--escalation">
          <div className={`lens-popup-title lens-popup-title--${feature.escalationLevel}`}>⚠ {title}</div>
          {/* Fallback card, shown only against a backend that predates
           *  incidents (no `incident` on the feature). */}
          <div className="lens-popup-desc">{feature.subtitle}</div>
          <div className="lens-popup-grid">
            <div>
              <div className="lens-popup-label">SEVERITY</div>
              <div className={`lens-popup-value lens-popup-value--${feature.escalationLevel}`}>{LEVEL_LABEL[feature.escalationLevel]}</div>
            </div>
            <div>
              <div className="lens-popup-label">COORDS</div>
              <div className="lens-popup-value">
                {feature.lat.toFixed(3)}°, {feature.lng.toFixed(3)}°
              </div>
            </div>
          </div>
          {url && (
            <a className="lens-popup-link" href={url} target="_blank" rel="noopener noreferrer">
              [ OPEN SOURCE ↗ ]
            </a>
          )}
          {countryCode && (
            <>
              <div className="lens-popup-evidence-header">SOURCES{feature.evidenceCount ? ` (${feature.evidenceCount})` : ""}</div>
              <div className="lens-popup-evidence-list">
                {evidenceError ? (
                  <div className="lens-popup-evidence-empty">Sources failed to load.</div>
                ) : evidence === null ? (
                  <div className="lens-popup-evidence-empty">Loading sources…</div>
                ) : evidence.length === 0 ? (
                  <div className="lens-popup-evidence-empty">No individual source links captured for this window.</div>
                ) : (
                  evidence.map((item, i) => {
                    // Africa Wire and GDELT-article items both carry a real
                    // article title (the "combine their reachable links of
                    // all articles pulled with the specified indicators"
                    // link type) — plain GDELT bulk events only ever have a
                    // place name, no article title, so fall back to that.
                    const isArticle = item.source === "africa-wire" || item.source === "gdelt-article" || item.source === "article";
                    const label = isArticle ? item.title || "Untitled report" : item.placeName || "Unknown location";
                    const tagText = item.source === "africa-wire" ? "Africa Wire" : item.source === "gdelt-article" ? "GDELT" : "";
                    return (
                      <div key={i}>
                        <a className="lens-popup-evidence-link" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">
                          {i + 1}. {label}
                          {tagText && <span className="lens-popup-evidence-tag">{tagText}</span>}
                        </a>
                        {item.deepRead && (
                          <div className="lens-popup-evidence-rationale">
                            {item.deepRead.actors.length > 0 && <strong>{item.deepRead.actors.join(", ")}: </strong>}
                            {item.deepRead.rationale}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="lens-popup-card">
          <div className="lens-popup-title">{title}</div>
          <div className="lens-popup-layer">{feature.layerKey}</div>
          {feature.layerKey === "My Incidents" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, lineHeight: 1.45 }}>
              <div><span style={{ opacity: 0.6 }}>Date </span>{feature.time ? formatIncidentDate(feature.time) : "Not recorded"}</div>
              <div><span style={{ opacity: 0.6 }}>Type </span>{feature.subtitle || "Not recorded"}</div>
              {feature.actor && <div><span style={{ opacity: 0.6 }}>Actor </span>{feature.actor}</div>}
              <div style={{ marginTop: 4 }}>
                <span style={{ opacity: 0.6 }}>Details </span>
                {feature.details || "No details recorded."}
              </div>
            </div>
          ) : (
            <>
              <div className="lens-popup-desc">{feature.subtitle}</div>
              {feature.time && <div className="lens-popup-time">{new Date(feature.time).toLocaleString()}</div>}
            </>
          )}
          {url && (
            <a className="lens-popup-link" href={url} target="_blank" rel="noopener noreferrer">
              [ OPEN SOURCE ↗ ]
            </a>
          )}
          {viewerIsAdmin() && situationRowId(feature.id) && <SituationEditor key={feature.id} rowId={situationRowId(feature.id)!} summary={feature.details} date={feature.time} />}
        </div>
      )}
    </div>
  );
}

/** A date for an incident: date-only values stay date-only (no invented midnight time). */
export function formatIncidentDate(t: string): string {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return t;
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : d.toLocaleString();
}

const PRECISION_NOTE: Record<EscalationIncident["geoPrecision"], string> = {
  place: "Located at the place named in the reporting.",
  approximate: "Approximate position for the place named in the reporting.",
  region: "Region-level: the reporting names no locatable place, so the marker sits on the region.",
  country: "Country-level only: the reporting names no place, so the marker sits on the country centre.",
};

/** Renders analyst text with its inline citations ("[2]") turned into links
 *  to the numbered source they refer to. */
function CitedText({ text, incident }: { text: string; incident: EscalationIncident }) {
  const parts = text.split(/(\[\d+\])/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = /^\[(\d+)\]$/.exec(part);
        const src = m ? incident.sources.find((s) => s.n === Number(m[1])) : undefined;
        if (!src) return <span key={i}>{part}</span>;
        return (
          <a key={i} className="lens-incident-cite" href={src.url} target="_blank" rel="noopener noreferrer" title={src.title ?? src.domain}>
            {part}
          </a>
        );
      })}
    </>
  );
}

/** "5 Oct, 14:20" — when a source was published, to the minute: only reports from the last 48 hours count. */
const publishedAt = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const shortDate = (iso: string | null) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "—");

/** The detail card for one flagged escalation incident: what happened and
 *  what it means (analyst text, cited), then exactly why it is flagged —
 *  the criteria met, each indicator with the quote that establishes it,
 *  and the sources. */
/** Admin: take a wrongly placed or out-of-date incident off the map. */
function DismissIncident({ id }: { id: string }) {
  const [state, setState] = useState<"" | "busy" | "done" | string>("");
  if (state === "done") return <div style={{ marginTop: 8, fontSize: 12, color: "#86efac" }}>Removed from the map. It disappears on the next refresh.</div>;
  return (
    <div style={{ marginTop: 8 }}>
      <button
        disabled={state === "busy"}
        onClick={() => {
          if (!window.confirm("Remove this incident from the map? Use this for one that is wrongly placed or out of date.")) return;
          setState("busy");
          api.dismissIncident(id).then(
            () => setState("done"),
            (e: Error) => setState(e.message)
          );
        }}
        style={{ background: "rgba(255,80,80,0.12)", border: "1px solid rgba(255,80,80,0.45)", color: "#fca5a5", borderRadius: 6, padding: "3px 9px", fontSize: 11.5, cursor: "pointer" }}
      >
        {state === "busy" ? "Removing…" : "Remove from map (wrong place or old)"}
      </button>
      {state && state !== "busy" && <div style={{ fontSize: 11.5, color: "#fca5a5", marginTop: 4 }}>{state}</div>}
    </div>
  );
}

/** Events between the incident panel and the map for moving an incident (handled in LiveIntelView). */
export const PICK_INCIDENT_SPOT = "lens:pick-incident-spot";
export const INCIDENT_MOVED = "lens:incident-moved";
/** An admin dropped a dragged escalation marker on the globe: { id, lat, lng, label }. */
export const INCIDENT_DROPPED = "lens:incident-dropped";
/** An incident was moved to a typed place from its panel: { id, incident }. */
export const INCIDENT_RELOCATED = "lens:incident-relocated";

/** Admin: move a mislocated incident — pick the spot on the map, or type a place or coordinates — or undo a move. */
function MoveIncident({ incident }: { incident: EscalationIncident }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<"" | "busy" | "picking">("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [moved, setMoved] = useState(!!incident.movedByAnalyst);
  const [kept, setKept] = useState<string | null>(incident.keptUntil ?? null);
  useEffect(() => {
    const onMoved = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; label?: string | null; error?: string; note?: string | null }>).detail;
      if (d.id !== incident.id) return;
      setState("");
      if (d.error) setError(d.error);
      else {
        setDone(`Moved to ${d.label ?? "the new spot"}.${d.note ? ` ${d.note}` : ""}`);
        setMoved(true);
        setOpen(false);
      }
    };
    window.addEventListener(INCIDENT_MOVED, onMoved);
    return () => window.removeEventListener(INCIDENT_MOVED, onMoved);
  }, [incident.id]);
  const finish = (inc: EscalationIncident) => window.dispatchEvent(new CustomEvent(INCIDENT_RELOCATED, { detail: { id: incident.id, incident: inc } }));
  const btn = { background: "rgba(96,165,250,0.12)", border: "1px solid rgba(96,165,250,0.45)", color: "#bfdbfe", borderRadius: 6, padding: "3px 9px", fontSize: 11.5, cursor: "pointer" } as const;
  return (
    <div style={{ marginTop: 8 }}>
      {moved && (
        <div style={{ fontSize: 11.5, color: "#93c5fd", marginBottom: 4 }}>
          📍 Placed by an analyst.{" "}
          <button
            style={{ ...btn, padding: "1px 7px" }}
            onClick={() => {
              if (!window.confirm("Undo the move? The incident goes back to where its reporting places it on the next refresh.")) return;
              api.resetIncidentLocation(incident.id).then(() => { setMoved(false); setDone("Move undone; it returns to its reported place on the next refresh (within five minutes)."); window.dispatchEvent(new CustomEvent("lens:reload-layer", { detail: "conflict-escalation" })); window.dispatchEvent(new CustomEvent("lens:reload-waves")); }, (e: Error) => setError(e.message));
            }}
          >
            Undo move
          </button>
        </div>
      )}
      {done && <div style={{ fontSize: 11.5, color: "#86efac", marginBottom: 4 }}>{done}</div>}
      <div style={{ fontSize: 11.5, color: "#93c5fd", marginBottom: 6 }}>
        {kept ? `📌 Kept on the map until ${new Date(kept).toLocaleDateString(undefined, { day: "numeric", month: "short" })}. ` : ""}
        <button
          style={{ ...btn, padding: "1px 7px" }}
          onClick={() => {
            const days = kept ? 0 : 7;
            api.keepIncident(incident.id, days).then(
              (inc) => { setKept(inc.keptUntil ?? null); setDone(days ? "Kept on the map for 7 days, whatever the age of its reports." : "It will leave the map when its reports age out."); window.dispatchEvent(new CustomEvent("lens:reload-layer", { detail: "conflict-escalation" })); },
              (e: Error) => setError(e.message)
            );
          }}
        >
          {kept ? "Let it expire normally" : "Keep on map for 7 days"}
        </button>
      </div>
      {!open ? (
        <>
          <button style={btn} onClick={() => { setOpen(true); setError(null); setDone(null); }}>Move marker (wrong place)</button>
          <div style={{ fontSize: 11, color: "#8a93a6", marginTop: 3 }}>Or drag the marker on the globe and drop it where it happened.</div>
        </>
      ) : (
        <div style={{ border: "1px solid rgba(96,165,250,0.35)", borderRadius: 6, padding: 8, display: "flex", flexDirection: "column", gap: 6 }}>
          <button
            style={{ ...btn, background: state === "picking" ? "rgba(96,165,250,0.35)" : btn.background }}
            onClick={() => { setState("picking"); setError(null); window.dispatchEvent(new CustomEvent(PICK_INCIDENT_SPOT, { detail: { id: incident.id } })); }}
          >
            {state === "picking" ? "Click the spot on the map… (Esc to cancel)" : "Pick the spot on the map"}
          </button>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Town in ${incident.countryName}, or lat, lon`}
              style={{ flex: 1, padding: "4px 7px", fontSize: 12, borderRadius: 5, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(0,0,0,0.3)", color: "inherit" }}
              onKeyDown={(e) => e.key === "Enter" && text.trim() && (e.currentTarget.nextElementSibling as HTMLButtonElement | null)?.click()}
            />
            <button
              style={btn}
              disabled={!text.trim() || state === "busy"}
              onClick={() => { setState("busy"); setError(null); api.relocateIncident(incident.id, { place: text.trim() }).then(finish, (e: Error) => { setState(""); setError(e.message); }); }}
            >
              {state === "busy" ? "Moving…" : "Move"}
            </button>
          </div>
          <button style={{ ...btn, background: "transparent", borderColor: "rgba(255,255,255,0.2)", color: "#aaa" }} onClick={() => { setOpen(false); setState(""); window.dispatchEvent(new CustomEvent(PICK_INCIDENT_SPOT, { detail: { id: null } })); }}>Cancel</button>
        </div>
      )}
      {error && <div style={{ fontSize: 11.5, color: "#fca5a5", marginTop: 4 }}>{error}</div>}
    </div>
  );
}

/** Admin: escalation incidents that left the map in the last week, each with a button to bring it back. */
export function ExpiredIncidents({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<(EscalationIncident & { removed?: boolean; status?: string; alertOpen?: boolean })[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // A place or word to find any incident of the last two weeks, on the map or not, its alert open or closed.
  const [q, setQ] = useState("");
  useEffect(() => {
    const text = q.trim();
    if (text.length >= 3) {
      const t = setTimeout(() => api.searchIncidents(text).then((r) => setItems(r.incidents), (e: Error) => setMsg(e.message)), 300);
      return () => clearTimeout(t);
    }
    api.expiredIncidents().then((r) => setItems(r.incidents), (e: Error) => setMsg(e.message));
  }, [q]);
  return (
    <div style={{ background: "rgba(10,14,26,0.97)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 10, padding: 12, width: 380, maxHeight: 420, overflowY: "auto", color: "#e8e6e0", boxShadow: "0 12px 32px rgba(0,0,0,0.5)" }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 8 }}>
        <b style={{ flex: 1, fontSize: 13 }}>Incidents that left the map or were removed (last 7 days)</b>
        <button onClick={onClose} style={{ background: "none", border: "none", color: "#aaa", cursor: "pointer" }}>✕</button>
      </div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find any incident by place or word (e.g. Tsorona)…"
        style={{ width: "100%", boxSizing: "border-box", marginBottom: 8, padding: "6px 8px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(255,255,255,0.06)", color: "#e8e6e0", fontSize: 12 }}
      />
      {msg && <div style={{ fontSize: 12, color: "#86efac", marginBottom: 6 }}>{msg}</div>}
      {items === null && <div style={{ fontSize: 12, color: "#999" }}>Loading…</div>}
      {items?.length === 0 && <div style={{ fontSize: 12, color: "#999" }}>None.</div>}
      {items?.map((i) => (
        <div key={i.id} style={{ borderTop: "1px solid rgba(255,255,255,0.08)", padding: "7px 0", display: "flex", gap: 8, alignItems: "flex-start" }}>
          <div style={{ flex: 1, fontSize: 12 }}>
            <div style={{ fontWeight: 700 }}>
              {(i.removed || i.status === "dismissed") && <span style={{ fontSize: 10, padding: "0 5px", marginRight: 5, borderRadius: 3, background: "rgba(255,80,80,0.2)", color: "#fca5a5" }}>REMOVED</span>}
              {i.status === "expired" && <span style={{ fontSize: 10, padding: "0 5px", marginRight: 5, borderRadius: 3, background: "rgba(255,255,255,0.12)", color: "#ccc" }}>EXPIRED</span>}
              {i.status === "active" && <span style={{ fontSize: 10, padding: "0 5px", marginRight: 5, borderRadius: 3, background: "rgba(34,197,94,0.2)", color: "#86efac" }}>ON MAP{i.alertOpen === false ? " · ALERT CLOSED" : ""}</span>}
              {i.headline}
            </div>
            <div style={{ color: "#9b978e" }}>{i.locationLabel ? `${i.locationLabel}, ${i.countryName}` : i.countryName} · {i.level} · last event {i.lastEventDate ?? "—"}</div>
          </div>
          <button
            style={{ background: "rgba(96,165,250,0.15)", border: "1px solid rgba(96,165,250,0.5)", color: "#bfdbfe", borderRadius: 6, padding: "3px 8px", fontSize: 11.5, cursor: "pointer", whiteSpace: "nowrap" }}
            onClick={() =>
              api.keepIncident(i.id, 7).then(
                () => {
                  setItems((xs) => (xs ?? []).filter((x) => x.id !== i.id));
                  setMsg(`Brought back for 7 days: ${i.headline}`);
                  window.dispatchEvent(new CustomEvent("lens:reload-layer", { detail: "conflict-escalation" }));
                  window.dispatchEvent(new CustomEvent("lens:reload-waves"));
                },
                (e: Error) => setMsg(e.message)
              )
            }
          >
            {i.status === "active" ? (i.alertOpen === false ? "Reopen alert" : "Keep 7 days") : "Bring back"}
          </button>
        </div>
      ))}
    </div>
  );
}

const OUTCOME_TEXT: Record<string, string> = {
  "set aside: diplomatic_or_political_only": "set aside: political or diplomatic only, no armed event",
  "set aside: crime_or_unrest_without_armed_actor": "set aside: crime or unrest, no armed actor",
  "set aside: humanitarian_only": "set aside: humanitarian only",
  "set aside: no_specific_incident": "set aside: no specific new incident",
  "set aside: old_event": "set aside: event too old",
  "set aside: outside_africa": "set aside: outside the area covered",
};
const outcomeText = (o: string) => OUTCOME_TEXT[o] ?? o.replace(/_/g, " ");

/** Admin: why an area's reporting did or did not become escalation incidents. */
export function CoverageCheck({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("Tigray");
  const [hours, setHours] = useState(72);
  const [data, setData] = useState<EscalationCoverage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = () => {
    setBusy(true);
    setError(null);
    api.escalationCoverage(q, hours).then((d) => setData(d), (e: Error) => setError(e.message)).finally(() => setBusy(false));
  };
  useEffect(run, []); // eslint-disable-line react-hooks/exhaustive-deps
  const box = { background: "rgba(10,14,26,0.97)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 10, padding: 12, width: 520, maxHeight: 520, overflowY: "auto" as const, color: "#e8e6e0", boxShadow: "0 12px 32px rgba(0,0,0,0.5)", fontSize: 12 };
  const h = { fontWeight: 700, fontSize: 12, color: "#d4af37", margin: "10px 0 4px", letterSpacing: "0.05em" };
  return (
    <div style={box}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
        <b style={{ fontSize: 13, flex: 1 }}>Coverage check</b>
        <button onClick={onClose} style={{ background: "none", border: "none", color: "#aaa", cursor: "pointer" }}>✕</button>
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && run()} placeholder="Tigray, or place names separated by commas" style={{ flex: 1, padding: "4px 7px", borderRadius: 5, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(0,0,0,0.3)", color: "inherit", fontSize: 12 }} />
        <select value={hours} onChange={(e) => setHours(Number(e.target.value))} style={{ background: "#111827", color: "#e8e6e0", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 5, fontSize: 12 }}>
          <option value={24}>24 h</option><option value={48}>48 h</option><option value={72}>3 days</option><option value={168}>7 days</option>
        </select>
        <button onClick={run} disabled={busy} style={{ background: "rgba(212,175,55,0.18)", border: "1px solid #d4af37", color: "#f3e3a6", borderRadius: 5, padding: "3px 10px", cursor: "pointer", fontSize: 12 }}>{busy ? "…" : "Check"}</button>
      </div>
      {error && <div style={{ color: "#fca5a5" }}>{error}</div>}
      {data && (
        <>
          <div style={h}>ARTICLES AND POSTS READ ({data.articles.total})</div>
          {Object.entries(data.articles.byOutcome).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
            <div key={k} style={{ display: "flex", gap: 8 }}><span style={{ width: 34, textAlign: "right", fontWeight: 700 }}>{v}</span><span style={{ color: k.startsWith("became") ? "#86efac" : "#cbd5e1" }}>{outcomeText(k)}</span></div>
          ))}
          <div style={h}>TELEGRAM POSTS NAMING THE AREA ({data.telegram.matching})</div>
          <div>{data.telegram.passedFilter} passed the first filter · {data.telegram.read} read by the AI · <b style={{ color: data.telegram.neverRead ? "#fbbf24" : undefined }}>{data.telegram.neverRead} waiting or never read</b> · {data.telegram.matching - data.telegram.passedFilter} stopped by the filter</div>
          <div style={h}>INCIDENTS ON THE MAP FROM IT ({data.incidents.length})</div>
          {data.incidents.map((i) => <div key={i.id}>• {i.headline ?? "—"} <span style={{ color: "#9b978e" }}>({i.location_label ?? ""}, {i.level}, {i.status})</span></div>)}
          <div style={h}>LATEST ARTICLES AND WHAT BECAME OF THEM</div>
          {data.articles.examples.map((a) => (
            <div key={a.url} style={{ borderTop: "1px solid rgba(255,255,255,0.06)", padding: "4px 0" }}>
              <a href={a.url} target="_blank" rel="noreferrer" style={{ color: "#bfdbfe" }}>{a.title}</a> <span style={{ color: "#777" }}>· {a.domain}</span>
              <div style={{ color: a.outcome.startsWith("became") ? "#86efac" : "#9b978e" }}>{outcomeText(a.outcome)}{a.note ? ` — ${a.note}` : ""}</div>
            </div>
          ))}
          {data.telegram.waiting.length > 0 && <div style={h}>TELEGRAM POSTS NOT YET READ</div>}
          {data.telegram.waiting.map((p) => (
            <div key={p.link} style={{ borderTop: "1px solid rgba(255,255,255,0.06)", padding: "4px 0" }}>
              <a href={p.link} target="_blank" rel="noreferrer" style={{ color: "#bfdbfe" }}>{p.channel}</a> <span style={{ color: "#777" }}>{p.published?.slice(0, 16).replace("T", " ")}</span>
              <div style={{ color: "#cbd5e1" }}>{p.text}</div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function EscalationIncidentCard({ incident }: { incident: EscalationIncident }) {
  const where = incident.locationLabel ? `${incident.locationLabel}, ${incident.countryName}` : incident.countryName;
  const dates = incident.firstEventDate && incident.lastEventDate && incident.firstEventDate !== incident.lastEventDate
    ? `${shortDate(incident.firstEventDate)} – ${shortDate(incident.lastEventDate)}`
    : shortDate(incident.lastEventDate);
  const liveuamap = liveuamapLink(incident.countryCode, incident.lat, incident.lon, incident.geoPrecision);
  return (
    <div className="lens-popup-card lens-popup-card--escalation lens-incident">
      {incident.terrorism && (
        <div style={{ display: "inline-block", marginBottom: 4, padding: "2px 7px", borderRadius: 4, background: "#0b0b0b", border: "1px solid #ff3d3d", color: "#ff6b6b", fontSize: 10.5, fontWeight: 800, letterSpacing: "0.08em" }}>
          TERRORIST ATTACK{incident.terrorGroups && incident.terrorGroups.length ? ` · ${incident.terrorGroups.join(", ")}` : ""}
        </div>
      )}
      <div className={`lens-popup-title lens-popup-title--${incident.level}`}>⚠ {incident.headline}</div>
      <div className="lens-popup-layer">{where}</div>
      <div className={`lens-incident-precision lens-incident-precision--${incident.geoPrecision}`}>{PRECISION_NOTE[incident.geoPrecision]}</div>
      {incident.preliminary && <div className="lens-incident-preliminary">PRELIMINARY · FROM HEADLINES · NOT YET READ IN FULL</div>}
      <EscalationMap incidentId={incident.id} />
      {viewerIsAdmin() && <MoveIncident key={incident.id} incident={incident} />}
      {viewerIsAdmin() && <DismissIncident id={incident.id} />}
      <a className="lens-popup-link" href={liveuamap.url} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: 8 }}>
        [ OPEN {liveuamap.mapName.toUpperCase()} ON LIVEUAMAP ↗ ]
      </a>

      <div className="lens-popup-grid lens-incident-grid">
        <div>
          <div className="lens-popup-label">SEVERITY</div>
          <div className={`lens-popup-value lens-popup-value--${incident.level}`}>{LEVEL_LABEL[incident.level]}</div>
        </div>
        <div>
          <div className="lens-popup-label">EVENT DATE · LAST 48 H</div>
          <div className="lens-popup-value">{dates}</div>
        </div>
        <div>
          <div className="lens-popup-label">SOURCES</div>
          <div className="lens-popup-value">{incident.sources.length}</div>
        </div>
        <div>
          <div className="lens-popup-label">REPORTED DEATHS</div>
          <div className="lens-popup-value">{incident.fatalitiesMax ?? "none stated"}</div>
        </div>
      </div>

      <div className="lens-incident-heading">{incident.preliminary ? "WHAT IS BEING REPORTED" : "WHAT HAPPENED"}</div>
      <div className="lens-popup-desc">
        <CitedText text={incident.summary} incident={incident} />
      </div>
      {incident.assessment && (
        <>
          <div className="lens-incident-heading">{incident.preliminary ? "JUDGEMENT" : "ASSESSMENT"}</div>
          <div className="lens-popup-desc">
            <CitedText text={incident.assessment} incident={incident} />
          </div>
        </>
      )}
      {incident.outlook && (
        <>
          <div className="lens-incident-heading">WATCH FOR</div>
          <div className="lens-popup-desc">
            <CitedText text={incident.outlook} incident={incident} />
          </div>
        </>
      )}
      {incident.caveats && <div className="lens-incident-caveat">{incident.caveats}</div>}

      <div className="lens-incident-heading">WHY THIS IS FLAGGED — CRITERIA MET</div>
      <ul className="lens-incident-list">
        {incident.criteriaMet.map((c, i) => (
          <li key={i}>{c}</li>
        ))}
      </ul>

      <div className="lens-incident-heading">INDICATORS AND THE TEXT BEHIND THEM</div>
      {incident.indicators.map((ind) => (
        <div key={ind.id} className="lens-incident-indicator">
          <div className={`lens-incident-indicator-label lens-incident-indicator-label--${ind.tier}`}>{ind.label}</div>
          {ind.evidence.map((ev, i) => {
            const src = incident.sources.find((s) => s.n === ev.source);
            return (
              <div key={i} className="lens-incident-quote">
                “{ev.quote}”{" "}
                {src && (
                  <a className="lens-incident-cite" href={src.url} target="_blank" rel="noopener noreferrer" title={src.title ?? src.domain}>
                    [{src.n}] {src.domain}
                  </a>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {incident.actors.length > 0 && (
        <>
          <div className="lens-incident-heading">ACTORS NAMED</div>
          <div className="lens-popup-desc">{incident.actors.join(" · ")}</div>
        </>
      )}

      <div className="lens-incident-heading">SOURCES ({incident.sources.length})</div>
      <div className="lens-incident-sources">
        {incident.sources.map((s) => (
          <a key={s.n} className="lens-incident-source" href={s.url} target="_blank" rel="noopener noreferrer">
            [{s.n}] {s.title || s.domain}
            <span className="lens-incident-source-meta">
              {s.domain} · {publishedAt(s.publishedAt)}
              {s.textBasis === "feed_summary" ? " · summary only" : s.textBasis === "headline" ? " · headline only" : s.textBasis === "opening" ? " · first paragraphs" : ""}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

/** Narrowed shape of api.ts's EscalationEvidenceItem — declared locally so
 *  this file doesn't need a type-only import just for these few fields. */
interface EscalationEvidenceItemLike {
  placeName: string;
  sourceUrl: string;
  source?: "gdelt" | "africa-wire" | "gdelt-article" | "article";
  title?: string;
  /** An LLM's own reading of this specific item (backend's lib/deepRead.ts)
   *  — "every escalation gives a list of information that have warranted
   *  the coding": shown as a short rationale line under the link itself,
   *  rather than leaving that reasoning only in the API response. Absent
   *  when this item wasn't deep-read yet (see deepRead.ts's own doc
   *  comment on when that happens). */
  deepRead?: { confidence: "high" | "medium" | "low"; actors: string[]; locationName: string | null; rationale: string };
}
