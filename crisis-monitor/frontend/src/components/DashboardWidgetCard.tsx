import { exportAllowed, stampCanvas } from "../exportGuard";
import MapBrand from "./MapBrand";
import L from "leaflet";
import { ACTOR_CATEGORIES, classifyIncident, pinSvg } from "./actorTheme";
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LabelList,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  FunnelChart,
  Funnel,
  Sankey,
} from "recharts";
import { hierarchy, pack } from "d3-hierarchy";
import { MapContainer, TileLayer, CircleMarker, Marker as LeafletMarker, Tooltip as LeafletTooltip, useMap } from "react-leaflet";
import { HeatmapLayer } from "./HeatmapLayer";
import { FastMarkers, type FastPoint } from "./FastMarkers";
import LeafletMapControls from "./LeafletMapControls";
import { BASEMAPS, basemapKeys, resolveBasemap, type BasemapKey } from "./mapConstants";
import { LiveLayersOverlay, LiveLayersPicker, useLiveLayers } from "./LiveLayersKit";
const PoiWidget = lazy(() => import("./poi/PoiWidget"));
const IncidentDecomp = lazy(() => import("./IncidentDecomp"));
import { useMapTilerKey, tileOptions } from "../mapProvider";
import VictimsWidget, { groupOfVictimRow } from "./VictimsWidget";
import { ComposableMap, Geographies, Geography, Marker, ZoomableGroup } from "react-simple-maps";
import { geoCentroid } from "d3-geo";
import worldTopology from "world-atlas/countries-50m.json?url";

// Dynamically imported, not statically — this is the whole point: Three.js
// and react-globe.gl are heavy, and every dashboard that never uses a globe
// widget should never pay for that weight in its initial page load.
const GlobeWidget = lazy(() => import("./GlobeWidget"));
const RouteDrawingGlobe = lazy(() => import("./RouteDrawingGlobe"));
const LabelDrawingGlobe = lazy(() => import("./LabelDrawingGlobe"));
import { LABEL_TYPE_META, LABEL_TYPES, labelIconSvg, type LabelType } from "./labelTypes";
import * as XLSX from "xlsx";
import "leaflet/dist/leaflet.css";
import { api } from "../api";
import { GEO_REGISTRY, findGeoHierarchy, getGeoLevel } from "../registry";
import html2canvas from "html2canvas";
import { captureElementAsGif, downloadBlob, type GifCaptureProgress } from "../gifCapture";
import PublishVisualButton from "./PublishVisual";
import { exportElement } from "../report/elementExport";
import type { CrosstabRow, Dataset, DatasetColumn, DatasetSummary, DashboardWidget, NormalizedDashboardStats, PivotableField, WidgetDataField, WidgetType } from "../api";
import { detectColumnType } from "./DatasetsPanel";

