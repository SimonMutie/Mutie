import { exportAllowed, stampCanvas } from "../exportGuard";
import { useCapabilities } from "../session";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import html2canvas from "html2canvas";
import { captureElementAsGif, downloadBlob, type GifCaptureProgress } from "../gifCapture";
import GridLayout, { WidthProvider, type Layout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { api, ApiError, type DashboardVersion, type CrosstabRow, type Dataset, type DatasetSummary, type DashboardWidget, type IncidentFilters, type IncidentItem, type IncidentStats, type NormalizedDashboardStats, type VictimGroupRow, type PivotableField, type WidgetDataField, type WidgetType } from "../api";
import DashboardWidgetCard, { type MapIncidentRow, breakdownKeyFor, crosstabKeyFor, valueMapKeyFor, dailyKeyFor, DATA_FIELD_TO_COLUMN, fieldLabel, PRESET_THEMES, COLOR_SWATCHES, FIELDS_FOR_TYPE, WIDGET_TYPES, PIVOTABLE_FIELD_OPTIONS, PIVOT_FIELD_LABELS } from "./DashboardWidgetCard";
import ErrorBoundary from "./ErrorBoundary";
import { VizProvider, useViz } from "./viz/context";
import { THEMES, themeFor, themeStyle } from "./viz/themes";
import { compileQuery, type VizFilter, type VizSpec } from "./viz/types";
import VizBuilder from "./viz/VizBuilder";
import VizCard, { flattenForCapture } from "./viz/VizCard";
import "./viz/viz.css";

const ResponsiveGridLayout = WidthProvider(GridLayout);
const SIZE_DEFAULTS: Record<DashboardWidget["size"], { w: number; h: number }> = {
  small: { w: 3, h: 4 },
  medium: { w: 6, h: 8 },
  large: { w: 12, h: 9 },
};
const GRID_COLS = 12;

/** IncidentStats (the existing authenticated stats endpoint) has casualties
 *  broken into several named fields; widgets want three flat numbers. This
 *  keeps every editor using the exact same widget-rendering code as the
 *  public share view, which gets an already-normalized shape from the backend. */
function normalizeStats(stats: IncidentStats): NormalizedDashboardStats {
  const deaths = Object.entries(stats.casualties)
    .filter(([k]) => k.startsWith("deaths_"))
    .reduce((sum, [, v]) => sum + (v ?? 0), 0);
  const injuries = Object.entries(stats.casualties)
    .filter(([k]) => k.startsWith("injuries_"))
    .reduce((sum, [, v]) => sum + (v ?? 0), 0);
  return {
    total: stats.total,
    by_sector: stats.by_sector,
    by_actor: stats.by_actor,
    by_tactic: stats.by_tactic,
    by_severity: stats.by_severity,
    by_province: stats.by_province,
    by_country: stats.by_country,
    time_series: stats.time_series,
    daily: stats.daily,
    actor_tactic: stats.actor_tactic,
    deaths,
    injuries,
    kidnappings_ngo: stats.casualties.kidnappings_ngo ?? 0,
  };
}

/** Widgets from before real grid layout existed (or ones missing a saved
 *  position for any other reason) get auto-placed in a simple left-to-right,
 *  wrapping flow so nothing overlaps on first render. */
function ensureLayouts(widgets: DashboardWidget[]): DashboardWidget[] {
  let cursorX = 0;
  let cursorY = 0;
  let rowH = 0;
  return widgets.map((w) => {
    if (w.layout) {
      cursorY = Math.max(cursorY, w.layout.y + w.layout.h);
      return w;
    }
    const { w: itemW, h: itemH } = SIZE_DEFAULTS[w.size] ?? SIZE_DEFAULTS.medium;
    if (cursorX + itemW > GRID_COLS) {
      cursorX = 0;
      cursorY += rowH;
      rowH = 0;
    }
    const layoutBox = { x: cursorX, y: cursorY, w: itemW, h: itemH };
    cursorX += itemW;
    rowH = Math.max(rowH, itemH);
    return { ...w, layout: layoutBox };
  });
}

type Mode = { kind: "bespoke"; id: string | null } | { kind: "auto" };

interface Props {
  mode: Mode;
  /** Extra controls shown first in the Tools panel (the Country Dashboard's country picker). */
  extraTools?: ReactNode;
  onBack?: () => void;
  onSavedNew?: (id: string) => void;
}

export default function DashboardEditor({ mode, extraTools, onBack, onSavedNew }: Props) {
  const [name, setName] = useState(mode.kind === "auto" ? "Auto Dashboard" : "Untitled dashboard");
  const [widgets, setWidgets] = useState<DashboardWidget[]>([]);
  const [backendId, setBackendId] = useState<string | null>(mode.kind === "bespoke" ? mode.id : null);
  const [isPublic, setIsPublic] = useState(false);
  const caps = useCapabilities();
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  // The editing controls stay tucked away until asked for, so the dashboard itself stays clean.
  const [toolsOpen, setToolsOpen] = useState(false);
  // A dashboard tied to one country (the Country Dashboard): every figure is limited to it.
  const [dashCountry, setDashCountry] = useState<string | null>(null);
  const [monthlyGroups, setDailyGroups] = useState<import("../api").MonthlyGroupRow[] | undefined>(undefined);
  const [victimGroups, setVictimGroups] = useState<VictimGroupRow[] | undefined>(undefined);
  const [dateRangeFrom, setDateRangeFrom] = useState<string | undefined>(undefined);
  const [dateRangeTo, setDateRangeTo] = useState<string | undefined>(undefined);
  // The dashboard's look (viz/themes.ts), saved with it. Null is the default look.
  const [themeKey, setThemeKey] = useState<string | null>(null);
  const themeKeyRef = useRef<string | null>(null);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  // The visual builder: closed, adding a new visual, or changing the one with this id.
  const [vizBuilder, setVizBuilder] = useState<null | { id: string | null }>(null);
  // Session-scoped, not persisted with the dashboard the way date range is —
  // date range already has a saved column on the dashboard record; giving
  // these the same treatment would need a schema change for what's
  // intentionally a lighter-weight, exploratory "let me look at this slice
  // right now" filter rather than a fixed dashboard setting.
  const [categoryFilters, setCategoryFilters] = useState<Partial<Record<PivotableField, string>>>({});
  // Hovering a bar/slice temporarily overlays one field's value on top of
  // the persistent filters above, live only while the mouse is actually
  // over it — a preview, not something that sticks around or gets
  // remembered. Debounced on entry (150ms) since mouseenter fires on every
  // single bar as the cursor sweeps across a chart; without that, moving
  // the mouse across ten bars would fire ten full-dashboard refetches in
  // well under a second. No debounce on leaving — that should revert
  // immediately, not lag behind the mouse.
  const [hoverCrossFilter, setHoverCrossFilter] = useState<{ field: PivotableField; value: string } | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  function handleCrossFilterHoverStart(field: PivotableField, value: string) {
    // Cancels whatever was pending — including a leave from the previously
    // hovered bar — so quickly sweeping across several bars only ever
    // settles on wherever the mouse actually stops, rather than firing a
    // refetch for every bar swept past along the way.
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => setHoverCrossFilter({ field, value }), 150);
  }
  function handleCrossFilterHoverEnd() {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => setHoverCrossFilter(null), 100);
  }
  // Clicking pins a filter persistently — into categoryFilters itself, not
  // the temporary hover overlay — so it survives after the mouse moves
  // away, the same way a filter set via the Filter popover would. Clicking
  // the same value again un-pins it. Also clears any live hover preview for
  // that same field, since the click just made it redundant — the pinned
  // value and the (identical) hovered value would otherwise both be "in
  // effect" at once for no reason.
  function handleCrossFilterClick(field: PivotableField, value: string) {
    setCategoryFilters((f) => (f[field] === value ? { ...f, [field]: undefined } : { ...f, [field]: value }));
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setHoverCrossFilter(null);
  }
  // What every widget's data should actually be fetched/filtered by — the
  // persistent filters with the live hover value (if any) layered on top
  // for that one field. The Filter popover itself still reads and edits
  // categoryFilters directly, not this — the hover preview shouldn't leak
  // into what looks like a saved, deliberate filter choice.
  const effectiveFilters = useMemo(
    () => {
      const base = hoverCrossFilter ? { ...categoryFilters, [hoverCrossFilter.field]: hoverCrossFilter.value } : categoryFilters;
      return dashCountry ? { ...base, country: dashCountry } : base;
    },
    [categoryFilters, hoverCrossFilter, dashCountry]
  );
  // What the widgets' data is fetched by: only the pinned filters. Hovering a bar previews the filter on the
  // widgets' highlights but no longer re-fetches every widget, which made hovering slow and crashy.
  const dataFilters = useMemo(
    () => (dashCountry ? { ...categoryFilters, country: dashCountry } : categoryFilters),
    [categoryFilters, dashCountry]
  );
  const [filterOptions, setFilterOptions] = useState<IncidentFilters | null>(null);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [stats, setStats] = useState<NormalizedDashboardStats | null>(null);
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveErrorDetail, setSaveErrorDetail] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Loading existing data fires this same "widgets changed" effect once on
  // arrival (setWidgets from the fetch), which isn't a real edit and
  // shouldn't trigger a pointless immediate re-save — but a brand new,
  // never-saved dashboard has no such load to skip past, so its very first
  // widget needs to autosave right away rather than have that one change
  // silently consumed as the "skip".
  const skipNextAutoSave = useRef(!(mode.kind === "bespoke" && mode.id === null));
  const dashboardCaptureRef = useRef<HTMLDivElement>(null);
  const [downloadingImage, setDownloadingImage] = useState(false);

  /** Captures every widget currently on screen as one image — same
   *  html2canvas approach already proven for the incidents map's own PNG
   *  export, applied to the dashboard's whole grid container instead of
   *  just the map. Only what's actually rendered/visible is captured;
   *  scrolled-off widgets outside the current viewport aren't included,
   *  same limitation html2canvas has everywhere else it's used here. */
  async function downloadDashboardImage() {
    if (!dashboardCaptureRef.current || !exportAllowed()) return;
    setDownloadingImage(true);
    try {
      // A dashboard with a look of its own is photographed on that look's page colour; the default stays transparent as before.
      const canvas = stampCanvas(await html2canvas(dashboardCaptureRef.current, { useCORS: true, allowTaint: false, logging: false, backgroundColor: themeKey ? theme.page : null, onclone: flattenForCapture }));
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `dashboard_${new Date().toISOString().slice(0, 10)}.png`;
        a.click();
        URL.revokeObjectURL(url);
      }, "image/png");
    } finally {
      setDownloadingImage(false);
    }
  }

  const [gifProgress, setGifProgress] = useState<GifCaptureProgress | null>(null);
  const [gifError, setGifError] = useState<string | null>(null);

  async function downloadDashboardGif() {
    if (!dashboardCaptureRef.current || !exportAllowed()) return;
    setGifError(null);
    setGifProgress({ phase: "capturing", current: 0, total: 24 });
    try {
      const blob = await captureElementAsGif(dashboardCaptureRef.current, setGifProgress);
      downloadBlob(blob, `dashboard_${new Date().toISOString().slice(0, 10)}.gif`);
    } catch (err) {
      setGifError(err instanceof Error ? err.message : "Couldn't create the GIF.");
    } finally {
      setGifProgress(null);
    }
  }

  const [addingWidget, setAddingWidget] = useState(false);
  const [draftType, setDraftType] = useState<WidgetType>("bar");
  const [draftField, setDraftField] = useState<WidgetDataField>("by_sector");
  const [draftSize, setDraftSize] = useState<DashboardWidget["size"]>("medium");
  const [draftLabel, setDraftLabel] = useState("");
  const [draftDataLabels, setDraftDataLabels] = useState(false);
  const [draftColor, setDraftColor] = useState<string | undefined>(undefined);
  const [draftPalette, setDraftPalette] = useState<string[]>([]);
  const [draftLegend, setDraftLegend] = useState(false);
  const [draftTopN, setDraftTopN] = useState<number | undefined>(undefined);
  const [draftSecondaryField, setDraftSecondaryField] = useState<PivotableField | undefined>(undefined);
  const [linkCopied, setLinkCopied] = useState(false);
  const [crosstabs, setCrosstabs] = useState<Record<string, CrosstabRow[]>>({});
  const [breakdowns, setBreakdowns] = useState<Record<string, { value: string; count: number }[]>>({});
  const [valueMaps, setValueMaps] = useState<Record<string, { value: string; count: number }[]>>({});
  const [dailyBreakdowns, setDailyBreakdowns] = useState<Record<string, { date: string; count: number }[]>>({});
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [datasetSummaries, setDatasetSummaries] = useState<Record<string, DatasetSummary>>({});

  useEffect(() => {
    api.getDatasets().then(setDatasets);
    api.getIncidentFilters().then(setFilterOptions).catch(() => {});
  }, []);

  useEffect(() => {
    api.getIncidentStats({ from: dateRangeFrom, to: dateRangeTo, ...dataFilters }).then((s) => setStats(normalizeStats(s)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateRangeFrom, dateRangeTo, JSON.stringify(dataFilters)]);

  // The incidents behind a map widget, read a page at a time in the compact form (no bulky original upload), so a map
  // can show tens of thousands of dots and the first ones appear while the rest are still arriving.
  const hasMap = widgets.some((w) => w.type === "map");
  // A decomposition tree breaks down every incident, located or not.
  const hasDecomp = widgets.some((w) => w.type === "decomposition");
  useEffect(() => {
    if (!hasMap && !hasDecomp) { setIncidents([]); return; }
    let live = true;
    const all: IncidentItem[] = [];
    const filt = { from: dateRangeFrom, to: dateRangeTo, ...(hasDecomp ? {} : { located: "1" }), ...dataFilters } as Record<string, string | undefined>;
    (async () => {
      let after = 0;
      let shownAt = 0;
      for (let n = 0; n < 6 && live; n++) {
        const page = await api.getIncidentsGrid(after, n === 0 ? 2000 : 12000, filt);
        if (!live) return;
        for (const r of page.rows) all.push(Object.fromEntries(page.columns.map((k, i) => [k, r[i]])) as unknown as IncidentItem);
        // The first batch puts pins on the map straight away; after that the map is redrawn only now and then
        // (and once more at the end), so a long load does not keep redrawing it.
        const done = page.next === null || n === 5;
        if (n === 0 || done || Date.now() - shownAt > 2500) {
          setIncidents(all.slice());
          shownAt = Date.now();
        }
        if (page.next === null) return;
        after = page.next;
      }
    })().catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMap, hasDecomp, dateRangeFrom, dateRangeTo, JSON.stringify(dataFilters)]);

  const hasVictims = widgets.some((w) => w.type === "victims");
  useEffect(() => {
    if (!hasVictims) return;
    let live = true;
    setVictimGroups(undefined);
    api.getVictimGroups({ from: dateRangeFrom, to: dateRangeTo, ...dataFilters } as Record<string, string | undefined>).then((r) => live && setVictimGroups(r)).catch(() => live && setVictimGroups([]));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasVictims, dateRangeFrom, dateRangeTo, JSON.stringify(dataFilters)]);

  const hasGroupCalendar = widgets.some((w) => w.type === "calendar" && !w.datasetId);
  useEffect(() => {
    if (!hasGroupCalendar) return;
    let live = true;
    setDailyGroups(undefined);
    api.getMonthlyGroups({ from: dateRangeFrom, to: dateRangeTo, ...dataFilters } as Record<string, string | undefined>).then((r) => live && setDailyGroups(r)).catch(() => live && setDailyGroups([]));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasGroupCalendar, dateRangeFrom, dateRangeTo, JSON.stringify(dataFilters)]);

  // A changed date range or category filter invalidates every previously-
  // fetched breakdown and crosstab (they were computed under the old
  // filters) — clearing them lets the fetch effects below, which only fetch
  // keys they don't already have, naturally treat everything as needing a
  // fresh fetch.
  useEffect(() => {
    setBreakdowns({});
    setCrosstabs({});
    setDailyBreakdowns({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateRangeFrom, dateRangeTo, JSON.stringify(dataFilters)]);

  // Fetches only the specific (primary, secondary) cross-tabs the current set
  // of widgets actually need, and only the ones not already fetched — adding
  // a "Break down by" field to one widget shouldn't re-fetch data every other
  // widget already has. A "ds:<id>:<primary>|<secondary>" key (see
  // crosstabKeyFor) routes to that dataset's own crosstab endpoint instead of
  // the incidents one — same idea, different table underneath.
  useEffect(() => {
    const neededKeys = new Set<string>();
    for (const w of widgets) {
      const key = crosstabKeyFor(w);
      if (key) neededKeys.add(key);
    }
    const missing = Array.from(neededKeys).filter((k) => !(k in crosstabs));
    if (missing.length === 0) return;
    missing.forEach((key) => {
      if (key.startsWith("ds:")) {
        const rest = key.slice(3);
        const idEnd = rest.indexOf(":");
        const datasetId = rest.slice(0, idEnd);
        const fields = rest.slice(idEnd + 1);
        const sepIdx = fields.indexOf("|");
        const primary = fields.slice(0, sepIdx);
        const secondary = fields.slice(sepIdx + 1);
        api.getDatasetCrosstab(datasetId, primary, secondary).then((rows) => {
          setCrosstabs((prev) => ({ ...prev, [key]: rows }));
        });
        return;
      }
      const [primary, secondary] = key.split("|") as [PivotableField, PivotableField];
      api.getCrosstab(primary, secondary, { from: dateRangeFrom, to: dateRangeTo, ...dataFilters }).then((rows) => {
        setCrosstabs((prev) => ({ ...prev, [key]: rows }));
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgets, dateRangeFrom, dateRangeTo, JSON.stringify(dataFilters)]);

  // A choropleth/globe widget's "existing value per location" mode
  // (population, GDP, etc. — see valueMapKeyFor) is always dataset-sourced,
  // never incidents-sourced, so unlike the crosstab effect right above this
  // one, it deliberately has no dependency on date range or category
  // filters — that data can't change based on filters that only apply to
  // incidents at all.
  useEffect(() => {
    const neededKeys = new Set<string>();
    for (const w of widgets) {
      const key = valueMapKeyFor(w);
      if (key) neededKeys.add(key);
    }
    const missing = Array.from(neededKeys).filter((k) => !(k in valueMaps));
    if (missing.length === 0) return;
    missing.forEach((key) => {
      // vm:<datasetId>:<locationField>|<valueField>
      const rest = key.slice(3);
      const idEnd = rest.indexOf(":");
      const datasetId = rest.slice(0, idEnd);
      const fields = rest.slice(idEnd + 1);
      const sepIdx = fields.indexOf("|");
      const location = fields.slice(0, sepIdx);
      const value = fields.slice(sepIdx + 1);
      api.getDatasetValueMap(datasetId, location, value).then((rows) => {
        setValueMaps((prev) => ({ ...prev, [key]: rows }));
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgets]);

  // Same idea, one dimension instead of two — for widgets whose primary
  // field is one of the newer by_X fields not precomputed on stats, or any
  // dataset-sourced field at all (a dataset never has anything precomputed).
  useEffect(() => {
    const neededFields = new Set<string>();
    for (const w of widgets) {
      const field = breakdownKeyFor(w);
      if (field) neededFields.add(field);
    }
    const missing = Array.from(neededFields).filter((f) => !(f in breakdowns));
    if (missing.length === 0) return;
    missing.forEach((field) => {
      if (field.startsWith("ds:")) {
        const rest = field.slice(3);
        const idEnd = rest.indexOf(":");
        const datasetId = rest.slice(0, idEnd);
        const column = rest.slice(idEnd + 1);
        api.getDatasetBreakdown(datasetId, column).then((rows) => {
          setBreakdowns((prev) => ({ ...prev, [field]: rows }));
        });
        return;
      }
      api.getBreakdown(field as PivotableField, { from: dateRangeFrom, to: dateRangeTo, ...dataFilters }).then((rows) => {
        setBreakdowns((prev) => ({ ...prev, [field]: rows }));
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgets, dateRangeFrom, dateRangeTo, JSON.stringify(dataFilters)]);

  // Stat cards sourced from a dataset need that dataset's row count / column
  // sums — fetched once per dataset actually in use, not once per widget.
  useEffect(() => {
    const neededDatasetIds = new Set<string>();
    for (const w of widgets) {
      if (w.type === "stat" && w.datasetId) neededDatasetIds.add(w.datasetId);
    }
    const missing = Array.from(neededDatasetIds).filter((id) => !(id in datasetSummaries));
    if (missing.length === 0) return;
    missing.forEach((id) => {
      api.getDatasetSummary(id).then((summary) => {
        setDatasetSummaries((prev) => ({ ...prev, [id]: summary }));
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgets]);

  // Calendar widgets sourced from a dataset need that dataset's day-level
  // counts for whichever date column was picked — incidents' own calendar
  // reads stats.daily directly and never reaches this.
  useEffect(() => {
    const neededKeys = new Set<string>();
    for (const w of widgets) {
      const key = dailyKeyFor(w);
      if (key) neededKeys.add(key);
    }
    const missing = Array.from(neededKeys).filter((k) => !(k in dailyBreakdowns));
    if (missing.length === 0) return;
    missing.forEach((key) => {
      const rest = key.slice(3);
      const idEnd = rest.indexOf(":");
      const datasetId = rest.slice(0, idEnd);
      const column = rest.slice(idEnd + 1);
      api.getDatasetDaily(datasetId, column).then((rows) => {
        setDailyBreakdowns((prev) => ({ ...prev, [key]: rows }));
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgets]);

  useEffect(() => {
    setLoaded(false);
    const load = mode.kind === "auto" ? api.getOrCreateAutoDashboard() : mode.id ? api.getCustomDashboard(mode.id) : null;
    if (!load) {
      setLoaded(true);
      return;
    }
    load.then((d) => {
      setName(d.name);
      // Each visual's saved request is recompiled from its definition, so the copy a shared link runs is never stale.
      setWidgets(ensureLayouts(d.widgets).map((w) => (w.type === "viz" && w.viz ? { ...w, viz: { ...w.viz, query: compileQuery(w.viz) ?? undefined } } : w)));
      setBackendId(d.id);
      setIsPublic(d.is_public);
      setShareToken(d.share_token);
      setLocked(d.locked);
      setDashCountry(d.country ?? null);
      setDateRangeFrom(d.date_range_from ?? undefined);
      setDateRangeTo(d.date_range_to ?? undefined);
      setThemeKey(d.theme ?? null);
      themeKeyRef.current = d.theme ?? null;
      setLoaded(true);
      skipNextAutoSave.current = true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode.kind, mode.kind === "bespoke" ? mode.id : null]);

  const layout: Layout[] = useMemo(
    () =>
      widgets
        .filter((w) => w.layout)
        .map((w) => ({ i: w.id, x: w.layout!.x, y: w.layout!.y, w: w.layout!.w, h: w.layout!.h, static: locked || !!w.locked })),
    [widgets, locked]
  );

  function handleLayoutChange(next: Layout[]) {
    setWidgets((ws) =>
      ws.map((w) => {
        const item = next.find((l) => l.i === w.id);
        return item ? { ...w, layout: { x: item.x, y: item.y, w: item.w, h: item.h } } : w;
      })
    );
  }

  function addWidget() {
    const { w: itemW, h: itemH } = SIZE_DEFAULTS[draftSize];
    const maxY = widgets.reduce((m, w) => Math.max(m, (w.layout?.y ?? 0) + (w.layout?.h ?? 0)), 0);
    const supportsBreakdown = draftType === "bar" || draftType === "line";
    const widget: DashboardWidget = {
      id: crypto.randomUUID(),
      type: draftType,
      title: draftType === "decomposition" ? "Decomposition tree" : draftType === "poi" ? "Point of interest: decomposition" : draftType === "victims" ? "Women, men and children killed" : `${draftType === "stat" ? "" : `${draftType[0].toUpperCase()}${draftType.slice(1)}: `}${fieldLabel(draftField)}`,
      label: draftLabel || undefined,
      dataField: draftType === "map" || draftType === "victims" || draftType === "poi" || draftType === "decomposition" ? undefined : draftField,
      ...(draftType === "poi" ? { poiView: "decomposition" as const } : {}),
      secondaryField: supportsBreakdown ? draftSecondaryField : undefined,
      size: draftSize,
      showDataLabels: draftDataLabels,
      color: draftColor,
      palette: draftPalette.length > 0 ? draftPalette : undefined,
      showLegend: draftLegend,
      topN: draftTopN,
      layout: { x: 0, y: maxY, w: itemW, h: itemH },
    };
    setWidgets((w) => [...w, widget]);
    resetDraft();
  }

  function resetDraft() {
    setAddingWidget(false);
    setDraftType("bar");
    setDraftField("by_sector");
    setDraftSize("medium");
    setDraftLabel("");
    setDraftDataLabels(false);
    setDraftColor(undefined);
    setDraftPalette([]);
    setDraftLegend(false);
    setDraftTopN(undefined);
    setDraftSecondaryField(undefined);
  }

  function updateWidget(id: string, patch: Partial<DashboardWidget>) {
    setWidgets((ws) => ws.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  }

  /** A visual from the builder: added at the bottom, or swapped in for the one being changed. */
  function saveViz(out: { title: string; label?: string; viz: VizSpec; size: { w: number; h: number } }) {
    const editingId = vizBuilder?.id;
    if (editingId) {
      updateWidget(editingId, { title: out.title, label: out.label, viz: out.viz });
    } else {
      const maxY = widgets.reduce((m, w) => Math.max(m, (w.layout?.y ?? 0) + (w.layout?.h ?? 0)), 0);
      setWidgets((ws) => [...ws, { id: crypto.randomUUID(), type: "viz", title: out.title, label: out.label, size: "medium", viz: out.viz, layout: { x: 0, y: maxY, w: out.size.w, h: out.size.h } }]);
    }
    setVizBuilder(null);
  }

  /** Saved at once, like the date range: the whole dashboard visibly changes, so it should not wait on the autosave. */
  async function updateTheme(key: string) {
    const next = key === "classic" ? null : key;
    setThemeKey(next);
    themeKeyRef.current = next;
    setThemeMenuOpen(false);
    if (backendId) await api.updateCustomDashboard(backendId, { theme: next });
  }

  useEffect(() => {
    if (!themeMenuOpen) return;
    function close(e: MouseEvent) {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) setThemeMenuOpen(false);
    }
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [themeMenuOpen]);

  const theme = themeFor(themeKey);
  // The dashboard's own category filters, in the form the visuals' queries take.
  const vizExternalFilters: VizFilter[] = useMemo(
    () =>
      Object.entries(dataFilters)
        .filter(([, v]) => !!v)
        .map(([field, v]) => ({ field, op: "in" as const, values: [v as string] })),
    [dataFilters]
  );

  function removeWidget(id: string) {
    const gone = widgets.find((x) => x.id === id);
    if (!window.confirm(`Remove “${gone?.title || "this chart"}” from the dashboard?\n\nIts layout is kept in History, so it can be brought back.`)) return;
    setWidgets((w) => w.filter((x) => x.id !== id));
  }

  // History: the dashboard as it stood before each removal, kept on the server.
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<DashboardVersion[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  async function openHistory() {
    if (!backendId) return;
    setHistoryOpen(true);
    setHistoryError(null);
    setVersions(null);
    try {
      setVersions(await api.listDashboardVersions(backendId));
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "The history could not be loaded.");
      setVersions([]);
    }
  }
  async function restoreVersion(v: DashboardVersion) {
    if (!backendId) return;
    const when = new Date(v.saved_at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    if (!window.confirm(`Put the dashboard back to how it was on ${when}?\n\nWhat it looks like now is kept in History too.`)) return;
    try {
      const restored = await api.restoreDashboardVersion(backendId, v.id);
      setWidgets(restored.widgets);
      setHistoryOpen(false);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "The dashboard could not be restored.");
    }
  }
  function renameWidget(id: string, title: string) {
    setWidgets((w) => w.map((x) => (x.id === id ? { ...x, title } : x)));
  }

  async function save() {
    setSaveStatus("saving");
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    try {
      if (backendId) {
        await api.updateCustomDashboard(backendId, { name, widgets });
      } else {
        const created = await api.createCustomDashboard(name, widgets);
        // A look chosen before the first save is saved with it.
        if (themeKeyRef.current) await api.updateCustomDashboard(created.id, { theme: themeKeyRef.current });
        setBackendId(created.id);
        onSavedNew?.(created.id);
      }
      setSaveStatus("saved");
      setSaveErrorDetail(null);
      setDirty(false);
    } catch (err) {
      // Surfaced, not swallowed — a silent failure here is exactly what made
      // edits look saved (the widget itself updates instantly either way)
      // while nothing had actually reached the server. The specific message
      // (not just "it failed") is what makes this actually diagnosable
      // in-app instead of needing DevTools every time.
      setSaveStatus("error");
      setSaveErrorDetail(err instanceof ApiError ? err.message : "Couldn't reach the server. Check your connection and try again.");
    }
  }

  // Every edit — dragging, resizing, adding/removing/renaming a widget, or
  // changing a widget's settings in its popover — updates `widgets` here,
  // which now saves itself a beat later. There is no separate "did you
  // remember to click Save" step for this to fail silently against; the
  // manual Save button below still exists for an immediate, explicit save,
  // but it's a convenience, not a requirement.
  useEffect(() => {
    if (!loaded || locked) return;
    if (skipNextAutoSave.current) {
      skipNextAutoSave.current = false;
      return;
    }
    setSaveStatus("idle");
    setDirty(true);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      save();
    }, 900);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgets, name, loaded, locked]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  // Covers closing the tab, refreshing, or typing a new URL — anything
  // that isn't a click inside this app (that's handled separately by
  // guardedBack below, since beforeunload can't intercept in-app navigation).
  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  function guardedBack() {
    if (dirty && !window.confirm("You have unsaved changes. Leave without saving?")) return;
    onBack?.();
  }

  async function toggleShare() {
    if (!backendId) await save();
    if (!backendId) return;
    try {
      if (!isPublic) {
        if (!window.confirm("Anyone with this link can view the dashboard without signing in. Share it only with people entitled to see it. The link stays live until you turn sharing off.\n\nCreate the public link?")) return;
      } else if (!window.confirm("Turn off sharing? The current link stops working for good.")) {
        return;
      }
      const updated = await api.updateCustomDashboard(backendId, { is_public: !isPublic });
      setIsPublic(updated.is_public);
      setShareToken(updated.share_token);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Couldn't change sharing.");
    }
  }

  function copyShareLink() {
    if (!shareToken) return;
    const url = `${window.location.origin}/shared/${shareToken}`;
    navigator.clipboard.writeText(url).then(() => {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    });
  }

  async function toggleLock() {
    if (!locked) {
      // Locking is "I'm done editing" — make sure what gets locked is
      // actually what's on screen, not a stale saved copy from before the
      // last drag/resize/edit.
      await save();
    }
    if (!backendId) return;
    const updated = await api.updateCustomDashboard(backendId, { locked: !locked });
    setLocked(updated.locked);
  }

  /** Persists immediately rather than waiting for the debounced auto-save —
   *  a date range is exactly the kind of setting where "I picked a date and
   *  nothing visibly happened yet" would be confusing, and every widget's
   *  data already refetches the moment local state changes regardless. */
  async function updateDateRange(from: string | undefined, to: string | undefined) {
    setDateRangeFrom(from);
    setDateRangeTo(to);
    if (!backendId) return;
    await api.updateCustomDashboard(backendId, { date_range_from: from ?? null, date_range_to: to ?? null });
  }

  const filterPanelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!filterPanelOpen) return;
    function handlePointerDown(e: MouseEvent) {
      if (filterPanelRef.current && !filterPanelRef.current.contains(e.target as Node)) setFilterPanelOpen(false);
    }
    window.addEventListener("mousedown", handlePointerDown);
    return () => window.removeEventListener("mousedown", handlePointerDown);
  }, [filterPanelOpen]);

  const located = useMemo(() => incidents.filter((i) => i.latitude != null && i.longitude != null) as unknown as MapIncidentRow[], [incidents]);

  const activeFilterCount = (dateRangeFrom ? 1 : 0) + (dateRangeTo ? 1 : 0) + Object.values(categoryFilters).filter(Boolean).length;

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 24px", borderBottom: "1px solid var(--border-soft)", flexWrap: "wrap" }}>
        {onBack && (
          <button onClick={guardedBack} style={secondaryBtnStyle}>
            ← All dashboards
          </button>
        )}
        {locked ? (
          <div style={{ fontSize: 15, fontWeight: 700, flex: 1, minWidth: 160, display: "flex", alignItems: "center", gap: 6 }}>
            🔒 {name}
          </div>
        ) : (
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ fontSize: 15, fontWeight: 700, border: "none", background: "transparent", color: "var(--text-primary)", flex: 1, minWidth: 160 }}
          />
        )}
        {!locked && <SaveStatusIndicator status={saveStatus} errorDetail={saveErrorDetail} onRetry={save} />}
        {(dateRangeFrom || dateRangeTo) && !toolsOpen && (
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{dateRangeFrom ?? "…"} → {dateRangeTo ?? "today"}</span>
        )}
        <button
          type="button"
          onClick={() => setToolsOpen((v) => !v)}
          aria-expanded={toolsOpen}
          title="Period, filters, add widgets, look, save, share and download"
          style={{ ...secondaryBtnStyle, background: toolsOpen ? "var(--signal-dim)" : undefined, borderColor: toolsOpen ? "var(--signal)" : undefined }}
        >
          {toolsOpen ? "Hide tools ▴" : "⚙ Tools ▾"}
        </button>
        {toolsOpen && (
        <div style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {extraTools}
        {!locked && <PeriodBar from={dateRangeFrom} to={dateRangeTo} onChange={updateDateRange} />}
        {!locked && (
          <div ref={filterPanelRef} style={{ position: "relative" }}>
            <button
              onClick={() => setFilterPanelOpen((v) => !v)}
              style={{
                ...secondaryBtnStyle,
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: filterPanelOpen || activeFilterCount > 0 ? "var(--signal-dim)" : undefined,
                borderColor: filterPanelOpen || activeFilterCount > 0 ? "var(--signal)" : undefined,
              }}
            >
              Filter
              {activeFilterCount > 0 && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    minWidth: 16,
                    height: 16,
                    padding: "0 4px",
                    borderRadius: 999,
                    background: "var(--signal)",
                    color: "var(--panel)",
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                >
                  {activeFilterCount}
                </span>
              )}
            </button>

            {filterPanelOpen && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 6px)",
                  left: 0,
                  zIndex: 1000,
                  width: 320,
                  maxHeight: "70vh",
                  overflowY: "auto",
                  background: "var(--panel)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  padding: 14,
                  boxShadow: "0 8px 24px rgba(19,23,34,0.18)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 10.5, color: "var(--text-faint)" }}>
                  Only affects Incidents-sourced widgets — dataset-sourced widgets have no matching columns to filter by.
                </div>

                <div>
                  <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6, opacity: 0.7 }}>DATE OF OCCURRENCE</div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      type="date"
                      value={dateRangeFrom ?? ""}
                      onChange={(e) => updateDateRange(e.target.value || undefined, dateRangeTo)}
                      style={{ ...secondaryBtnStyle, flex: 1, padding: "6px 8px", fontSize: 12 }}
                    />
                    <input
                      type="date"
                      value={dateRangeTo ?? ""}
                      onChange={(e) => updateDateRange(dateRangeFrom, e.target.value || undefined)}
                      style={{ ...secondaryBtnStyle, flex: 1, padding: "6px 8px", fontSize: 12 }}
                    />
                  </div>
                </div>

                {filterOptions && (
                  <>
                    <div>
                      <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6, opacity: 0.7 }}>LOCATION</div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {(["country", "province", "county", "district", "city", "suburb"] as const).filter((f) => !(dashCountry && f === "country")).map((field) => (
                          <DashboardFilterSelect
                            key={field}
                            label={PIVOT_FIELD_LABELS[field] ?? field}
                            value={categoryFilters[field]}
                            options={filterOptions[field]}
                            onChange={(v) => setCategoryFilters((f) => ({ ...f, [field]: v }))}
                          />
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6, opacity: 0.7 }}>CATEGORY</div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {(
                          ["sector", "actor", "tactic", "severity", "operation", "target", "interest_group", "actual_main_victim", "intended_primary_target"] as const
                        ).map((field) => (
                          <DashboardFilterSelect
                            key={field}
                            label={PIVOT_FIELD_LABELS[field] ?? field}
                            value={categoryFilters[field]}
                            options={filterOptions[field]}
                            onChange={(v) => setCategoryFilters((f) => ({ ...f, [field]: v }))}
                          />
                        ))}
                      </div>
                    </div>
                  </>
                )}

                <div style={{ display: "flex", gap: 6 }}>
                  {activeFilterCount > 0 && (
                    <button
                      onClick={() => {
                        updateDateRange(undefined, undefined);
                        setCategoryFilters({});
                      }}
                      style={{ ...secondaryBtnStyle, flex: 1 }}
                    >
                      Clear all
                    </button>
                  )}
                  <button
                    onClick={() => setFilterPanelOpen(false)}
                    style={{ ...secondaryBtnStyle, flex: 1, background: "var(--signal-dim)", borderColor: "var(--signal)", fontWeight: 600 }}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {!locked && (
          <button onClick={() => setVizBuilder({ id: null })} style={{ ...primaryBtnStyle, background: "var(--signal)", color: "#fff" }} title="Build a pivot table or chart from any data: Incidents or any spreadsheet you have uploaded">
            + Add visual
          </button>
        )}
        {!locked && (
          <button
            onClick={() => {
              resetDraft();
              setAddingWidget(true);
            }}
            style={primaryBtnStyle}
            title="The maps, globe, flows and other widgets built for Incidents"
          >
            + Add widget
          </button>
        )}
        {!locked && (
          <div className="vz-themes" ref={themeMenuRef}>
            <button onClick={() => setThemeMenuOpen((v) => !v)} style={secondaryBtnStyle} aria-haspopup="menu" aria-expanded={themeMenuOpen} title="Change the look of the whole dashboard">
              Look: {theme.name} ▾
            </button>
            {themeMenuOpen && (
              <div className="vz-themes__list" role="menu">
                {THEMES.map((t) => (
                  <button key={t.key} type="button" role="menuitem" className={t.key === theme.key ? "is-on" : ""} onClick={() => updateTheme(t.key)}>
                    <span className="vz-themes__swatch" style={{ background: t.surface, borderColor: t.page === t.surface ? t.grid : t.page, borderWidth: 3 }} aria-hidden>
                      {[0.55, 1, 0.7, 0.4].map((h, i) => (
                        <i key={i} style={{ height: `${h * 100}%`, background: t.palette[i] }} />
                      ))}
                    </span>
                    <span>
                      <b>{t.name}</b>
                      <small>{t.blurb}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {!locked && (
          <button onClick={save} disabled={saveStatus === "saving"} style={primaryBtnStyle}>
            Save
          </button>
        )}
        {backendId && (
          <button onClick={openHistory} title="See earlier versions, including charts that were removed" style={secondaryBtnStyle}>
            History
          </button>
        )}
        {historyOpen && (
          <div role="presentation" onClick={() => setHistoryOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.35)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div role="dialog" aria-label="Dashboard history" onClick={(e) => e.stopPropagation()} style={{ background: "var(--panel, #fff)", color: "var(--text-primary, #111)", borderRadius: 10, padding: 18, width: "min(520px, 100%)", maxHeight: "80vh", overflow: "auto", boxShadow: "0 12px 40px rgba(0,0,0,.25)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <strong style={{ fontSize: 16 }}>History</strong>
                <button onClick={() => setHistoryOpen(false)} style={secondaryBtnStyle}>Close</button>
              </div>
              <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--text-muted, #666)" }}>
                Each time a chart is removed, the dashboard as it was before is kept here. Restoring puts that version back, and keeps what is there now in History too.
              </p>
              {historyError && <p role="alert" style={{ color: "var(--critical, #b91c1c)", fontSize: 13 }}>{historyError}</p>}
              {versions === null && <p style={{ fontSize: 13 }}>Loading…</p>}
              {versions && versions.length === 0 && !historyError && <p style={{ fontSize: 13 }}>No earlier versions yet. Versions are kept from the next time a chart is removed.</p>}
              {versions?.map((v) => (
                <div key={v.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, borderTop: "1px solid var(--border, #e5e5e5)", padding: "10px 0" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{new Date(v.saved_at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</div>
                    <div style={{ fontSize: 12, color: "var(--text-muted, #666)", overflowWrap: "anywhere" }}>{v.reason ?? "Saved"} · {v.widget_count} charts</div>
                  </div>
                  <button onClick={() => restoreVersion(v)} disabled={locked} title={locked ? "Unlock the dashboard to restore" : undefined} style={secondaryBtnStyle}>Restore</button>
                </div>
              ))}
            </div>
          </div>
        )}
        <button onClick={toggleLock} title={locked ? "Unlock to edit again" : "Lock once you're done editing, to prevent accidental changes"} style={locked ? liveBtnStyle : secondaryBtnStyle}>
          {locked ? "🔒 Locked — click to unlock" : "🔓 Lock dashboard"}
        </button>
        {!locked && (caps.canSharePublicly || isPublic) && !caps.viewer && (
          <button onClick={toggleShare} style={isPublic ? liveBtnStyle : secondaryBtnStyle} title={isPublic ? "Click to turn off sharing" : undefined}>
            {isPublic ? "● Shared (public link)" : "Create public link"}
          </button>
        )}
        {isPublic && shareToken && (
          <button onClick={copyShareLink} style={secondaryBtnStyle}>
            {linkCopied ? "Copied!" : "Copy link"}
          </button>
        )}
        <button onClick={downloadDashboardImage} disabled={downloadingImage} style={secondaryBtnStyle}>
          {downloadingImage ? "Capturing…" : "⭳ Download as image"}
        </button>
        <button onClick={downloadDashboardGif} disabled={!!gifProgress} style={secondaryBtnStyle}>
          {gifProgress
            ? gifProgress.phase === "capturing"
              ? `Capturing ${gifProgress.current}/${gifProgress.total}…`
              : `Encoding ${Math.round(gifProgress.current * 100)}%…`
            : "⭳ Download as GIF"}
        </button>
        {gifError && <div style={{ fontSize: 11, color: "var(--critical)", alignSelf: "center" }}>{gifError}</div>}
        </div>
        )}
      </div>

      {addingWidget && (
        <div style={{ padding: "14px 24px", borderBottom: "1px solid var(--border-soft)", display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", background: "var(--panel-raised)" }}>
          <div className="eyebrow" style={{ width: "100%", marginBottom: -4 }}>NEW WIDGET</div>
          <div>
            <div className="eyebrow" style={{ marginBottom: 4 }}>TYPE</div>
            <select
              value={draftType}
              onChange={(e) => {
                const newType = e.target.value as WidgetType;
                setDraftType(newType);
                if (FIELDS_FOR_TYPE[newType].length > 0 && !FIELDS_FOR_TYPE[newType].includes(draftField)) {
                  setDraftField(FIELDS_FOR_TYPE[newType][0]);
                }
              }}
              style={selectStyle}
            >
              {WIDGET_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          {draftType === "poi" && <div style={{ fontSize: 12, color: "var(--text-muted)", maxWidth: 260 }}>Choose the point, the view (decomposition, rings, map, trend…) and the period on the widget once added.</div>}
          {draftType === "decomposition" && <div style={{ fontSize: 12, color: "var(--text-muted)", maxWidth: 280 }}>Once added, press + on the tree to choose what to break incidents down by, level by level.</div>}
          {draftType !== "map" && draftType !== "poi" && draftType !== "decomposition" && (
            <div>
              <div className="eyebrow" style={{ marginBottom: 4 }}>DATA</div>
              <select value={draftField} onChange={(e) => setDraftField(e.target.value as WidgetDataField)} style={selectStyle}>
                {FIELDS_FOR_TYPE[draftType].map((f) => (
                  <option key={f} value={f}>
                    {fieldLabel(f)}
                  </option>
                ))}
              </select>
            </div>
          )}
          {(draftType === "bar" || draftType === "line") && (
            <div>
              <div className="eyebrow" style={{ marginBottom: 4 }}>BREAK DOWN BY (OPTIONAL)</div>
              <select
                value={draftSecondaryField ?? ""}
                onChange={(e) => setDraftSecondaryField(e.target.value ? (e.target.value as PivotableField) : undefined)}
                style={selectStyle}
              >
                <option value="">None</option>
                {PIVOTABLE_FIELD_OPTIONS.filter((f) => f !== DATA_FIELD_TO_COLUMN[draftField]).map((f) => (
                  <option key={f} value={f}>
                    {PIVOT_FIELD_LABELS[f]}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <div className="eyebrow" style={{ marginBottom: 4 }}>STARTING SIZE</div>
            <select value={draftSize} onChange={(e) => setDraftSize(e.target.value as DashboardWidget["size"])} style={selectStyle}>
              <option value="small">Small</option>
              <option value="medium">Medium</option>
              <option value="large">Large</option>
            </select>
          </div>
          <div>
            <div className="eyebrow" style={{ marginBottom: 4 }}>{draftType === "bar" || draftType === "pie" ? "FALLBACK COLOR" : "COLOR"}</div>
            <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
              {COLOR_SWATCHES.map((c) => (
                <button
                  key={c}
                  onClick={() => setDraftColor(c)}
                  title={c}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 5,
                    background: c,
                    border: draftColor === c ? "2px solid var(--text-primary)" : "1px solid var(--border)",
                    cursor: "pointer",
                    padding: 0,
                  }}
                />
              ))}
              <input
                type="color"
                value={draftColor ?? "#0d9488"}
                onChange={(e) => setDraftColor(e.target.value)}
                title="Custom color"
                style={{ width: 22, height: 22, padding: 0, border: "none", background: "none", cursor: "pointer" }}
              />
              {draftColor && (
                <button onClick={() => setDraftColor(undefined)} title="Reset to default" style={miniResetStyle}>
                  ×
                </button>
              )}
            </div>
          </div>
          {(draftType === "bar" || draftType === "pie") && (
            <div style={{ width: "100%" }}>
              <div className="eyebrow" style={{ marginBottom: 4 }}>THEME — PER-CATEGORY PALETTE (OPTIONAL, OVERRIDES FALLBACK COLOR)</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                {PRESET_THEMES.map((theme) => (
                  <button
                    key={theme.name}
                    onClick={() => setDraftPalette(theme.colors)}
                    title={theme.name}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "4px 8px",
                      borderRadius: 6,
                      border: `1px solid ${JSON.stringify(draftPalette) === JSON.stringify(theme.colors) ? "var(--signal)" : "var(--border)"}`,
                      background: "var(--panel)",
                      cursor: "pointer",
                    }}
                  >
                    <span style={{ display: "flex" }}>
                      {theme.colors.slice(0, 5).map((c, i) => (
                        <span key={i} style={{ width: 10, height: 10, borderRadius: "50%", background: c, marginLeft: i > 0 ? -3 : 0, border: "1px solid var(--panel)" }} />
                      ))}
                    </span>
                    <span style={{ fontSize: 11 }}>{theme.name}</span>
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
                {draftPalette.map((c, idx) => (
                  <span key={idx} style={{ position: "relative", display: "inline-flex" }}>
                    <input
                      type="color"
                      value={c}
                      onChange={(e) => setDraftPalette((p) => p.map((x, i) => (i === idx ? e.target.value : x)))}
                      title={`Color ${idx + 1} — click to change`}
                      style={{ width: 22, height: 22, padding: 0, border: "1px solid var(--border)", borderRadius: 4, cursor: "pointer" }}
                    />
                    <button
                      onClick={() => setDraftPalette((p) => p.filter((_, i) => i !== idx))}
                      title="Remove this color"
                      style={{
                        position: "absolute",
                        top: -6,
                        right: -6,
                        width: 14,
                        height: 14,
                        lineHeight: "12px",
                        fontSize: 10,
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
                  onClick={() => setDraftPalette((p) => [...p, PRESET_THEMES[0].colors[p.length % PRESET_THEMES[0].colors.length]])}
                  title="Add a color to this palette — no limit"
                  style={{ ...miniResetStyle, width: 22, height: 22, fontSize: 14, color: "var(--signal)" }}
                >
                  +
                </button>
                {draftPalette.length > 0 && (
                  <button onClick={() => setDraftPalette([])} style={{ fontSize: 10.5, color: "var(--text-muted)", background: "none", border: "none", cursor: "pointer" }}>
                    Clear palette
                  </button>
                )}
              </div>
            </div>
          )}
          {(draftType === "bar" || draftType === "pie") && (
            <div>
              <div className="eyebrow" style={{ marginBottom: 4 }}>TOP N (SCALE)</div>
              <input
                type="number"
                min={1}
                max={20}
                value={draftTopN ?? ""}
                onChange={(e) => setDraftTopN(e.target.value ? Number(e.target.value) : undefined)}
                placeholder="All"
                style={{ ...selectStyle, width: 64 }}
              />
            </div>
          )}
          <div style={{ flex: 1, minWidth: 160 }}>
            <div className="eyebrow" style={{ marginBottom: 4 }}>LABEL / CAPTION (OPTIONAL)</div>
            <input
              value={draftLabel}
              onChange={(e) => setDraftLabel(e.target.value)}
              placeholder="e.g. source, note, date range…"
              style={{ ...selectStyle, width: "100%" }}
            />
          </div>
          {(draftType === "bar" || draftType === "line" || draftType === "pie") && (
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-muted)" }}>
              <input type="checkbox" checked={draftLegend} onChange={(e) => setDraftLegend(e.target.checked)} />
              Show legend
            </label>
          )}
          {(draftType === "bar" || draftType === "pie") && (
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-muted)" }}>
              <input type="checkbox" checked={draftDataLabels} onChange={(e) => setDraftDataLabels(e.target.checked)} />
              Show values on chart
            </label>
          )}
          <button onClick={addWidget} style={primaryBtnStyle}>
            Add
          </button>
          <button onClick={resetDraft} style={secondaryBtnStyle}>
            Cancel
          </button>
        </div>
      )}

      {Object.entries(categoryFilters).some(([, v]) => v) && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: "8px 24px", borderBottom: "1px solid var(--border-soft)" }}>
          <span style={{ fontSize: 11, color: "var(--text-faint)" }}>Filtered by:</span>
          {(Object.entries(categoryFilters) as [PivotableField, string | undefined][])
            .filter(([, v]) => v)
            .map(([field, value]) => (
              <span
                key={field}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  padding: "3px 6px 3px 10px",
                  borderRadius: 999,
                  background: "var(--signal-dim)",
                  border: "1px solid var(--signal)",
                }}
              >
                {PIVOT_FIELD_LABELS[field]}: {value}
                <button
                  onClick={() => setCategoryFilters((f) => ({ ...f, [field]: undefined }))}
                  title={`Remove ${PIVOT_FIELD_LABELS[field]} filter`}
                  style={{ background: "transparent", border: "none", color: "var(--text-primary)", cursor: "pointer", fontSize: 13, padding: 0, lineHeight: 1 }}
                >
                  ×
                </button>
              </span>
            ))}
          <button onClick={() => setCategoryFilters({})} style={{ ...secondaryBtnStyle, fontSize: 11.5, padding: "3px 8px" }}>
            Clear all
          </button>
        </div>
      )}

      <VizProvider mode="edit" theme={theme} dateFrom={dateRangeFrom} dateTo={dateRangeTo} external={vizExternalFilters}>
      <VizSelectionStrip />
      <div ref={dashboardCaptureRef} data-viz-theme={theme.key} style={{ flex: 1, overflowY: "auto", padding: 24, ...themeStyle(theme) }}>
        {!loaded || !stats ? (
          <div style={{ color: "var(--text-muted)", fontSize: 13 }}>Loading…</div>
        ) : widgets.length === 0 ? (
          <div className="panel" style={{ padding: "40px 24px", textAlign: "center", color: "var(--text-muted)", fontSize: 13.5 }}>
            Nothing here yet. “+ Add visual” builds a pivot table or chart from any data — Incidents, or any spreadsheet uploaded under Datasets. “+ Add widget” has the maps, globe and flow diagrams made for Incidents. Drag a card by its handle to move it and by its corner to resize it.
          </div>
        ) : (
          <ResponsiveGridLayout
            className="layout"
            layout={layout}
            cols={GRID_COLS}
            rowHeight={26}
            margin={[16, 16]}
            onLayoutChange={handleLayoutChange}
            draggableCancel=".no-drag"
            draggableHandle=".widget-drag-handle"
            isDraggable={!locked}
            isResizable={!locked}
          >
            {widgets.map((w) => (
              <div key={w.id}>
                <ErrorBoundary
                  fallback={(error, retry) => (
                    <div
                      className="panel"
                      style={{
                        height: "100%",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                        padding: 16,
                        textAlign: "center",
                      }}
                    >
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--critical)" }}>This widget couldn't load</div>
                      <div style={{ fontSize: 10.5, color: "var(--text-faint)", wordBreak: "break-word" }}>{error.message}</div>
                      <button
                        onClick={retry}
                        style={{
                          fontSize: 11,
                          padding: "4px 10px",
                          background: "transparent",
                          border: "1px solid var(--border)",
                          color: "var(--text-muted)",
                          borderRadius: 5,
                          cursor: "pointer",
                        }}
                      >
                        Try again
                      </button>
                    </div>
                  )}
                >
                  {w.type === "viz" ? (
                    <VizCard
                      widget={w}
                      editable={!locked}
                      onEdit={() => setVizBuilder({ id: w.id })}
                      onRemove={() => removeWidget(w.id)}
                      onRename={(title) => renameWidget(w.id, title)}
                      onToggleLock={() => updateWidget(w.id, { locked: !w.locked })}
                    />
                  ) : (
                  <DashboardWidgetCard
                    widget={w}
                    stats={stats}
                    incidents={w.type === "decomposition" ? (incidents as unknown as MapIncidentRow[]) : located}
                    victimGroups={victimGroups}
                    monthlyGroups={monthlyGroups}
                    crosstabs={crosstabs}
                    breakdowns={breakdowns}
                    valueMaps={valueMaps}
                    dailyBreakdowns={dailyBreakdowns}
                    datasets={datasets}
                    onDatasetCreated={(d) => setDatasets((prev) => [...prev, d])}
                    datasetSummaries={datasetSummaries}
                    activeCrossFilters={effectiveFilters}
                    onCrossFilterHoverStart={locked ? undefined : handleCrossFilterHoverStart}
                    onCrossFilterHoverEnd={locked ? undefined : handleCrossFilterHoverEnd}
                    onCrossFilterClick={locked ? undefined : handleCrossFilterClick}
                    onRemove={locked ? undefined : () => removeWidget(w.id)}
                    onRename={locked ? undefined : (title) => renameWidget(w.id, title)}
                    onUpdate={locked ? undefined : (patch) => updateWidget(w.id, patch)}
                  />
                  )}
                </ErrorBoundary>
              </div>
            ))}
          </ResponsiveGridLayout>
        )}
      </div>
      </VizProvider>
      {vizBuilder && (
        <VizBuilder
          initial={(() => {
            const w = vizBuilder.id ? widgets.find((x) => x.id === vizBuilder.id) : undefined;
            return w?.viz ? { title: w.title, label: w.label, viz: w.viz } : undefined;
          })()}
          datasets={datasets}
          theme={theme}
          dateFrom={dateRangeFrom}
          dateTo={dateRangeTo}
          onSave={saveViz}
          onClose={() => setVizBuilder(null)}
        />
      )}
    </div>
  );
}

/** What has been picked on the visuals (a click on a bar, a slicer choice) and is narrowing the others, with a way to clear each. */
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const PERIOD_PRESETS: { id: string; label: string; range: () => [string | undefined, string | undefined] }[] = [
  { id: "7", label: "7 days", range: () => [ymd(new Date(Date.now() - 6 * 86_400_000)), ymd(new Date())] },
  { id: "30", label: "30 days", range: () => [ymd(new Date(Date.now() - 29 * 86_400_000)), ymd(new Date())] },
  { id: "90", label: "90 days", range: () => [ymd(new Date(Date.now() - 89 * 86_400_000)), ymd(new Date())] },
  { id: "365", label: "12 months", range: () => [ymd(new Date(Date.now() - 364 * 86_400_000)), ymd(new Date())] },
  { id: "ytd", label: "This year", range: () => [`${new Date().getFullYear()}-01-01`, ymd(new Date())] },
  { id: "all", label: "All time", range: () => [undefined, undefined] },
];

/** The period the dashboard covers: quick choices, or any two dates. Saved with the dashboard, so a shared link shows the same period. */
function PeriodBar({ from, to, onChange }: { from?: string; to?: string; onChange: (from: string | undefined, to: string | undefined) => void }) {
  const [custom, setCustom] = useState(false);
  const current = PERIOD_PRESETS.find((p) => {
    const [f, t] = p.range();
    return f === from && t === to;
  })?.id;
  const active = custom || (!current && (from || to)) ? "custom" : current;
  const chip = (on: boolean): React.CSSProperties => ({ padding: "5px 9px", fontSize: 12, borderRadius: 6, cursor: "pointer", border: "1px solid " + (on ? "var(--signal)" : "var(--border)"), background: on ? "var(--signal-dim)" : "transparent", color: "inherit" });
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }} title="The period every figure covers">
      {PERIOD_PRESETS.map((p) => (
        <button key={p.id} type="button" style={chip(active === p.id)} onClick={() => { setCustom(false); const [f, t] = p.range(); void onChange(f, t); }}>{p.label}</button>
      ))}
      <button type="button" style={chip(active === "custom")} onClick={() => setCustom((v) => !v)}>Custom…</button>
      {(custom || active === "custom") && (
        <>
          <input type="date" value={from ?? ""} max={to} onChange={(e) => void onChange(e.target.value || undefined, to)} style={{ padding: "4px 6px", fontSize: 12, borderRadius: 6, border: "1px solid var(--border)", background: "transparent", color: "inherit" }} />
          <span style={{ fontSize: 12, opacity: 0.6 }}>to</span>
          <input type="date" value={to ?? ""} min={from} onChange={(e) => void onChange(from, e.target.value || undefined)} style={{ padding: "4px 6px", fontSize: 12, borderRadius: 6, border: "1px solid var(--border)", background: "transparent", color: "inherit" }} />
        </>
      )}
    </div>
  );
}

function VizSelectionStrip() {
  const { selections, select, clearAll } = useViz();
  if (selections.length === 0) return null;
  return (
    <div className="vz-strip">
      <span>Visuals filtered by</span>
      {selections.map((s) => (
        <button key={s.origin} type="button" className="vz-chip" style={{ maxWidth: 320 }} onClick={() => select(s.origin, null)} title="Click to clear">
          {s.label} ✕
        </button>
      ))}
      {selections.length > 1 && (
        <button type="button" className="vz-link" onClick={clearAll}>
          Clear all
        </button>
      )}
    </div>
  );
}

/** Shows the actual, current persistence state — not just "there's a Save
 *  button somewhere, hope you remember it." Idle right after loading reads as
 *  "saved" (there's nothing unsaved yet); a real failure stays visible with a
 *  retry rather than silently reverting to looking fine. */
function SaveStatusIndicator({
  status,
  errorDetail,
  onRetry,
}: {
  status: "idle" | "saving" | "saved" | "error";
  errorDetail: string | null;
  onRetry: () => void;
}) {
  if (status === "error") {
    return (
      <button
        onClick={onRetry}
        style={{ ...secondaryBtnStyle, color: "var(--critical)", borderColor: "var(--critical)" }}
        title={errorDetail ? `Save failed: ${errorDetail} — click to retry` : "Click to retry saving"}
      >
        ⚠ Save failed — retry
      </button>
    );
  }
  if (status === "saving") {
    return <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Saving…</span>;
  }
  if (status === "idle") {
    return <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Unsaved changes…</span>;
  }
  return <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>✓ All changes saved</span>;
}

const primaryBtnStyle: React.CSSProperties = {
  padding: "8px 14px",
  background: "var(--signal-dim)",
  border: "1px solid var(--signal)",
  color: "var(--text-primary)",
  borderRadius: 6,
  cursor: "pointer",
  fontWeight: 600,
  fontSize: 13,
};

function DashboardFilterSelect({ label, value, options, onChange }: { label: string; value?: string; options?: string[]; onChange: (v: string | undefined) => void }) {
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || undefined)}
      style={{ fontSize: 12, padding: "6px 8px", borderRadius: 5, border: "1px solid var(--border)", background: "var(--panel)", color: "var(--text-primary)", width: "100%" }}
    >
      <option value="">{label}: All</option>
      {(options ?? []).map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

const secondaryBtnStyle: React.CSSProperties = {
  padding: "8px 14px",
  background: "var(--panel)",
  border: "1px solid var(--border)",
  color: "var(--text-primary)",
  borderRadius: 6,
  cursor: "pointer",
  fontSize: 13,
};

const liveBtnStyle: React.CSSProperties = {
  padding: "8px 14px",
  background: "color-mix(in srgb, var(--signal) 14%, transparent)",
  border: "1px solid var(--signal)",
  color: "var(--signal)",
  borderRadius: 6,
  cursor: "pointer",
  fontWeight: 600,
  fontSize: 13,
};

const selectStyle: React.CSSProperties = {
  fontSize: 12.5,
  padding: "6px 8px",
  borderRadius: 5,
  border: "1px solid var(--border)",
  background: "var(--panel)",
  color: "var(--text-primary)",
};

const miniResetStyle: React.CSSProperties = {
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
