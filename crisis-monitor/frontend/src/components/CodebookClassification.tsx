import { useEffect, useMemo, useState } from "react";
import type { IncidentRow } from "../api";
import { fieldOptions, findTactic, loadCodebook, type Codebook } from "../lib/incidentCodebook";

/**
 * The Classification block of the incident form, driven by the Afrilens incident codebook: Sector → Operation → Tactic
 * as linked dropdowns (choosing a tactic writes all three names and its code), the actor checked against the actor
 * register, and the codebook's own fields (actor size, attribution confidence, severity, territorial change direction).
 * An incident still in the older labels shows them, and is recoded as soon as a tactic is picked.
 */
interface Props {
  value: IncidentRow;
  onChange: (patch: Partial<IncidentRow>) => void;
  labelStyle: React.CSSProperties;
  inputStyle: React.CSSProperties;
}

const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();

export default function CodebookClassification({ value, onChange, labelStyle, inputStyle }: Props) {
  const [cb, setCb] = useState<Codebook | null>(null);
  const [failed, setFailed] = useState(false);
  const [sector, setSector] = useState<string>("");
  const [opCode, setOpCode] = useState<string>("");

  useEffect(() => {
    loadCodebook().then(setCb).catch(() => setFailed(true));
  }, []);

  // Where the incident sits now: its tactic code, else its names if they are codebook names.
  const current = useMemo(() => {
    if (!cb) return null;
    const byCode = findTactic(cb, value.tactic_code);
    if (byCode) return byCode;
    const sec = cb.sectors.find((s) => fold(s.name) === fold(value.sector ?? "") || s.code === value.sector);
    const op = sec && cb.operations.find((o) => o.sector === sec.code && fold(o.name) === fold(value.operation ?? ""));
    const t = op && op.tactics.find((x) => fold(x.name) === fold(value.tactic ?? ""));
    return op && t ? { op, tactic: t } : null;
  }, [cb, value.tactic_code, value.sector, value.operation, value.tactic]);

  useEffect(() => {
    if (current) {
      setSector(current.op.sector);
      setOpCode(current.op.code);
    }
  }, [current]);

  const actorIndex = useMemo(() => {
    const m = new Map<string, Codebook["actors"][number]>();
    for (const a of cb?.actors ?? []) for (const n of [a.name, ...a.aliases]) if (!m.has(fold(n))) m.set(fold(n), a);
    return m;
  }, [cb]);

  if (failed) return <div style={{ fontSize: 12, color: "var(--critical)" }}>Couldn't load the incident codebook – reload the page to try again.</div>;
  if (!cb) return <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Loading the codebook…</div>;

  const ops = cb.operations.filter((o) => o.sector === sector);
  const op = cb.operations.find((o) => o.code === opCode) ?? null;
  const tactic = current?.tactic ?? null;
  const sectorName = (code: string) => cb.sectors.find((s) => s.code === code)?.name ?? code;
  const legacy = !current && (value.sector || value.operation || value.tactic);
  const actorMatch = value.actor_code ? cb.actors.find((a) => a.code === value.actor_code) ?? null : actorIndex.get(fold(value.actor ?? "")) ?? null;
  const actorList = [...cb.actors.filter((a) => a.sector === sector), ...cb.actors.filter((a) => a.sector !== sector)];
  const select = (v: string, opts: { value: string; label: string }[], onPick: (v: string) => void, placeholder: string) => (
    <select value={v} onChange={(e) => onPick(e.target.value)} style={inputStyle}>
      <option value="">{placeholder}</option>
      {opts.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
  const severityOpts = fieldOptions(cb, "Severity").map((f) => ({ value: f.value, label: `${f.value} – ${f.label}` }));
  if (value.severity && !severityOpts.some((o) => o.value === value.severity)) severityOpts.push({ value: value.severity, label: `${value.severity} (older scale)` });

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
      {legacy && (
        <div style={{ gridColumn: "1 / -1", fontSize: 12, color: "var(--text-muted)", background: "color-mix(in srgb, var(--signal) 8%, transparent)", padding: "6px 10px", borderRadius: 6 }}>
          Older labels: <b>{[value.sector, value.operation, value.tactic].filter(Boolean).join(" › ")}</b>
          {value.tactic_code ? "" : " – pick a tactic below to put this incident into the codebook."}
        </div>
      )}
      <div>
        <label style={labelStyle}>Sector</label>
        {select(
          sector,
          cb.sectors.map((s) => ({ value: s.code, label: s.name })),
          (v) => {
            setSector(v);
            setOpCode("");
            onChange({ sector: v ? sectorName(v) : "", operation: "", tactic: "", tactic_code: null });
          },
          "Choose a sector…"
        )}
      </div>
      <div>
        <label style={labelStyle}>Operation</label>
        {select(
          opCode,
          ops.map((o) => ({ value: o.code, label: o.name })),
          (v) => {
            setOpCode(v);
            const o = cb.operations.find((x) => x.code === v);
            onChange({ operation: o?.name ?? "", tactic: "", tactic_code: null });
          },
          sector ? "Choose an operation…" : "Choose a sector first"
        )}
      </div>
      <div style={{ gridColumn: "1 / -1" }}>
        <label style={labelStyle}>Tactic</label>
        {select(
          tactic?.code ?? "",
          (op?.tactics ?? []).map((t) => ({ value: t.code, label: `${t.name}  (${t.code})` })),
          (v) => {
            const found = findTactic(cb, v);
            if (!found) return onChange({ tactic: "", tactic_code: null });
            onChange({
              sector: sectorName(found.op.sector),
              operation: found.op.name,
              tactic: found.tactic.name,
              tactic_code: found.tactic.code,
              territorial_change_direction: found.tactic.name === "Territorial change" ? value.territorial_change_direction ?? null : null,
            });
          },
          op ? "Choose a tactic…" : "Choose an operation first"
        )}
        {tactic && <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>{tactic.definition}</div>}
      </div>
      {tactic?.name === "Territorial change" && (
        <div>
          <label style={labelStyle}>Territorial change direction</label>
          {select(
            value.territorial_change_direction ?? "",
            fieldOptions(cb, "Territorial change direction").map((f) => ({ value: f.value, label: `${f.value} – ${f.definition}` })),
            (v) => onChange({ territorial_change_direction: v || null }),
            "Gained, lost or contested?"
          )}
        </div>
      )}
      <div style={{ gridColumn: "1 / -1" }}>
        <label style={labelStyle}>Actor</label>
        <input
          list="codebook-actors"
          value={value.actor ?? ""}
          onChange={(e) => {
            const m = actorIndex.get(fold(e.target.value));
            onChange({ actor: e.target.value, actor_code: m?.code ?? null });
          }}
          placeholder="Type a group, force or community – suggestions come from the actor register"
          style={inputStyle}
        />
        <datalist id="codebook-actors">
          {actorList.map((a) => (
            <option key={a.code} value={a.name}>
              {`${sectorName(a.sector)} · ${a.category}`}
            </option>
          ))}
        </datalist>
        <div style={{ fontSize: 11.5, marginTop: 4, color: actorMatch ? "var(--signal)" : "var(--text-muted)" }}>
          {actorMatch
            ? `In the register: ${actorMatch.name} (${actorMatch.code}) · ${actorMatch.category}${actorMatch.usFto ? " · US FTO" : ""}${actorMatch.ukProscribed ? " · UK proscribed" : ""}`
            : value.actor
              ? "Not an exact register name – the server will match it to the register where it can."
              : "Who started it. Size goes in Actor size, doubt in Attribution."}
        </div>
      </div>
      <div>
        <label style={labelStyle}>Actor size</label>
        {select(value.actor_size ?? "", fieldOptions(cb, "Actor size").map((f) => ({ value: f.value, label: f.label ? `${f.value} (${f.label})` : f.value })), (v) => onChange({ actor_size: v || null }), "Not stated")}
      </div>
      <div>
        <label style={labelStyle}>Attribution confidence</label>
        {select(value.attribution_confidence ?? "", fieldOptions(cb, "Attribution confidence").map((f) => ({ value: f.value, label: f.value })), (v) => onChange({ attribution_confidence: v || null }), "Not stated")}
      </div>
      <div>
        <label style={labelStyle}>Severity</label>
        {select(value.severity ?? "", severityOpts, (v) => onChange({ severity: v }), "Not set")}
      </div>
    </div>
  );
}