const TOOLTIP_STYLE = { background: "var(--panel-raised)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 };
const PIE_COLORS = ["#0d9488", "#2f66f0", "#b3690b", "#d1352b", "#7c3aed", "#0891b2", "#65a30d", "#db2777", "#ea580c", "#4d7c0f"];

const dashboardPins = new Map<string, L.DivIcon>();
function dashboardPin(color: string): L.DivIcon {
  let ic = dashboardPins.get(color);
  if (!ic) {
    ic = L.divIcon({ html: pinSvg(color, 12), className: "incident-marker-icon", iconSize: [12, 16], iconAnchor: [6, 15], tooltipAnchor: [0, -16] });
    dashboardPins.set(color, ic);
  }
  return ic;
}

/** Curated starting points, Tableau/Power-BI-style — each just a normal
 *  palette (array of colors), same shape as a fully custom one. Picking a
 *  preset copies its colors into the widget's own palette, which can then be
 *  edited freely (add/remove/reorder/recolor any entry), so this isn't a
 *  fixed set of themes to choose between — it's a starting point for an
 *  open-ended one. */
export const PRESET_THEMES: { name: string; colors: string[] }[] = [
  { name: "Signal", colors: PIE_COLORS },
  { name: "Ocean", colors: ["#0891b2", "#0d9488", "#2563eb", "#0369a1", "#155e75", "#134e4a"] },
  { name: "Sunset", colors: ["#f97316", "#ea580c", "#dc2626", "#db2777", "#c026d3", "#f59e0b"] },
  { name: "Forest", colors: ["#166534", "#15803d", "#65a30d", "#4d7c0f", "#84cc16", "#0f766e"] },
  { name: "Berry", colors: ["#7c3aed", "#a21caf", "#db2777", "#e11d48", "#9333ea", "#6d28d9"] },
  { name: "Corporate", colors: ["#1e3a5f", "#2f66f0", "#64748b", "#0d9488", "#475569", "#334155"] },
  { name: "Vibrant", colors: ["#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899"] },
  { name: "Earth", colors: ["#78350f", "#92400e", "#b45309", "#a16207", "#854d0e", "#57534e"] },
];

export const COLOR_SWATCHES = ["#0d9488", "#2f66f0", "#b3690b", "#d1352b", "#7c3aed", "#0891b2", "#65a30d", "#db2777"];

export const CATEGORY_FIELDS: WidgetDataField[] = [
  "by_sector",
  "by_actor",
  "by_tactic",
  "by_province",
  "by_country",
  "by_severity",
  "by_county",
  "by_district",
  "by_city",
  "by_suburb",
  "by_operation",
  "by_target",
  "by_interest_group",
  "by_actual_main_victim",
  "by_intended_primary_target",
];
export const FIELDS_FOR_TYPE: Record<WidgetType, WidgetDataField[]> = {
  stat: ["total", "deaths", "injuries", "kidnappings_ngo"],
  bar: CATEGORY_FIELDS,
  pie: CATEGORY_FIELDS,
  line: ["time_series", ...CATEGORY_FIELDS],
  map: [],
  radar: CATEGORY_FIELDS,
  funnel: CATEGORY_FIELDS,
  // Choropleth needs a category whose values are real place names it can
  // shade on a map — only country/province have matching boundary data;
  // county/district/etc. would need even more granular geometry this app
  // doesn't have.
  choropleth: ["by_country", "by_province"],
  // Calendar heatmap always uses stats.daily directly, like map does with
  // its incident list — no user-selectable breakdown field applies.
  calendar: [],
  // Primary field only — the secondary ("break down by") field is what makes
  // these genuinely two-variable, handled the same way as bar/line's own
  // optional second variable, just required here instead of optional (a
  // one-variable flow/network diagram isn't meaningful).
  sankey: CATEGORY_FIELDS,
  network: CATEGORY_FIELDS,
  bubble: CATEGORY_FIELDS,
  globe: ["by_country"],
  heatmap_table: CATEGORY_FIELDS,
  // Same value fields as stat — a bullet chart is the same single-value
  // mechanism, just displayed against threshold markers instead of as a
  // plain number.
  bullet: ["total", "deaths", "injuries", "kidnappings_ngo"],
  // Visuals built on the any-data engine are drawn by components/viz, never by this card.
  viz: [],
  // Draws from the victims-by-group figures, not a single field.
  victims: [],
  // A point of interest's own incidents (poi/PoiWidget.tsx).
  poi: [],
  // Every field at once: the user picks what to break down by, level by level (IncidentDecomp.tsx).
  decomposition: [],
};
export const WIDGET_TYPES: { value: WidgetType; label: string }[] = [
  { value: "stat", label: "Stat card" },
  { value: "bar", label: "Bar chart" },
  { value: "line", label: "Line chart" },
  { value: "pie", label: "Pie chart" },
  { value: "radar", label: "Radar chart" },
  { value: "funnel", label: "Funnel chart" },
  { value: "choropleth", label: "Choropleth map" },
  { value: "globe", label: "3D globe" },
  { value: "calendar", label: "Calendar heatmap" },
  { value: "sankey", label: "Sankey (flow between 2 fields)" },
  { value: "network", label: "Network (links between 2 fields)" },
  { value: "bubble", label: "Packed-circle bubbles" },
  { value: "map", label: "Incident map" },
  { value: "heatmap_table", label: "Heatmap table (2 fields)" },
  { value: "bullet", label: "Bullet chart (value vs. thresholds)" },
  { value: "victims", label: "Women, men & children killed (hemicycle)" },
  { value: "decomposition", label: "Decomposition tree (press + to break down by any field)" },
  { value: "poi", label: "Point of interest: rings, decomposition, map…" },
];

/** Only these types' rendering actually reads from a dataset when
 *  widget.datasetId is set — calendar assumes daily incident buckets and
 *  map assumes lat/lng, neither of which a generic spreadsheet can be
 *  assumed to have. Offering those against an uploaded dataset would
 *  silently show nothing (or incidents data) regardless of which dataset
 *  was picked, so they're left off the list here rather than offered and
 *  quietly wrong. Sankey/network/heatmap_table read from the same generic
 *  two-field crosstab bar/line already use, so they work for either source
 *  just fine. Bullet reuses the same dataset-sum mechanism as stat.
 *  Choropleth and globe are both included by explicit request — the
 *  chosen location column needs to actually contain country (or, for
 *  choropleth, province) names for anything to shade/plot; anything else
 *  just renders an empty map rather than crashing, so this is a real but
 *  safe caveat, not a broken feature. Globe is also used for hand-placed
 *  labels/routes independent of any data source at all, so pairing those
 *  with a dataset's own breakdown is a real, common use beyond just the
 *  country-shading case choropleth is limited to. */
export const DATASET_COMPATIBLE_TYPES: WidgetType[] = [
  "stat",
  "bar",
  "line",
  "pie",
  "radar",
  "funnel",
  "bubble",
  "sankey",
  "network",
  "calendar",
  "heatmap_table",
  "bullet",
  "globe",
  "choropleth",
];

/** Web-safe system fonts only — no webfont loading, so every option here is
 *  guaranteed to actually render as chosen rather than silently falling back
 *  on whatever device someone's viewing the dashboard on. */
const LABEL_FONT_OPTIONS = ["Arial", "Helvetica", "Georgia", "Times New Roman", "Courier New", "Verdana", "Trebuchet MS", "Impact"];

/** The tick-label style object for a recharts axis (XAxis/YAxis/
 *  PolarAngleAxis/PolarRadiusAxis) — the category names along an axis
 *  (bar chart categories, radar's spoke labels like "Agwelek"/"SSPDF",
 *  etc.), not the data-value labels shown on the bars/slices themselves
 *  (those go through a separate path gated by showDataLabels). Every
 *  recharts axis in this file uses this same helper so font size,
 *  family, and bold apply identically everywhere rather than each axis
 *  having its own separately-hardcoded style object. baseFontSize is
 *  each axis's own sensible default when the widget hasn't set one —
 *  radar's spoke labels default smaller than a bar chart's axis, for
 *  instance, since there are usually more of them packed into less
 *  space. */
function axisTickStyle(widget: DashboardWidget, baseFontSize: number, fill: string = "var(--text-muted)") {
  return {
    fontSize: widget.labelFontSize ?? baseFontSize,
    fontFamily: widget.labelFontFamily,
    fontWeight: widget.labelBold ? 700 : undefined,
    fill,
  };
}

/** Same idea as axisTickStyle above, for a chart's <Legend> — recharts
 *  applies this as a wrapper style around the whole legend, not per-item,
 *  but fontSize/fontFamily/fontWeight there still reach each legend
 *  entry's text the same way CSS inheritance would. */
function legendStyle(widget: DashboardWidget) {
  return { fontSize: widget.labelFontSize ?? 11, fontFamily: widget.labelFontFamily, fontWeight: widget.labelBold ? 700 : undefined };
}

export const PIVOTABLE_FIELD_OPTIONS: PivotableField[] = [
  "sector",
  "actor",
  "tactic",
  "province",
  "country",
  "severity",
  "county",
  "district",
  "city",
  "suburb",
  "operation",
  "target",
  "interest_group",
  "actual_main_victim",
  "intended_primary_target",
];
export const PIVOT_FIELD_LABELS: Record<PivotableField, string> = {
  sector: "Sector",
  actor: "Actor",
  tactic: "Tactic",
  province: "Province",
  country: "Country",
  severity: "Severity",
  county: "County",
  district: "District",
  city: "City",
  suburb: "Suburb",
  operation: "Operation",
  target: "Target",
  interest_group: "Interest group",
  actual_main_victim: "Actual main victim",
  intended_primary_target: "Intended primary target",
};

/** Resolves a widget's effective per-category color list: an explicit custom
 *  palette wins; otherwise fall back to opacity variants of a single chosen
 *  color; otherwise the default preset. Cycles if there are more categories
 *  than colors, however many either has — no artificial cap either way. */
function paletteFor(widget: DashboardWidget, count: number): string[] {
  if (widget.palette && widget.palette.length > 0) {
    return Array.from({ length: count }, (_, i) => widget.palette![i % widget.palette!.length]);
  }
  if (widget.color) {
    return Array.from({ length: count }, (_, i) => adjustOpacity(widget.color!, i));
  }
  return Array.from({ length: count }, (_, i) => PIE_COLORS[i % PIE_COLORS.length]);
}

const FIELD_LABELS: Record<WidgetDataField, string> = {
  total: "Total incidents",
  by_sector: "By sector",
  by_actor: "By actor",
  by_tactic: "By tactic",
  by_province: "By province",
  by_country: "By country",
  by_severity: "By severity",
  time_series: "Over time",
  deaths: "Civilian deaths",
  injuries: "Civilian injuries",
  kidnappings_ngo: "NGO kidnappings",
  by_county: "By county",
  by_district: "By district",
  by_city: "By city",
  by_suburb: "By suburb",
  by_operation: "By operation",
  by_target: "By target",
  by_interest_group: "By interest group",
  by_actual_main_victim: "By actual main victim",
  by_intended_primary_target: "By intended primary target",
};

export function fieldLabel(field: WidgetDataField | string | undefined): string {
  if (!field) return "";
  return (FIELD_LABELS as Record<string, string>)[field] ?? field;
}

/** Sankey/network widgets originally always showed actor × tactic with no
 *  way to change it. A widget saved from that era has no dataField/
 *  secondaryField at all, so it still falls back to that same default here —
 *  existing dashboards don't change appearance. Once a widget has been
 *  customized (or created fresh, which fills in real fields immediately),
 *  this reads from the same generic crosstab mechanism bar/line already use. */
function relationshipData(widget: DashboardWidget, stats: NormalizedDashboardStats, crosstabs?: Record<string, CrosstabRow[]>): CrosstabRow[] {
  if (!widget.dataField) {
    return stats.actor_tactic.map((d) => ({ primary_value: d.actor, secondary_value: d.tactic, count: d.count }));
  }
  const key = crosstabKeyFor(widget);
  return (key && crosstabs?.[key]) || [];
}

function seriesFor(
  widget: DashboardWidget,
  stats: NormalizedDashboardStats,
  breakdowns?: Record<string, { value: string; count: number }[]>,
  valueMaps?: Record<string, { value: string; count: number }[]>
): { value: string; count: number }[] {
  const series = (() => {
    if (widget.datasetId) {
      // A choropleth/globe widget with a secondaryField set is asking for
      // an existing numeric value per location (population, GDP, etc.),
      // not a count of matching rows — checked and handled first, since
      // both valueMapKeyFor and breakdownKeyFor would otherwise happily
      // (but wrongly) both return non-null keys for the same widget here.
      const valueMapKey = valueMapKeyFor(widget);
      if (valueMapKey) return (valueMaps?.[valueMapKey]) || [];
      // Reuses the exact same key format breakdownKeyFor builds for
      // fetching, so lookup and fetch can never drift apart.
      const key = breakdownKeyFor(widget);
      return (key && breakdowns?.[key]) || [];
    }
    switch (widget.dataField) {
      case "by_sector":
        return stats.by_sector;
      case "by_actor":
        return stats.by_actor;
      case "by_tactic":
        return stats.by_tactic;
      case "by_province":
        return stats.by_province;
      case "by_country":
        return stats.by_country;
      case "by_severity":
        return stats.by_severity;
      default: {
        // Every other by_X field is fetched on demand rather than
        // precomputed — see breakdownKeyFor / DATA_FIELD_TO_COLUMN.
        const column = widget.dataField ? DATA_FIELD_TO_COLUMN[widget.dataField as WidgetDataField] : undefined;
        return (column && breakdowns?.[column]) || [];
      }
    }
  })();
  return widget.topN && widget.topN > 0 ? series.slice(0, widget.topN) : series;
}

/** Mirrors the backend's DATA_FIELD_TO_COLUMN exactly — widgets store their
 *  primary field as "by_province" etc., crosstabs are keyed by the bare
 *  column name to match the /crosstab endpoint's allowlist. */
export const DATA_FIELD_TO_COLUMN: Partial<Record<WidgetDataField, PivotableField>> = {
  by_sector: "sector",
  by_actor: "actor",
  by_tactic: "tactic",
  by_province: "province",
  by_country: "country",
  by_severity: "severity",
  by_county: "county",
  by_district: "district",
  by_city: "city",
  by_suburb: "suburb",
  by_operation: "operation",
  by_target: "target",
  by_interest_group: "interest_group",
  by_actual_main_victim: "actual_main_victim",
  by_intended_primary_target: "intended_primary_target",
};

/** The five originally-classic fields (plus severity) live precomputed on
 *  `stats`; everything else needs an on-demand /breakdown fetch, same
 *  mechanism as crosstabKeyFor but for a single dimension instead of two. */
const PRECOMPUTED_FIELDS: string[] = ["by_sector", "by_actor", "by_tactic", "by_province", "by_country", "by_severity"];

/** Key to look up this widget's single-field breakdown, or null if it
 *  doesn't need one (a precomputed incidents field, or no primary field at
 *  all). Dataset-sourced widgets get a namespaced "ds:<id>:<column>" key so
 *  they can never collide with an incidents column of the same name. */
export function breakdownKeyFor(widget: DashboardWidget): string | null {
  if (!widget.dataField) return null;
  if (widget.datasetId) return `ds:${widget.datasetId}:${widget.dataField}`;
  if (PRECOMPUTED_FIELDS.includes(widget.dataField)) return null;
  return DATA_FIELD_TO_COLUMN[widget.dataField as WidgetDataField] ?? null;
}

/** Only calendar widgets sourced from a dataset need this — incidents' own
 *  calendar always reads stats.daily directly, same as before. */
export function dailyKeyFor(widget: DashboardWidget): string | null {
  if (widget.type !== "calendar" || !widget.datasetId || !widget.dataField) return null;
  return `ds:${widget.datasetId}:${widget.dataField}`;
}

export function crosstabKeyFor(widget: DashboardWidget): string | null {
  if (!widget.dataField || !widget.secondaryField) return null;
  if (widget.datasetId) return `ds:${widget.datasetId}:${widget.dataField}|${widget.secondaryField}`;
  const primary = DATA_FIELD_TO_COLUMN[widget.dataField as WidgetDataField];
  if (!primary) return null;
  return `${primary}|${widget.secondaryField}`;
}

/** Only meaningful for a dataset-sourced choropleth/globe widget with both
 *  fields set — dataField as the location column, secondaryField as the
 *  numeric value column. Deliberately a distinct key format from
 *  crosstabKeyFor above, even though both read dataField+secondaryField
 *  off the same widget: they mean genuinely different things (a count of
 *  co-occurrences vs. an existing numeric value per location), fetched
 *  from a different backend endpoint, so mixing their cached results
 *  under the same key would silently show the wrong data for whichever
 *  widget looked it up second. Incidents-sourced choropleth/globe widgets
 *  never use this — country/province are always precomputed count
 *  breakdowns for incidents data, there's no equivalent "existing numeric
 *  value per row" concept there the way an uploaded dataset can have. */
export function valueMapKeyFor(widget: DashboardWidget): string | null {
  if (!widget.datasetId || !widget.dataField || !widget.secondaryField) return null;
  if (widget.type !== "choropleth" && widget.type !== "globe") return null;
  return `vm:${widget.datasetId}:${widget.dataField}|${widget.secondaryField}`;
}

/** Reshapes flat (primary, secondary, count) crosstab rows into the
 *  wide/pivoted format recharts needs for stacked bars or multi-series
 *  lines: one row per primary category, one column per secondary category.
 *  Caps the number of secondary series (not the primary categories — topN
 *  already handles that) since a stacked chart with dozens of tiny slices
 *  per bar stops being readable well before dozens of bars would. */
function pivotCrosstab(rows: CrosstabRow[], topNPrimary: number | undefined, maxSeries = 8): { data: Record<string, string | number>[]; seriesKeys: string[] } {
  const secondaryTotals = new Map<string, number>();
  for (const r of rows) secondaryTotals.set(r.secondary_value, (secondaryTotals.get(r.secondary_value) ?? 0) + r.count);
  const seriesKeys = Array.from(secondaryTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxSeries)
    .map(([k]) => k);

  const primaryTotals = new Map<string, number>();
  for (const r of rows) primaryTotals.set(r.primary_value, (primaryTotals.get(r.primary_value) ?? 0) + r.count);
  let primaryOrder = Array.from(primaryTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);
  if (topNPrimary && topNPrimary > 0) primaryOrder = primaryOrder.slice(0, topNPrimary);

  const data = primaryOrder.map((p) => {
    const row: Record<string, string | number> = { value: p };
    for (const s of seriesKeys) row[s] = 0;
    return row;
  });
  const rowByPrimary = new Map(data.map((r) => [r.value as string, r]));
  for (const r of rows) {
    if (!seriesKeys.includes(r.secondary_value)) continue;
    const row = rowByPrimary.get(r.primary_value);
    if (row) row[r.secondary_value] = r.count;
  }
  return { data, seriesKeys };
}

function statValue(widget: DashboardWidget, stats: NormalizedDashboardStats, datasetSummaries?: Record<string, DatasetSummary>): number {
  if (widget.datasetId) {
    const summary = datasetSummaries?.[widget.datasetId];
    if (!summary) return 0;
    // No field picked = row count; a numeric column picked = its sum.
    return widget.dataField ? (summary.sums[widget.dataField] ?? 0) : summary.total;
  }
  switch (widget.dataField) {
    case "total":
      return stats.total;
    case "deaths":
      return stats.deaths;
    case "injuries":
      return stats.injuries;
    case "kidnappings_ngo":
      return stats.kidnappings_ngo;
    default:
      return 0;
  }
}

/** What a dashboard map knows of each incident: enough for its hover summary and its click-through card. */
export interface MapIncidentRow {
  latitude: number; longitude: number; severity?: string | null; actor?: string | null; interest_group?: string | null; sector?: string | null; operation?: string | null; target?: string | null; tactic?: string | null;
  occurred_date?: string | null; city?: string | null; province?: string | null; precise_location?: string | null; details?: string | null;
  civilian_death_child?: number | null; civilian_death_female?: number | null; civilian_death_male?: number | null; civilian_death_unknown?: number | null;
  civilian_injury_female?: number | null; civilian_injury_male?: number | null; civilian_injury_unknown?: number | null;
}

interface Props {
  widget: DashboardWidget;
  stats: NormalizedDashboardStats;
  incidents?: MapIncidentRow[];
  /** Keyed "primaryColumn|secondaryColumn" — only present for widgets that
   *  actually have a secondaryField set; see crosstabKeyFor(). */
  crosstabs?: Record<string, CrosstabRow[]>;
  /** Keyed by bare column name for incidents fields, or "ds:<id>:<column>"
   *  for dataset-sourced fields — see breakdownKeyFor(). */
  breakdowns?: Record<string, { value: string; count: number }[]>;
  /** Keyed "vm:<datasetId>:<locationField>|<valueField>" — an existing
   *  numeric value per location (population, GDP, etc.) for a dataset-
   *  sourced choropleth/globe widget, distinct from breakdowns' row
   *  counts; see valueMapKeyFor(). */
  valueMaps?: Record<string, { value: string; count: number }[]>;
  /** Keyed "ds:<id>:<column>" — daily counts for a dataset-sourced calendar
   *  widget's chosen date column; see dailyKeyFor(). Incidents' own calendar
   *  reads stats.daily directly and never needs this. */
  dailyBreakdowns?: Record<string, { date: string; count: number }[]>;
  /** Keyed by dataset id — row count + numeric column sums, for stat cards
   *  sourced from a dataset instead of incidents. */
  datasetSummaries?: Record<string, DatasetSummary>;
  /** Who was killed, per group of actors — for the victims hemicycle. */
  victimGroups?: import("../api").VictimGroupRow[];
  /** Per-day rows by kind of actor, for a calendar limited to one kind (widget.calendarGroup). */
  monthlyGroups?: import("../api").MonthlyGroupRow[];
  /** The user's uploaded datasets, for the "Data source" selector in the
   *  edit popover — only needed where editing happens, so undefined/empty
   *  on the read-only public view is fine. */
  datasets?: Dataset[];
  /** Notifies the parent when a new dataset is created via the edit
   *  popover's quick-upload option, so it can add it to the shared
   *  datasets list every widget's own picker reads from — undefined on the
   *  read-only public view, where the editor (and this option) never
   *  renders at all. */
  onDatasetCreated?: (dataset: Dataset) => void;
  /** The dashboard-wide category filter currently in effect (see
   *  DashboardEditor's effectiveFilters) — used to visually highlight a
   *  value as "selected" whether it's pinned via click or just being
   *  hovered right now; both look the same, not to actually filter this
   *  widget's own data (every widget already gets pre-filtered data from
   *  the parent, this is purely about which bar looks active). */
  activeCrossFilters?: Partial<Record<PivotableField, string>>;
  /** Called when the mouse enters/leaves a specific value within this
   *  widget (a bar, a pie slice, a funnel stage) on an Incidents-sourced
   *  widget — sets/clears that as a dashboard-wide filter so every other
   *  widget reacts live while hovering, reverting once the mouse leaves.
   *  Undefined on the read-only public view, where nothing reacts to hover. */
  onCrossFilterHoverStart?: (field: PivotableField, value: string) => void;
  onCrossFilterHoverEnd?: () => void;
  /** Called on click — pins the value persistently (into the dashboard's
   *  saved filters, not the temporary hover overlay above), so it survives
   *  after the mouse moves away. Clicking the same value again unpins it. */
  onCrossFilterClick?: (field: PivotableField, value: string) => void;
  onRemove?: () => void;
  onRename?: (title: string) => void;
  /** Applies a partial patch to just this widget — editing lives entirely
   *  inside this card's own popover, independent of every other widget and
   *  of any shared panel elsewhere on the page. */
  onUpdate?: (patch: Partial<DashboardWidget>) => void;
}

/** Renders one dashboard widget — a stat card, bar/line/pie chart, or a small
 *  incidents map — from the same normalized stats shape whether it's being
 *  edited live in an editor or viewed read-only on a public share link.
 *  Fills 100% of whatever size its container gives it (a react-grid-layout
 *  cell in the editors, a plain CSS grid cell on the public view) rather than
 *  a fixed pixel height, so real drag-resize actually changes the chart size. */
export default function DashboardWidgetCard({
  widget,
  stats,
  incidents,
  crosstabs,
  breakdowns,
  valueMaps,
  dailyBreakdowns,
  datasetSummaries,
  victimGroups,
  monthlyGroups,
  datasets,
  onDatasetCreated,
  activeCrossFilters,
  onCrossFilterHoverStart,
  onCrossFilterHoverEnd,
  onCrossFilterClick,
  onRemove,
  onRename,
  onUpdate,
}: Props) {
  // "Dashboard editable" = the editor gave us handlers at all (it withholds
  // them entirely when the whole dashboard is locked). "Widget locked" is a
  // second, per-widget flag that can be toggled independently — locking one
  // chart doesn't touch any other, and the dashboard-level lock always wins.
  const dashboardEditable = !!(onRemove || onRename || onUpdate);
  const widgetLocked = !!widget.locked;
  const showFullControls = dashboardEditable && !widgetLocked;
  const color = widget.color || "var(--signal)";
  const series = seriesFor(widget, stats, breakdowns, valueMaps);

  // Cross-filtering only makes sense for Incidents-sourced widgets whose
  // primary dimension is one of the real categorical columns — a
  // dataset-sourced widget has no matching field in the dashboard's filters
  // at all, and only bother wiring hover handlers when a parent actually
  // gave us onCrossFilterHoverStart (never on the read-only public view,
  // where nothing should react to hover in the first place).
  const crossFilterField: PivotableField | undefined = !widget.datasetId ? DATA_FIELD_TO_COLUMN[widget.dataField as WidgetDataField] : undefined;
  const handleCrossFilterHover =
    crossFilterField && onCrossFilterHoverStart ? (value: string) => onCrossFilterHoverStart(crossFilterField, value) : undefined;
  // For two-field crosstab widgets (network, sankey) — hovering the
  // secondary side filters by the secondary field instead of the primary
  // one. Only valid for Incidents-sourced widgets whose secondaryField is
  // genuinely one of the real categorical columns, not a dataset's own
  // column name (PivotableField | string covers both).
  const secondaryCrossFilterField: PivotableField | undefined =
    !widget.datasetId && widget.secondaryField && (PIVOTABLE_FIELD_OPTIONS as string[]).includes(widget.secondaryField)
      ? (widget.secondaryField as PivotableField)
      : undefined;
  const handleSecondaryCrossFilterHover =
    secondaryCrossFilterField && onCrossFilterHoverStart ? (value: string) => onCrossFilterHoverStart(secondaryCrossFilterField, value) : undefined;
  const handleCrossFilterClick = crossFilterField && onCrossFilterClick ? (value: string) => onCrossFilterClick(crossFilterField, value) : undefined;
  const handleSecondaryCrossFilterClick =
    secondaryCrossFilterField && onCrossFilterClick ? (value: string) => onCrossFilterClick(secondaryCrossFilterField, value) : undefined;

  // A pivoted, two-variable breakdown only kicks in when the widget actually
  // has a secondaryField set and the matching crosstab data has arrived —
  // otherwise every bar/line chart renders exactly as it always has.
  const crosstabKey = crosstabKeyFor(widget);
  const crosstabRows = crosstabKey ? crosstabs?.[crosstabKey] : undefined;
  const pivoted = crosstabRows ? pivotCrosstab(crosstabRows, widget.topN) : null;

  const [showEditor, setShowEditor] = useState(false);
  // Recharts has a confirmed, currently-unresolved bug where its internal
  // hover/tooltip tracking can get stuck highlighting the last-hovered bar
  // or slice even after the mouse has genuinely left the chart — see
  // https://github.com/recharts/recharts/issues/4466 and #6946. Recharts
  // doesn't expose a public way to reset that internal state directly, but
  // forcing a remount does: incrementing this key on mouseleave (a plain
  // DOM event, handled reliably by React — unlike recharts' own SVG-based
  // mouse tracking, which is where the actual bug lives) tears down and
  // rebuilds the chart with fresh internal state. This only fires once the
  // mouse has already left, so the brief remount isn't visually noticeable —
  // nothing on screen is changing at that moment.
  const [chartResetKey, setChartResetKey] = useState(0);
  // Tracks whether the mouse is currently over this specific widget's chart
  // area — set via the same wrapping div's mouseenter/mouseleave used below.
  // Needed to fix a real conflict between two things that otherwise fight
  // each other: hovering a bar here updates activeCrossFilters, which gets
  // passed back down to this exact widget too — and without this guard, the
  // reset-on-filter-change effect below would see that as "data changed,
  // remount to be safe" and tear down the very DOM element the mouse is
  // sitting on mid-hover. Once that element is destroyed and recreated, the
  // browser never fires a fresh mouseenter on the replacement (it only
  // fires when the cursor actually moves into something, not when a new
  // element appears under an already-stationary cursor), so hover tracking
  // would silently die right as the interaction was working.
  const isMouseOverRef = useRef(false);
  // A second trigger for the same remount, beyond onMouseLeave below: when
  // cross-filtering (clicking a bar) changes what's selected, every other
  // widget's underlying data changes and re-renders — including, possibly,
  // whichever chart the mouse happens to still be hovering at that exact
  // moment. No mouseleave event fires in that case (the mouse never
  // actually left), so the fix below alone wouldn't catch it; this covers
  // that gap by also resetting whenever the selection itself changes — but
  // never for the widget currently under the mouse itself (see isMouseOverRef
  // above), since that widget's own dimming already updates correctly via
  // a normal prop-driven re-render, and remounting it would only break the
  // hover interaction that just caused the change in the first place.
  useEffect(() => {
    if (isMouseOverRef.current) return;
    setChartResetKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(activeCrossFilters)]);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [downloadingImage, setDownloadingImage] = useState(false);
  const [gifProgress, setGifProgress] = useState<GifCaptureProgress | null>(null);
  const [gifError, setGifError] = useState<string | null>(null);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const downloadMenuRef = useRef<HTMLDivElement>(null);
  // Choropleth drill-down navigation — session-local, never persisted with
  // the widget, same relationship the globe's rotation-lock/label-
  // visibility toggles have to their own widgets: a live view choice, not
  // a saved setting. Lives here (not inside ChoroplethMap itself) so both
  // the map and the edit popover's own "drill into a country" control
  // (a sibling, rendered via portal) can share and trigger the same state.
  const [drill, setDrill] = useState<{ country?: string; adm1?: string }>({});

  useEffect(() => {
    if (!showDownloadMenu) return;
    function handleClickOutside(e: MouseEvent) {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(e.target as Node)) setShowDownloadMenu(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showDownloadMenu]);

  /** Captures this one widget as a standalone image — same html2canvas
   *  approach used for the map and whole-dashboard exports, just scoped to
   *  cardRef instead of a bigger container. Available regardless of
   *  editability (unlike the edit/remove controls right below), including
   *  on the read-only public dashboard view — downloading isn't an edit
   *  action, there's no reason to gate it the way those are. */
  async function downloadWidgetImage() {
    setShowDownloadMenu(false);
    if (!cardRef.current || !exportAllowed()) return;
    setDownloadingImage(true);
    try {
      const canvas = stampCanvas(await html2canvas(cardRef.current, { useCORS: true, allowTaint: false, logging: false }));
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${widget.title.replace(/[^a-z0-9]+/gi, "_").toLowerCase() || "widget"}_${new Date().toISOString().slice(0, 10)}.png`;
        a.click();
        URL.revokeObjectURL(url);
      }, "image/png");
    } finally {
      setDownloadingImage(false);
    }
  }

  /** Same capture target as the PNG export above, animated instead of a
   *  single frame — worth having per-widget specifically for something
   *  like a globe (rotating/animated routes) or a hover-flashing label,
   *  where a static image alone wouldn't show the motion that's often the
   *  actual point of that widget. */
  async function downloadWidgetGif() {
    setShowDownloadMenu(false);
    if (!cardRef.current) return;
    setGifError(null);
    setGifProgress({ phase: "capturing", current: 0, total: 24 });
    try {
      const blob = await captureElementAsGif(cardRef.current, setGifProgress);
      downloadBlob(blob, `${widget.title.replace(/[^a-z0-9]+/gi, "_").toLowerCase() || "widget"}_${new Date().toISOString().slice(0, 10)}.gif`);
    } catch (err) {
      setGifError(err instanceof Error ? err.message : "Couldn't create the GIF.");
    } finally {
      setGifProgress(null);
    }
  }

  /** PDF and PowerPoint: the widget as a picture with its text and table, the same export as a report page. */
  async function downloadWidgetDocument(fmt: "pdf" | "pptx") {
    setShowDownloadMenu(false);
    if (!cardRef.current) return;
    setDownloadingImage(true);
    try {
      const note = await exportElement(cardRef.current, fmt, {
        fileBase: `${widget.title.replace(/[^a-z0-9]+/gi, "_").toLowerCase() || "widget"}_${new Date().toISOString().slice(0, 10)}`,
        title: widget.title || "Widget",
        kicker: "Dashboard widget",
      });
      if (note) setGifError(note);
    } catch (err) {
      const why = err instanceof Error ? err.message.slice(0, 160) : "unknown error";
      console.error(`[widget download] ${fmt} failed:`, err);
      setGifError(`That download did not work (${fmt.toUpperCase()}: ${why}). Try again.`);
    } finally {
      setDownloadingImage(false);
    }
  }

  const gearRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Positioned via a portal to document.body (fixed coordinates) rather than
  // as a normal absolutely-positioned child, because this card's own
  // `overflow: hidden` (needed to keep charts contained) would otherwise
  // silently clip the popover the moment it tried to extend past the card's
  // edge — invisible, not just cosmetically off.
  useLayoutEffect(() => {
    if (!showEditor || !gearRef.current) return;
    const rect = gearRef.current.getBoundingClientRect();
    const width = 320;
    const left = Math.min(rect.left, window.innerWidth - width - 12);
    setPopoverPos({ top: rect.bottom + 6, left: Math.max(8, left) });
  }, [showEditor]);

  useEffect(() => {
    if (!showEditor) return;
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (cardRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setShowEditor(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showEditor]);

  return (
    <div
      ref={cardRef}
      className="panel"
      style={{
        position: "relative",
        padding: "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        height: "100%",
        width: "100%",
        boxSizing: "border-box",
        border: showEditor ? "1.5px solid var(--signal)" : undefined,
        overflow: "hidden",
      }}
    >
      <div style={{ flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          {dashboardEditable && !widgetLocked && (
            <span
              className="widget-drag-handle"
              title="Drag from here to reposition this widget"
              style={{ cursor: "grab", color: "var(--text-faint)", fontSize: 13, flexShrink: 0, lineHeight: 1, padding: "0 2px" }}
            >
              ⣿
            </span>
          )}
          {showFullControls && onRename ? (
            <input
              value={widget.title}
              onChange={(e) => onRename(e.target.value)}
              onMouseDown={(e) => e.stopPropagation()}
              style={{ fontSize: 13, fontWeight: 700, border: "none", background: "transparent", color: "var(--text-primary)", flex: 1, minWidth: 0 }}
            />
          ) : (
            <div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 5 }}>
              {widgetLocked && <span title="This widget is locked">🔒</span>}
              {widget.title}
            </div>
          )}
          {dashboardEditable && (
            <div style={{ display: "flex", gap: 3, flexShrink: 0 }} onMouseDown={(e) => e.stopPropagation()}>
              {onUpdate && (
                <button
                  onClick={() => onUpdate({ locked: !widgetLocked })}
                  title={widgetLocked ? "Unlock this widget" : "Lock this widget"}
                  style={widgetLocked ? { ...miniBtnStyle, background: "var(--signal-dim)", borderColor: "var(--signal)", color: "var(--signal)" } : miniBtnStyle}
                >
                  {widgetLocked ? "🔒" : "🔓"}
                </button>
              )}
              {showFullControls && onUpdate && (
                <button
                  ref={gearRef}
                  onClick={() => setShowEditor((v) => !v)}
                  title="Edit this widget"
                  style={{ ...miniBtnStyle, ...(showEditor ? { background: "var(--signal-dim)", borderColor: "var(--signal)", color: "var(--signal)" } : {}) }}
                >
                  ⚙
                </button>
              )}
              <DownloadMenu
                show={showDownloadMenu}
                onToggle={() => setShowDownloadMenu((v) => !v)}
                menuRef={downloadMenuRef}
                onDownloadPng={downloadWidgetImage}
                onDownloadGif={downloadWidgetGif}
                onDownloadPdf={() => void downloadWidgetDocument("pdf")}
                onDownloadPptx={() => void downloadWidgetDocument("pptx")}
                downloadingImage={downloadingImage}
                gifProgress={gifProgress}
                gifError={gifError}
              />
              <PublishVisualButton target={() => cardRef.current} title={widget.title || "Widget"} kicker="Dashboard widget" compact />
              {showFullControls && onRemove && (
                <button onClick={onRemove} title="Remove widget" style={{ ...miniBtnStyle, color: "var(--critical)" }}>
                  ×
                </button>
              )}
            </div>
          )}
          {!dashboardEditable && (
            <div onMouseDown={(e) => e.stopPropagation()}>
              <DownloadMenu
                show={showDownloadMenu}
                onToggle={() => setShowDownloadMenu((v) => !v)}
                menuRef={downloadMenuRef}
                onDownloadPng={downloadWidgetImage}
                onDownloadGif={downloadWidgetGif}
                onDownloadPdf={() => void downloadWidgetDocument("pdf")}
                onDownloadPptx={() => void downloadWidgetDocument("pptx")}
                downloadingImage={downloadingImage}
                gifProgress={gifProgress}
                gifError={gifError}
              />
              <PublishVisualButton target={() => cardRef.current} title={widget.title || "Widget"} kicker="Dashboard widget" compact />
            </div>
          )}
        </div>
        {widget.label && <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>{widget.label}</div>}
      </div>

      <div
        // Stable (never changes) for globe/map — neither is a recharts
        // component, so neither has the stuck-tooltip bug this remount
        // mechanism exists to work around, and neither participates in
        // cross-filtering, so there's no reason for either to ever react to
        // activeCrossFilters changing. Force-remounting the globe
        // specifically is real risk for no benefit: it means tearing down
        // and rebuilding an entire Three.js/WebGL scene every time any
        // *other* widget on the same dashboard is hovered or clicked for
        // cross-filtering, which is exactly the kind of repeated
        // teardown/rebuild cycle that can crash a WebGL context.
        key={widget.type === "globe" || widget.type === "map" ? "stable" : chartResetKey}
        onMouseEnter={() => {
          isMouseOverRef.current = true;
        }}
        onMouseLeave={() => {
          isMouseOverRef.current = false;
          setChartResetKey((k) => k + 1);
        }}
        style={{ flex: 1, minHeight: 0 }}
      >
        {widget.type === "stat" && (
          <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <div style={{ fontSize: 32, fontWeight: 700, color }}>{statValue(widget, stats, datasetSummaries).toLocaleString()}</div>
            <div className="eyebrow" style={{ marginTop: 6 }}>{fieldLabel(widget.dataField).toUpperCase()}</div>
            {widget.showSparkline && stats.time_series.length > 1 && (
              <div style={{ width: "80%", height: 32, marginTop: 8 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={stats.time_series}>
                    <Line type="monotone" dataKey="count" stroke={color} strokeWidth={1.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {widget.type === "bullet" && (
          <BulletChart
            value={statValue(widget, stats, datasetSummaries)}
            warning={widget.bulletWarningThreshold}
            critical={widget.bulletCriticalThreshold}
            target={widget.bulletTarget}
            color={color}
            label={fieldLabel(widget.dataField)}
          />
        )}

        {widget.type === "bar" && pivoted && (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={pivoted.data} layout="vertical" margin={{ left: 8, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-soft)" horizontal={false} />
              <XAxis type="number" tick={axisTickStyle(widget, 11)} />
              <YAxis type="category" dataKey="value" width={100} tick={axisTickStyle(widget, 11)} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              {widget.showLegend !== false && <Legend wrapperStyle={legendStyle(widget)} />}
              {pivoted.seriesKeys.map((key, idx) => (
                <Bar key={key} dataKey={key} stackId="pivot" fill={paletteFor(widget, pivoted.seriesKeys.length)[idx]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        )}

        {widget.type === "bar" && !pivoted && (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} layout="vertical" margin={{ left: 8, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-soft)" horizontal={false} />
              <XAxis type="number" tick={axisTickStyle(widget, 11)} />
              <YAxis type="category" dataKey="value" width={100} tick={axisTickStyle(widget, 11)} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              {widget.showLegend && <Legend wrapperStyle={legendStyle(widget)} />}
              <Bar
                dataKey="count"
                name={fieldLabel(widget.dataField)}
                fill={color}
                radius={[0, 3, 3, 0]}
                onMouseEnter={
                  handleCrossFilterHover
                    ? (data: { value: string; payload: { value: string } }) => handleCrossFilterHover(data.payload.value)
                    : undefined
                }
                onMouseLeave={onCrossFilterHoverEnd}
                onClick={
                  handleCrossFilterClick
                    ? (data: { value: string; payload: { value: string } }) => handleCrossFilterClick(data.payload.value)
                    : undefined
                }
                cursor={handleCrossFilterClick ? "pointer" : undefined}
              >
                {(widget.palette && widget.palette.length > 0) || crossFilterField
                  ? series.map((s, idx) => (
                      <Cell
                        key={idx}
                        fill={widget.palette && widget.palette.length > 0 ? paletteFor(widget, series.length)[idx] : color}
                        fillOpacity={crossFilterField && activeCrossFilters?.[crossFilterField] && activeCrossFilters[crossFilterField] !== s.value ? 0.3 : 1}
                      />
                    ))
                  : null}
                {widget.showDataLabels && (
                  <LabelList
                    dataKey="count"
                    position="right"
                    style={{ fill: "var(--text-primary)", fontSize: widget.labelFontSize ?? 11, fontFamily: widget.labelFontFamily }}
                  />
                )}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}

        {widget.type === "line" && pivoted && (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={pivoted.data} margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-soft)" />
              <XAxis dataKey="value" tick={axisTickStyle(widget, 11)} />
              <YAxis tick={axisTickStyle(widget, 11)} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              {widget.showLegend !== false && <Legend wrapperStyle={legendStyle(widget)} />}
              {pivoted.seriesKeys.map((key, idx) => (
                <Line key={key} type="monotone" dataKey={key} stroke={paletteFor(widget, pivoted.seriesKeys.length)[idx]} strokeWidth={2} dot={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}

        {widget.type === "line" && !pivoted && (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={widget.dataField === "time_series" ? stats.time_series : series} margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-soft)" />
              <XAxis dataKey={widget.dataField === "time_series" ? "bucket" : "value"} tick={axisTickStyle(widget, 11)} />
              <YAxis tick={axisTickStyle(widget, 11)} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              {widget.showLegend && <Legend wrapperStyle={legendStyle(widget)} />}
              <Line
                type="monotone"
                dataKey="count"
                name={fieldLabel(widget.dataField)}
                stroke={color}
                strokeWidth={2}
                dot={
                  handleCrossFilterHover
                    ? (dotProps: { cx: number; cy: number; payload: { value: string } }) => {
                        const isSelected = activeCrossFilters?.[crossFilterField!] === dotProps.payload.value;
                        const isFiltered = activeCrossFilters?.[crossFilterField!] !== undefined;
                        return (
                          <circle
                            key={dotProps.payload.value}
                            cx={dotProps.cx}
                            cy={dotProps.cy}
                            r={isSelected ? 5 : 3}
                            fill={color}
                            fillOpacity={isFiltered && !isSelected ? 0.35 : 1}
                            stroke={isSelected ? "var(--text-primary)" : "none"}
                            strokeWidth={1.5}
                            onMouseEnter={() => handleCrossFilterHover(dotProps.payload.value)}
                            onMouseLeave={onCrossFilterHoverEnd}
                            onClick={handleCrossFilterClick ? () => handleCrossFilterClick(dotProps.payload.value) : undefined}
                            cursor={handleCrossFilterClick ? "pointer" : undefined}
                          />
                        );
                      }
                    : false
                }
              />
            </LineChart>
          </ResponsiveContainer>
        )}

        {widget.type === "pie" && (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={series}
                dataKey="count"
                nameKey="value"
                cx="50%"
                cy="50%"
                outerRadius="75%"
                label={widget.showDataLabels ? { fontSize: widget.labelFontSize ?? 10, fontFamily: widget.labelFontFamily } : false}
                onMouseEnter={
                  handleCrossFilterHover
                    ? (data: { value: string; payload: { value: string } }) => handleCrossFilterHover(data.payload.value)
                    : undefined
                }
                onMouseLeave={onCrossFilterHoverEnd}
                onClick={
                  handleCrossFilterClick
                    ? (data: { value: string; payload: { value: string } }) => handleCrossFilterClick(data.payload.value)
                    : undefined
                }
                cursor={handleCrossFilterClick ? "pointer" : undefined}
              >
                {paletteFor(widget, series.length).map((c, idx) => (
                  <Cell
                    key={idx}
                    fill={c}
                    fillOpacity={crossFilterField && activeCrossFilters?.[crossFilterField] && activeCrossFilters[crossFilterField] !== series[idx]?.value ? 0.3 : 1}
                  />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              {widget.showLegend && <Legend wrapperStyle={legendStyle(widget)} />}
            </PieChart>
          </ResponsiveContainer>
        )}

        {widget.type === "radar" && (
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={series} outerRadius="75%">
              <PolarGrid stroke="var(--border-soft)" />
              <PolarAngleAxis dataKey="value" tick={axisTickStyle(widget, 10)} />
              <PolarRadiusAxis tick={axisTickStyle(widget, 9, "var(--text-faint)")} allowDecimals={false} />
              <Radar
                name={fieldLabel(widget.dataField)}
                dataKey="count"
                stroke={color}
                fill={color}
                fillOpacity={0.35}
                dot={(dotProps: { cx: number; cy: number; payload: { value: string } }) => {
                  const isSelected = crossFilterField && activeCrossFilters?.[crossFilterField] === dotProps.payload.value;
                  const isFiltered = crossFilterField && activeCrossFilters?.[crossFilterField] !== undefined;
                  return (
                    <circle
                      key={dotProps.payload.value}
                      cx={dotProps.cx}
                      cy={dotProps.cy}
                      r={isSelected ? 5 : 3.5}
                      fill={color}
                      fillOpacity={isFiltered && !isSelected ? 0.35 : 1}
                      stroke={isSelected ? "var(--text-primary)" : "none"}
                      strokeWidth={1.5}
                      onMouseEnter={handleCrossFilterHover ? () => handleCrossFilterHover(dotProps.payload.value) : undefined}
                      onMouseLeave={onCrossFilterHoverEnd}
                      onClick={handleCrossFilterClick ? () => handleCrossFilterClick(dotProps.payload.value) : undefined}
                      cursor={handleCrossFilterClick ? "pointer" : undefined}
                    />
                  );
                }}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              {widget.showLegend && <Legend wrapperStyle={legendStyle(widget)} />}
            </RadarChart>
          </ResponsiveContainer>
        )}

        {widget.type === "funnel" && (
          <ResponsiveContainer width="100%" height="100%">
            <FunnelChart>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Funnel
                dataKey="count"
                data={series}
                nameKey="value"
                isAnimationActive={false}
                onMouseEnter={
                  (handleCrossFilterHover
                    ? (data: { value: string; payload: { value: string } }) => handleCrossFilterHover(data.payload.value)
                    : undefined) as never
                }
                onMouseLeave={onCrossFilterHoverEnd}
                onClick={
                  (handleCrossFilterClick
                    ? (data: { value: string; payload: { value: string } }) => handleCrossFilterClick(data.payload.value)
                    : undefined) as never
                }
                cursor={handleCrossFilterClick ? "pointer" : undefined}
              >
                {paletteFor(widget, series.length).map((c, idx) => (
                  <Cell
                    key={idx}
                    fill={c}
                    fillOpacity={crossFilterField && activeCrossFilters?.[crossFilterField] && activeCrossFilters[crossFilterField] !== series[idx]?.value ? 0.3 : 1}
                  />
                ))}
                {widget.showDataLabels && (
                  <LabelList
                    dataKey="value"
                    position="right"
                    fill="var(--text-primary)"
                    stroke="none"
                    fontSize={widget.labelFontSize ?? 11}
                    fontFamily={widget.labelFontFamily}
                  />
                )}
              </Funnel>
            </FunnelChart>
          </ResponsiveContainer>
        )}

        {widget.type === "choropleth" && (
          <ChoroplethMap
            series={series}
            baseColor={widget.color || "#0d9488"}
            field={widget.dataField === "by_province" ? "by_province" : "by_country"}
            manualData={widget.manualCountryData}
            showLabels={widget.showDataLabels}
            fontFamily={widget.labelFontFamily}
            fontSize={widget.labelFontSize}
            bold={widget.labelBold}
            selectedValue={crossFilterField ? activeCrossFilters?.[crossFilterField] : undefined}
            onHoverStart={handleCrossFilterHover}
            onHoverEnd={onCrossFilterHoverEnd}
            onClick={handleCrossFilterClick}
            datasetId={widget.datasetId}
            countryColumn={widget.datasetId ? widget.dataField : undefined}
            geoProvinceColumn={widget.geoProvinceColumn}
            geoCountyColumn={widget.geoCountyColumn}
            valueColumn={widget.secondaryField}
            colorScheme={widget.choroplethColorScheme}
            drill={drill}
            setDrill={setDrill}
            ratioDatasetId={widget.ratioDatasetId}
            ratioLocationColumn={widget.ratioLocationColumn}
            ratioValueColumn={widget.ratioValueColumn}
            ratioMultiplier={widget.ratioMultiplier}
          />
        )}

        {widget.type === "globe" && (
          <Suspense
            fallback={
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "var(--text-faint)" }}>
                Loading 3D globe…
              </div>
            }
          >
            <GlobeWidget
              series={series}
              baseColor={widget.color || "#0d9488"}
              manualData={widget.manualCountryData}
              routes={widget.manualRoutes}
              labels={widget.manualLabels}
              showLabels={widget.showDataLabels ?? true}
            />
          </Suspense>
        )}

        {widget.type === "calendar" && (
          <MonthYearGrid
            months={widget.datasetId ? monthsOfDaily(dailyBreakdowns?.[dailyKeyFor(widget) ?? ""] ?? []) : monthsOfGroups(monthlyGroups, widget.calendarGroup)}
            baseColor={widget.color || "#0d9488"}
            subject={widget.calendarGroup && !widget.datasetId ? widget.calendarGroup : "incidents"}
          />
        )}

        {widget.type === "sankey" && (
          <RelationshipSankey
            data={relationshipData(widget, stats, crosstabs)}
            baseColor={widget.color || "#0d9488"}
            showLabels={widget.showDataLabels}
            fontFamily={widget.labelFontFamily}
            fontSize={widget.labelFontSize}
            bold={widget.labelBold}
            offsets={widget.labelOffsets}
            onCommitOffset={onUpdate ? (key, dx, dy) => onUpdate({ labelOffsets: { ...widget.labelOffsets, [key]: { dx, dy } } }) : undefined}
            selectedPrimary={crossFilterField ? activeCrossFilters?.[crossFilterField] : undefined}
            selectedSecondary={secondaryCrossFilterField ? activeCrossFilters?.[secondaryCrossFilterField] : undefined}
            onHoverStartPrimary={handleCrossFilterHover}
            onHoverStartSecondary={handleSecondaryCrossFilterHover}
            onHoverEnd={onCrossFilterHoverEnd}
            onClickPrimary={handleCrossFilterClick}
            onClickSecondary={handleSecondaryCrossFilterClick}
          />
        )}

        {widget.type === "network" && (
          <RelationshipNetwork
            data={relationshipData(widget, stats, crosstabs)}
            baseColor={widget.color || "#0d9488"}
            showLabels={widget.showDataLabels}
            fontFamily={widget.labelFontFamily}
            fontSize={widget.labelFontSize}
            bold={widget.labelBold}
            offsets={widget.labelOffsets}
            onCommitOffset={onUpdate ? (key, dx, dy) => onUpdate({ labelOffsets: { ...widget.labelOffsets, [key]: { dx, dy } } }) : undefined}
            selectedPrimary={crossFilterField ? activeCrossFilters?.[crossFilterField] : undefined}
            selectedSecondary={secondaryCrossFilterField ? activeCrossFilters?.[secondaryCrossFilterField] : undefined}
            onHoverStartPrimary={handleCrossFilterHover}
            onHoverStartSecondary={handleSecondaryCrossFilterHover}
            onHoverEnd={onCrossFilterHoverEnd}
            onClickPrimary={handleCrossFilterClick}
            onClickSecondary={handleSecondaryCrossFilterClick}
          />
        )}

        {widget.type === "heatmap_table" && (
          <HeatmapTable
            data={relationshipData(widget, stats, crosstabs)}
            baseColor={widget.color || "#0d9488"}
            fontFamily={widget.labelFontFamily}
            fontSize={widget.labelFontSize}
            bold={widget.labelBold}
            selectedPrimary={crossFilterField ? activeCrossFilters?.[crossFilterField] : undefined}
            selectedSecondary={secondaryCrossFilterField ? activeCrossFilters?.[secondaryCrossFilterField] : undefined}
            onHoverStartPrimary={handleCrossFilterHover}
            onHoverStartSecondary={handleSecondaryCrossFilterHover}
            onHoverEnd={onCrossFilterHoverEnd}
            onClickPrimary={handleCrossFilterClick}
            onClickSecondary={handleSecondaryCrossFilterClick}
          />
        )}

        {widget.type === "bubble" && (
          <BubbleChart
            series={series}
            colors={paletteFor(widget, series.length)}
            showLabels={widget.showDataLabels}
            fontFamily={widget.labelFontFamily}
            fontSize={widget.labelFontSize}
            bold={widget.labelBold}
            offsets={widget.labelOffsets}
            onCommitOffset={onUpdate ? (key, dx, dy) => onUpdate({ labelOffsets: { ...widget.labelOffsets, [key]: { dx, dy } } }) : undefined}
            selectedValue={crossFilterField ? activeCrossFilters?.[crossFilterField] : undefined}
            onHoverStart={handleCrossFilterHover}
            onHoverEnd={onCrossFilterHoverEnd}
            onClick={handleCrossFilterClick}
          />
        )}

        {widget.type === "victims" && <VictimsWidget rows={victimGroups} group={widget.victimGroup} />}

        {widget.type === "decomposition" && (
          <Suspense fallback={null}>
            <IncidentDecomp rows={(incidents ?? []) as unknown as Record<string, unknown>[]} widget={widget} onUpdate={onUpdate} />
          </Suspense>
        )}

        {widget.type === "poi" && (
          <Suspense fallback={null}>
            <PoiWidget widget={widget} onUpdate={onUpdate} />
          </Suspense>
        )}

        {widget.type === "map" && (
          <WidgetMap widget={widget} incidents={incidents?.filter((i) => i.latitude != null && i.longitude != null)} onUpdate={onUpdate} showFullControls={showFullControls} />
        )}
      </div>

      {showEditor && onUpdate && popoverPos && createPortal(
        <WidgetEditPopover
          popoverRef={popoverRef}
          position={popoverPos}
          widget={widget}
          datasets={datasets}
          onDatasetCreated={onDatasetCreated}
          onSave={(patch) => {
            onUpdate(patch);
            setShowEditor(false);
          }}
          onClose={() => setShowEditor(false)}
          drill={drill}
          setDrill={setDrill}
        />,
        document.body
      )}
    </div>
  );
}

/** Fully self-contained per-widget edit form — its own draft state, its own
 *  open/close lifecycle. Opening one widget's editor has no effect on any
 *  other widget; several could be open across the dashboard at once. */
function WidgetEditPopover({
  widget,
  onSave,
  onClose,
  popoverRef,
  position,
  datasets,
  onDatasetCreated,
  drill,
  setDrill,
}: {
  widget: DashboardWidget;
  onSave: (patch: Partial<DashboardWidget>) => void;
  onClose: () => void;
  popoverRef: React.RefObject<HTMLDivElement>;
  position: { top: number; left: number };
  datasets?: Dataset[];
  /** Notifies the parent (which owns the real, shared datasets list) that
   *  a new one was created here via the quick-upload option, so it shows
   *  up in every other widget's own dataset picker too — not just this
   *  one's local state, which the parent has no visibility into
   *  otherwise. */
  onDatasetCreated?: (dataset: Dataset) => void;
  /** Choropleth drill-down state, lifted to and owned by the parent
   *  (DashboardWidgetCard) so this popover — a sibling of the actual map,
   *  not a parent of it — can trigger the same live navigation the map
   *  itself responds to. */
  drill: { country?: string; adm1?: string };
  setDrill: React.Dispatch<React.SetStateAction<{ country?: string; adm1?: string }>>;
}) {
  const [type, setType] = useState<WidgetType>(widget.type);
  const [showEditorCountryMenu, setShowEditorCountryMenu] = useState(false);
  const [showEditorProvinceMenu, setShowEditorProvinceMenu] = useState(false);
  const [editorProvinceNames, setEditorProvinceNames] = useState<string[]>([]);
  useEffect(() => {
    if (!drill.country) {
      setEditorProvinceNames([]);
      return;
    }
    const entry = findGeoHierarchy(drill.country);
    const level1 = entry && getGeoLevel(entry, 1);
    if (!level1) return;
    let cancelled = false;
    fetch(level1.boundaryUrl)
      .then((r) => r.json())
      .then((topo) => {
        if (cancelled) return;
        const names: string[] = [];
        for (const obj of Object.values(topo.objects as Record<string, { geometries: { properties?: Record<string, string | undefined> }[] }>)) {
          for (const g of obj.geometries) {
            const name = g.properties?.[level1.namePropertyKey];
            if (name) names.push(name);
          }
        }
        setEditorProvinceNames(names.sort());
      })
      .catch(() => {
        if (!cancelled) setEditorProvinceNames([]);
      });
    return () => {
      cancelled = true;
    };
  }, [drill.country]);
  const [datasetId, setDatasetId] = useState<string | undefined>(widget.datasetId);
  const [quickUploading, setQuickUploading] = useState(false);
  const [quickUploadError, setQuickUploadError] = useState<string | null>(null);
  const quickUploadInputRef = useRef<HTMLInputElement>(null);

  /** Upload straight from computer, as a third option alongside picking
   *  Incidents or an existing dataset — parses the file, infers a schema
   *  the same way the Datasets tab's own upload flow does (same
   *  detectColumnType), creates a brand new dataset from it, and
   *  immediately selects that dataset as this widget's data source. Rows
   *  are capped at 2000 per request server-side (see the backend's
   *  rowsUploadSchema), so this chunks the same way bulk incident/dataset
   *  uploads elsewhere in this app already do, rather than assuming a
   *  quick widget-editor upload will always be small. */
  async function handleQuickUpload(file: File) {
    setQuickUploadError(null);
    setQuickUploading(true);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error("This file doesn't have any sheets.");
      const sheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
      if (rawRows.length === 0) throw new Error("No rows found in the first sheet.");

      const columnNames = Object.keys(rawRows[0] ?? {});
      const schema: DatasetColumn[] = columnNames.map((name) => ({ name, type: detectColumnType(rawRows.map((r) => r[name])) }));

      const datasetName = file.name.replace(/\.(csv|xlsx|xls)$/i, "");
      const created = await api.createDataset(datasetName, schema);

      const CHUNK = 500;
      for (let i = 0; i < rawRows.length; i += CHUNK) {
        await api.uploadDatasetRows(created.id, rawRows.slice(i, i + CHUNK));
      }

      onDatasetCreated?.(created);
      handleDatasetChange(created.id);
    } catch (err) {
      setQuickUploadError(err instanceof Error ? err.message : "Couldn't read that file.");
    } finally {
      setQuickUploading(false);
      if (quickUploadInputRef.current) quickUploadInputRef.current.value = "";
    }
  }

  const [victimGroup, setVictimGroup] = useState<string>(widget.victimGroup ?? "");
  const [calendarGroup, setCalendarGroup] = useState<string>(widget.calendarGroup ?? "");
  const [field, setField] = useState<string>(widget.dataField ?? (widget.datasetId ? "" : FIELDS_FOR_TYPE[widget.type][0] ?? "by_sector"));
  const [secondaryField, setSecondaryField] = useState<string | undefined>(widget.secondaryField);
  const [geoProvinceColumn, setGeoProvinceColumn] = useState<string | undefined>(widget.geoProvinceColumn);
  const [geoCountyColumn, setGeoCountyColumn] = useState<string | undefined>(widget.geoCountyColumn);
  const [choroplethColorScheme, setChoroplethColorScheme] = useState<string | undefined>(widget.choroplethColorScheme);
  const [ratioDatasetId, setRatioDatasetId] = useState<string | undefined>(widget.ratioDatasetId);
  const [ratioLocationColumn, setRatioLocationColumn] = useState<string | undefined>(widget.ratioLocationColumn);
  const [ratioValueColumn, setRatioValueColumn] = useState<string | undefined>(widget.ratioValueColumn);
  const [ratioMultiplier, setRatioMultiplier] = useState<number | undefined>(widget.ratioMultiplier);
  const ratioDataset = (datasets ?? []).find((d) => d.id === ratioDatasetId);
  const [label, setLabel] = useState(widget.label ?? "");
  // Defaults to true specifically for globe, not false like every other
  // widget type here — globe's own rendering treats an unset
  // showDataLabels as "show labels" (see the widget.showDataLabels ?? true
  // fallback where GlobeWidget is called below), to keep every globe
  // widget created before this toggle existed showing its labels exactly
  // as it always did. Without this, an existing globe widget would render
  // with labels visible while this checkbox showed unchecked — correct
  // behavior, but a confusing mismatch to look at.
  const [showDataLabels, setShowDataLabels] = useState(widget.type === "globe" ? widget.showDataLabels !== false : !!widget.showDataLabels);
  const [labelFontFamily, setLabelFontFamily] = useState(widget.labelFontFamily ?? "");
  const [labelFontSize, setLabelFontSize] = useState<number | undefined>(widget.labelFontSize);
  const [labelBold, setLabelBold] = useState(!!widget.labelBold);
  const [color, setColor] = useState<string | undefined>(widget.color);
  const [palette, setPalette] = useState<string[]>(widget.palette ?? []);
  const [showLegend, setShowLegend] = useState(!!widget.showLegend);
  const [topN, setTopN] = useState<number | undefined>(widget.topN);
  const [showSparkline, setShowSparkline] = useState(!!widget.showSparkline);
  const [useManualData, setUseManualData] = useState(!!widget.manualCountryData);
  const [manualCountryData, setManualCountryData] = useState<{ country: string; value: number; color?: string }[]>(widget.manualCountryData ?? []);
  const [manualRoutes, setManualRoutes] = useState<
    { waypoints: string[]; label?: string; color?: string; vehicle?: "plane" | "commercial-ship" | "warship" | "drone" | "none"; strokeWidth?: number }[]
  >(widget.manualRoutes ?? []);
  const [manualLabels, setManualLabels] = useState<{ location: string; text: string; color?: string; type?: LabelType }[]>(widget.manualLabels ?? []);
  const [bulletWarningThreshold, setBulletWarningThreshold] = useState<number | undefined>(widget.bulletWarningThreshold);
  const [bulletCriticalThreshold, setBulletCriticalThreshold] = useState<number | undefined>(widget.bulletCriticalThreshold);
  const [bulletTarget, setBulletTarget] = useState<number | undefined>(widget.bulletTarget);

  const supportsManualData = type === "choropleth" || type === "globe";

  const supportsBreakdown = type === "bar" || type === "line" || type === "sankey" || type === "network" || type === "heatmap_table";
  const requiresSecondary = type === "sankey" || type === "network" || type === "heatmap_table";
  const activeDataset = datasetId ? datasets?.find((d) => d.id === datasetId) : undefined;

  /** Sankey/network need two *different* fields to mean anything — unlike
   *  bar/line's optional second variable, picking one of these types with no
   *  secondary field set (or the same field as primary) would render an
   *  empty or nonsensical diagram, so this fills in a sensible different
   *  field automatically rather than leaving the user to notice and pick one. */
  function defaultSecondary(primaryField: string, dataset: Dataset | undefined): string | undefined {
    if (dataset) return dataset.schema.map((c) => c.name).find((c) => c !== primaryField);
    const primaryColumn = DATA_FIELD_TO_COLUMN[primaryField as WidgetDataField];
    return PIVOTABLE_FIELD_OPTIONS.find((f) => f !== primaryColumn);
  }

  /** A sensible starting field for a given (type, source) combination — a
   *  numeric column for stat, a date column for calendar, any column
   *  otherwise for a dataset source; the fixed WidgetDataField list for
   *  Incidents. Used both when first switching to a dataset and when
   *  changing type while a dataset is already active, since a field valid
   *  for the old type (e.g. a number column for "stat") usually isn't valid
   *  for the new one (e.g. calendar needs a date column specifically). */
  function defaultFieldFor(forType: WidgetType, dataset: Dataset | undefined): string {
    if (dataset) {
      if (forType === "stat") return dataset.schema.find((c) => c.type === "number")?.name ?? "";
      if (forType === "calendar") return dataset.schema.find((c) => c.type === "date")?.name ?? "";
      return dataset.schema[0]?.name ?? "";
    }
    return FIELDS_FOR_TYPE[forType][0] ?? "by_sector";
  }

  function handleTypeChange(newType: WidgetType) {
    setType(newType);
    if (datasetId && !DATASET_COMPATIBLE_TYPES.includes(newType)) {
      // This type can't actually read from a dataset (see
      // DATASET_COMPATIBLE_TYPES) — fall back to Incidents rather than offer
      // a combination that would silently show the wrong data.
      setDatasetId(undefined);
      setField(defaultFieldFor(newType, undefined));
    } else if (datasetId) {
      // Still dataset-sourced — the current field might not fit the new
      // type's constraints (a number column doesn't work for calendar, a
      // date column doesn't work for stat's sums), so re-validate it.
      const currentColType = activeDataset?.schema.find((c) => c.name === field)?.type;
      const stillValid = newType === "stat" ? currentColType === "number" : newType === "calendar" ? currentColType === "date" : true;
      if (!stillValid) setField(defaultFieldFor(newType, activeDataset));
    } else if (FIELDS_FOR_TYPE[newType].length > 0 && !(FIELDS_FOR_TYPE[newType] as string[]).includes(field)) {
      setField(FIELDS_FOR_TYPE[newType][0]);
    }
    if (newType === "sankey" || newType === "network" || newType === "heatmap_table") {
      if (!secondaryField || secondaryField === field) setSecondaryField(defaultSecondary(field, activeDataset));
    } else if (newType !== "bar" && newType !== "line") {
      setSecondaryField(undefined);
    }
    if (newType !== "choropleth" && newType !== "globe") setUseManualData(false);
    if (newType !== "globe") setManualRoutes([]);
  }

  function handleDatasetChange(newDatasetId: string | undefined) {
    setDatasetId(newDatasetId);
    const dataset = newDatasetId ? datasets?.find((d) => d.id === newDatasetId) : undefined;
    const effectiveType = newDatasetId && !DATASET_COMPATIBLE_TYPES.includes(type) ? "bar" : type;
    if (effectiveType !== type) setType(effectiveType);
    const newField = defaultFieldFor(effectiveType, dataset);
    setField(newField);
    setSecondaryField(
      requiresSecondary || effectiveType === "sankey" || effectiveType === "network" || effectiveType === "heatmap_table"
        ? defaultSecondary(newField, dataset)
        : undefined
    );
    setGeoProvinceColumn(undefined);
    setGeoCountyColumn(undefined);
  }

  function handleSave() {
    const manualActive = supportsManualData && useManualData;
    onSave({
      type,
      datasetId: manualActive ? undefined : datasetId,
      victimGroup: type === "victims" ? victimGroup || undefined : undefined,
      calendarGroup: type === "calendar" && !datasetId ? calendarGroup || undefined : undefined,
      dataField: type === "map" || type === "victims" || manualActive ? undefined : field || undefined,
      // secondaryField ("SHOW") is offered for choropleth/globe with a
      // dataset too, via a separate UI block below that isn't gated by
      // supportsBreakdown — without including that case here, a chosen
      // value-map column would silently be discarded on every save.
      secondaryField: (supportsBreakdown || ((type === "choropleth" || type === "globe") && datasetId)) && !manualActive ? secondaryField : undefined,
      geoProvinceColumn: type === "choropleth" && datasetId && !manualActive ? geoProvinceColumn : undefined,
      geoCountyColumn: type === "choropleth" && datasetId && !manualActive && geoProvinceColumn ? geoCountyColumn : undefined,
      choroplethColorScheme: type === "choropleth" ? choroplethColorScheme : undefined,
      ratioDatasetId: type === "choropleth" && ratioDatasetId && ratioLocationColumn && ratioValueColumn ? ratioDatasetId : undefined,
      ratioLocationColumn: type === "choropleth" && ratioDatasetId && ratioLocationColumn && ratioValueColumn ? ratioLocationColumn : undefined,
      ratioValueColumn: type === "choropleth" && ratioDatasetId && ratioLocationColumn && ratioValueColumn ? ratioValueColumn : undefined,
      ratioMultiplier: type === "choropleth" && ratioDatasetId && ratioLocationColumn && ratioValueColumn ? ratioMultiplier : undefined,
      label: label || undefined,
      showDataLabels,
      labelFontFamily: labelFontFamily || undefined,
      labelFontSize,
      labelBold: labelBold || undefined,
      color,
      palette: palette.length > 0 ? palette : undefined,
      showLegend,
      topN,
      showSparkline,
      manualCountryData: manualActive ? manualCountryData : undefined,
      manualRoutes: type === "globe" && manualRoutes.length > 0 ? manualRoutes : undefined,
      manualLabels: type === "globe" && manualLabels.length > 0 ? manualLabels : undefined,
      bulletWarningThreshold: type === "bullet" ? bulletWarningThreshold : undefined,
      bulletCriticalThreshold: type === "bullet" ? bulletCriticalThreshold : undefined,
      bulletTarget: type === "bullet" ? bulletTarget : undefined,
    });
  }

  return (
    <div
      ref={popoverRef}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: "fixed",
        top: position.top,
        left: position.left,
        zIndex: 1000,
        width: 320,
        maxHeight: 420,
        overflowY: "auto",
        background: "var(--panel)",
        border: "1px solid var(--border)",
        borderRadius: 8,
        boxShadow: "0 8px 24px rgba(19,23,34,0.18)",
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div className="eyebrow">EDIT THIS WIDGET</div>

      {type === "calendar" && !datasetId && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>WHICH INCIDENTS</div>
          <select value={calendarGroup} onChange={(e) => setCalendarGroup(e.target.value)} style={selectStyle}>
            <option value="">All incidents</option>
            {[...new Set(ACTOR_CATEGORIES.map((c) => c.label))].map((l) => (
              <option key={l} value={l}>Only {l}</option>
            ))}
          </select>
        </div>
      )}

      {type === "victims" && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>WHOSE VICTIMS</div>
          <select value={victimGroup} onChange={(e) => setVictimGroup(e.target.value)} style={selectStyle}>
            <option value="">Everyone — all civilian deaths</option>
            {[...new Set(ACTOR_CATEGORIES.map((c) => c.label))].map((l) => (
              <option key={l} value={l}>Killed in {l} incidents</option>
            ))}
          </select>
        </div>
      )}

      {supportsManualData && (
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-muted)" }}>
          <input type="checkbox" checked={useManualData} onChange={(e) => setUseManualData(e.target.checked)} />
          Use manual country data instead of Incidents/a dataset
        </label>
      )}

      {!(supportsManualData && useManualData) && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>DATA SOURCE</div>
          <select value={datasetId ?? ""} onChange={(e) => handleDatasetChange(e.target.value || undefined)} style={selectStyle}>
            <option value="">Incidents (this app's conflict/security data)</option>
            {(datasets ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          {datasetId && (datasets ?? []).length === 0 && (
            <div style={{ fontSize: 10.5, color: "var(--text-faint)", marginTop: 3 }}>No datasets uploaded yet — see the Datasets tab.</div>
          )}
          <button
            onClick={() => quickUploadInputRef.current?.click()}
            disabled={quickUploading}
            style={{ ...miniBtnStyle, width: "auto", padding: "3px 8px", marginTop: 5, color: "var(--signal)" }}
          >
            {quickUploading ? "Uploading…" : "⭱ Upload a new dataset from your computer"}
          </button>
          <input
            ref={quickUploadInputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleQuickUpload(file);
            }}
          />
          {quickUploadError && <div style={{ fontSize: 10.5, color: "var(--critical)", marginTop: 3 }}>{quickUploadError}</div>}
        </div>
      )}

      <div>
        <div className="eyebrow" style={{ marginBottom: 4 }}>TYPE</div>
        <select value={type} onChange={(e) => handleTypeChange(e.target.value as WidgetType)} style={selectStyle}>
          {WIDGET_TYPES.filter((t) => !datasetId || DATASET_COMPATIBLE_TYPES.includes(t.value)).map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {supportsManualData && useManualData && (
        <ManualCountryDataEditor rows={manualCountryData} onChange={setManualCountryData} />
      )}

      {type === "globe" && <ManualRoutesEditor routes={manualRoutes} onChange={setManualRoutes} />}

      {type === "globe" && <ManualLabelsEditor labels={manualLabels} onChange={setManualLabels} />}

      {type !== "map" && !(supportsManualData && useManualData) && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>
            {type === "choropleth" && activeDataset ? "COUNTRY COLUMN (FOR THE WORLD-LEVEL VIEW)" : "DATA"}
          </div>
          <select
            value={field}
            onChange={(e) => {
              const newField = e.target.value;
              setField(newField);
              if (requiresSecondary && secondaryField === newField) setSecondaryField(defaultSecondary(newField, activeDataset));
            }}
            style={selectStyle}
          >
            {activeDataset ? (
              <>
                {type === "stat" && <option value="">Row count</option>}
                {activeDataset.schema
                  .filter((col) =>
                    type === "stat"
                      ? col.type === "number"
                      : type === "calendar"
                      ? col.type === "date"
                      : type === "choropleth"
                      ? col.type === "text"
                      : true
                  )
                  .map((col) => (
                    <option key={col.name} value={col.name}>
                      {col.name}
                    </option>
                  ))}
              </>
            ) : (
              FIELDS_FOR_TYPE[type].map((f) => (
                <option key={f} value={f}>
                  {fieldLabel(f)}
                </option>
              ))
            )}
          </select>
          {type === "choropleth" && activeDataset && (
            <div style={{ fontSize: 10, color: "var(--text-faint)", marginTop: 3 }}>
              This must be the column holding full country names (e.g. "South Sudan") — the map's world view is always shown by country, even
              when Province/County columns are set below for drill-down.
            </div>
          )}
        </div>
      )}

      {(type === "choropleth" || type === "globe") && activeDataset && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>SHOW</div>
          <select value={secondaryField ?? ""} onChange={(e) => setSecondaryField(e.target.value || undefined)} style={selectStyle}>
            <option value="">Count of rows per {field || "location"}</option>
            {activeDataset.schema
              .filter((col) => col.type === "number")
              .map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name} (its actual value)
                </option>
              ))}
          </select>
          <div style={{ fontSize: 10, color: "var(--text-faint)", marginTop: 3 }}>
            Pick a numeric column (population, GDP, import volumes, etc.) to show its real value per {field || "location"} — instead of just
            counting how many rows match.
          </div>
        </div>
      )}

      {type === "choropleth" && activeDataset && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>PROVINCE/STATE COLUMN (OPTIONAL — FOR DRILL-DOWN)</div>
          <select
            value={geoProvinceColumn ?? ""}
            onChange={(e) => {
              const v = e.target.value || undefined;
              setGeoProvinceColumn(v);
              if (!v) setGeoCountyColumn(undefined);
            }}
            style={selectStyle}
          >
            <option value="">None — country level only</option>
            {activeDataset.schema
              .filter((col) => col.name !== field && col.type === "text")
              .map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name}
                </option>
              ))}
          </select>
          <div style={{ fontSize: 10, color: "var(--text-faint)", marginTop: 3 }}>
            When set, drilling into a country with province boundaries available re-groups this dataset by this column, filtered to that
            country, instead of showing an unshaded map. Only text columns are offered here — this holds place names (e.g. "Central
            Equatoria"), not a number.
          </div>
        </div>
      )}

      {type === "choropleth" && activeDataset && geoProvinceColumn && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>COUNTY/DISTRICT COLUMN (OPTIONAL)</div>
          <select value={geoCountyColumn ?? ""} onChange={(e) => setGeoCountyColumn(e.target.value || undefined)} style={selectStyle}>
            <option value="">None — stop at province level</option>
            {activeDataset.schema
              .filter((col) => col.name !== field && col.name !== geoProvinceColumn && col.type === "text")
              .map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name}
                </option>
              ))}
          </select>
        </div>
      )}

      {type === "choropleth" && Object.keys(GEO_REGISTRY).length > 0 && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>DRILL-DOWN VIEW (LIVE, NOT SAVED)</div>
          <div style={{ fontSize: 10, color: "var(--text-faint)", marginBottom: 5 }}>
            Changes what the map on the dashboard shows right now — not part of this widget's saved settings.
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
            <div style={{ position: "relative" }}>
              <button onClick={() => setShowEditorCountryMenu((s) => !s)} style={secondaryBtnStyle}>
                {drill.country ?? "World"} ▾
              </button>
              {showEditorCountryMenu && (
                <div
                  style={{
                    position: "absolute",
                    top: "100%",
                    left: 0,
                    marginTop: 2,
                    zIndex: 30,
                    background: "var(--panel)",
                    border: "1px solid var(--border)",
                    borderRadius: 5,
                    boxShadow: "0 4px 16px rgba(19,23,34,0.18)",
                    minWidth: 140,
                  }}
                >
                  <button
                    onClick={() => {
                      setDrill({});
                      setShowEditorCountryMenu(false);
                    }}
                    style={{ display: "block", width: "100%", textAlign: "left", padding: "5px 8px", fontSize: 11, background: "transparent", border: "none", cursor: "pointer", color: "var(--text-primary)" }}
                  >
                    World
                  </button>
                  {Object.keys(GEO_REGISTRY).map((name) => (
                    <button
                      key={name}
                      onClick={() => {
                        setDrill({ country: name });
                        setShowEditorCountryMenu(false);
                      }}
                      style={{ display: "block", width: "100%", textAlign: "left", padding: "5px 8px", fontSize: 11, background: "transparent", border: "none", cursor: "pointer", color: "var(--text-primary)" }}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {drill.country && editorProvinceNames.length > 0 && (
              <>
                <span style={{ color: "var(--text-faint)" }}>›</span>
                <div style={{ position: "relative" }}>
                  <button onClick={() => setShowEditorProvinceMenu((s) => !s)} style={secondaryBtnStyle}>
                    {drill.adm1 ?? "Choose province"} ▾
                  </button>
                  {showEditorProvinceMenu && (
                    <div
                      style={{
                        position: "absolute",
                        top: "100%",
                        left: 0,
                        marginTop: 2,
                        zIndex: 30,
                        background: "var(--panel)",
                        border: "1px solid var(--border)",
                        borderRadius: 5,
                        boxShadow: "0 4px 16px rgba(19,23,34,0.18)",
                        maxHeight: 180,
                        overflowY: "auto",
                        minWidth: 140,
                      }}
                    >
                      {editorProvinceNames.map((name) => (
                        <button
                          key={name}
                          onClick={() => {
                            setDrill((d) => ({ ...d, adm1: name }));
                            setShowEditorProvinceMenu(false);
                          }}
                          style={{ display: "block", width: "100%", textAlign: "left", padding: "5px 8px", fontSize: 11, background: "transparent", border: "none", cursor: "pointer", color: "var(--text-primary)" }}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {type === "choropleth" && datasetId && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>RATIO/RATE (OPTIONAL — e.g. crime per capita)</div>
          <div style={{ fontSize: 10, color: "var(--text-faint)", marginBottom: 5 }}>
            Divides this widget's value by a matching location's value from a second dataset — e.g. crime count ÷ population. Only applies at
            the world/country view, not when drilled into a province.
          </div>
          <select
            value={ratioDatasetId ?? ""}
            onChange={(e) => {
              setRatioDatasetId(e.target.value || undefined);
              setRatioLocationColumn(undefined);
              setRatioValueColumn(undefined);
            }}
            style={selectStyle}
          >
            <option value="">None</option>
            {(datasets ?? [])
              .filter((d) => d.id !== datasetId)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
          {ratioDataset && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
              <div>
                <div className="eyebrow" style={{ marginBottom: 3, fontSize: 9.5 }}>LOCATION COLUMN IN {ratioDataset.name}</div>
                <select value={ratioLocationColumn ?? ""} onChange={(e) => setRatioLocationColumn(e.target.value || undefined)} style={selectStyle}>
                  <option value="">Choose a column</option>
                  {ratioDataset.schema
                    .filter((col) => col.type === "text")
                    .map((col) => (
                      <option key={col.name} value={col.name}>
                        {col.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <div className="eyebrow" style={{ marginBottom: 3, fontSize: 9.5 }}>VALUE COLUMN (e.g. Population)</div>
                <select value={ratioValueColumn ?? ""} onChange={(e) => setRatioValueColumn(e.target.value || undefined)} style={selectStyle}>
                  <option value="">Choose a column</option>
                  {ratioDataset.schema
                    .filter((col) => col.type === "number")
                    .map((col) => (
                      <option key={col.name} value={col.name}>
                        {col.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <div className="eyebrow" style={{ marginBottom: 3, fontSize: 9.5 }}>MULTIPLIER (OPTIONAL)</div>
                <select value={ratioMultiplier ?? 1} onChange={(e) => setRatioMultiplier(Number(e.target.value))} style={selectStyle}>
                  <option value={1}>Plain ratio (×1)</option>
                  <option value={1000}>Per 1,000</option>
                  <option value={100000}>Per 100,000</option>
                  <option value={1000000}>Per 1,000,000</option>
                </select>
              </div>
            </div>
          )}
        </div>
      )}

      {supportsBreakdown && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>
            {requiresSecondary ? "LINKED TO (2ND FIELD)" : "BREAK DOWN BY (OPTIONAL — 2ND VARIABLE)"}
          </div>
          <select
            value={secondaryField ?? ""}
            onChange={(e) => setSecondaryField(e.target.value || undefined)}
            style={selectStyle}
          >
            {!requiresSecondary && <option value="">None — single variable</option>}
            {activeDataset
              ? activeDataset.schema
                  .filter((col) => col.name !== field)
                  .map((col) => (
                    <option key={col.name} value={col.name}>
                      {col.name}
                    </option>
                  ))
              : PIVOTABLE_FIELD_OPTIONS.filter((f) => f !== DATA_FIELD_TO_COLUMN[field as WidgetDataField]).map((f) => (
                  <option key={f} value={f}>
                    {PIVOT_FIELD_LABELS[f]}
                  </option>
                ))}
          </select>
          {secondaryField && (
            <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 4 }}>
              {type === "bar" && "Stacked bars"}
              {type === "line" && "Multiple lines"}
              {type === "sankey" && "Flow"}
              {type === "network" && "Links"}
              {type === "heatmap_table" && "Cells"}, one per {activeDataset ? secondaryField : PIVOT_FIELD_LABELS[secondaryField as PivotableField].toLowerCase()}
            </div>
          )}
        </div>
      )}

      <div>
        <div className="eyebrow" style={{ marginBottom: 4 }}>{type === "bar" || type === "pie" ? "FALLBACK COLOR" : "COLOR"}</div>
        <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
          {COLOR_SWATCHES.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              title={c}
              style={{
                width: 20,
                height: 20,
                borderRadius: 5,
                background: c,
                border: color === c ? "2px solid var(--text-primary)" : "1px solid var(--border)",
                cursor: "pointer",
                padding: 0,
              }}
            />
          ))}
          <input
            type="color"
            value={color ?? "#0d9488"}
            onChange={(e) => setColor(e.target.value)}
            title="Custom color"
            style={{ width: 22, height: 22, padding: 0, border: "none", background: "none", cursor: "pointer" }}
          />
          {color && (
            <button onClick={() => setColor(undefined)} title="Reset to default" style={miniBtnStyle}>
              ×
            </button>
          )}
        </div>
      </div>

      {type === "choropleth" && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>COLOR SCHEME</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <button
              onClick={() => setChoroplethColorScheme(undefined)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "3px 6px",
                borderRadius: 4,
                border: !choroplethColorScheme ? "1.5px solid var(--signal)" : "1px solid var(--border)",
                background: "var(--panel-raised)",
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              <div style={{ display: "flex", gap: 2 }}>
                {CHOROPLETH_BIN_OPACITIES.map((op) => (
                  <div key={op} style={{ width: 14, height: 14, borderRadius: 2, background: hexToRgba(color || "#0d9488", op) }} />
                ))}
              </div>
              <span style={{ fontSize: 11 }}>Single color (uses COLOR above)</span>
            </button>
            {Object.entries(CHOROPLETH_COLOR_SCHEMES).map(([key, colors]) => (
              <button
                key={key}
                onClick={() => setChoroplethColorScheme(key)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "3px 6px",
                  borderRadius: 4,
                  border: choroplethColorScheme === key ? "1.5px solid var(--signal)" : "1px solid var(--border)",
                  background: "var(--panel-raised)",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <div style={{ display: "flex", gap: 2 }}>
                  {colors.map((c) => (
                    <div key={c} style={{ width: 14, height: 14, borderRadius: 2, background: c }} />
                  ))}
                </div>
                <span style={{ fontSize: 11, textTransform: "capitalize" }}>{key.replace(/_/g, " ")}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {(type === "bar" || type === "pie" || type === "funnel") && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>THEME — PALETTE (OVERRIDES FALLBACK COLOR)</div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 6 }}>
            {PRESET_THEMES.map((theme) => (
              <button
                key={theme.name}
                onClick={() => setPalette(theme.colors)}
                title={theme.name}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 3,
                  padding: "3px 6px",
                  borderRadius: 6,
                  border: `1px solid ${JSON.stringify(palette) === JSON.stringify(theme.colors) ? "var(--signal)" : "var(--border)"}`,
                  background: "var(--panel-raised)",
                  cursor: "pointer",
                }}
              >
                <span style={{ display: "flex" }}>
                  {theme.colors.slice(0, 4).map((c, i) => (
                    <span key={i} style={{ width: 9, height: 9, borderRadius: "50%", background: c, marginLeft: i > 0 ? -2 : 0, border: "1px solid var(--panel)" }} />
                  ))}
                </span>
                <span style={{ fontSize: 10.5 }}>{theme.name}</span>
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
            {palette.map((c, idx) => (
              <span key={idx} style={{ position: "relative", display: "inline-flex" }}>
                <input
                  type="color"
                  value={c}
                  onChange={(e) => setPalette((p) => p.map((x, i) => (i === idx ? e.target.value : x)))}
                  title={`Color ${idx + 1}`}
                  style={{ width: 20, height: 20, padding: 0, border: "1px solid var(--border)", borderRadius: 4, cursor: "pointer" }}
                />
                <button
                  onClick={() => setPalette((p) => p.filter((_, i) => i !== idx))}
                  title="Remove"
                  style={{
                    position: "absolute",
                    top: -5,
                    right: -5,
                    width: 13,
                    height: 13,
                    lineHeight: "11px",
                    fontSize: 9,
                    padding: 0,
                    borderRadius: "50%",
                    border: "1px solid var(--border)",
                    background: "var(--panel)",
                    color: "var(--critical)",
                    cursor: "pointer",
                  }}
                >
                  ×
                </button>
              </span>
            ))}
            <button
              onClick={() => setPalette((p) => [...p, PRESET_THEMES[0].colors[p.length % PRESET_THEMES[0].colors.length]])}
              title="Add a color — no limit"
              style={{ ...miniBtnStyle, color: "var(--signal)" }}
            >
              +
            </button>
            {palette.length > 0 && (
              <button onClick={() => setPalette([])} style={{ fontSize: 10, color: "var(--text-muted)", background: "none", border: "none", cursor: "pointer" }}>
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {(type === "bar" || type === "pie" || type === "radar" || type === "funnel") && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>TOP N (SCALE)</div>
          <input
            type="number"
            min={1}
            max={20}
            value={topN ?? ""}
            onChange={(e) => setTopN(e.target.value ? Number(e.target.value) : undefined)}
            placeholder="All"
            style={{ ...selectStyle, width: 70 }}
          />
        </div>
      )}

      <div>
        <div className="eyebrow" style={{ marginBottom: 4 }}>LABEL / CAPTION</div>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. source, note, date range…" style={{ ...selectStyle, width: "100%" }} />
      </div>

      {(type === "bar" || type === "line" || type === "pie" || type === "radar") && (
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-muted)" }}>
          <input type="checkbox" checked={showLegend} onChange={(e) => setShowLegend(e.target.checked)} />
          Show legend
        </label>
      )}
      {(type === "bar" || type === "pie" || type === "funnel" || type === "choropleth" || type === "bubble" || type === "network" || type === "sankey" || type === "globe") && (
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-muted)" }}>
          <input type="checkbox" checked={showDataLabels} onChange={(e) => setShowDataLabels(e.target.checked)} />
          {type === "choropleth"
            ? "Show region name labels on the map"
            : type === "bubble"
              ? "Show category names (not just counts)"
              : type === "globe"
                ? "Show labels by default (checkpoints, ports, etc.)"
                : type === "network" || type === "sankey"
                  ? "Show node names and counts on each link"
                  : "Show values on chart"}
        </label>
      )}
      {(type === "bubble" || type === "network" || type === "sankey") && showDataLabels && (
        <div style={{ fontSize: 10, color: "var(--text-faint)", paddingLeft: 20 }}>Drag any label directly on the chart to reposition it.</div>
      )}
      {/* Font controls for whatever text this chart type actually shows —
          deliberately not gated on showDataLabels above: an axis's own
          category labels (a bar chart's category names, radar's spoke
          labels like "Agwelek"/"SSPDF", a line chart's X/Y ticks) always
          render regardless of that toggle, which only controls data-VALUE
          labels (the count shown on/near each bar, slice, or node). Hiding
          font controls behind a checkbox that has nothing to do with most
          of these chart types' actual text would mean the controls
          for a radar or line chart's own labels were invisible unless
          the person happened to also flip on an unrelated checkbox. */}
      {(type === "bar" ||
        type === "line" ||
        type === "pie" ||
        type === "radar" ||
        type === "funnel" ||
        type === "choropleth" ||
        type === "bubble" ||
        type === "network" ||
        type === "sankey" ||
        type === "heatmap_table" ||
        type === "globe") && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>LABEL STYLE</div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <select value={labelFontFamily} onChange={(e) => setLabelFontFamily(e.target.value)} style={{ ...selectStyle, flex: 1 }}>
              <option value="">Default font</option>
              {LABEL_FONT_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={6}
              max={32}
              value={labelFontSize ?? ""}
              onChange={(e) => setLabelFontSize(e.target.value ? Number(e.target.value) : undefined)}
              placeholder="Size"
              title="Font size — leave blank for the default"
              style={{ ...selectStyle, width: 56 }}
            />
            <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11.5, color: "var(--text-muted)", flexShrink: 0 }}>
              <input type="checkbox" checked={labelBold} onChange={(e) => setLabelBold(e.target.checked)} />
              Bold
            </label>
          </div>
        </div>
      )}
      {type === "stat" && (
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-muted)" }}>
          <input type="checkbox" checked={showSparkline} onChange={(e) => setShowSparkline(e.target.checked)} />
          Show trend line (overall incident volume by month)
        </label>
      )}

      {type === "bullet" && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 6 }}>THRESHOLDS</div>
          <div style={{ fontSize: 10.5, color: "var(--text-faint)", marginBottom: 8 }}>
            Judgment calls you set — leave any blank to skip that band or marker entirely.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5 }}>
              <span style={{ width: 60, color: "var(--text-muted)" }}>Warning</span>
              <input
                type="number"
                value={bulletWarningThreshold ?? ""}
                onChange={(e) => setBulletWarningThreshold(e.target.value ? Number(e.target.value) : undefined)}
                style={{ ...selectStyle, flex: 1 }}
              />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5 }}>
              <span style={{ width: 60, color: "var(--text-muted)" }}>Critical</span>
              <input
                type="number"
                value={bulletCriticalThreshold ?? ""}
                onChange={(e) => setBulletCriticalThreshold(e.target.value ? Number(e.target.value) : undefined)}
                style={{ ...selectStyle, flex: 1 }}
              />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5 }}>
              <span style={{ width: 60, color: "var(--text-muted)" }}>Target</span>
              <input
                type="number"
                value={bulletTarget ?? ""}
                onChange={(e) => setBulletTarget(e.target.value ? Number(e.target.value) : undefined)}
                style={{ ...selectStyle, flex: 1 }}
              />
            </label>
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
        <button onClick={handleSave} style={primaryBtnStyle}>
          Apply
        </button>
        <button onClick={onClose} style={secondaryBtnStyle}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** For pie slices when a single custom color is chosen: cycles through a few
 *  opacity variants of that one color instead of the default rainbow palette,
 *  so "pick a color theme" looks intentional on a multi-slice pie rather than
 *  just recoloring slice #1. */
/** Shades each country by its share of the max value in the series — reuses
 *  the exact same world topology and map library already proven working in
 *  WorldMap.tsx, just driven by dashboard stats instead of live events.
 *  Country-name matching is case/whitespace-insensitive but otherwise exact;
 *  a country in the data that doesn't match the topology's naming just stays
 *  unshaded rather than guessing, since a wrong match would misrepresent
 *  where incidents actually happened. */
// Global province/state (admin-1) boundaries, simplified from Natural Earth's
// ~4,600-region worldwide dataset (44MB raw) down to ~1.6MB — same idea as
// the country-level topology below, just one administrative level deeper.
// Served as a static asset (not bundled into JS) so it only downloads when a
// province-level choropleth is actually on screen.
const PROVINCE_TOPOLOGY_URL = "/geo/admin1-provinces.json";

/** Shades either whole countries or their individual provinces/states,
 *  depending on which breakdown field the widget is showing — reuses the
 *  exact same world topology and map library already proven working in
 *  WorldMap.tsx, just driven by dashboard stats instead of live events.
 *  Name matching is case/whitespace-insensitive but otherwise exact; a place
/** Countries with real province/state boundary data available for
 *  drill-down, and the name-matching lookup across their canonical names
 *  and aliases, now live in src/geo/registry.ts (GEO_REGISTRY,
 *  findGeoHierarchy) — a data-driven registry with a generic per-level
 *  structure, replacing the earlier hardcoded adm1Url/adm2Url shape that
 *  only fit exactly two levels. Imported at the top of this file. */
/** Maps a common/full country name (lowercased) to the exact name
 *  world-atlas (via Natural Earth) actually uses for it — verified
 *  directly against countries-50m.json's real property values, not
 *  guessed. Natural Earth abbreviates numerous country names for
 *  map-label space (confirmed pattern: "S. Sudan" instead of "South
 *  Sudan", which is what originally surfaced this as a real, reproduced
 *  bug — a dataset's own "South Sudan" values matched nothing on the map
 *  at all, despite the underlying data being correctly computed). This
 *  table exists so a dataset-sourced choropleth's location values get
 *  matched against the map correctly regardless of which of the two
 *  forms the dataset itself happens to use — deliberately covers the
 *  countries most likely to actually appear in this app's real use
 *  (Africa-focused crisis monitoring) plus other globally common
 *  full-name/short-name mismatches, not every obscure island territory
 *  Natural Earth also abbreviates. */
const WORLD_ATLAS_NAME_ALIASES: Record<string, string> = {
  "south sudan": "S. Sudan",
  "democratic republic of the congo": "Dem. Rep. Congo",
  "democratic republic of congo": "Dem. Rep. Congo",
  "dr congo": "Dem. Rep. Congo",
  "drc": "Dem. Rep. Congo",
  "congo-kinshasa": "Dem. Rep. Congo",
  "republic of the congo": "Congo",
  "republic of congo": "Congo",
  "congo-brazzaville": "Congo",
  "central african republic": "Central African Rep.",
  "car": "Central African Rep.",
  "equatorial guinea": "Eq. Guinea",
  "dominican republic": "Dominican Rep.",
  "bosnia and herzegovina": "Bosnia and Herz.",
  "western sahara": "W. Sahara",
  "ivory coast": "Côte d'Ivoire",
  "cote d'ivoire": "Côte d'Ivoire",
  "czech republic": "Czechia",
  "burma": "Myanmar",
  "north macedonia": "Macedonia",
  "east timor": "Timor-Leste",
  "cape verde": "Cabo Verde",
  "antigua and barbuda": "Antigua and Barb.",
  "saint kitts and nevis": "St. Kitts and Nevis",
  "saint vincent and the grenadines": "St. Vin. and Gren.",
};

/** Resolves a location value (from a dataset's own data, in whatever form
 *  it's written) to the normalized key the map's own topology would
 *  produce for the same place, so a value like "South Sudan" and the
 *  map's own "S. Sudan" label both resolve to the same lookup key. Falls
 *  back to the value's own normalized form when it isn't a known alias —
 *  the common case, where a dataset already uses the map's own naming. */
function worldAtlasKeyFor(value: string): string {
  const normalized = value.trim().toLowerCase();
  const alias = WORLD_ATLAS_NAME_ALIASES[normalized];
  return alias ? alias.trim().toLowerCase() : normalized;
}

const breadcrumbLinkStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  color: "var(--signal)",
  cursor: "pointer",
  padding: 0,
  fontSize: 10.5,
  textDecoration: "underline",
};
const breadcrumbCurrentStyle: React.CSSProperties = { color: "#333", fontWeight: 600 };
const zoomBtnStyle: React.CSSProperties = {
  width: 22,
  height: 22,
  background: "var(--panel-raised)",
  border: "1px solid var(--border)",
  borderRadius: 3,
  color: "var(--text-primary)",
  cursor: "pointer",
  fontSize: 13,
  lineHeight: 1,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 0,
};

function ChoroplethMap({
  series,
  baseColor,
  field,
  manualData,
  showLabels,
  fontFamily,
  fontSize,
  bold,
  selectedValue,
  onHoverStart,
  onHoverEnd,
  onClick,
  datasetId,
  countryColumn,
  geoProvinceColumn,
  geoCountyColumn,
  valueColumn,
  colorScheme,
  drill,
  setDrill,
  ratioDatasetId,
  ratioLocationColumn,
  ratioValueColumn,
  ratioMultiplier,
}: {
  series: { value: string; count: number }[];
  baseColor: string;
  field: "by_country" | "by_province";
  manualData?: { country: string; value: number; color?: string }[];
  showLabels?: boolean;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  selectedValue?: string;
  onHoverStart?: (value: string) => void;
  onHoverEnd?: () => void;
  onClick?: (value: string) => void;
  /** The four together enable real data at drilled-down levels for a
   *  dataset-sourced choropleth — without datasetId (an incidents-sourced
   *  widget) or without geoProvinceColumn (dataset-sourced but the column
   *  mapping isn't set), drilling still shows the map, just unshaded,
   *  same as before this feature existed. countryColumn is the same
   *  column already driving the top-level series (widget.dataField) —
   *  needed again here specifically as the filter column once drilled one
   *  level in. */
  datasetId?: string;
  countryColumn?: string;
  geoProvinceColumn?: string;
  geoCountyColumn?: string;
  valueColumn?: string;
  /** A named key into CHOROPLETH_COLOR_SCHEMES, or "single"/undefined for
   *  the original single-base-color-at-varying-opacity behavior. */
  colorScheme?: string;
  /** Lifted to the parent (DashboardWidgetCard) rather than owned here —
   *  the edit popup is a sibling component (rendered via portal, not a
   *  child of this map), and needs to trigger the same drill state for
   *  its own "drill into a country" control there. Session-local either
   *  way, never persisted with the widget. */
  drill: { country?: string; adm1?: string };
  setDrill: React.Dispatch<React.SetStateAction<{ country?: string; adm1?: string }>>;
  /** All four together compute a rate (e.g. crime per capita) instead of
   *  shading the primary series' raw value — only applied at the
   *  top-level/country view, not at drilled-in levels. */
  ratioDatasetId?: string;
  ratioLocationColumn?: string;
  ratioValueColumn?: string;
  ratioMultiplier?: number;
}) {
  const usingManualData = !!manualData;
  const [tooltip, setTooltip] = useState<{ name: string; value: number; x: number; y: number } | null>(null);
  const [showCountryMenu, setShowCountryMenu] = useState(false);
  const [showProvinceMenu, setShowProvinceMenu] = useState(false);
  // forKey tags which drill level this zoom/center was actually set for.
  // Needed because React runs a child's own effects (ZoomableGroup's
  // internal one, which immediately does projection([lon, lat]) and
  // crashes on null) before this component's own reset effect below gets
  // a chance to run — so for at least one render after drill changes,
  // zoomState here is still whatever the *previous* view left it at. If
  // that previous view was, say, South Sudan's coordinates and the new
  // one is the US's geoAlbersUsa projection (which returns null for
  // anything outside US territory), applying that stale center directly
  // would crash the whole map. Checking forKey against the view actually
  // being rendered — not just special-casing "is center exactly [0,0]" —
  // catches every such mismatch, not only the most common one.
  const [zoomState, setZoomState] = useState<{ zoom: number; center: [number, number]; forKey: string }>({ zoom: 1, center: [0, 0], forKey: "" });
  // Reset zoom/pan whenever the drill level changes — a freshly-loaded
  // topology (a different country's extent, or zooming from country-level
  // to province-level) should start centered and un-zoomed, not inherit
  // whatever view was set for a completely different map.
  const drillViewKey = `${drill.country ?? ""}|${drill.adm1 ?? ""}`;
  useEffect(() => {
    setZoomState({ zoom: 1, center: [0, 0], forKey: drillViewKey });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drillViewKey]);

  // Real data at drilled-down levels — only possible for a dataset-sourced
  // widget with the geography columns actually mapped (see Stage 1's
  // editor fields). null means "nothing fetched" (top-level view, or a
  // drilled level with no data mapping available), distinct from an empty
  // array (fetched successfully, genuinely no matching rows) so the map
  // can tell "not applicable" apart from "applicable but empty."
  const [drilledSeries, setDrilledSeries] = useState<{ value: string; count: number }[] | null>(null);
  const [drillLoading, setDrillLoading] = useState(false);
  useEffect(() => {
    if (!drill.country || !datasetId || !countryColumn) {
      setDrilledSeries(null);
      return;
    }
    const groupColumn = drill.adm1 ? geoCountyColumn : geoProvinceColumn;
    const filterColumn = drill.adm1 ? geoProvinceColumn : countryColumn;
    const filterValue = drill.adm1 ?? drill.country;
    if (!groupColumn || !filterColumn) {
      setDrilledSeries(null);
      return;
    }
    let cancelled = false;
    setDrillLoading(true);
    api
      .getDatasetGeoDrilldown(datasetId, groupColumn, filterColumn, filterValue, valueColumn)
      .then((rows) => {
        if (!cancelled) setDrilledSeries(rows);
      })
      .catch(() => {
        if (!cancelled) setDrilledSeries([]);
      })
      .finally(() => {
        if (!cancelled) setDrillLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [drill.country, drill.adm1, datasetId, countryColumn, geoProvinceColumn, geoCountyColumn, valueColumn]);

  // The map's actual data source: freshly-fetched drill-level data once
  // meaningfully drilled in (even an empty array — that's a real "no
  // matching rows" result, not "fall back to the top-level series"), the
  // widget's own top-level series otherwise.
  const effectiveSeries = drill.country && drilledSeries !== null ? drilledSeries : series;

  // Surfaces *why* a drilled-in view is blank, instead of just rendering
  // an unshaded map with no explanation — the exact confusion that's
  // come up twice now (once for the US, once for South Sudan): the
  // "Province/State column" or "County/District column" dropdown left
  // on "None" while already drilled into a country that needs it set.
  // Each cause gets its own message since they call for different fixes.
  let noDataReason: string | null = null;
  if (drill.country) {
    if (!datasetId) {
      noDataReason = "This widget uses incidents data, which doesn't support drill-down yet — only dataset-sourced choropleths do.";
    } else if (!countryColumn) {
      noDataReason = "No country column is set for this dataset — open Edit this widget and set the country column.";
    } else {
      const groupColumn = drill.adm1 ? geoCountyColumn : geoProvinceColumn;
      if (!groupColumn) {
        noDataReason = `No ${drill.adm1 ? "county/district" : "province/state"} column is set for this dataset — open Edit this widget and set it, so drilling into ${drill.country} has a column to group by.`;
      } else if (drilledSeries !== null && drilledSeries.length === 0 && !drillLoading) {
        noDataReason = `No rows matched "${drill.adm1 ?? drill.country}" — check that your dataset's ${countryColumn} column actually contains that exact value.`;
      }
    }
  }

  // Ratio/rate mode: only at the top-level (undrilled) view — a drilled-in
  // province/county rate would need this second dataset to have its own
  // matching province/county column, which isn't supported yet.
  const ratioActive = !drill.country && !!ratioDatasetId && !!ratioLocationColumn && !!ratioValueColumn;
  const [ratioMap, setRatioMap] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    if (!ratioActive) {
      setRatioMap(new Map());
      return;
    }
    let cancelled = false;
    api.getDatasetValueMap(ratioDatasetId!, ratioLocationColumn!, ratioValueColumn!).then((rows) => {
      if (cancelled) return;
      const m = new Map<string, number>();
      for (const r of rows) m.set(worldAtlasKeyFor(String(r.value)), r.count);
      setRatioMap(m);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ratioActive, ratioDatasetId, ratioLocationColumn, ratioValueColumn]);

  const containerRef = useRef<HTMLDivElement>(null);
  // Memoized against its actual data dependencies — this was previously
  // plain, unmemoized code re-running in full (including a sort inside
  // computeQuantileBreaks) on every single render of this component,
  // which happens on every mouse-move event over the map (tooltip
  // position tracking) and every zoom/pan action — none of which this
  // computation's result actually depends on. Confirmed as the cause of
  // reported ongoing slowness (not just first-load) that got worse as
  // more features were added to this component this session.
  const { countByName, colorByName, originalCaseByName, populatedValues, quantileBreaks } = useMemo(() => {
    const countByName = new Map<string, number>();
    const colorByName = new Map<string, string>();
    // What to actually send as the filter value when a region is clicked —
    // the backend matches category filters case-sensitively (unlike the
    // client's own country-restriction check, which is deliberately
    // case-insensitive), so this needs to be the value exactly as it's
    // stored in the incidents data, not the map topology's own casing for
    // the same place name, which can easily differ.
    const originalCaseByName = new Map<string, string>();
    if (usingManualData) {
      for (const d of manualData!) {
        const key = worldAtlasKeyFor(String(d.country));
        countByName.set(key, d.value);
        if (d.color) colorByName.set(key, d.color);
      }
    } else {
      for (const s of effectiveSeries) {
        // String(...) before .trim() — series comes from a dataset query
        // where the declared {value: string} type isn't runtime-guaranteed;
        // json_extract returns whatever type was actually stored, so a
        // numeric column picked as the location field hands back an actual
        // number here, not a string. See the identical comment on
        // GlobeWidget's own countByCountry for the full explanation.
        const rawValue = String(s.value);
        // worldAtlasKeyFor resolves a dataset's own country-name spelling
        // (e.g. "South Sudan") to the same key the map's own topology name
        // (e.g. "S. Sudan") would produce — without this, a dataset using
        // the common full name for any country Natural Earth abbreviates
        // would compute correct totals (confirmed: the legend showed the
        // right numbers) but never actually shade that country at all.
        const key = worldAtlasKeyFor(rawValue);
        if (ratioActive) {
          const denominator = ratioMap.get(key);
          // No matching location in the ratio dataset, or a zero denominator
          // (which would divide-by-zero into Infinity/NaN) — omitted rather
          // than shown as a nonsensical value; still a "no data" region on
          // the map, not an error.
          if (!denominator) continue;
          countByName.set(key, (s.count / denominator) * (ratioMultiplier ?? 1));
        } else {
          countByName.set(key, s.count);
        }
        originalCaseByName.set(key, rawValue);
      }
    }
    const populatedValues = Array.from(countByName.values()).filter((v) => v > 0);
    const quantileBreaks = computeQuantileBreaks(populatedValues, CHOROPLETH_BIN_OPACITIES.length);
    return { countByName, colorByName, originalCaseByName, populatedValues, quantileBreaks };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usingManualData, manualData, effectiveSeries, ratioActive, ratioMap, ratioMultiplier]);

  /** Exports the map as a genuinely editable vector file — every country/
   *  province shape stays a separate, individually-selectable/recolorable
   *  <path>, unlike the app's existing PNG/GIF export (html2canvas, which
   *  rasterizes everything into flat pixels). Builds the legend as plain
   *  SVG rect/text primitives rather than embedding the existing HTML
   *  legend via <foreignObject> — foreignObject support is inconsistent
   *  across vector editors (Illustrator in particular), and the whole
   *  point of this export is that it opens correctly in one. */
  function downloadAsSvg() {
    const liveSvg = containerRef.current?.querySelector("svg");
    if (!liveSvg) return;
    const rect = containerRef.current!.getBoundingClientRect();
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);

    const clone = liveSvg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));

    const svgNS = "http://www.w3.org/2000/svg";
    const bg = document.createElementNS(svgNS, "rect");
    bg.setAttribute("width", "100%");
    bg.setAttribute("height", "100%");
    bg.setAttribute("fill", "white");
    clone.insertBefore(bg, clone.firstChild);

    if (populatedValues.length > 0) {
      const boundaries = [0, ...quantileBreaks, Math.max(...populatedValues)];
      const rowHeight = 16;
      const legendHeight = 10 + boundaries.length * rowHeight;
      const legendWidth = 90;
      const legendX = 8;
      const legendY = height - legendHeight - 8;

      const g = document.createElementNS(svgNS, "g");
      const panel = document.createElementNS(svgNS, "rect");
      panel.setAttribute("x", String(legendX));
      panel.setAttribute("y", String(legendY));
      panel.setAttribute("width", String(legendWidth));
      panel.setAttribute("height", String(legendHeight));
      panel.setAttribute("fill", "white");
      panel.setAttribute("stroke", "#ccc");
      panel.setAttribute("stroke-width", "1");
      panel.setAttribute("rx", "4");
      g.appendChild(panel);

      boundaries.slice(0, -1).forEach((lo, i) => {
        const hi = boundaries[i + 1];
        const label = legendBinLabel(lo, hi, i === 0);
        const rowY = legendY + 8 + i * rowHeight;

        const swatch = document.createElementNS(svgNS, "rect");
        swatch.setAttribute("x", String(legendX + 8));
        swatch.setAttribute("y", String(rowY));
        swatch.setAttribute("width", "13");
        swatch.setAttribute("height", "13");
        swatch.setAttribute("fill", choroplethBinColor(i, baseColor, colorScheme));
        swatch.setAttribute("stroke", "rgba(0,0,0,0.12)");
        g.appendChild(swatch);

        const text = document.createElementNS(svgNS, "text");
        text.setAttribute("x", String(legendX + 26));
        text.setAttribute("y", String(rowY + 11));
        text.setAttribute("font-size", "10");
        text.setAttribute("font-family", "sans-serif");
        text.setAttribute("fill", "#444");
        text.textContent = label;
        g.appendChild(text);
      });
      clone.appendChild(g);
    }

    const serialized = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `choropleth_${new Date().toISOString().slice(0, 10)}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Drill-down takes priority over the widget's own field setting — once
  // navigated into a specific country/state, that's what's actually on
  // screen regardless of which topology the widget was originally
  // configured to show at the top level.
  const drillEntry = drill.country ? findGeoHierarchy(drill.country) : undefined;
  const drillLevel1 = drillEntry ? getGeoLevel(drillEntry, 1) : undefined;
  const drillLevel2 = drillEntry ? getGeoLevel(drillEntry, 2) : undefined;
  const topologyUrl = drill.adm1 && drillLevel2 ? drillLevel2.boundaryUrl : drillLevel1 ? drillLevel1.boundaryUrl : field === "by_province" ? PROVINCE_TOPOLOGY_URL : worldTopology;
  // Independent of react-simple-maps' own internal fetch of this same
  // URL (which fails silently — no error surfaced anywhere if it can't
  // load) — this exists specifically to catch and explain the case
  // confirmed happening in practice: a boundary file missing from the
  // deployed site returns the app's own index.html (SPA fallback
  // routing) instead of a real 404, and parsing that as JSON throws
  // "Unexpected token '<'" — with nothing else on screen to explain why
  // the map is empty. A second small request for a small, cacheable
  // static file is an acceptable cost for turning that into a real,
  // readable explanation instead of a silent blank map.
  const [topologyLoadError, setTopologyLoadError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setTopologyLoadError(null);
    fetch(topologyUrl)
      .then((r) => {
        if (!r.ok) throw new Error(`server returned ${r.status}`);
        return r.json();
      })
      .catch((err) => {
        if (cancelled) return;
        const isMissingFile = err instanceof SyntaxError;
        setTopologyLoadError(
          isMissingFile
            ? `The map file for this view (${topologyUrl}) doesn't seem to be deployed — check it was committed to the right path in the repo.`
            : `The map file for this view failed to load: ${err instanceof Error ? err.message : String(err)}`
        );
      });
    return () => {
      cancelled = true;
    };
  }, [topologyUrl]);
  // Which property key holds each shape's display name depends on which
  // level is actually active — world-atlas and PROVINCE_TOPOLOGY_URL
  // (neither of which is a registry entry) both use "name"; a drilled-in
  // registry level uses whatever that level's own namePropertyKey is
  // (geoBoundaries-sourced files use "shapeName", not "name").
  const activeNamePropertyKey = drill.adm1 && drillLevel2 ? drillLevel2.namePropertyKey : drillLevel1 ? drillLevel1.namePropertyKey : "name";
  // Only meaningful when the deeper level's boundary file actually needs
  // filtering (every entity for the whole country present in one file,
  // signaled by that level having a parentNamePropertyKey at all) — a
  // country whose level-2 file is already scoped to one parent on its
  // own has nothing to filter.
  const filterToParentState = drill.adm1 && drillLevel2?.parentNamePropertyKey ? drill.adm1 : undefined;
  // geoAlbersUsa specifically for the US state-level view — repositions
  // Alaska/Hawaii as compact insets rather than their true (far-flung)
  // geographic positions, the standard, familiar way a US map is drawn.
  // Not used for the world view or any other country's drilled-in view,
  // both of which use plain lat/lon topology this projection isn't meant
  // for. Verified against the actual d3-geo dependency that this
  // projection name is really exported, not assumed.
  const isUsStateView = drill.country && drillEntry?.canonicalName === "United States" && !drill.adm1;
  const mapProjection = isUsStateView ? "geoAlbersUsa" : "geoEqualEarth";
  const mapProjectionConfig = isUsStateView ? { scale: 1000 } : { scale: 148 };
  // geoAlbersUsa is a composite projection covering only US territory —
  // it returns null for any coordinate outside that (confirmed directly:
  // projecting [0,0], the world view's own default center, this way).
  // ZoomableGroup's internal effect immediately does coords[0] * zoom on
  // whatever this returns, so passing a center left over from a
  // completely different view/projection crashes the whole map the
  // instant this projection is active. zoomState.forKey (set by the
  // reset effect below) tags which view a given zoom/center actually
  // belongs to — if it doesn't match the view being rendered right now
  // (the race: this component's own reset effect hasn't run yet for
  // this render, but ZoomableGroup's internal one already has), fall
  // back to this view's own known-valid default instead of whatever
  // stale value zoomState still holds.
  const viewMatchesZoomState = zoomState.forKey === drillViewKey;
  const safeCenter: [number, number] = viewMatchesZoomState ? zoomState.center : isUsStateView ? [-98.5, 39.8] : [0, 0];
  const safeZoom = viewMatchesZoomState ? zoomState.zoom : 1;

  return (
    <div ref={containerRef} style={{ height: "100%", borderRadius: 6, overflow: "hidden", background: "var(--panel-raised)", position: "relative" }}>
      {drill.country && !drill.adm1 && drillLevel2 && (
        <div style={{ position: "absolute", top: 32, left: 6, zIndex: 10 }}>
          <button
            onClick={() => setShowProvinceMenu((s) => !s)}
            style={{
              fontSize: 10.5,
              border: "none",
              background: "rgba(255,255,255,0.94)",
              color: "var(--signal)",
              cursor: "pointer",
              borderRadius: 5,
              padding: "3px 6px",
              boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
            }}
          >
            🔍 Drill into a province…
          </button>
          {showProvinceMenu && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: 2,
                background: "var(--panel)",
                border: "1px solid var(--border)",
                borderRadius: 5,
                boxShadow: "0 4px 16px rgba(19,23,34,0.18)",
                maxHeight: 180,
                overflowY: "auto",
                minWidth: 140,
              }}
            >
              {Array.from(originalCaseByName.values())
                .sort()
                .map((name) => (
                  <button
                    key={name}
                    onClick={() => {
                      setDrill((d) => ({ ...d, adm1: name }));
                      setShowProvinceMenu(false);
                    }}
                    style={{ display: "block", width: "100%", textAlign: "left", padding: "5px 8px", fontSize: 11, background: "transparent", border: "none", cursor: "pointer", color: "var(--text-primary)" }}
                  >
                    {name}
                  </button>
                ))}
            </div>
          )}
        </div>
      )}
      {!drill.country && Object.keys(GEO_REGISTRY).length > 0 && (
        <div style={{ position: "absolute", top: 6, left: 6, zIndex: 10 }}>
          <button
            onClick={() => setShowCountryMenu((s) => !s)}
            style={{
              fontSize: 10.5,
              border: "none",
              background: "rgba(255,255,255,0.94)",
              color: "var(--signal)",
              cursor: "pointer",
              borderRadius: 5,
              padding: "3px 6px",
              boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
            }}
          >
            🔍 Drill into a country…
          </button>
          {showCountryMenu && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: 2,
                background: "var(--panel)",
                border: "1px solid var(--border)",
                borderRadius: 5,
                boxShadow: "0 4px 16px rgba(19,23,34,0.18)",
                minWidth: 140,
              }}
            >
              {Object.keys(GEO_REGISTRY).map((name) => (
                <button
                  key={name}
                  onClick={() => {
                    setDrill({ country: name });
                    setShowCountryMenu(false);
                  }}
                  style={{ display: "block", width: "100%", textAlign: "left", padding: "5px 8px", fontSize: 11, background: "transparent", border: "none", cursor: "pointer", color: "var(--text-primary)" }}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {drill.country && (
        <div
          style={{
            position: "absolute",
            top: 6,
            left: 6,
            zIndex: 10,
            display: "flex",
            alignItems: "center",
            gap: 4,
            background: "rgba(255,255,255,0.94)",
            borderRadius: 5,
            padding: "3px 7px",
            fontSize: 10.5,
            boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
          }}
        >
          <button onClick={() => setDrill({})} style={breadcrumbLinkStyle}>
            World
          </button>
          <span style={{ color: "#999" }}>›</span>
          <button onClick={() => setDrill({ country: drill.country })} style={drill.adm1 ? breadcrumbLinkStyle : breadcrumbCurrentStyle}>
            {drill.country}
          </button>
          {drill.adm1 && (
            <>
              <span style={{ color: "#999" }}>›</span>
              <span style={breadcrumbCurrentStyle}>{drill.adm1}</span>
            </>
          )}
          {drillLoading && <span style={{ color: "#999", marginLeft: 2 }}>loading…</span>}
        </div>
      )}
      <div
        style={{
          position: "absolute",
          top: 6,
          right: 6,
          zIndex: 10,
          display: "flex",
          flexDirection: "column",
          gap: 2,
          background: "rgba(255,255,255,0.94)",
          borderRadius: 5,
          padding: 3,
          boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
        }}
      >
        <button onClick={() => setZoomState((z) => ({ ...z, zoom: Math.min(8, z.zoom * 1.5) }))} style={zoomBtnStyle} title="Zoom in">
          +
        </button>
        <button onClick={() => setZoomState((z) => ({ ...z, zoom: Math.max(1, z.zoom / 1.5) }))} style={zoomBtnStyle} title="Zoom out">
          −
        </button>
        <button onClick={() => setZoomState({ zoom: 1, center: [0, 0], forKey: drillViewKey })} style={zoomBtnStyle} title="Reset view">
          ⟲
        </button>
        <button onClick={downloadAsSvg} style={zoomBtnStyle} title="Download as editable SVG">
          ⭳
        </button>
      </div>
      {(topologyLoadError || noDataReason) && (
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            zIndex: 15,
            maxWidth: "70%",
            background: "rgba(255,255,255,0.97)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: "14px 18px",
            boxShadow: "0 4px 20px rgba(19,23,34,0.15)",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 18, marginBottom: 6 }}>⚠️</div>
          <div style={{ fontSize: 12.5, color: "var(--text-primary)", lineHeight: 1.5 }}>{topologyLoadError || noDataReason}</div>
        </div>
      )}
      <ComposableMap projection={mapProjection} projectionConfig={mapProjectionConfig} style={{ width: "100%", height: "100%" }}>
        <ZoomableGroup
          center={safeCenter}
          zoom={safeZoom}
          minZoom={1}
          maxZoom={8}
          onMoveEnd={(pos) => setZoomState({ zoom: pos.zoom, center: pos.coordinates, forKey: drillViewKey })}
        >
          <Geographies geography={topologyUrl}>
          {({ geographies }: { geographies: { rsmKey: string; properties?: Record<string, string | undefined> }[] }) => (
            <>
              {geographies
                .filter((geo) => !filterToParentState || !drillLevel2?.parentNamePropertyKey || geo.properties?.[drillLevel2.parentNamePropertyKey] === filterToParentState)
                .map((geo) => {
                // world-atlas/PROVINCE_TOPOLOGY_URL use "name"; the
                // geoBoundaries-sourced country drill-down files (see
                // COUNTRY_ADMIN_DATA) use "shapeName" instead — this
                // component renders either depending on drill state, so
                // both conventions need handling here.
                const name = geo.properties?.[activeNamePropertyKey] ?? geo.properties?.name ?? geo.properties?.shapeName;
                const key = name?.trim().toLowerCase();
                const count = key ? countByName.get(key) : undefined;
                const explicitColor = key ? colorByName.get(key) : undefined;
                const intensity = count ? binIndexForValue(count, quantileBreaks) : -1;
                const originalCaseValue = key ? originalCaseByName.get(key) : undefined;
                const isSelected = selectedValue !== undefined && key === String(selectedValue).trim().toLowerCase();
                const isDimmed = selectedValue !== undefined && !isSelected;
                const isHoverable = !usingManualData && originalCaseValue && onHoverStart;
                const isClickable = !usingManualData && originalCaseValue && onClick;
                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    fill={explicitColor ?? (count ? choroplethBinColor(intensity, baseColor, colorScheme) : "var(--panel)")}
                    fillOpacity={isDimmed ? 0.3 : 1}
                    stroke={isSelected ? "var(--text-primary)" : "var(--border)"}
                    strokeWidth={(isSelected ? 1.2 : field === "by_province" ? 0.2 : 0.4) / zoomState.zoom}
                    onMouseEnter={(evt: React.MouseEvent) => {
                      if (isHoverable) onHoverStart(originalCaseValue);
                      if (name && count !== undefined) {
                        const rect = containerRef.current?.getBoundingClientRect();
                        setTooltip({ name, value: count, x: rect ? evt.clientX - rect.left : 0, y: rect ? evt.clientY - rect.top : 0 });
                      }
                    }}
                    onMouseMove={(evt: React.MouseEvent) => {
                      if (!name || count === undefined) return;
                      const rect = containerRef.current?.getBoundingClientRect();
                      if (rect) setTooltip({ name, value: count, x: evt.clientX - rect.left, y: evt.clientY - rect.top });
                    }}
                    onMouseLeave={() => {
                      onHoverEnd?.();
                      setTooltip(null);
                    }}
                    onClick={isClickable ? () => onClick(originalCaseValue) : undefined}
                    style={{
                      default: { outline: "none", cursor: isHoverable || isClickable ? "pointer" : undefined },
                      hover: { outline: "none", opacity: 0.8, cursor: isHoverable || isClickable ? "pointer" : undefined },
                      pressed: { outline: "none" },
                    }}
                  />
                );
              })}
              {showLabels &&
                geographies.map((geo) => {
                  const name = geo.properties?.[activeNamePropertyKey] ?? geo.properties?.name ?? geo.properties?.shapeName;
                  const key = name?.trim().toLowerCase();
                  const count = key ? countByName.get(key) : undefined;
                  if (!name || !count) return null; // only label regions with actual data, to avoid cluttering every country name on the map
                  const centroid = geoCentroid(geo as unknown as Parameters<typeof geoCentroid>[0]);
                  if (!Number.isFinite(centroid[0]) || !Number.isFinite(centroid[1])) return null;
                  return (
                    <Marker key={`label-${geo.rsmKey}`} coordinates={centroid}>
                      <text
                        textAnchor="middle"
                        style={{
                          fontSize: fontSize ?? (field === "by_province" ? 5 : 7),
                          fontFamily,
                          fontWeight: bold ? 700 : undefined,
                          fill: "var(--text-primary)",
                          pointerEvents: "none",
                        }}
                      >
                        {name}
                      </text>
                    </Marker>
                  );
                })}
            </>
          )}
        </Geographies>
        </ZoomableGroup>
      </ComposableMap>
      {populatedValues.length > 0 && <ChoroplethLegend breaks={quantileBreaks} maxValue={Math.max(...populatedValues)} baseColor={baseColor} colorScheme={colorScheme} />}
      {tooltip && (
        <div
          style={{
            position: "absolute",
            left: tooltip.x + 12,
            top: tooltip.y + 12,
            background: "rgba(20,20,20,0.92)",
            color: "#fff",
            fontSize: 11,
            padding: "4px 8px",
            borderRadius: 4,
            pointerEvents: "none",
            zIndex: 10,
            whiteSpace: "nowrap",
          }}
        >
          <strong>{tooltip.name}</strong>: {tooltip.value.toLocaleString()}
        </div>
      )}
    </div>
  );
}

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Discrete opacity steps for a choropleth's color classes — deliberately
 *  not a continuous 0-1 gradient, and not evenly spaced from 0. A proper
 *  choropleth uses distinct visual classes a viewer can name and match to
 *  a legend ("this shade means 40-89"), not a smooth fade that's
 *  impossible to read precisely off the map itself. The minimum (0.22)
 *  keeps the lightest populated class still clearly distinguishable from
 *  "no data" (which gets no fill at all), and the steps are close enough
 *  to evenly spaced that no single class visually dominates. */
