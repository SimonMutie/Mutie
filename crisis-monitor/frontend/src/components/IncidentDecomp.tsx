import { useMemo } from "react";
import type { DashboardWidget } from "../api";
import DecompTree, { type DecompDim, type DecompMeasure } from "./DecompTree";
import { useVizTheme } from "./viz/context";

/**
 * The decomposition tree as a dashboard widget over the dashboard's incidents (entered by hand, uploaded or pushed
 * from the daily review): press + at any tip to break it down by country, province, town, actor, tactic, sector,
 * severity, target, year or month; the measure can be incidents, killed, injured or NGO staff kidnapped. The path is
 * saved with the widget.
 */

export type DecompRow = Record<string, unknown>;
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v: unknown) => (v == null ? null : String(v));

/** The day an incident happened, from the date text as entered (year first, or day first as across the region). */
function day(v: unknown): string | null {
  const s = (str(v) ?? "").trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
  if (m) {
    let [a, b] = [+m[1], +m[2]];
    if (b > 12 && a <= 12) [a, b] = [b, a];
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    return `${y}-${String(b).padStart(2, "0")}`;
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 7);
}

const DIMS: DecompDim<DecompRow>[] = [
  { key: "country", label: "Country", get: (r) => str(r.country) },
  { key: "province", label: "Province / state", get: (r) => str(r.province) },
  { key: "city", label: "Town", get: (r) => str(r.city) },
  { key: "actor", label: "Actor", get: (r) => str(r.actor) },
  { key: "tactic", label: "Tactic / category", get: (r) => str(r.tactic) },
  { key: "sector", label: "Sector", get: (r) => str(r.sector) },
  { key: "severity", label: "Severity", get: (r) => str(r.severity) },
  { key: "target", label: "Target", get: (r) => str(r.target) },
  { key: "interest_group", label: "Interest group", get: (r) => str(r.interest_group) },
  { key: "operation", label: "Operation", get: (r) => str(r.operation) },
  { key: "year", label: "Year", get: (r) => day(r.occurred_date)?.slice(0, 4), order: "natural" },
  { key: "month", label: "Month", get: (r) => day(r.occurred_date), order: "natural" },
];
const MEASURES: DecompMeasure<DecompRow>[] = [
  { key: "n", label: "Incidents", unit: "incidents", value: () => 1 },
  { key: "deaths", label: "Killed", unit: "killed", value: (r) => n(r.civilian_death_child) + n(r.civilian_death_female) + n(r.civilian_death_male) + n(r.civilian_death_unknown) },
  { key: "injured", label: "Injured", unit: "injured", value: (r) => n(r.civilian_injury_female) + n(r.civilian_injury_male) + n(r.civilian_injury_unknown) },
  { key: "kidnap", label: "NGO staff kidnapped", unit: "kidnapped", value: (r) => n(r.kidnappings_ngo) },
];

export default function IncidentDecomp({ rows, widget, onUpdate }: { rows: DecompRow[]; widget: DashboardWidget; onUpdate?: (p: Partial<DashboardWidget>) => void }) {
  const t = useVizTheme();
  const path = useMemo(() => widget.decompPath ?? { dims: ["country", "tactic"], picks: [], measure: "n" }, [widget.decompPath]);
  if (!rows.length) return <div style={{ padding: 20, color: "var(--text-muted)", fontSize: 13 }}>Loading the incidents…</div>;
  const m = path.measure ?? "n";
  return (
    <div style={{ height: "100%", overflow: "auto" }}>
      <DecompTree
        rows={rows}
        dims={DIMS}
        measures={MEASURES}
        path={path}
        onPathChange={onUpdate ? (p) => onUpdate({ decompPath: p }) : undefined}
        secondMeasure={m === "n" ? "deaths" : "n"}
        rootLabel="All incidents"
        theme={{ ink: t.ink, muted: t.muted, surface: t.surface, border: t.grid, accent: t.accent, palette: t.palette, font: t.font }}
      />
    </div>
  );
}
