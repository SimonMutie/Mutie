import { useEffect, useState } from "react";
import { fieldOptions, loadCodebook, type Codebook } from "../lib/incidentCodebook";

/** Codebook filters for incident maps: Sector → Operation → Tactic, Actor (from the register) and attribution. */
export interface CodebookFilterValues {
  sector_code?: string;
  operation_code?: string;
  tactic_code?: string;
  actor_code?: string;
  attribution_confidence?: string;
}

export default function CodebookFilters({ value, onChange, selectStyle }: { value: CodebookFilterValues; onChange: (patch: CodebookFilterValues) => void; selectStyle: React.CSSProperties }) {
  const [cb, setCb] = useState<Codebook | null>(null);
  useEffect(() => {
    loadCodebook().then(setCb).catch(() => {});
  }, []);
  if (!cb) return null;

  const ops = cb.operations.filter((o) => !value.sector_code || o.sector === value.sector_code);
  const op = cb.operations.find((o) => o.code === value.operation_code);
  const sectorName = (code: string) => cb.sectors.find((s) => s.code === code)?.name ?? code;
  const actorSectors = value.sector_code ? [value.sector_code] : cb.sectors.map((s) => s.code);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <select
        value={value.sector_code ?? ""}
        onChange={(e) => onChange({ sector_code: e.target.value || undefined, operation_code: undefined, tactic_code: undefined, actor_code: undefined })}
        style={selectStyle}
      >
        <option value="">Sector: All</option>
        {cb.sectors.map((s) => (
          <option key={s.code} value={s.code}>
            {s.name}
          </option>
        ))}
      </select>
      <select value={value.operation_code ?? ""} onChange={(e) => onChange({ operation_code: e.target.value || undefined, tactic_code: undefined })} style={selectStyle}>
        <option value="">Operation: All</option>
        {ops.map((o) => (
          <option key={o.code} value={o.code}>
            {value.sector_code ? o.name : `${sectorName(o.sector)} › ${o.name}`}
          </option>
        ))}
      </select>
      <select value={value.tactic_code ?? ""} onChange={(e) => onChange({ tactic_code: e.target.value || undefined })} style={selectStyle} disabled={!op}>
        <option value="">{op ? "Tactic: All" : "Tactic: choose an operation"}</option>
        {(op?.tactics ?? []).map((t) => (
          <option key={t.code} value={t.code}>
            {t.name}
          </option>
        ))}
      </select>
      <select value={value.actor_code ?? ""} onChange={(e) => onChange({ actor_code: e.target.value || undefined })} style={selectStyle}>
        <option value="">Actor: All</option>
        {actorSectors.map((sc) => (
          <optgroup key={sc} label={sectorName(sc)}>
            {cb.actors
              .filter((a) => a.sector === sc)
              .map((a) => (
                <option key={a.code} value={a.code}>
                  {a.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <select value={value.attribution_confidence ?? ""} onChange={(e) => onChange({ attribution_confidence: e.target.value || undefined })} style={selectStyle}>
        <option value="">Attribution: All</option>
        {fieldOptions(cb, "Attribution confidence").map((f) => (
          <option key={f.value} value={f.value}>
            {f.value}
          </option>
        ))}
      </select>
    </div>
  );
}