const CHOROPLETH_BIN_OPACITIES = [0.22, 0.4, 0.58, 0.76, 1.0];

/** Named 5-step sequential color ramps, in the ColorBrewer tradition — the
 *  established standard for choropleth color schemes, chosen so each step
 *  is genuinely distinguishable from its neighbors (not just progressively
 *  more opaque, which can read as muddy at the darker end with a single
 *  base color). "single" isn't a real named scheme — it's the default,
 *  meaning "use the widget's own color at increasing opacity" (the
 *  original, still-supported behavior), kept as a literal option here so
 *  a scheme picker can list it alongside the named ones. */
const CHOROPLETH_COLOR_SCHEMES: Record<string, string[]> = {
  blues: ["#eff3ff", "#bdd7e7", "#6baed6", "#3182bd", "#08519c"],
  reds: ["#fee5d9", "#fcae91", "#fb6a4a", "#de2d26", "#a50f15"],
  greens: ["#edf8e9", "#bae4b3", "#74c476", "#31a354", "#006d2c"],
  oranges: ["#feedde", "#fdbe85", "#fd8d3c", "#e6550d", "#a63603"],
  purples: ["#f2f0f7", "#cbc9e2", "#9e9ac8", "#756bb1", "#54278f"],
  grey_to_red: ["#d9d9d9", "#f4a582", "#d6604d", "#b2182b", "#67001f"],
};

