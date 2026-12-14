import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ProductSwitch } from "./DigestViewer";
import StyleLibrary from "./StyleLibrary";
import { api, type ScenarioContent, type ScenarioEdits, type ScenarioSpec, type ScenarioStudySummary, type ScenarioType, type ScenarioViewpoint } from "../api";

/**
 * Scenario analysis studio (backend lib/scenarioStudio.ts): the seven-stage method of scenario practice, from the
 * question to the review, grounded in the Lens's incidents: drivers, storylines, impacts, cascades, a red-team bias
 * check, base rates and a Monte Carlo simulation, options and actions, an exercise pack and signposts tracked live.
 */

const btn = (on = false): React.CSSProperties => ({
  background: on ? "rgba(212,175,55,0.16)" : "rgba(255,255,255,0.06)",
  border: `1px solid ${on ? "rgba(212,175,55,0.6)" : "rgba(255,255,255,0.18)"}`,
  color: on ? "#f3d77a" : "#e6e9ef",
  borderRadius: 6,
  padding: "6px 11px",
  fontSize: 12.5,
  cursor: "pointer",
  fontFamily: "inherit",
});
const field: React.CSSProperties = { width: "100%", background: "#0f1624", color: "#e6e9ef", border: "1px solid rgba(255,255,255,0.16)", borderRadius: 6, padding: "7px 9px", fontSize: 13, fontFamily: "inherit", lineHeight: 1.5 };
const TYPES: [ScenarioType, string, string][] = [
  ["stress", "Stress test", "Severe but plausible: are we resilient enough?"],
  ["event", "Event-based", "What events do we see, and how will our context change?"],
  ["operational", "Operational impact", "How might events affect operations and finances?"],
  ["behavioural", "Behavioural", "How might people's behaviour change: communities, authorities, armed actors, staff?"],
  ["backcasting", "Back-casting", "What future do we want, and what must happen to reach it?"],
];
const VIEWPOINTS: [ScenarioViewpoint, string][] = [
  ["trajectory", "Current trajectory continues"],
  ["cyclic", "Cyclic: seasons, elections, offensives"],
  ["step-change", "A step change is coming"],
  ["shift", "A fundamental shift is under way"],
];
const PURPOSES = ["Strategic planning", "Operational risk", "Resilience & crisis plans", "Duty of care", "Programme continuity", "Investment decision", "Insurance & stress testing"];
const blankSpec = (country: string): ScenarioSpec => ({ country, question: "", horizonMonths: 3, type: "stress", viewpoint: "trajectory", purposes: ["Resilience & crisis plans"], scope: "", audience: "", organisation: "", notes: "" });