/** Resolves the fill color for a given bin index, given the widget's
 *  chosen scheme (or none, meaning the original single-base-color/opacity
 *  behavior). Centralized here so both the map's actual fill and the
 *  legend's swatches read from exactly the same source and can never
 *  disagree about what a given class's color actually is. */
function choroplethBinColor(binIndex: number, baseColor: string, scheme: string | undefined): string {
  const namedScheme = scheme && scheme !== "single" ? CHOROPLETH_COLOR_SCHEMES[scheme] : undefined;
  if (namedScheme) return namedScheme[binIndex];
  return hexToRgba(baseColor, CHOROPLETH_BIN_OPACITIES[binIndex]);
}

/** Quantile (equal-count) breakpoints for numBins classes — the standard,
 *  data-distribution-aware alternative to a plain linear min/max split.
 *  This is the actual fix for the "one huge outlier crushes every other
 *  region to near-invisible" problem a plain `count / maxCount` scale has:
 *  quantile bins are computed from where the real values actually cluster
 *  (via sorted position, not raw magnitude), so one country with 10,000
 *  incidents against a field of countries with 50-200 doesn't force nearly
 *  everything else into the bottom of the scale. Returns numBins-1
 *  breakpoints — for the boundaries between numBins classes — deduplicated,
 *  since a real dataset can easily have identical quantile boundaries in
 *  its lower classes if many regions share very similar (or equal) values,
 *  and a repeated breakpoint would silently collapse two classes into one
 *  without a visible distinction between them. */
function computeQuantileBreaks(values: number[], numBins: number): number[] {
  if (values.length === 0) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const breaks: number[] = [];
  for (let i = 1; i < numBins; i++) {
    const idx = Math.floor((sorted.length * i) / numBins);
    breaks.push(sorted[Math.min(idx, sorted.length - 1)]);
  }
  return Array.from(new Set(breaks));
}

/** Which class (0-indexed) a value falls into, given breakpoints from
 *  computeQuantileBreaks. The last class (index === breaks.length) is
 *  "at or above the highest breakpoint" — deliberately inclusive at the
 *  top so the single highest value in the dataset always lands in the
 *  darkest class rather than needing a breaks.length+1'th boundary that
 *  would never be reached. */
function binIndexForValue(value: number, breaks: number[]): number {
  for (let i = 0; i < breaks.length; i++) {
    if (value <= breaks[i]) return i;
  }
  return breaks.length;
}

/** Builds one legend bin's range label from its boundaries. The +1 on
 *  non-first bins exists so adjacent bins don't display overlapping
 *  numbers (e.g. "0-5, 5-10" reads as if 5 belongs to both) - but with
 *  sparse or mostly-identical data, two adjacent boundaries can collapse
 *  to the same value, and that +1 then pushes the low bound past the
 *  high bound, producing a nonsensical backwards range like "2-1"
 *  (confirmed reproduced: a dataset with mostly single-row-per-country
 *  counts collapses quantile breaks down to very few distinct values).
 *  Clamping the low bound to never exceed the high bound fixes this, and
 *  collapsing to a single number when they'd otherwise be equal reads
 *  cleaner than a redundant "1-1". */