export default function ScenarioStudio({ isAdmin, onClose, onSwitch, initialCountry }: { isAdmin: boolean; onClose: () => void; onSwitch: (k: "digest" | "week" | "month" | "election") => void; initialCountry?: string }) {
  const [list, setList] = useState<ScenarioStudySummary[]>([]);
  const [available, setAvailable] = useState<{ code: string; name: string }[]>([]);
  const [id, setId] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [content, setContent] = useState<ScenarioContent | null>(null);
  const [spec, setSpec] = useState<ScenarioSpec | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [panel, setPanel] = useState<null | "new" | "rewrite" | "edit">(null);
  const [styleOpen, setStyleOpen] = useState(false);
  const [draft, setDraft] = useState<ScenarioSpec>(() => blankSpec(initialCountry && initialCountry !== "AFR" ? initialCountry : "KE"));
  const frame = useRef<HTMLIFrameElement>(null);

  const loadList = useCallback(async () => {
    const r = await api.scenarioStudies();
    setList(r.studies);
    setAvailable(r.available);
    return r;
  }, []);
  useEffect(() => {
    loadList()
      .then((r) => {
        const first = r.studies.find((x) => x.status === "ready")?.id ?? null;
        setId((cur) => cur ?? first);
        if (!first && isAdmin) setPanel("new");
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [loadList, isAdmin]);
  const open = useCallback(async (sid: string) => {
    setHtml(null);
    setError(null);
    try {
      const r = await api.scenarioStudy(sid);
      setHtml(r.html);
      setContent(r.content);
      setSpec(r.spec);
      setShareUrl(r.share ? `${window.location.origin}${r.share}` : null);
      setMsg("");
      if (!r.html) setError(r.study.error ? `This study could not be written: ${r.study.error}` : "This study is still being written.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    if (id) void open(id);
  }, [id, open]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !panel && !styleOpen && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, panel, styleOpen]);

  const nameOf = (code: string) => available.find((a) => a.code === code)?.name ?? code;
  const write = async () => {
    if (draft.question.trim().length < 10) {
      setMsg("Write the question the study must answer (at least a sentence).");
      return;
    }
    setBusy("write");
    setError(null);
    setHtml(null);
    try {
      const r = panel === "rewrite" && id ? await api.scenarioRewrite(id, draft) : await api.scenarioRun(draft);
      setPanel(null);
      await loadList();
      setId(r.study.id);
      await open(r.study.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const share = async () => {
    if (!id) return;
    setBusy("share");
    try {
      const r = await api.shareScenario(id);
      const url = `${window.location.origin}${r.path}`;
      setShareUrl(url);
      await navigator.clipboard?.writeText(url).then(() => setMsg("Link copied")).catch(() => setMsg(url));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const unshare = async () => {
    if (!id || !window.confirm("Turn this link off?")) return;
    await api.unshareScenario(id).catch(() => undefined);
    setShareUrl(null);
    setMsg("Link turned off");
  };
  const pdf = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };
  const save = async (edits: ScenarioEdits) => {
    if (!id) return;
    setBusy("save");
    try {
      const r = await api.scenarioEdit(id, edits);
      setContent(r.content);
      setHtml(r.html);
      setPanel(null);
      setMsg("Saved");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const set = (patch: Partial<ScenarioSpec>) => setDraft((d) => ({ ...d, ...patch }));
  const H = ({ children }: { children: React.ReactNode }) => <div style={{ fontSize: 10.5, letterSpacing: "0.14em", fontWeight: 800, color: "#c9a227", margin: "16px 0 6px" }}>{children}</div>;

  const specForm = (
    <div style={{ width: 520, flexShrink: 0, overflowY: "auto", padding: "8px 18px 24px", borderRight: "1px solid rgba(255,255,255,0.1)", color: "#e6e9ef", background: "#141b2b" }}>
      <div style={{ position: "sticky", top: 0, background: "#141b2b", padding: "8px 0", display: "flex", gap: 8, zIndex: 1, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
        <b style={{ fontSize: 13, flex: 1, alignSelf: "center" }}>{panel === "rewrite" ? "Rewrite with new input" : "New scenario study"}</b>
        <button style={btn()} onClick={() => setPanel(null)}>Cancel</button>
        <button style={{ ...btn(true), fontWeight: 700 }} disabled={!!busy} onClick={() => void write()}>{busy === "write" ? "Writing…" : panel === "rewrite" ? "Rewrite the study" : "Write the study"}</button>
      </div>
      <p style={{ fontSize: 12, color: "#9fb2c8", lineHeight: 1.5 }}>Stage 1 · Define the question, scope and horizon. The Lens brings 12 months of incidents, the escalations, digests and latest assessment; the study runs through drivers, storylines, impacts, a red-team check, simulation, options, actions and an exercise pack.</p>
      <H>COUNTRY</H>
      <select value={draft.country} onChange={(e) => set({ country: e.target.value })} style={field}>
        {(available.length ? available : [{ code: "KE", name: "Kenya" }]).map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
      </select>
      <H>THE QUESTION</H>
      <textarea rows={3} value={draft.question} onChange={(e) => set({ question: e.target.value })} placeholder="e.g. How could insecurity on the north-east roads evolve over the next three months, and could we keep our Mandera programme running?" style={{ ...field, resize: "vertical" }} />
      <H>SCOPE (OPTIONAL)</H>
      <input value={draft.scope ?? ""} onChange={(e) => set({ scope: e.target.value })} placeholder="Places, actors or themes in and out of scope" style={field} />
      <H>HORIZON</H>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {[1, 3, 6, 12, 24].map((m) => <button key={m} style={btn(draft.horizonMonths === m)} onClick={() => set({ horizonMonths: m })}>{m} month{m === 1 ? "" : "s"}</button>)}
      </div>
      <H>SCENARIO TYPE</H>
      {TYPES.map(([k, label, hint]) => (
        <label key={k} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "5px 0", cursor: "pointer", fontSize: 13 }}>
          <input type="radio" checked={draft.type === k} onChange={() => set({ type: k })} style={{ marginTop: 3 }} />
          <span><b>{label}</b> <span style={{ color: "#9fb2c8" }}>— {hint}</span></span>
        </label>
      ))}
      <H>VIEWPOINT</H>
      <select value={draft.viewpoint} onChange={(e) => set({ viewpoint: e.target.value as ScenarioViewpoint })} style={field}>
        {VIEWPOINTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <H>PURPOSES</H>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {PURPOSES.map((p) => <button key={p} style={btn(draft.purposes.includes(p))} onClick={() => set({ purposes: draft.purposes.includes(p) ? draft.purposes.filter((x) => x !== p) : [...draft.purposes, p] })}>{p}</button>)}
      </div>
      <H>FOR WHOM (OPTIONAL)</H>
      <input value={draft.audience ?? ""} onChange={(e) => set({ audience: e.target.value })} placeholder="e.g. Country director and crisis management team" style={field} />
      <H>THE ORGANISATION (OPTIONAL, MAKES THE IMPACTS REAL)</H>
      <textarea rows={3} value={draft.organisation ?? ""} onChange={(e) => set({ organisation: e.target.value })} placeholder="Footprint, staff, offices, field travel, plans and controls in place" style={{ ...field, resize: "vertical" }} />
      <H>ANALYST OR WORKSHOP INPUT (OPTIONAL)</H>
      <textarea rows={5} value={draft.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} placeholder="Expert judgement, workshop conclusions, sources the model should weigh; the red team will challenge them if the evidence disagrees" style={{ ...field, resize: "vertical" }} />
    </div>
  );

  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(5,9,18,0.72)", zIndex: 3002, display: "flex", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ flex: 1, display: "flex", flexDirection: "column", maxWidth: panel ? 1600 : 1240, margin: "0 auto", background: "#141b2b", borderRadius: 10, border: "1px solid rgba(255,255,255,0.12)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", flexWrap: "wrap", color: "#e6e9ef" }}>
          <ProductSwitch current="scenarios" onPick={(k) => (k === "scenarios" ? undefined : onSwitch(k))} />
          <select value={id ?? ""} onChange={(e) => setId(e.target.value || null)} style={{ ...btn(), padding: "6px 8px", background: "#1d2638", maxWidth: 380 }} aria-label="Study">
            {!list.length && <option value="">No studies yet</option>}
            {list.filter((x) => x.status === "ready").map((x) => <option key={x.id} value={x.id}>{nameOf(x.country_code)} · {x.title ?? "Study"}{x.edited_at ? " · edited" : ""}</option>)}
          </select>
          <span style={{ marginLeft: "auto", display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            {msg && <span style={{ fontSize: 12, color: "#9fb2c8", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{msg}</span>}
            {isAdmin && <button style={btn(panel === "new")} onClick={() => { setDraft(blankSpec(draft.country)); setPanel(panel === "new" ? null : "new"); }}>+ New study</button>}
            {isAdmin && spec && <button style={btn(panel === "rewrite")} onClick={() => { setDraft({ ...spec }); setPanel(panel === "rewrite" ? null : "rewrite"); }} title="Run the study again with new input: a workshop's judgement, a changed question or scope">Rewrite with input</button>}
            {isAdmin && content && <button style={btn(panel === "edit")} onClick={() => setPanel(panel === "edit" ? null : "edit")}>✎ Edit</button>}
            <button style={btn(true)} disabled={!html} onClick={pdf} title="In the print window choose “Save as PDF” (A4, background graphics on)">PDF (as designed)</button>
            {isAdmin && <button style={btn(!!shareUrl)} disabled={!html || busy === "share"} onClick={() => void share()}>{shareUrl ? "Copy share link" : "Share link"}</button>}
            {isAdmin && shareUrl && <button style={btn()} onClick={() => void unshare()}>Unpublish</button>}
{isAdmin && <button style={btn(styleOpen)} onClick={() => setStyleOpen(true)} title="What the platform has learned about how you write: your rewrites and the articles you admire. Add articles here.">House style</button>}
            <button style={btn()} onClick={onClose} aria-label="Close">✕</button>
          </span>
        </div>
        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          {(panel === "new" || panel === "rewrite") && specForm}
          {panel === "edit" && content && <Editor content={content} busy={busy === "save"} onSave={(e) => void save(e)} onCancel={() => setPanel(null)} />}
          <div style={{ flex: 1, background: "#e9ebef", overflow: "hidden" }}>
            {error && <div style={{ padding: 20, color: "#b91c1c", background: "#fff" }}>{error}</div>}
            {busy === "write" && <div style={{ padding: 20, color: "#5b6573" }}>Writing the scenario study for {nameOf(draft.country)}: reading 12 months of incidents, building the storylines, red-teaming them and running 5,000 simulations each takes two or three minutes…</div>}
            {!error && !html && busy !== "write" && <div style={{ padding: 20, color: "#5b6573" }}>{id ? "Loading…" : isAdmin ? "No study yet: define the question on the left and write the first." : "No scenario study has been published yet."}</div>}
            {html && <iframe ref={frame} title="Scenario study" srcDoc={html} sandbox="allow-same-origin allow-modals allow-popups allow-popups-to-escape-sandbox" style={{ width: "100%", height: "100%", border: 0 }} />}
          </div>
        </div>
      </div>
      {styleOpen && <StyleLibrary onClose={() => setStyleOpen(false)} />}
    </div>,
    document.body
  );
}

/** The analyst's editor: titles, storylines (and their quantitative assumptions, which re-run the simulation), actions, review. */
function Editor({ content, busy, onSave, onCancel }: { content: ScenarioContent; busy: boolean; onSave: (e: ScenarioEdits) => void; onCancel: () => void }) {
  const [d, setD] = useState<Required<Pick<ScenarioEdits, "title" | "bottomLine" | "actions" | "review">> & { storylines: NonNullable<ScenarioEdits["storylines"]> }>(() => ({
    title: content.title,
    bottomLine: content.bottomLine,
    storylines: content.storylines.map((s) => ({ id: s.id, name: s.name, narrative: s.narrative, plausibility: s.plausibility, likelihood: s.likelihood, assumptions: [...s.assumptions], model: JSON.parse(JSON.stringify(s.model)) })),
    actions: content.actions.map((a) => ({ ...a })),
    review: { ...content.review, triggers: [...content.review.triggers], additionalScenarios: [...content.review.additionalScenarios] },
  }));
  const area = (v: string, on: (x: string) => void, rows = 3) => <textarea rows={rows} value={v} onChange={(e) => on(e.target.value)} style={{ ...field, resize: "vertical" }} />;
  const H = ({ children }: { children: React.ReactNode }) => <div style={{ fontSize: 10.5, letterSpacing: "0.14em", fontWeight: 800, color: "#c9a227", margin: "16px 0 6px" }}>{children}</div>;
  const num = (v: number, on: (x: number) => void) => <input type="number" min={0} step="0.5" value={v} onChange={(e) => on(Number(e.target.value))} style={{ ...field, width: 70 }} />;
  const triRow = (label: string, t: { min: number; likely: number; max: number }, on: (t: { min: number; likely: number; max: number }) => void) => (
    <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, marginBottom: 4 }}>
      <span style={{ width: 150, color: "#9fb2c8" }}>{label}</span>
      {num(t.min, (x) => on({ ...t, min: x }))}
      {num(t.likely, (x) => on({ ...t, likely: x }))}
      {num(t.max, (x) => on({ ...t, max: x }))}
    </div>
  );
  return (
    <div style={{ width: 540, flexShrink: 0, overflowY: "auto", padding: "8px 18px 24px", borderRight: "1px solid rgba(255,255,255,0.1)", color: "#e6e9ef", background: "#141b2b" }}>
      <div style={{ position: "sticky", top: 0, background: "#141b2b", padding: "8px 0", display: "flex", gap: 8, zIndex: 1, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
        <b style={{ fontSize: 13, flex: 1, alignSelf: "center" }}>Analyst editing</b>
        <button style={btn()} onClick={onCancel}>Cancel</button>
        <button style={{ ...btn(true), fontWeight: 700 }} disabled={busy} onClick={() => onSave(d)}>{busy ? "Saving…" : "Save & republish"}</button>
      </div>
      <H>TITLE</H>
      <input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} style={field} />
      <H>BOTTOM LINE</H>
      {area(d.bottomLine, (v) => setD({ ...d, bottomLine: v }), 4)}
      <H>STORYLINES</H>
      {d.storylines.map((s, i) => {
        const upd = (patch: Partial<typeof s>) => setD({ ...d, storylines: d.storylines.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
        return (
          <div key={s.id} style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: 10, marginBottom: 10 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 120px 80px", gap: 6, marginBottom: 6 }}>
              <input value={s.name} onChange={(e) => upd({ name: e.target.value })} style={{ ...field, fontWeight: 700 }} />
              <select value={s.plausibility} onChange={(e) => upd({ plausibility: e.target.value as typeof s.plausibility })} style={field}>{["High", "Moderate", "Low"].map((p) => <option key={p}>{p}</option>)}</select>
              <input type="number" min={0} max={100} value={s.likelihood} onChange={(e) => upd({ likelihood: Number(e.target.value) })} style={field} title="Indicative %" />
            </div>
            {area(s.narrative, (v) => upd({ narrative: v }), 5)}
            <div style={{ fontSize: 11, color: "#8b93a3", margin: "8px 0 4px" }}>Assumptions (one per line)</div>
            {area(s.assumptions.join("\n"), (v) => upd({ assumptions: v.split("\n") }), 3)}
            <div style={{ fontSize: 11, color: "#8b93a3", margin: "8px 0 4px" }}>Quantitative assumptions: min · most likely · max (saving re-runs the simulation)</div>
            {s.model && (
              <>
                {triRow("Events a month", s.model.eventsPerMonth, (t) => upd({ model: { ...s.model!, eventsPerMonth: t } }))}
                {triRow("Disruption days / event", s.model.disruptionDaysPerEvent, (t) => upd({ model: { ...s.model!, disruptionDaysPerEvent: t } }))}
                {triRow("Deaths / event", s.model.deathsPerEvent, (t) => upd({ model: { ...s.model!, deathsPerEvent: t } }))}
              </>
            )}
          </div>
        );
      })}
      <H>ACTIONS</H>
      {d.actions.map((a, i) => {
        const upd = (patch: Partial<typeof a>) => setD({ ...d, actions: d.actions.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
        return (
          <div key={i} style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: 8, marginBottom: 6 }}>
            {area(a.action, (v) => upd({ action: v }), 2)}
            <div style={{ display: "grid", gridTemplateColumns: "130px 1fr 1fr 28px", gap: 6, marginTop: 4 }}>
              <select value={a.priority} onChange={(e) => upd({ priority: e.target.value as typeof a.priority })} style={field}>{["Immediate", "Short term", "Medium term"].map((p) => <option key={p}>{p}</option>)}</select>
              <input value={a.owner} placeholder="Owner (role)" onChange={(e) => upd({ owner: e.target.value })} style={field} />
              <input value={a.trigger} placeholder="Trigger" onChange={(e) => upd({ trigger: e.target.value })} style={field} />
              <button style={btn()} onClick={() => setD({ ...d, actions: d.actions.filter((_, j) => j !== i) })}>✕</button>
            </div>
          </div>
        );
      })}
      <button style={btn()} onClick={() => setD({ ...d, actions: [...d.actions, { action: "", owner: "", priority: "Short term", trigger: "now" }] })}>+ Action</button>
      <H>REVIEW</H>
      <input value={d.review.next} onChange={(e) => setD({ ...d, review: { ...d.review, next: e.target.value } })} style={field} />
      <div style={{ fontSize: 11, color: "#8b93a3", margin: "8px 0 4px" }}>Review earlier if (one per line)</div>
      {area(d.review.triggers.join("\n"), (v) => setD({ ...d, review: { ...d.review, triggers: v.split("\n") } }), 3)}
      <div style={{ fontSize: 11, color: "#8b93a3", margin: "8px 0 4px" }}>Scenarios to build next (one per line)</div>
      {area(d.review.additionalScenarios.join("\n"), (v) => setD({ ...d, review: { ...d.review, additionalScenarios: v.split("\n") } }), 3)}
    </div>
  );
}