function legendBinLabel(lo: number, hi: number, isFirstBin: boolean): string {
  const hiLabel = Math.floor(hi);
  const loLabel = Math.min(isFirstBin ? Math.ceil(lo) : Math.ceil(lo) + 1, hiLabel);
  return loLabel === hiLabel ? `${hiLabel}` : `${loLabel}\u2013${hiLabel}`;
}

/** The legend the article's own "Define Legend and Palette Colors" step
 *  calls out as essential — without this, a color on the map has no way
 *  to be read back as an actual number, which is the core thing a
 *  choropleth is supposed to communicate. Ranges are built directly from
 *  the same quantileBreaks the map's own fill colors use, so the legend
 *  can never drift out of sync with what's actually drawn — number of
 *  rows matches breaks.length + 1 exactly, not a hardcoded 5, since
 *  computeQuantileBreaks can return fewer than 4 breaks when values
 *  dedupe. */
function ChoroplethLegend({ breaks, maxValue, baseColor, colorScheme }: { breaks: number[]; maxValue: number; baseColor: string; colorScheme?: string }) {
  const boundaries = [0, ...breaks, maxValue];
  return (
    <div
      style={{
        position: "absolute",
        bottom: 8,
        left: 8,
        background: "rgba(255,255,255,0.94)",
        borderRadius: 6,
        padding: "7px 9px",
        fontSize: 10,
        lineHeight: 1.6,
        boxShadow: "0 2px 8px rgba(0,0,0,0.18)",
        zIndex: 5,
        pointerEvents: "none",
      }}
    >
      {boundaries.slice(0, -1).map((lo, i) => {
        const hi = boundaries[i + 1];
        const label = legendBinLabel(lo, hi, i === 0);
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div style={{ width: 13, height: 13, borderRadius: 2, background: choroplethBinColor(i, baseColor, colorScheme), border: "1px solid rgba(0,0,0,0.12)" }} />
            <span style={{ color: "#444" }}>{label}</span>
          </div>
        );
      })}
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2, borderTop: "1px solid rgba(0,0,0,0.08)", paddingTop: 2 }}>
        <div style={{ width: 13, height: 13, borderRadius: 2, background: "var(--panel)", border: "1px solid rgba(0,0,0,0.12)" }} />
        <span style={{ color: "#888" }}>No data</span>
      </div>
    </div>
  );
}

/** GitHub-contributions-style grid — a year of days as columns of weeks, rows
 *  of weekdays, shaded by count. Horizontally scrollable rather than squeezed
 *  to fit, since 52 columns compressed into a narrow widget just becomes
 *  illegible; native SVG <title> elements give per-day tooltips with no extra
 *  dependency. */
interface MonthFacts {
  count: number;
  /** What happened that month, most common first — only known for incident data. */
  actors?: [string, number][];
  tactics?: [string, number][];
  sectors?: [string, number][];
}

const top = (m: Map<string, number>, n = 3): [string, number][] => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

/** Incident rows by month → each month's count and its most common actors, tactics and sectors, for one kind of actor
 *  (or all). */
/** Actor kinds as dashboards saved before they were renamed (December 2026) → today's names. */
const RENAMED_GROUP: Record<string, string> = {
  "Terrorism / Extremist": "NSAG – Jihadist / Extremist",
  "AOG (Armed Opposition Group)": "Non-State Armed Group (NSAG)",
  "AOG / Terrorism": "Non-State Armed Group (NSAG)",
};
function monthsOfGroups(rows: import("../api").MonthlyGroupRow[] | undefined, savedGroup: string | undefined): Map<string, MonthFacts> {
  const group = savedGroup ? RENAMED_GROUP[savedGroup] ?? savedGroup : savedGroup;
  const acc = new Map<string, { count: number; actors: Map<string, number>; tactics: Map<string, number>; sectors: Map<string, number> }>();
  for (const r of rows ?? []) {
    if (group && groupOfVictimRow(r as never) !== group) continue;
    let m = acc.get(r.month);
    if (!m) acc.set(r.month, (m = { count: 0, actors: new Map(), tactics: new Map(), sectors: new Map() }));
    m.count += r.incidents;
    const add = (map: Map<string, number>, k: string | null) => k && map.set(k, (map.get(k) ?? 0) + r.incidents);
    add(m.actors, r.actor);
    add(m.tactics, r.tactic);
    add(m.sectors, r.sector);
  }
  return new Map([...acc].map(([k, m]) => [k, { count: m.count, actors: top(m.actors), tactics: top(m.tactics), sectors: top(m.sectors) }]));
}

/** A dataset's per-day counts → per month. */
function monthsOfDaily(daily: { date: string; count: number }[]): Map<string, MonthFacts> {
  const out = new Map<string, MonthFacts>();
  for (const d of daily) {
    const k = d.date.slice(0, 7);
    out.set(k, { count: (out.get(k)?.count ?? 0) + d.count });
  }
  return out;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The calendar: one row per year, one square per month, darker where more happened. Hover a month for its details. */
function MonthYearGrid({ months, baseColor, subject }: { months: Map<string, MonthFacts>; baseColor: string; subject: string }) {
  const [tip, setTip] = useState<{ key: string; x: number; y: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const { years, max } = useMemo(() => {
    const ys = [...new Set([...months.keys()].map((k) => Number(k.slice(0, 4))).filter((y) => y > 1900))];
    const lo = ys.length ? Math.min(...ys) : new Date().getFullYear();
    const hi = ys.length ? Math.max(...ys) : new Date().getFullYear();
    const list: number[] = [];
    for (let y = hi; y >= lo; y--) list.push(y); // latest year first
    return { years: list, max: Math.max(1, ...[...months.values()].map((m) => m.count)) };
  }, [months]);
  const hovered = tip ? months.get(tip.key) : null;
  const [ty, tm] = tip ? [Number(tip.key.slice(0, 4)), Number(tip.key.slice(5, 7)) - 1] : [0, 0];
  const list = (label: string, rows: [string, number][] | undefined) =>
    rows && rows.length ? (
      <div style={{ marginTop: 3 }}>
        <span style={{ color: "#9aa3b2" }}>{label}: </span>
        {rows.map(([k, n]) => `${k} (${n})`).join(", ")}
      </div>
    ) : null;

  return (
    <div ref={boxRef} style={{ height: "100%", overflow: "auto", position: "relative" }} onMouseLeave={() => setTip(null)}>
      <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 3, tableLayout: "fixed", fontSize: 11 }}>
        <thead>
          <tr>
            <th style={{ width: 44 }} />
            {MONTH_NAMES.map((m) => (
              <th key={m} style={{ fontWeight: 600, color: "var(--text-muted)", textAlign: "center" }}>{m}</th>
            ))}
            <th style={{ width: 52, fontWeight: 600, color: "var(--text-muted)", textAlign: "right" }}>Year</th>
          </tr>
        </thead>
        <tbody>
          {years.map((y) => {
            let total = 0;
            const cells = MONTH_NAMES.map((_, mi) => {
              const key = `${y}-${String(mi + 1).padStart(2, "0")}`;
              const f = months.get(key);
              total += f?.count ?? 0;
              const intensity = f && f.count > 0 ? Math.max(0.18, f.count / max) : 0;
              return (
                <td
                  key={key}
                  onMouseMove={(e) => {
                    const r = boxRef.current?.getBoundingClientRect();
                    if (r) setTip({ key, x: e.clientX - r.left + (boxRef.current?.scrollLeft ?? 0), y: e.clientY - r.top + (boxRef.current?.scrollTop ?? 0) });
                  }}
                  style={{ height: 30, borderRadius: 4, textAlign: "center", fontSize: 10.5, fontWeight: 600, cursor: f ? "default" : undefined, background: f && f.count > 0 ? hexToRgba(baseColor, intensity) : "var(--border-soft)", color: intensity > 0.55 ? "#fff" : "var(--text-primary)" }}
                >
                  {f && f.count > 0 ? f.count : ""}
                </td>
              );
            });
            return (
              <tr key={y}>
                <th style={{ fontWeight: 700, textAlign: "left", color: "var(--text-muted)" }}>{y}</th>
                {cells}
                <td style={{ textAlign: "right", fontWeight: 700 }}>{total.toLocaleString()}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {tip && (
        <div style={{ position: "absolute", left: Math.min(tip.x + 12, (boxRef.current?.clientWidth ?? 600) - 250), top: tip.y + 14, width: 236, pointerEvents: "none", zIndex: 5, background: "#1b2230", color: "#f2f4f8", borderRadius: 8, padding: "8px 10px", fontSize: 12, lineHeight: 1.4, boxShadow: "0 6px 20px rgba(0,0,0,.35)" }}>
          <div style={{ fontWeight: 700 }}>{MONTH_FULL[tm]} {ty}</div>
          <div>{hovered && hovered.count > 0 ? `${hovered.count.toLocaleString()} ${subject === "incidents" ? "incident" : `${subject} incident`}${hovered.count === 1 ? "" : "s"}` : `No ${subject === "incidents" ? "incidents" : `${subject} incidents`} recorded`}</div>
          {hovered && hovered.count > 0 && (
            <>
              {list("Actors", hovered.actors)}
              {list("Tactics", hovered.tactics)}
              {list("Sectors", hovered.sectors)}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Builds recharts' required {nodes, links} shape from flat crosstab rows —
 *  each distinct primary/secondary value becomes its own node, so the same
 *  label never collides even if a primary and secondary value happen to
 *  share text (e.g. a "Region" and a "Category" both having a "North"). */
function sankeyDataFrom(rows: CrosstabRow[]) {
  const primaries = Array.from(new Set(rows.map((d) => d.primary_value)));
  const secondaries = Array.from(new Set(rows.map((d) => d.secondary_value)));
  const nodes = [...primaries.map((a) => ({ name: a })), ...secondaries.map((t) => ({ name: t }))];
  const links = rows.map((d) => ({
    source: primaries.indexOf(d.primary_value),
    target: primaries.length + secondaries.indexOf(d.secondary_value),
    value: d.count,
  }));
  return { nodes, links };
}

function RelationshipSankey({
  data,
  baseColor,
  showLabels,
  fontFamily,
  fontSize,
  bold,
  offsets,
  onCommitOffset,
  selectedPrimary,
  selectedSecondary,
  onHoverStartPrimary,
  onHoverStartSecondary,
  onHoverEnd,
  onClickPrimary,
  onClickSecondary,
}: {
  data: CrosstabRow[];
  baseColor: string;
  showLabels?: boolean;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  offsets?: Record<string, { dx: number; dy: number }>;
  onCommitOffset?: (key: string, dx: number, dy: number) => void;
  selectedPrimary?: string;
  selectedSecondary?: string;
  onHoverStartPrimary?: (value: string) => void;
  onHoverStartSecondary?: (value: string) => void;
  onHoverEnd?: () => void;
  onClickPrimary?: (value: string) => void;
  onClickSecondary?: (value: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Sankey's own layout is recharts' internal computation, not something
  // this file controls — unlike the hand-rolled bubble/network SVGs, there's
  // no viewBox set here at all (recharts re-renders at exact pixel
  // dimensions on resize instead), which DraggableLabel's scale-factor
  // logic accounts for directly. What custom node/link render functions
  // *do* give access to is each node/link's actual computed position, which
  // is enough to inject a draggable label at the right spot without needing
  // to reimplement the Sankey layout algorithm by hand.
  useEffect(() => {
    const svg = containerRef.current?.querySelector("svg");
    if (svg) svgRef.current = svg as unknown as SVGSVGElement;
  }, [data]);

  if (data.length === 0) {
    return <EmptyState message="No data for this pair of fields yet." />;
  }
  const sankeyData = sankeyDataFrom(data);
  const nodeFontSize = fontSize ?? 11;
  const primariesSet = new Set(data.map((d) => d.primary_value));

  return (
    <div ref={containerRef} style={{ width: "100%", height: "100%" }}>
      <ResponsiveContainer width="100%" height="100%">
        <Sankey
          data={sankeyData}
          nodePadding={20}
          node={(nodeProps: { x: number; y: number; width: number; height: number; payload: { name: string } }) => {
            const isPrimary = primariesSet.has(nodeProps.payload.name);
            const selected = isPrimary ? selectedPrimary : selectedSecondary;
            const isDimmed = selected !== undefined && selected !== nodeProps.payload.name;
            const handleHover = isPrimary ? onHoverStartPrimary : onHoverStartSecondary;
            const handleClick = isPrimary ? onClickPrimary : onClickSecondary;
            return (
              <g>
                <rect
                  x={nodeProps.x}
                  y={nodeProps.y}
                  width={nodeProps.width}
                  height={nodeProps.height}
                  fill={baseColor}
                  fillOpacity={isDimmed ? 0.25 : 0.85}
                  stroke={selected === nodeProps.payload.name ? "var(--text-primary)" : "none"}
                  strokeWidth={1.5}
                  onMouseEnter={handleHover ? () => handleHover(nodeProps.payload.name) : undefined}
                  onMouseLeave={onHoverEnd}
                  onClick={handleClick ? () => handleClick(nodeProps.payload.name) : undefined}
                  cursor={handleHover || handleClick ? "pointer" : undefined}
                />
                {showLabels && (
                  <DraggableLabel
                    x={nodeProps.x + nodeProps.width / 2}
                    y={nodeProps.y - 6}
                    text={nodeProps.payload.name}
                    fontSize={nodeFontSize}
                    fontFamily={fontFamily}
                    fontWeight={bold ? 700 : undefined}
                    fill="var(--text-primary)"
                    textAnchor="middle"
                    offsetKey={`node:${nodeProps.payload.name}`}
                    offsets={offsets}
                    onCommitOffset={onCommitOffset}
                    svgRef={svgRef}
                  />
                )}
              </g>
            );
          }}
          link={(linkProps: {
            sourceX: number;
            sourceY: number;
            targetX: number;
            targetY: number;
            sourceControlX: number;
            targetControlX: number;
            linkWidth: number;
            payload: { source: number; target: number; value: number };
          }) => {
            const midX = (linkProps.sourceX + linkProps.targetX) / 2;
            const midY = (linkProps.sourceY + linkProps.targetY) / 2;
            const sourceName = sankeyData.nodes[linkProps.payload.source]?.name;
            const targetName = sankeyData.nodes[linkProps.payload.target]?.name;
            const isDimmed = (selectedPrimary && sourceName !== selectedPrimary) || (selectedSecondary && targetName !== selectedSecondary);
            return (
              <g>
                <path
                  d={`M${linkProps.sourceX},${linkProps.sourceY} C${linkProps.sourceControlX},${linkProps.sourceY} ${linkProps.targetControlX},${linkProps.targetY} ${linkProps.targetX},${linkProps.targetY}`}
                  fill="none"
                  stroke={baseColor}
                  strokeOpacity={isDimmed ? 0.06 : 0.25}
                  strokeWidth={linkProps.linkWidth}
                />
                {showLabels && (
                  <DraggableLabel
                    x={midX}
                    y={midY}
                    text={linkProps.payload.value}
                    fontSize={Math.max(8, nodeFontSize - 1)}
                    fontFamily={fontFamily}
                    fontWeight={bold ? 700 : undefined}
                    fill="var(--text-muted)"
                    textAnchor="middle"
                    offsetKey={`link:${linkProps.payload.source}-${linkProps.payload.target}`}
                    offsets={offsets}
                    onCommitOffset={onCommitOffset}
                    svgRef={svgRef}
                  />
                )}
              </g>
            );
          }}
        >
          <Tooltip contentStyle={TOOLTIP_STYLE} />
        </Sankey>
      </ResponsiveContainer>
    </div>
  );
}

/** Hand-rolled bipartite relationship diagram — primary values on the left,
 *  secondary values on the right, a curved link between them whenever they
 *  genuinely co-occurred, thickness scaled to how often. No graph/network
 *  library needed for this simplified two-column layout, which keeps this
 *  widget from adding any new dependency at all. */
function RelationshipNetwork({
  data,
  baseColor,
  showLabels,
  fontFamily,
  fontSize,
  bold,
  offsets,
  onCommitOffset,
  selectedPrimary,
  selectedSecondary,
  onHoverStartPrimary,
  onHoverStartSecondary,
  onHoverEnd,
  onClickPrimary,
  onClickSecondary,
}: {
  data: CrosstabRow[];
  baseColor: string;
  showLabels?: boolean;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  offsets?: Record<string, { dx: number; dy: number }>;
  onCommitOffset?: (key: string, dx: number, dy: number) => void;
  selectedPrimary?: string;
  selectedSecondary?: string;
  onHoverStartPrimary?: (value: string) => void;
  onHoverStartSecondary?: (value: string) => void;
  onHoverEnd?: () => void;
  onClickPrimary?: (value: string) => void;
  onClickSecondary?: (value: string) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  if (data.length === 0) {
    return <EmptyState message="No data for this pair of fields yet." />;
  }
  const primaries = Array.from(new Set(data.map((d) => d.primary_value)));
  const secondaries = Array.from(new Set(data.map((d) => d.secondary_value)));
  const maxCount = Math.max(1, ...data.map((d) => d.count));
  const nodeFontSize = fontSize ?? 10;

  const width = 480;
  const height = Math.max(160, Math.max(primaries.length, secondaries.length) * 26);
  const leftX = 90;
  const rightX = width - 90;
  const leftY = new Map(primaries.map((a, i) => [a, ((i + 1) * height) / (primaries.length + 1)]));
  const rightY = new Map(secondaries.map((t, i) => [t, ((i + 1) * height) / (secondaries.length + 1)]));

  return (
    <div style={{ height: "100%", overflow: "auto" }}>
      <svg ref={svgRef} width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {data.map((d, i) => {
          const y1 = leftY.get(d.primary_value)!;
          const y2 = rightY.get(d.secondary_value)!;
          const strokeWidth = 1 + (d.count / maxCount) * 5;
          const midX = width / 2;
          const midY = (y1 + y2) / 2;
          const linkKey = `${d.primary_value}→${d.secondary_value}`;
          const isDimmed = (selectedPrimary && d.primary_value !== selectedPrimary) || (selectedSecondary && d.secondary_value !== selectedSecondary);
          return (
            <g key={i}>
              <path
                d={`M ${leftX} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${rightX} ${y2}`}
                stroke={baseColor}
                strokeWidth={strokeWidth}
                fill="none"
                opacity={isDimmed ? 0.08 : 0.35}
              >
                <title>{`${d.primary_value} × ${d.secondary_value}: ${d.count}`}</title>
              </path>
              {showLabels && (
                <DraggableLabel
                  x={midX}
                  y={midY}
                  text={d.count}
                  fontSize={nodeFontSize - 1}
                  fontFamily={fontFamily}
                  fontWeight={bold ? 700 : undefined}
                  fill="var(--text-muted)"
                  textAnchor="middle"
                  offsetKey={linkKey}
                  offsets={offsets}
                  onCommitOffset={onCommitOffset}
                  svgRef={svgRef}
                />
              )}
            </g>
          );
        })}
        {primaries.map((a) => (
          <g key={`a-${a}`}>
            <circle
              cx={leftX}
              cy={leftY.get(a)}
              r={selectedPrimary === a ? 6 : 4}
              fill={baseColor}
              fillOpacity={selectedPrimary && selectedPrimary !== a ? 0.3 : 1}
              stroke={selectedPrimary === a ? "var(--text-primary)" : "none"}
              strokeWidth={1.5}
              onMouseEnter={onHoverStartPrimary ? () => onHoverStartPrimary(a) : undefined}
              onMouseLeave={onHoverEnd}
              onClick={onClickPrimary ? () => onClickPrimary(a) : undefined}
              cursor={onHoverStartPrimary || onClickPrimary ? "pointer" : undefined}
            />
            <DraggableLabel
              x={leftX - 8}
              y={leftY.get(a)!}
              text={a}
              fontSize={nodeFontSize}
              fontFamily={fontFamily}
              fontWeight={bold ? 700 : undefined}
              fill="var(--text-primary)"
              textAnchor="end"
              dominantBaseline="middle"
              offsetKey={`node:${a}`}
              offsets={offsets}
              onCommitOffset={onCommitOffset}
              svgRef={svgRef}
            />
          </g>
        ))}
        {secondaries.map((t) => (
          <g key={`t-${t}`}>
            <circle
              cx={rightX}
              cy={rightY.get(t)}
              r={selectedSecondary === t ? 6 : 4}
              fill={baseColor}
              fillOpacity={selectedSecondary && selectedSecondary !== t ? 0.3 : 1}
              stroke={selectedSecondary === t ? "var(--text-primary)" : "none"}
              strokeWidth={1.5}
              onMouseEnter={onHoverStartSecondary ? () => onHoverStartSecondary(t) : undefined}
              onMouseLeave={onHoverEnd}
              onClick={onClickSecondary ? () => onClickSecondary(t) : undefined}
              cursor={onHoverStartSecondary || onClickSecondary ? "pointer" : undefined}
            />
            <DraggableLabel
              x={rightX + 8}
              y={rightY.get(t)!}
              text={t}
              fontSize={nodeFontSize}
              fontFamily={fontFamily}
              fontWeight={bold ? 700 : undefined}
              fill="var(--text-primary)"
              textAnchor="start"
              dominantBaseline="middle"
              offsetKey={`node:${t}`}
              offsets={offsets}
              onCommitOffset={onCommitOffset}
              svgRef={svgRef}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Highlight table / matrix heatmap — rows are one field's values, columns
 *  the other's, and each cell's background intensity encodes the count at
 *  that intersection. Reuses the exact same two-field crosstab data as
 *  Sankey/Network (see relationshipData), just laid out as a grid instead
 *  of a flow diagram — no new backend endpoint or fetch logic needed.
 *  Capped to the top 10 primary values and top 8 secondary values so the
 *  table stays legible rather than growing into an unreadable wall of
 *  cells; both caps match the same conventions used elsewhere (topN,
 *  pivotCrosstab's maxSeries). */
function HeatmapTable({
  data,
  baseColor,
  fontFamily,
  fontSize,
  bold,
  selectedPrimary,
  selectedSecondary,
  onHoverStartPrimary,
  onHoverStartSecondary,
  onHoverEnd,
  onClickPrimary,
  onClickSecondary,
}: {
  data: CrosstabRow[];
  baseColor: string;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  selectedPrimary?: string;
  selectedSecondary?: string;
  onHoverStartPrimary?: (value: string) => void;
  onHoverStartSecondary?: (value: string) => void;
  onHoverEnd?: () => void;
  onClickPrimary?: (value: string) => void;
  onClickSecondary?: (value: string) => void;
}) {
  if (data.length === 0) {
    return <EmptyState message="No data for this pair of fields yet." />;
  }

  const primaryTotals = new Map<string, number>();
  const secondaryTotals = new Map<string, number>();
  for (const d of data) {
    primaryTotals.set(d.primary_value, (primaryTotals.get(d.primary_value) ?? 0) + d.count);
    secondaryTotals.set(d.secondary_value, (secondaryTotals.get(d.secondary_value) ?? 0) + d.count);
  }
  const primaries = [...primaryTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([v]) => v);
  const secondaries = [...secondaryTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([v]) => v);

  const cellByKey = new Map<string, number>();
  let maxCount = 1;
  for (const d of data) {
    if (!primaries.includes(d.primary_value) || !secondaries.includes(d.secondary_value)) continue;
    cellByKey.set(`${d.primary_value}\u0000${d.secondary_value}`, d.count);
    if (d.count > maxCount) maxCount = d.count;
  }

  const cellSize = 34;
  const rowLabelWidth = 110;
  const isDimmedRow = (p: string) => (selectedPrimary && selectedPrimary !== p) || false;
  const isDimmedCol = (s: string) => (selectedSecondary && selectedSecondary !== s) || false;

  return (
    <div style={{ width: "100%", height: "100%", overflow: "auto" }}>
      <table style={{ borderCollapse: "collapse", fontFamily, fontSize: fontSize ?? 11 }}>
        <thead>
          <tr>
            <th style={{ width: rowLabelWidth }} />
            {secondaries.map((s) => (
              <th
                key={s}
                onMouseEnter={onHoverStartSecondary ? () => onHoverStartSecondary(s) : undefined}
                onMouseLeave={onHoverEnd}
                onClick={onClickSecondary ? () => onClickSecondary(s) : undefined}
                title={s}
                style={{
                  width: cellSize,
                  maxWidth: cellSize,
                  padding: "4px 2px",
                  fontWeight: bold || selectedSecondary === s ? 700 : 500,
                  opacity: isDimmedCol(s) ? 0.4 : 1,
                  color: "var(--text-muted)",
                  cursor: onHoverStartSecondary ? "pointer" : undefined,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  writingMode: "vertical-rl",
                  transform: "rotate(180deg)",
                  textAlign: "left",
                }}
              >
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {primaries.map((p) => (
            <tr key={p}>
              <th
                onMouseEnter={onHoverStartPrimary ? () => onHoverStartPrimary(p) : undefined}
                onMouseLeave={onHoverEnd}
                onClick={onClickPrimary ? () => onClickPrimary(p) : undefined}
                title={p}
                style={{
                  width: rowLabelWidth,
                  maxWidth: rowLabelWidth,
                  textAlign: "right",
                  padding: "2px 8px 2px 2px",
                  fontWeight: bold || selectedPrimary === p ? 700 : 500,
                  opacity: isDimmedRow(p) ? 0.4 : 1,
                  color: "var(--text-muted)",
                  cursor: onHoverStartPrimary ? "pointer" : undefined,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {p}
              </th>
              {secondaries.map((s) => {
                const count = cellByKey.get(`${p}\u0000${s}`) ?? 0;
                const intensity = count / maxCount;
                const isSelected = selectedPrimary === p && selectedSecondary === s;
                const dimmed = isDimmedRow(p) || isDimmedCol(s);
                return (
                  <td
                    key={s}
                    onMouseEnter={
                      onHoverStartPrimary && onHoverStartSecondary
                        ? () => {
                            onHoverStartPrimary(p);
                            onHoverStartSecondary(s);
                          }
                        : undefined
                    }
                    onMouseLeave={onHoverEnd}
                    onClick={
                      onClickPrimary && onClickSecondary
                        ? () => {
                            onClickPrimary(p);
                            onClickSecondary(s);
                          }
                        : undefined
                    }
                    title={`${p} × ${s}: ${count}`}
                    style={{
                      width: cellSize,
                      height: cellSize,
                      textAlign: "center",
                      background: count > 0 ? hexToRgba(baseColor, Math.max(0.12, intensity)) : "transparent",
                      border: `1px solid ${isSelected ? "var(--text-primary)" : "var(--border-soft)"}`,
                      opacity: dimmed ? 0.35 : 1,
                      color: intensity > 0.55 ? "#fff" : "var(--text-primary)",
                      cursor: onClickPrimary ? "pointer" : undefined,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {count > 0 ? count : ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Classic bullet graph (Stephen Few's design): qualitative background bands
 *  from good (0→warning) through caution (warning→critical) to danger
 *  (critical→max), the actual value overlaid as a bold central bar, and an
 *  optional target shown as a vertical tick. Unlike every other chart type
 *  here, this isn't a category breakdown — it's a single value (same
 *  statValue() mechanism as the stat widget) evaluated against thresholds
 *  an analyst sets, so there's no cross-filtering to wire up here, same as
 *  stat widgets don't have any either. */
function BulletChart({
  value,
  warning,
  critical,
  target,
  color,
  label,
}: {
  value: number;
  warning?: number;
  critical?: number;
  target?: number;
  color: string;
  label: string;
}) {
  const definedMax = Math.max(value, warning ?? 0, critical ?? 0, target ?? 0);
  // Some headroom past the highest reference point so the actual-value bar
  // never touches the very edge of the track, which would read as "off the
  // scale" even when it's actually right at the danger threshold.
  const max = definedMax > 0 ? definedMax * 1.15 : 1;
  const pct = (n: number) => Math.min(100, (n / max) * 100);

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 10, padding: "0 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span className="eyebrow">{label.toUpperCase()}</span>
        <span style={{ fontSize: 20, fontWeight: 700, color, fontVariantNumeric: "tabular-nums" }}>{value.toLocaleString()}</span>
      </div>
      <div style={{ position: "relative", height: 22, background: "var(--panel-raised)", borderRadius: 3, overflow: "visible" }}>
        {/* Qualitative bands — only drawn where thresholds are actually
            set; with neither warning nor critical defined, the track is
            just a plain neutral background rather than a fabricated
            three-zone split with nothing to base it on. */}
        {warning !== undefined && (
          <div
            style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${pct(warning)}%`, background: "var(--signal-dim)", borderRadius: "3px 0 0 3px" }}
          />
        )}
        {warning !== undefined && critical !== undefined && (
          <div
            style={{
              position: "absolute",
              left: `${pct(warning)}%`,
              top: 0,
              bottom: 0,
              width: `${pct(critical) - pct(warning)}%`,
              background: "color-mix(in srgb, var(--critical) 25%, var(--panel-raised))",
            }}
          />
        )}
        {critical !== undefined && (
          <div
            style={{
              position: "absolute",
              left: `${pct(critical)}%`,
              top: 0,
              bottom: 0,
              right: 0,
              background: "color-mix(in srgb, var(--critical) 45%, var(--panel-raised))",
              borderRadius: "0 3px 3px 0",
            }}
          />
        )}
        {/* The actual value — a bold, narrower bar centered vertically over
            the qualitative bands, exactly the "thick central bar over a
            thin background track" bullet-graph convention. */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: "35%",
            bottom: "35%",
            width: `${pct(value)}%`,
            background: color,
            borderRadius: 2,
          }}
        />
        {target !== undefined && (
          <div
            title={`Target: ${target.toLocaleString()}`}
            style={{ position: "absolute", left: `${pct(target)}%`, top: -3, bottom: -3, width: 2, background: "var(--text-primary)" }}
          />
        )}
      </div>
      {(warning !== undefined || critical !== undefined || target !== undefined) && (
        <div style={{ display: "flex", gap: 12, fontSize: 10, color: "var(--text-faint)" }}>
          {warning !== undefined && <span>Warning: {warning.toLocaleString()}</span>}
          {critical !== undefined && <span>Critical: {critical.toLocaleString()}</span>}
          {target !== undefined && <span>Target: {target.toLocaleString()}</span>}
        </div>
      )}
    </div>
  );
}

/** Circle-packing layout via d3-hierarchy — each category becomes a circle
 *  sized by its count, packed together with no wasted space. */
function BubbleChart({
  series,
  colors,
  showLabels,
  fontFamily,
  fontSize,
  bold,
  offsets,
  onCommitOffset,
  selectedValue,
  onHoverStart,
  onHoverEnd,
  onClick,
}: {
  series: { value: string; count: number }[];
  colors: string[];
  showLabels?: boolean;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  offsets?: Record<string, { dx: number; dy: number }>;
  onCommitOffset?: (key: string, dx: number, dy: number) => void;
  selectedValue?: string;
  onHoverStart?: (value: string) => void;
  onHoverEnd?: () => void;
  onClick?: (value: string) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  if (series.length === 0) {
    return <EmptyState message="No data for this breakdown yet." />;
  }
  const width = 320;
  const height = 240;
  const root = hierarchy<{ children: { value: string; count: number }[] }>({ children: series })
    .sum((d) => ("count" in d ? (d as unknown as { count: number }).count : 0));
  const packed = pack<{ children: { value: string; count: number }[] }>().size([width, height]).padding(3)(root);
  const leaves = packed.leaves();

  return (
    <ResponsiveContainer width="100%" height="100%">
      <svg ref={svgRef} width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet">
        {leaves.map((leaf, i) => {
          const datum = leaf.data as unknown as { value: string; count: number };
          const baseFontSize = fontSize ?? Math.min(11, leaf.r / 3);
          const isSelected = selectedValue === datum.value;
          const isFiltered = selectedValue !== undefined;
          return (
            <g key={i}>
              <circle
                cx={leaf.x}
                cy={leaf.y}
                r={leaf.r}
                fill={colors[i % colors.length]}
                fillOpacity={isFiltered && !isSelected ? 0.35 : 0.85}
                stroke={isSelected ? "var(--text-primary)" : "none"}
                strokeWidth={2}
                onMouseEnter={onHoverStart ? () => onHoverStart(datum.value) : undefined}
                onMouseLeave={onHoverEnd}
                onClick={onClick ? () => onClick(datum.value) : undefined}
                cursor={onHoverStart || onClick ? "pointer" : undefined}
              >
                <title>{`${datum.value}: ${datum.count}`}</title>
              </circle>
              {leaf.r > 18 && !showLabels && (
                <text
                  x={leaf.x}
                  y={leaf.y}
                  textAnchor="middle"
                  dy="0.35em"
                  fontSize={baseFontSize}
                  fontFamily={fontFamily}
                  fontWeight={bold ? 700 : undefined}
                  fill="#fff"
                  pointerEvents="none"
                >
                  {datum.count}
                </text>
              )}
              {leaf.r > 18 && showLabels && (
                <>
                  <DraggableLabel
                    x={leaf.x}
                    y={leaf.y - baseFontSize * 0.6}
                    text={datum.value}
                    fontSize={baseFontSize}
                    fontFamily={fontFamily}
                    fontWeight={bold ? 700 : undefined}
                    fill="#fff"
                    textAnchor="middle"
                    offsetKey={`${datum.value}:name`}
                    offsets={offsets}
                    onCommitOffset={onCommitOffset}
                    svgRef={svgRef}
                  />
                  <DraggableLabel
                    x={leaf.x}
                    y={leaf.y + baseFontSize * 0.9}
                    text={datum.count}
                    fontSize={baseFontSize}
                    fontFamily={fontFamily}
                    fontWeight={bold ? 700 : undefined}
                    fill="#fff"
                    textAnchor="middle"
                    offsetKey={`${datum.value}:count`}
                    offsets={offsets}
                    onCommitOffset={onCommitOffset}
                    svgRef={svgRef}
                  />
                </>
              )}
            </g>
          );
        })}
      </svg>
    </ResponsiveContainer>
  );
}

/** Repeatable-row form for typing in per-country values directly — the
 *  "delink from the database, fill in what I want" path. Free-text country
 *  names (matched case-insensitively against the world map at render time,
 *  same tolerance as everywhere else country names get matched), a numeric
 *  value driving shading intensity, and an optional specific color that
 *  overrides intensity-based shading for that one country. */
function ManualCountryDataEditor({
  rows,
  onChange,
}: {
  rows: { country: string; value: number; color?: string }[];
  onChange: (rows: { country: string; value: number; color?: string }[]) => void;
}) {
  function update(idx: number, patch: Partial<{ country: string; value: number; color?: string }>) {
    onChange(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }
  function remove(idx: number) {
    onChange(rows.filter((_, i) => i !== idx));
  }
  return (
    <div>
      <div className="eyebrow" style={{ marginBottom: 4 }}>COUNTRIES</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {rows.map((row, idx) => (
          <div key={idx} style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <input
              value={row.country}
              onChange={(e) => update(idx, { country: e.target.value })}
              placeholder="Country name"
              list="known-country-names"
              style={{ ...selectStyle, flex: 1.4, minWidth: 0 }}
            />
            <input
              type="number"
              value={Number.isFinite(row.value) ? row.value : ""}
              onChange={(e) => update(idx, { value: e.target.value ? Number(e.target.value) : 0 })}
              placeholder="Value"
              style={{ ...selectStyle, width: 64 }}
            />
            <input
              type="color"
              value={row.color ?? "#0d9488"}
              onChange={(e) => update(idx, { color: e.target.value })}
              title="Specific color for this country (optional — overrides intensity shading)"
              style={{ width: 22, height: 22, padding: 0, border: "1px solid var(--border)", borderRadius: 4, cursor: "pointer", flexShrink: 0 }}
            />
            <button onClick={() => remove(idx)} title="Remove" style={miniBtnStyle}>
              ×
            </button>
          </div>
        ))}
        <datalist id="known-country-names">
          {KNOWN_COUNTRY_NAMES.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <button
          onClick={() => onChange([...rows, { country: "", value: 1 }])}
          style={{ ...miniBtnStyle, width: "auto", padding: "3px 8px", color: "var(--signal)" }}
        >
          + Add country
        </button>
      </div>
    </div>
  );
}

/** Repeatable-row form for free-standing text labels — checkpoints, ports,
 *  chokepoints, anything worth naming directly on the map, independent of
 *  country shading and routes. */
type ManualLabel = { location: string; text: string; color?: string; type?: LabelType };

/** Parses a CSV/Excel file for bulk label import — same XLSX.read /
 *  sheet_to_json pattern already used for bulk incident upload elsewhere in
 *  this app, just for a much simpler three-column shape. Column names are
 *  matched case-insensitively and tolerate a few common synonyms (name/label
 *  for text, country for location) rather than requiring an exact header;
 *  an unrecognized or missing type falls back to "other" instead of
 *  rejecting the row outright, since a wrong type is just a wrong color/icon
 *  choice, not a broken label — always fixable afterward in the list below. */
async function parseLabelsFile(file: File): Promise<ManualLabel[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) throw new Error("This file doesn't have any sheets.");
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
  if (rows.length === 0) throw new Error("No rows found in the first sheet.");

  const typeByLower = new Map<string, LabelType>(LABEL_TYPES.map((t) => [t, t]));
  for (const t of LABEL_TYPES) typeByLower.set(LABEL_TYPE_META[t].name.toLowerCase(), t);

  function findColumn(row: Record<string, unknown>, candidates: string[]): string | undefined {
    const keys = Object.keys(row);
    for (const candidate of candidates) {
      const key = keys.find((k) => k.trim().toLowerCase() === candidate);
      if (key && row[key] != null && String(row[key]).trim() !== "") return String(row[key]).trim();
    }
    return undefined;
  }

  return rows
    .map((row) => {
      const location = findColumn(row, ["location", "country", "lat,lng", "coordinates"]);
      const text = findColumn(row, ["text", "name", "label"]);
      if (!location || !text) return null;
      const rawType = findColumn(row, ["type", "category"]);
      const type = rawType ? (typeByLower.get(rawType.toLowerCase()) ?? "other") : "other";
      const color = findColumn(row, ["color", "colour"]);
      return { location, text, type, color } as ManualLabel;
    })
    .filter((l): l is ManualLabel => l !== null);
}

function ManualLabelsEditor({ labels, onChange }: { labels: ManualLabel[]; onChange: (labels: ManualLabel[]) => void }) {
  const [drawing, setDrawing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function update(idx: number, patch: Partial<ManualLabel>) {
    onChange(labels.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }
  function remove(idx: number) {
    onChange(labels.filter((_, i) => i !== idx));
  }

  async function handleUpload(file: File) {
    setUploadError(null);
    try {
      const parsed = await parseLabelsFile(file);
      if (parsed.length === 0) throw new Error("No rows had both a location and a text/name column filled in.");
      onChange([...labels, ...parsed]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Couldn't read that file.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div>
      <div className="eyebrow" style={{ marginBottom: 4 }}>
        LABELS (CHECKPOINTS, PORTS, ETC.)
      </div>
      <div style={{ fontSize: 10, color: "var(--text-faint)", marginBottom: 6 }}>
        Each type gets its own symbol and default color on the globe — override the color per label if you need to.
      </div>

      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <button
          onClick={() => setDrawing((v) => !v)}
          style={{
            ...miniBtnStyle,
            width: "auto",
            padding: "3px 8px",
            ...(drawing ? { background: "var(--signal-dim)", borderColor: "var(--signal)", color: "var(--signal)" } : {}),
          }}
        >
          🌐 {drawing ? "Close globe editor" : "Draw / adjust on globe"}
        </button>
        <button onClick={() => fileInputRef.current?.click()} style={{ ...miniBtnStyle, width: "auto", padding: "3px 8px" }}>
          ⭱ Upload CSV / Excel
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleUpload(file);
          }}
        />
      </div>
      {uploadError && <div style={{ fontSize: 10.5, color: "var(--critical)", marginBottom: 6 }}>{uploadError}</div>}
      <div style={{ fontSize: 9.5, color: "var(--text-faint)", marginBottom: 8 }}>
        Columns: location (country name or "lat,lng"), text (or name/label), type (optional — {LABEL_TYPES.map((t) => LABEL_TYPE_META[t].name).join(", ")}), color (optional).
      </div>

      {drawing && (
        <div style={{ marginBottom: 8 }}>
          <Suspense fallback={<div style={{ fontSize: 11, color: "var(--text-faint)", padding: 8 }}>Loading globe…</div>}>
            <LabelDrawingGlobe labels={labels} onChange={onChange} />
          </Suspense>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {labels.map((label, idx) => (
          <div key={idx} style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <span
              style={{ width: 18, height: 18, flexShrink: 0 }}
              title={LABEL_TYPE_META[label.type ?? "other"].name}
              dangerouslySetInnerHTML={{ __html: labelIconSvg(label.type ?? "other", 18, label.color) }}
            />
            <select
              value={label.type ?? "other"}
              onChange={(e) => update(idx, { type: e.target.value as LabelType })}
              style={{ ...selectStyle, flex: 1, minWidth: 0 }}
            >
              {LABEL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {LABEL_TYPE_META[t].name}
                </option>
              ))}
            </select>
            <input
              value={label.location}
              onChange={(e) => update(idx, { location: e.target.value })}
              placeholder="Country or lat,lng"
              list="known-country-names"
              style={{ ...selectStyle, flex: 1, minWidth: 0 }}
            />
            <input
              value={label.text}
              onChange={(e) => update(idx, { text: e.target.value })}
              placeholder="Label text, e.g. Port of Mombasa"
              style={{ ...selectStyle, flex: 1.4, minWidth: 0 }}
            />
            <input
              type="color"
              value={label.color ?? LABEL_TYPE_META[label.type ?? "other"].color}
              onChange={(e) => update(idx, { color: e.target.value })}
              title="Label color"
              style={{ width: 22, height: 22, padding: 0, border: "1px solid var(--border)", borderRadius: 4, cursor: "pointer", flexShrink: 0 }}
            />
            <button onClick={() => remove(idx)} title="Remove" style={miniBtnStyle}>
              ×
            </button>
          </div>
        ))}
        <button
          onClick={() => onChange([...labels, { location: "", text: "", type: "other" }])}
          style={{ ...miniBtnStyle, width: "auto", padding: "3px 8px", color: "var(--signal)" }}
        >
          + Add label
        </button>
      </div>
    </div>
  );
}

/** Repeatable-row form for arcs between two named locations — a country name
 *  (matched the same way as country shading) or a precise "lat,lng" for a
 *  spot no country polygon covers, like open water on a shipping route.
 *  Globe-only: a flat choropleth has no arc rendering. */
type ManualRoute = { waypoints: string[]; label?: string; color?: string; vehicle?: "plane" | "commercial-ship" | "warship" | "drone" | "none"; strokeWidth?: number };

const VEHICLE_OPTIONS: { value: NonNullable<ManualRoute["vehicle"]>; label: string }[] = [
  { value: "none", label: "None — line only" },
  { value: "plane", label: "✈ Plane" },
  { value: "commercial-ship", label: "🚢 Commercial ship" },
  { value: "warship", label: "⚓ Warship" },
  { value: "drone", label: "🛸 Drone" },
];

function ManualRoutesEditor({ routes, onChange }: { routes: ManualRoute[]; onChange: (routes: ManualRoute[]) => void }) {
  const [drawingRouteIdx, setDrawingRouteIdx] = useState<number | null>(null);

  function updateRoute(idx: number, patch: Partial<ManualRoute>) {
    onChange(routes.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }
  function removeRoute(idx: number) {
    onChange(routes.filter((_, i) => i !== idx));
    if (drawingRouteIdx === idx) setDrawingRouteIdx(null);
  }
  function updateWaypoint(routeIdx: number, wpIdx: number, value: string) {
    const route = routes[routeIdx];
    const waypoints = route.waypoints.map((w, i) => (i === wpIdx ? value : w));
    updateRoute(routeIdx, { waypoints });
  }
  function addWaypoint(routeIdx: number) {
    updateRoute(routeIdx, { waypoints: [...routes[routeIdx].waypoints, ""] });
  }
  function removeWaypoint(routeIdx: number, wpIdx: number) {
    const route = routes[routeIdx];
    if (route.waypoints.length <= 2) return; // a path needs at least 2 points
    updateRoute(routeIdx, { waypoints: route.waypoints.filter((_, i) => i !== wpIdx) });
  }

  return (
    <div>
      <div className="eyebrow" style={{ marginBottom: 4 }}>ROUTES (BENDABLE PATHS)</div>
      <div style={{ fontSize: 10, color: "var(--text-faint)", marginBottom: 6 }}>
        Country name or a precise "lat,lng" (e.g. for open water) per waypoint — add more waypoints to bend a route through the sea rather than a straight line between two countries.
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {routes.map((route, routeIdx) => (
          <div key={routeIdx} style={{ border: "1px solid var(--border)", borderRadius: 6, padding: 8, display: "flex", flexDirection: "column", gap: 5 }}>
            {route.waypoints.map((wp, wpIdx) => (
              <div key={wpIdx} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                <span style={{ fontSize: 9.5, color: "var(--text-faint)", width: 14, flexShrink: 0 }}>{wpIdx + 1}</span>
                <input
                  value={wp}
                  onChange={(e) => updateWaypoint(routeIdx, wpIdx, e.target.value)}
                  placeholder={wpIdx === 0 ? "Start" : wpIdx === route.waypoints.length - 1 ? "End" : "Bend through…"}
                  list="known-country-names"
                  style={{ ...selectStyle, flex: 1, minWidth: 0 }}
                />
                {route.waypoints.length > 2 && (
                  <button onClick={() => removeWaypoint(routeIdx, wpIdx)} title="Remove this waypoint" style={miniBtnStyle}>
                    ×
                  </button>
                )}
              </div>
            ))}
            <button
              onClick={() => addWaypoint(routeIdx)}
              style={{ ...miniBtnStyle, width: "auto", padding: "2px 7px", fontSize: 10, color: "var(--signal)", alignSelf: "flex-start" }}
            >
              + Bend through another point
            </button>
            <button
              onClick={() => setDrawingRouteIdx((cur) => (cur === routeIdx ? null : routeIdx))}
              style={{
                ...miniBtnStyle,
                width: "auto",
                padding: "2px 7px",
                fontSize: 10,
                alignSelf: "flex-start",
                ...(drawingRouteIdx === routeIdx ? { background: "var(--signal-dim)", borderColor: "var(--signal)", color: "var(--signal)" } : {}),
              }}
            >
              🌐 {drawingRouteIdx === routeIdx ? "Close globe editor" : "Draw / adjust on globe"}
            </button>
            {drawingRouteIdx === routeIdx && (
              <Suspense fallback={<div style={{ fontSize: 11, color: "var(--text-faint)", padding: 8 }}>Loading globe…</div>}>
                <RouteDrawingGlobe waypoints={route.waypoints} color={route.color ?? "#0d9488"} onChange={(waypoints) => updateRoute(routeIdx, { waypoints })} />
              </Suspense>
            )}

            <div style={{ display: "flex", gap: 4, alignItems: "center", marginTop: 2, flexWrap: "wrap" }}>
              <select value={route.vehicle ?? "none"} onChange={(e) => updateRoute(routeIdx, { vehicle: e.target.value as ManualRoute["vehicle"] })} style={{ ...selectStyle, flex: 1, minWidth: 110 }}>
                {VEHICLE_OPTIONS.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
              <input
                value={route.label ?? ""}
                onChange={(e) => updateRoute(routeIdx, { label: e.target.value || undefined })}
                placeholder="Label (optional)"
                style={{ ...selectStyle, flex: 1, minWidth: 80 }}
              />
              <input
                type="number"
                min={0.5}
                max={10}
                step={0.5}
                value={route.strokeWidth ?? 2.2}
                onChange={(e) => updateRoute(routeIdx, { strokeWidth: e.target.value ? Number(e.target.value) : undefined })}
                title="Line thickness"
                style={{ ...selectStyle, width: 48 }}
              />
              <input
                type="color"
                value={route.color ?? "#0d9488"}
                onChange={(e) => updateRoute(routeIdx, { color: e.target.value })}
                title="Line and icon color"
                style={{ width: 22, height: 22, padding: 0, border: "1px solid var(--border)", borderRadius: 4, cursor: "pointer", flexShrink: 0 }}
              />
              <button onClick={() => removeRoute(routeIdx)} title="Remove this route" style={{ ...miniBtnStyle, color: "var(--critical)" }}>
                × Route
              </button>
            </div>
          </div>
        ))}
        <button
          onClick={() => onChange([...routes, { waypoints: ["", ""], vehicle: "none" }])}
          style={{ ...miniBtnStyle, width: "auto", padding: "3px 8px", color: "var(--signal)" }}
        >
          + Add route
        </button>
      </div>
    </div>
  );
}

/** The exact country names this app's world topology (world-atlas
 *  countries-110m) actually uses — extracted directly from that file, not
 *  hand-typed, since Natural Earth's naming has real quirks ("Côte
 *  d'Ivoire" not "Ivory Coast", "S. Sudan" not "South Sudan", "Macedonia"
 *  not "North Macedonia") that a guessed list would silently get wrong,
 *  defeating the point of an autocomplete meant to guarantee a match. */
const KNOWN_COUNTRY_NAMES = [
  "Afghanistan", "Albania", "Algeria", "Angola", "Argentina", "Armenia", "Australia", "Austria", "Azerbaijan",
  "Bahamas", "Bangladesh", "Belarus", "Belgium", "Belize", "Benin", "Bhutan", "Bolivia", "Bosnia and Herz.",
  "Botswana", "Brazil", "Brunei", "Bulgaria", "Burkina Faso", "Burundi", "Cambodia", "Cameroon", "Canada",
  "Central African Rep.", "Chad", "Chile", "China", "Colombia", "Congo", "Costa Rica", "Croatia", "Cuba",
  "Cyprus", "Czechia", "Côte d'Ivoire", "Dem. Rep. Congo", "Denmark", "Djibouti", "Dominican Rep.", "Ecuador",
  "Egypt", "El Salvador", "Eq. Guinea", "Eritrea", "Estonia", "Ethiopia", "Fiji", "Finland", "France", "Gabon",
  "Gambia", "Georgia", "Germany", "Ghana", "Greece", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana", "Haiti",
  "Honduras", "Hungary", "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Israel", "Italy",
  "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya", "Kosovo", "Kuwait", "Kyrgyzstan", "Laos", "Latvia",
  "Lebanon", "Lesotho", "Liberia", "Libya", "Lithuania", "Luxembourg", "Macedonia", "Madagascar", "Malawi",
  "Malaysia", "Mali", "Mauritania", "Mexico", "Moldova", "Mongolia", "Montenegro", "Morocco", "Mozambique",
  "Myanmar", "Namibia", "Nepal", "Netherlands", "New Zealand", "Nicaragua", "Niger", "Nigeria", "North Korea",
  "Norway", "Oman", "Pakistan", "Palestine", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines",
  "Poland", "Portugal", "Qatar", "Romania", "Russia", "Rwanda", "S. Sudan", "Saudi Arabia", "Senegal", "Serbia",
  "Sierra Leone", "Slovakia", "Slovenia", "Solomon Is.", "Somalia", "Somaliland", "South Africa", "South Korea",
  "Spain", "Sri Lanka", "Sudan", "Suriname", "Sweden", "Switzerland", "Syria", "Taiwan", "Tajikistan",
  "Tanzania", "Thailand", "Timor-Leste", "Togo", "Trinidad and Tobago", "Tunisia", "Turkey", "Turkmenistan",
  "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States of America", "Uruguay",
  "Uzbekistan", "Vanuatu", "Venezuela", "Vietnam", "W. Sahara", "Yemen", "Zambia", "Zimbabwe", "eSwatini",
];

/** Reads the map's live center/zoom directly from Leaflet (via useMap,
 *  which only works as a descendant of MapContainer) and persists it onto
 *  the widget — so the next person to load this dashboard, or view it on a
 *  public share link, sees the same framing instead of the default world
 *  view they'd have to zoom in from manually. */
function MapViewLockButton({
  locked,
  onLock,
  onUnlock,
}: {
  locked: boolean;
  onLock: (view: { lat: number; lng: number; zoom: number }) => void;
  onUnlock: () => void;
}) {
  const map = useMap();
  return (
    <button
      onClick={() => {
        if (locked) {
          onUnlock();
        } else {
          const center = map.getCenter();
          onLock({ lat: center.lat, lng: center.lng, zoom: map.getZoom() });
        }
      }}
      onMouseDown={(e) => e.stopPropagation()}
      title={locked ? "Unlock — allow the view to reset to default" : "Lock the current pan/zoom position for everyone who opens this"}
      style={{
        position: "absolute",
        top: 6,
        right: 6,
        zIndex: 1000,
        width: 24,
        height: 24,
        lineHeight: "22px",
        padding: 0,
        fontSize: 12,
        borderRadius: 4,
        border: "1px solid rgba(255,255,255,0.3)",
        background: locked ? "rgba(13,148,136,0.85)" : "rgba(0,0,0,0.45)",
        color: "#fff",
        cursor: "pointer",
      }}
    >
      {locked ? "🔒" : "🔓"}
    </button>
  );
}

/** Markers vs. heatmap density — the same choice already available on the
 *  standalone incidents map, now available per dashboard widget too. */
/** The dashboard's incident map: a choice of open base maps, thousands of dots on one canvas, and a heatmap view. */
function WidgetMap({ widget, incidents, onUpdate, showFullControls }: { widget: DashboardWidget; incidents: Props["incidents"]; onUpdate?: Props["onUpdate"]; showFullControls: boolean }) {
  useMapTilerKey();
  // No choice saved: the best available map (MapTiler Streets with the key).
  const key = resolveBasemap(widget.mapBasemap);
  const base = BASEMAPS[key];
  const mode = widget.mapViewMode ?? "markers";
  const list = incidents ?? [];
  const points = useMemo<FastPoint[]>(
    () =>
      mode === "markers"
        ? list.slice(0, 25000).map((i) => ({
            latitude: i.latitude,
            longitude: i.longitude,
            color: classifyIncident(i).color,
            tip: () => incidentTip(i),
            popup: () => incidentPopup(i),
          }))
        : [],
    [list, mode],
  );
  // Live OSINT layers chosen for this widget, saved with it.
  const layerKeys = useMemo(() => widget.mapLayers ?? [], [widget.mapLayers]);
  const layerState = useLiveLayers(layerKeys);
  const [pickLayers, setPickLayers] = useState(false);
  const heat = useMemo(() => (mode === "heatmap" ? list.slice(0, 40000).map((i) => [i.latitude, i.longitude, 1] as [number, number, number]) : []), [list, mode]);
  return (
    <div style={{ height: "100%", borderRadius: 6, overflow: "hidden", position: "relative" }}>
      <MapContainer
        center={widget.mapView ? [widget.mapView.lat, widget.mapView.lng] : [1, 20]}
        zoom={widget.mapView?.zoom ?? 2.2}
        style={{ width: "100%", height: "100%" }}
        scrollWheelZoom={false}
        zoomControl={false}
        zoomSnap={0.25}
        preferCanvas
      >
        <TileLayer key={`${key}:${base.url}`} url={base.url} attribution={base.attribution} maxZoom={19} {...tileOptions(base.url)} />
        <LiveLayersOverlay keys={layerKeys} state={layerState} />
        {mode === "heatmap" ? <HeatmapLayer points={heat} style={{ gradient: "classic", radius: 16, blur: 14, max: Math.min(30, Math.max(1.5, heat.length / 120)), fade: 0.1 }} /> : <FastMarkers points={points} />}
        {list.length > 0 && !widget.mapView && <FitIncidents incidents={list} />}
        <LeafletMapControls wheelOnClick />
        <MapBrand small style={{ left: 6, bottom: 6 }} />
        {onUpdate && (
          <>
            <MapViewLockButton locked={!!widget.mapView} onLock={(view) => onUpdate({ mapView: view })} onUnlock={() => onUpdate({ mapView: undefined })} />
            <MapModeToggle mode={mode} onChange={(m) => onUpdate({ mapViewMode: m })} />
            <select
              value={key}
              onChange={(e) => onUpdate({ mapBasemap: e.target.value })}
              onMouseDown={(e) => e.stopPropagation()}
              title="Base map"
              style={{ position: "absolute", top: 62, right: 6, zIndex: 1000, padding: "2px 4px", fontSize: 10.5, borderRadius: 4, border: "1px solid rgba(255,255,255,0.3)", background: "rgba(0,0,0,0.55)", color: "#fff", maxWidth: 130 }}
            >
              {basemapKeys().map((k) => (
                <option key={k} value={k}>{BASEMAPS[k].label}</option>
              ))}
            </select>
            <button
              onClick={() => setPickLayers((v) => !v)}
              onMouseDown={(e) => e.stopPropagation()}
              title="Live OSINT layers on this map"
              style={{ position: "absolute", top: 88, right: 6, zIndex: 1000, padding: "2px 7px", fontSize: 10.5, borderRadius: 4, border: "1px solid rgba(255,255,255,0.3)", background: layerKeys.length ? "rgba(13,148,136,0.85)" : "rgba(0,0,0,0.55)", color: "#fff", cursor: "pointer" }}
            >
              Layers{layerKeys.length ? ` · ${layerKeys.length}` : ""}
            </button>
            {pickLayers && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                style={{ position: "absolute", top: 112, right: 6, zIndex: 1001, width: 250, maxHeight: "calc(100% - 124px)", overflowY: "auto", padding: 10, borderRadius: 8, background: "var(--bg-elevated, #fff)", boxShadow: "0 4px 16px rgba(19,23,34,0.2)", border: "1px solid var(--border-soft, #e5e7eb)" }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <b style={{ fontSize: 12 }}>Live OSINT layers</b>
                  <button onClick={() => setPickLayers(false)} style={{ border: "none", background: "none", cursor: "pointer", fontSize: 14, color: "var(--text-muted, #6b7280)" }} aria-label="Close">×</button>
                </div>
                <LiveLayersPicker value={layerKeys} onChange={(k) => onUpdate({ mapLayers: k })} state={layerState} />
              </div>
            )}
          </>
        )}
      </MapContainer>
    </div>
  );
}

type MapIncident = MapIncidentRow;

/** The hover summary of an incident on a dashboard map — the same facts, in the same order, as on the main map. */
function incidentTip(i: MapIncident): string {
  const cat = classifyIncident(i);
  const place = [i.city, i.province].filter(Boolean).join(", ") || i.precise_location || "Unknown location";
  const type = [i.sector, i.tactic].filter(Boolean).join(" · ") || cat.label;
  const details = i.details ?? "";
  return `<div style="width:230px;white-space:normal;font-size:12px;line-height:1.4"><div style="font-weight:700">${esc(place)}</div><div style="color:#666">${esc(i.occurred_date || "Date not recorded")}</div><div><span style="color:${cat.color};font-weight:700">${esc(type)}</span>${
    i.actor ? `<span style="color:#666"> · ${esc(i.actor)}</span>` : ""
  }</div>${details ? `<div style="margin-top:3px;color:#333">${esc(details.length > 150 ? `${details.slice(0, 150)}…` : details)}</div>` : ""}<div style="margin-top:3px;color:#999;font-size:10.5px">Click for full details</div></div>`;
}

/** The full card opened by clicking a pin: place, date, type, actor, severity, civilian casualties and the details. */
function incidentPopup(i: MapIncident): string {
  const cat = classifyIncident(i);
  const place = [i.city, i.province].filter(Boolean).join(", ") || i.precise_location || "Unknown location";
  const n = (v: number | null | undefined) => v ?? 0;
  const killed = n(i.civilian_death_child) + n(i.civilian_death_female) + n(i.civilian_death_male) + n(i.civilian_death_unknown);
  const hurt = n(i.civilian_injury_female) + n(i.civilian_injury_male) + n(i.civilian_injury_unknown);
  const row = (k: string, v: string) => `<div style="display:flex;gap:8px"><span style="color:#777;min-width:54px">${k}</span><span>${v}</span></div>`;
  const type = [i.sector, i.tactic].filter(Boolean).join(" · ");
  return `<div style="font-size:13px;min-width:190px"><div style="font-weight:700;font-size:14px;margin-bottom:4px">${esc(place)}</div>${row("Date", esc(i.occurred_date || "Not recorded"))}${row("Type", esc(type || "Not recorded"))}${row(
    "Actor",
    `<b style="color:${cat.color}">${esc(i.actor || cat.label)}</b>`,
  )}${i.severity ? row("Severity", esc(i.severity)) : ""}<div style="margin-top:6px">${
    killed + hurt > 0 ? `<div style="color:#d1352b;margin-bottom:3px">${killed ? `${killed} civilian${killed === 1 ? "" : "s"} killed` : ""}${killed && hurt ? ", " : ""}${hurt ? `${hurt} injured` : ""}</div>` : ""
  }${
    i.details
      ? `<div style="color:#333;max-height:140px;overflow-y:auto;line-height:1.45"><span style="color:#777;font-size:11px;text-transform:uppercase;letter-spacing:.05em">Details</span><div>${esc(i.details)}</div></div>`
      : `<div style="color:#888;font-size:12px">No details recorded.</div>`
  }</div></div>`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Frames the main cluster of incidents once, when they first arrive, and then leaves the view alone — more incidents
 *  arriving never move it. Loading a different set (a length that shrinks) frames afresh. The few furthest-out
 *  incidents are left out of the framing, so one stray point does not zoom the map out to a whole continent. */
function FitIncidents({ incidents }: { incidents: { latitude: number; longitude: number }[] }) {
  const map = useMap();
  const state = useRef({ fitted: false, last: 0 });
  useEffect(() => {
    if (incidents.length < state.current.last) state.current.fitted = false;
    state.current.last = incidents.length;
    if (state.current.fitted || !incidents.length) return;
    state.current.fitted = true;
    try {
      const lat = incidents.map((i) => i.latitude).sort((a, b) => a - b);
      const lng = incidents.map((i) => i.longitude).sort((a, b) => a - b);
      const cut = incidents.length > 40 ? Math.floor(incidents.length * 0.03) : 0;
      const b = L.latLngBounds([lat[cut], lng[cut]], [lat[lat.length - 1 - cut], lng[lng.length - 1 - cut]]);
      if (b.isValid()) map.fitBounds(b.pad(0.08), { maxZoom: 11, animate: false });
    } catch {
      /* the map may not have a size yet */
    }
  }, [map, incidents.length]);
  return null;
}

function MapModeToggle({ mode, onChange }: { mode: "markers" | "heatmap"; onChange: (mode: "markers" | "heatmap") => void }) {
  return (
    <button
      onClick={() => onChange(mode === "markers" ? "heatmap" : "markers")}
      onMouseDown={(e) => e.stopPropagation()}
      title={mode === "markers" ? "Switch to heatmap density view" : "Switch to individual incident markers"}
      style={{
        position: "absolute",
        top: 34,
        right: 6,
        zIndex: 1000,
        padding: "3px 7px",
        fontSize: 10.5,
        borderRadius: 4,
        border: "1px solid rgba(255,255,255,0.3)",
        background: "rgba(0,0,0,0.45)",
        color: "#fff",
        cursor: "pointer",
      }}
    >
      {mode === "markers" ? "🔥 Heatmap" : "📍 Markers"}
    </button>
  );
}

/** A text label that can be dragged to a custom offset when onCommitOffset
 *  is provided (i.e. the dashboard is editable — never on the read-only
 *  public view). Tracks the drag with plain window mouse listeners rather
 *  than a drag library, since this only needs to work within one SVG's own
 *  coordinate space, not general-purpose drag-and-drop.
 *
 *  The coordinate conversion matters here: these SVGs scale responsively
 *  (viewBox + percentage width/height), so a mouse movement measured in
 *  screen pixels isn't the same distance in the SVG's own coordinate units
 *  unless the chart happens to be rendered at exactly 1:1 — the ratio
 *  between the SVG's actual rendered size (getBoundingClientRect) and its
 *  viewBox size gives the right scale factor.
 *
 *  Only commits the final position on mouseup, not on every mousemove — a
 *  live local offset drives the visual feedback during the drag itself,
 *  so dragging doesn't trigger a save-worthy state update dozens of times
 *  per second. */
function DraggableLabel({
  x,
  y,
  text,
  fontSize,
  fontFamily,
  fontWeight,
  fill,
  textAnchor,
  dominantBaseline,
  offsetKey,
  offsets,
  onCommitOffset,
  svgRef,
}: {
  x: number;
  y: number;
  text: string | number;
  fontSize: number;
  fontFamily?: string;
  fontWeight?: number;
  fill: string;
  textAnchor: "start" | "middle" | "end";
  dominantBaseline?: "middle" | "auto" | "hanging";
  offsetKey: string;
  offsets?: Record<string, { dx: number; dy: number }>;
  onCommitOffset?: (key: string, dx: number, dy: number) => void;
  svgRef: React.RefObject<SVGSVGElement>;
}) {
  const savedOffset = offsets?.[offsetKey] ?? { dx: 0, dy: 0 };
  const [liveOffset, setLiveOffset] = useState<{ dx: number; dy: number } | null>(null);
  const displayOffset = liveOffset ?? savedOffset;

  function handleMouseDown(e: React.MouseEvent) {
    if (!onCommitOffset) return;
    const commitOffset = onCommitOffset;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startDx = savedOffset.dx;
    const startDy = savedOffset.dy;

    function scaleFactors(): { scaleX: number; scaleY: number } | null {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      const viewBox = svg.viewBox.baseVal;
      if (rect.width === 0 || rect.height === 0) return null;
      // Some SVGs (this file's own hand-rolled ones) use a fixed viewBox
      // stretched via CSS to fill their container responsively, where the
      // ratio between viewBox size and actual rendered size is exactly the
      // scale factor needed. Others (recharts' own Sankey, notably) render
      // with no viewBox at all and instead re-render at exact pixel
      // dimensions whenever their container resizes — direct 1:1 pixel
      // coordinates, no CSS scaling layer to account for. Detecting which
      // case this is by checking whether a viewBox was actually set, rather
      // than assuming one convention everywhere, is what makes this one
      // component correctly support both instead of silently computing a
      // zero scale factor (and therefore a label that visually never moves)
      // in whichever case wasn't originally anticipated.
      const hasViewBox = viewBox.width > 0 && viewBox.height > 0;
      return {
        scaleX: hasViewBox ? viewBox.width / rect.width : 1,
        scaleY: hasViewBox ? viewBox.height / rect.height : 1,
      };
    }

    function handleMove(ev: MouseEvent) {
      const scale = scaleFactors();
      if (!scale) return;
      setLiveOffset({
        dx: startDx + (ev.clientX - startX) * scale.scaleX,
        dy: startDy + (ev.clientY - startY) * scale.scaleY,
      });
    }
    function handleUp(ev: MouseEvent) {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
      const scale = scaleFactors();
      setLiveOffset(null);
      if (!scale) return;
      commitOffset(offsetKey, startDx + (ev.clientX - startX) * scale.scaleX, startDy + (ev.clientY - startY) * scale.scaleY);
    }
    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
  }

  return (
    <text
      x={x + displayOffset.dx}
      y={y + displayOffset.dy}
      textAnchor={textAnchor}
      dominantBaseline={dominantBaseline}
      fontSize={fontSize}
      fontFamily={fontFamily}
      fontWeight={fontWeight}
      fill={fill}
      onMouseDown={handleMouseDown}
      style={{ cursor: onCommitOffset ? "grab" : undefined, userSelect: "none" }}
    >
      {text}
    </text>
  );
}

/** A compact PNG/GIF download dropdown, shared by both the editable and
 *  read-only widget header variants — two separate always-visible buttons
 *  would clutter an already-busy header row, especially on small widgets
 *  like a stat card. */
function DownloadMenu({
  show,
  onToggle,
  menuRef,
  onDownloadPng,
  onDownloadGif,
  onDownloadPdf,
  onDownloadPptx,
  downloadingImage,
  gifProgress,
  gifError,
  style,
}: {
  show: boolean;
  onToggle: () => void;
  menuRef: React.RefObject<HTMLDivElement>;
  onDownloadPng: () => void;
  onDownloadGif: () => void;
  onDownloadPdf: () => void;
  onDownloadPptx: () => void;
  downloadingImage: boolean;
  gifProgress: { phase: "capturing" | "encoding"; current: number; total: number } | null;
  gifError: string | null;
  style?: React.CSSProperties;
}) {
  return (
    <div ref={menuRef} style={{ position: "relative", flexShrink: 0, ...style }}>
      <button onClick={onToggle} disabled={downloadingImage || !!gifProgress} title="Download this widget" style={miniBtnStyle}>
        ⭳
      </button>
      {show && (
        <div
          style={{
            position: "absolute",
            top: "100%",
            right: 0,
            zIndex: 20,
            background: "var(--panel)",
            border: "1px solid var(--border)",
            borderRadius: 6,
            boxShadow: "0 4px 16px rgba(19,23,34,0.14)",
            minWidth: 170,
            overflow: "hidden",
          }}
        >
          <button onClick={onDownloadPng} style={downloadMenuItemStyle}>
            Download as image
          </button>
          <button onClick={onDownloadGif} style={downloadMenuItemStyle}>
            Download as GIF (animated)
          </button>
          <button onClick={onDownloadPdf} style={downloadMenuItemStyle}>
            Download as PDF
          </button>
          <button onClick={onDownloadPptx} style={downloadMenuItemStyle}>
            Download as PowerPoint (animated)
          </button>
          {gifProgress && (
            <div style={{ fontSize: 10, color: "var(--text-faint)", padding: "5px 10px" }}>
              {gifProgress.phase === "capturing" ? `Capturing ${gifProgress.current}/${gifProgress.total}…` : `Encoding ${Math.round(gifProgress.current * 100)}%…`}
            </div>
          )}
          {gifError && <div style={{ fontSize: 10, color: "var(--critical)", padding: "5px 10px" }}>{gifError}</div>}
        </div>
      )}
    </div>
  );
}
const downloadMenuItemStyle: React.CSSProperties = {
  display: "block",
  width: "100%",
  textAlign: "left",
  padding: "7px 10px",
  fontSize: 11.5,
  background: "transparent",
  border: "none",
  color: "var(--text-primary)",
  cursor: "pointer",
};

function EmptyState({ message }: { message: string }) {
  return (
    <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "var(--text-faint)", textAlign: "center", padding: 12 }}>
      {message}
    </div>
  );
}

function adjustOpacity(hex: string, index: number): string {
  const opacities = [1, 0.75, 0.55, 0.4, 0.28, 0.2];
  const opacity = opacities[index % opacities.length];
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

const miniBtnStyle: React.CSSProperties = {
  fontSize: 12,
  width: 20,
  height: 20,
  lineHeight: "18px",
  padding: 0,
  background: "transparent",
  border: "1px solid var(--border)",
  borderRadius: 4,
  color: "var(--text-muted)",
  cursor: "pointer",
};

const selectStyle: React.CSSProperties = {
  fontSize: 12.5,
  padding: "6px 8px",
  borderRadius: 5,
  border: "1px solid var(--border)",
  background: "var(--panel)",
  color: "var(--text-primary)",
};

const primaryBtnStyle: React.CSSProperties = {
  padding: "7px 12px",
  background: "var(--signal-dim)",
  border: "1px solid var(--signal)",
  color: "var(--text-primary)",
  borderRadius: 6,
  cursor: "pointer",
  fontWeight: 600,
  fontSize: 12.5,
};

const secondaryBtnStyle: React.CSSProperties = {
  padding: "7px 12px",
  background: "var(--panel)",
  border: "1px solid var(--border)",
  color: "var(--text-primary)",
  borderRadius: 6,
  cursor: "pointer",
  fontSize: 12.5,
};
