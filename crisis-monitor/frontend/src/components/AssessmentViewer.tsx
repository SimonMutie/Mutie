import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ProductSwitch, TypePicker } from "./DigestViewer";
import { api, type AssessmentConfidence, type AssessmentContent, type AssessmentEdits, type AssessmentLevel, type AssessmentSummary } from "../api";

/**
 * Weekly and monthly security assessments (backend lib/periodicReport.ts): the key-incident map, the period in
 * statistics, strategic context articles and the regions at a glance. Admins write one now for any country, edit its
 * written parts (the analyst's curation), publish a link and save a PDF in the report's own design.
 */

const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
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
const CONFS: AssessmentConfidence[] = ["High", "Moderate", "Low"];
const LEVELS: AssessmentLevel[] = ["Critical", "High", "Elevated", "Moderate", "Low"];

export default function AssessmentViewer({ isAdmin, onClose, onSwitch, initialKind = "week", initialCountry }: { isAdmin: boolean; onClose: () => void; onSwitch?: (k: "digest" | "week" | "month" | "scenarios") => void; initialKind?: "week" | "month"; initialCountry?: string }) {
  const [list, setList] = useState<AssessmentSummary[]>([]);
  const [available, setAvailable] = useState<{ code: string; name: string }[]>([]);
  const [id, setId] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [content, setContent] = useState<AssessmentContent | null>(null);
  const [title, setTitle] = useState("Assessment");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [pick, setPick] = useState(initialCountry && initialCountry !== "AFR" ? initialCountry : "KE");
  const [kind, setKind] = useState<"week" | "month">(initialKind);
  const [period, setPeriod] = useState<"last" | "current">("last");
  const frame = useRef<HTMLIFrameElement>(null);

  const loadList = useCallback(async () => {
    const r = await api.assessments();
    setList(r.reports);
    setAvailable(r.available);
    return r;
  }, []);
  useEffect(() => {
    loadList()
      .then((r) => setId((cur) => cur ?? r.reports.find((x) => x.status === "ready")?.id ?? null))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [loadList]);
  const open = useCallback(async (rid: string) => {
    setHtml(null);
    setError(null);
    try {
      const r = await api.assessment(rid);
      setHtml(r.html);
      setContent(r.content);
      setTitle(r.title ?? "Assessment");
      setShareUrl(r.share ? `${window.location.origin}${r.share}` : null);
      setMsg("");
      if (!r.html) setError(r.report.error ? `This report could not be written: ${r.report.error}` : "This report is still being written.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    if (id) void open(id);
  }, [id, open]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !editing && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, editing]);

  const ready = useMemo(() => list.filter((r) => r.status === "ready"), [list]);
  const nameOf = (code: string) => available.find((a) => a.code === code)?.name ?? code;
  const fileName = content ? `${content.countryName.replace(/\s+/g, "_")}_${content.kind === "week" ? "Weekly" : "Monthly"}_Assessment_${content.from}_${content.to}` : "Assessment";

  const write = async () => {
    setBusy("write");
    setError(null);
    setHtml(null);
    setEditing(false);
    try {
      const r = await api.assessmentRun(pick, kind, period);
      await loadList();
      setId(r.report.id);
      await open(r.report.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const share = async () => {
    if (!id) return;
    setBusy("share");
    try {
      const r = await api.shareAssessment(id);
      const url = `${window.location.origin}${r.path}`;
      setShareUrl(url);
      await navigator.clipboard?.writeText(url).then(() => setMsg("Link copied")).catch(() => setMsg(url));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const unshare = async () => {
    if (!id || !window.confirm("Turn this link off? Anyone who has it will no longer be able to open the report.")) return;
    await api.unshareAssessment(id).catch(() => undefined);
    setShareUrl(null);
    setMsg("Link turned off");
  };
  // The PDF in the report's own design: the page's print layout (A4, every colour kept), saved as PDF.
  const pdf = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    try {
      w.document.title = fileName;
    } catch {
      /* the title is only the file name's suggestion */
    }
    w.focus();
    w.print();
  };
  const download = () => {
    if (!html) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = `${fileName}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const save = async (edits: AssessmentEdits) => {
    if (!id) return;
    setBusy("save");
    try {
      const r = await api.assessmentEdit(id, edits);
      setContent(r.content);
      setHtml(r.html);
      setMsg("Saved");
      setEditing(false);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };

  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(5,9,18,0.72)", zIndex: 3001, display: "flex", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ flex: 1, display: "flex", flexDirection: "column", maxWidth: editing ? 1600 : 1240, margin: "0 auto", background: "#141b2b", borderRadius: 10, border: "1px solid rgba(255,255,255,0.12)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", flexWrap: "wrap", color: "#e6e9ef" }}>
          <ProductSwitch current="analysis" onPick={(k) => (k === "digest" ? onClose() : k === "scenarios" ? onSwitch?.("scenarios") : undefined)} />
          <select value={id ?? ""} onChange={(e) => setId(e.target.value || null)} style={{ ...btn(), padding: "6px 8px", background: "#1d2638", maxWidth: 380 }} aria-label="Report">
            {!ready.length && <option value="">No reports yet</option>}
            {ready.map((r) => (
              <option key={r.id} value={r.id}>
                {nameOf(r.country_code)} · {r.kind === "week" ? "Week" : "Month"} {fmt(r.period_from)} – {fmt(r.period_to)}{r.edited_at ? " · edited" : ""}
              </option>
            ))}
          </select>
          <span style={{ marginLeft: "auto", display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            {msg && <span style={{ fontSize: 12, color: "#9fb2c8", maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{msg}</span>}
            {isAdmin && <button style={btn(editing)} disabled={!content} onClick={() => setEditing(!editing)} title="Edit the written parts: title, bottom line, judgements, articles, regions, outlook">{editing ? "Close editor" : "✎ Edit"}</button>}
            <button style={btn(true)} disabled={!html} onClick={pdf} title="Save the report as a PDF in its own design: in the print window choose “Save as PDF” (A4; turn on “Background graphics” if your browser asks)">PDF (as designed)</button>
            {isAdmin && (
              <button style={btn(!!shareUrl)} disabled={!html || busy === "share"} onClick={() => void share()} title="Publish a link anyone can open, no account needed, with every animation, map and hover card">
                {busy === "share" ? "Publishing…" : shareUrl ? "Copy share link" : "Share link"}
              </button>
            )}
            {isAdmin && shareUrl && <button style={btn()} onClick={() => void unshare()}>Unpublish</button>}
            <button style={btn()} disabled={!html} onClick={download}>Download</button>
            <button style={btn()} onClick={onClose} aria-label="Close">✕</button>
          </span>
        </div>
        {isAdmin && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", flexWrap: "wrap", color: "#c9d1dd", fontSize: 12.5, background: "#111827" }}>
            <span style={{ fontSize: 11, letterSpacing: "0.12em", fontWeight: 700, color: "#8b93a3" }}>WRITE NOW</span>
            <TypePicker current={kind} onPick={(k) => (k === "digest" ? onClose() : setKind(k))} />
            <select value={pick} onChange={(e) => setPick(e.target.value)} style={{ ...btn(), padding: "6px 8px", background: "#1d2638" }} aria-label="Country">
              {(available.length ? available : [{ code: "KE", name: "Kenya" }]).map((a) => (
                <option key={a.code} value={a.code}>{a.name}</option>
              ))}
            </select>
            <span style={{ display: "inline-flex" }}>
              {(["last", "current"] as const).map((p, i) => (
                <button key={p} style={{ ...btn(period === p), borderRadius: i ? "0 6px 6px 0" : "6px 0 0 6px" }} onClick={() => setPeriod(p)}>
                  {p === "last" ? `Last full ${kind}` : `This ${kind} so far`}
                </button>
              ))}
            </span>
            <button style={{ ...btn(true), fontWeight: 700 }} disabled={!!busy} onClick={() => void write()}>{busy === "write" ? "Writing…" : `Write the ${kind === "week" ? "weekly" : "monthly"} analysis`}</button>
          </div>
        )}
        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          {editing && content && <Editor content={content} busy={busy === "save"} onSave={(e) => void save(e)} onCancel={() => setEditing(false)} />}
          <div style={{ flex: 1, background: "#e9ebef", overflow: "hidden", position: "relative" }}>
            {error && <div style={{ padding: 20, color: "#b91c1c", background: "#fff" }}>{error}</div>}
            {!error && !html && busy !== "write" && <div style={{ padding: 20, color: "#5b6573" }}>{id ? "Loading…" : isAdmin ? "No report yet: pick a country and write one." : "No report has been published yet."}</div>}
            {busy === "write" && <div style={{ padding: 20, color: "#5b6573" }}>Writing the {nameOf(pick)} {kind === "week" ? "weekly" : "monthly"} assessment: counting the incidents, drawing the maps and writing the analysis takes a minute or two…</div>}
            {html && <iframe ref={frame} title={title} srcDoc={html} sandbox="allow-same-origin allow-modals allow-popups allow-popups-to-escape-sandbox" style={{ width: "100%", height: "100%", border: 0 }} />}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** The analyst's editor: every written part of the report; the figures and maps are not edited. */
function Editor({ content, busy, onSave, onCancel }: { content: AssessmentContent; busy: boolean; onSave: (e: AssessmentEdits) => void; onCancel: () => void }) {
  const [d, setD] = useState<AssessmentEdits & { regions: NonNullable<AssessmentEdits["regions"]> }>(() => ({
    title: content.title,
    bluf: content.bluf,
    overall: content.overall,
    keyJudgements: content.keyJudgements.map((k) => ({ ...k })),
    articles: content.articles.map((a) => ({ ...a, highlights: [...(a.highlights ?? []), "", ""].slice(0, Math.max(2, a.highlights?.length ?? 0)), paragraphs: [...a.paragraphs, "", "", ""].slice(0, Math.max(3, a.paragraphs.length)), reflections: [...a.reflections, "", "", ""].slice(0, Math.max(3, a.reflections.length)) })),
    regions: content.regions.map((r) => ({ name: r.name, headline: r.headline, note: r.note, outlook: r.outlook, level: r.level })),
    outlook: content.outlook,
    indicators: [...content.indicators],
    summary: (content.summary ?? []).map((x) => ({ ...x })),
    overview: [...(content.overview ?? [])],
    neighbours: content.neighbours ? { title: content.neighbours.title, paragraphs: [...content.neighbours.paragraphs], reflections: [...content.neighbours.reflections] } : null,
    domains: (content.domains ?? []).map((x) => ({ ...x })),
    calendar: (content.calendar ?? []).map((x) => ({ ...x })),
  }));
  const set = (patch: Partial<typeof d>) => setD((x) => ({ ...x, ...patch }));
  const area = (value: string, onChange: (v: string) => void, rows = 4, ph = "") => <textarea value={value} placeholder={ph} rows={rows} onChange={(e) => onChange(e.target.value)} style={{ ...field, resize: "vertical" }} />;
  const H = ({ children }: { children: React.ReactNode }) => <div style={{ fontSize: 10.5, letterSpacing: "0.14em", fontWeight: 800, color: "#c9a227", margin: "18px 0 6px" }}>{children}</div>;
  const small = (t: string) => <div style={{ fontSize: 11, color: "#8b93a3", margin: "8px 0 4px" }}>{t}</div>;
  const arts = d.articles ?? [];
  const kjs = d.keyJudgements ?? [];
  return (
    <div style={{ width: 520, flexShrink: 0, overflowY: "auto", padding: "8px 18px 24px", borderRight: "1px solid rgba(255,255,255,0.1)", color: "#e6e9ef", background: "#141b2b" }}>
      <div style={{ position: "sticky", top: 0, background: "#141b2b", padding: "8px 0", display: "flex", gap: 8, zIndex: 1, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
        <b style={{ fontSize: 13, flex: 1, alignSelf: "center" }}>Analyst editing{content.writtenBy === "figures" ? " — the model did not write this one: the written parts are yours" : ""}</b>
        <button style={btn()} onClick={onCancel}>Cancel</button>
        <button style={{ ...btn(true), fontWeight: 700 }} disabled={busy} onClick={() => onSave(d)}>{busy ? "Saving…" : "Save & republish"}</button>
      </div>
      <H>TITLE AND OVERALL RISK</H>
      <input value={d.title} onChange={(e) => set({ title: e.target.value })} style={field} />
      {small("Overall risk")}
      <select value={d.overall} onChange={(e) => set({ overall: e.target.value as AssessmentLevel })} style={field}>
        {LEVELS.map((l) => <option key={l}>{l}</option>)}
      </select>
      <H>BOTTOM LINE UP FRONT</H>
      {area(d.bluf ?? "", (v) => set({ bluf: v }), 4)}
      <H>KEY JUDGEMENTS</H>
      {kjs.map((k, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 110px 28px", gap: 6, marginBottom: 6 }}>
          {area(k.text, (v) => set({ keyJudgements: kjs.map((x, j) => (j === i ? { ...x, text: v } : x)) }), 2)}
          <select value={k.confidence} onChange={(e) => set({ keyJudgements: kjs.map((x, j) => (j === i ? { ...x, confidence: e.target.value as AssessmentConfidence } : x)) })} style={field}>
            {CONFS.map((c) => <option key={c}>{c}</option>)}
          </select>
          <button style={btn()} title="Remove" onClick={() => set({ keyJudgements: kjs.filter((_, j) => j !== i) })}>✕</button>
        </div>
      ))}
      <button style={btn()} onClick={() => set({ keyJudgements: [...kjs, { text: "", confidence: "Moderate" }] })}>+ Judgement</button>
      <H>EXECUTIVE SUMMARY</H>
      {small("Each point links to its section: overview, stats, article:1, region:<name>, neighbours, outlook")}
      {(d.summary ?? []).map((x, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 130px 28px", gap: 6, marginBottom: 6 }}>
          {area(x.text, (v) => set({ summary: (d.summary ?? []).map((y, j) => (j === i ? { ...y, text: v } : y)) }), 2)}
          <input value={x.target} onChange={(e) => set({ summary: (d.summary ?? []).map((y, j) => (j === i ? { ...y, target: e.target.value } : y)) })} style={field} />
          <button style={btn()} onClick={() => set({ summary: (d.summary ?? []).filter((_, j) => j !== i) })}>✕</button>
        </div>
      ))}
      <button style={btn()} onClick={() => set({ summary: [...(d.summary ?? []), { text: "", target: "overview" }] })}>+ Summary point</button>
      <H>THE PERIOD IN BRIEF</H>
      {(d.overview ?? []).map((p, i) => (
        <div key={i} style={{ marginBottom: 6 }}>{area(p, (v) => set({ overview: (d.overview ?? []).map((y, j) => (j === i ? v : y)) }), 4)}</div>
      ))}
      <button style={btn()} onClick={() => set({ overview: [...(d.overview ?? []), ""] })}>+ Paragraph</button>
      <H>STRATEGIC CONTEXT</H>
      {arts.map((a, i) => {
        const upd = (patch: Partial<typeof a>) => set({ articles: arts.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
        return (
          <div key={a.id} style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: 10, marginBottom: 10 }}>
            <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 6 }}>
              <input value={a.kicker} placeholder="Theme" onChange={(e) => upd({ kicker: e.target.value })} style={field} />
              <input value={a.title} placeholder="Headline" onChange={(e) => upd({ title: e.target.value })} style={{ ...field, fontWeight: 700 }} />
            </div>
            {small("Highlights (read before the article)")}
            {(a.highlights ?? []).map((h, k) => (
              <input key={k} value={h} onChange={(e) => upd({ highlights: (a.highlights ?? []).map((x, m) => (m === k ? e.target.value : x)) })} style={{ ...field, marginBottom: 4 }} />
            ))}
            {small("Cite sources as [n], the numbers in the report's source notes")}
            {a.paragraphs.map((p, k) => (
              <div key={k}>
                {small(`Paragraph ${k + 1}`)}
                {area(p, (v) => upd({ paragraphs: a.paragraphs.map((x, m) => (m === k ? v : x)) }), 5)}
              </div>
            ))}
            {small("Analytic reflections (interpretive and predictive)")}
            {a.reflections.map((r, k) => <div key={k} style={{ marginBottom: 4 }}>{area(r, (v) => upd({ reflections: a.reflections.map((x, m) => (m === k ? v : x)) }), 2)}</div>)}
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              <select value={a.confidence} onChange={(e) => upd({ confidence: e.target.value as AssessmentConfidence })} style={{ ...field, width: 160 }}>
                {CONFS.map((c) => <option key={c} value={c}>{c} confidence</option>)}
              </select>
              <button style={btn()} onClick={() => set({ articles: arts.filter((_, j) => j !== i) })}>Remove article</button>
            </div>
          </div>
        );
      })}
      <button style={btn()} onClick={() => set({ articles: [...arts, { id: `a${Date.now() % 100000}`, kicker: "", title: "", paragraphs: ["", "", ""], reflections: ["", "", ""], confidence: "Moderate" }] })}>+ Article</button>
      <H>REGIONS AT A GLANCE</H>
      {d.regions.map((r, i) => {
        const upd = (patch: Partial<typeof r>) => set({ regions: d.regions.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
        return (
          <div key={r.name} style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: 10, marginBottom: 8 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
              <b style={{ flex: 1 }}>{r.name}</b>
              <select value={r.level} onChange={(e) => upd({ level: e.target.value as AssessmentLevel })} style={{ ...field, width: 130 }} title="The region's level (measured; change it only with reason)">
                {LEVELS.map((l) => <option key={l}>{l}</option>)}
              </select>
            </div>
            <input value={r.headline} placeholder="Headline" onChange={(e) => upd({ headline: e.target.value })} style={{ ...field, marginBottom: 4 }} />
            {area(r.note, (v) => upd({ note: v }), 4, "What happened, the pattern, why the level moved")}
            <div style={{ height: 4 }} />
            {area(r.outlook, (v) => upd({ outlook: v }), 2, "Outlook")}
          </div>
        );
      })}
      <H>THE NEIGHBOURHOOD</H>
      {d.neighbours ? (
        <div style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: 10 }}>
          <input value={d.neighbours.title} placeholder="Headline" onChange={(e) => set({ neighbours: { ...d.neighbours!, title: e.target.value } })} style={{ ...field, fontWeight: 700, marginBottom: 4 }} />
          {d.neighbours.paragraphs.map((p, k) => <div key={k} style={{ marginBottom: 4 }}>{area(p, (v) => set({ neighbours: { ...d.neighbours!, paragraphs: d.neighbours!.paragraphs.map((x, m) => (m === k ? v : x)) } }), 4)}</div>)}
          {small("What it means for the country")}
          {d.neighbours.reflections.map((p, k) => <div key={k} style={{ marginBottom: 4 }}>{area(p, (v) => set({ neighbours: { ...d.neighbours!, reflections: d.neighbours!.reflections.map((x, m) => (m === k ? v : x)) } }), 2)}</div>)}
          <button style={btn()} onClick={() => set({ neighbours: null })}>Remove section</button>
        </div>
      ) : (
        <button style={btn()} onClick={() => set({ neighbours: { title: "", paragraphs: ["", ""], reflections: ["", ""] } })}>+ Neighbourhood section</button>
      )}
      <H>THREAT OUTLOOK BY DOMAIN</H>
      {(d.domains ?? []).map((x, i) => {
        const upd = (patch: Partial<typeof x>) => set({ domains: (d.domains ?? []).map((y, j) => (j === i ? { ...y, ...patch } : y)) });
        return (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "90px 120px 90px 1fr", gap: 6, marginBottom: 6, alignItems: "start" }}>
            <b style={{ fontSize: 12.5, paddingTop: 8 }}>{x.domain}</b>
            <select value={x.level} onChange={(e) => upd({ level: e.target.value as typeof x.level })} style={field}>{["Severe", "Significant", "Moderate", "Negligible"].map((l) => <option key={l}>{l}</option>)}</select>
            <select value={x.trend} onChange={(e) => upd({ trend: e.target.value as typeof x.trend })} style={field}><option value="up">▲ rising</option><option value="steady">▶ steady</option><option value="down">▼ easing</option></select>
            {area(x.note, (v) => upd({ note: v }), 2)}
          </div>
        );
      })}
      <H>SECURITY CALENDAR</H>
      {(d.calendar ?? []).map((x, i) => {
        const upd = (patch: Partial<typeof x>) => set({ calendar: (d.calendar ?? []).map((y, j) => (j === i ? { ...y, ...patch } : y)) });
        return (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "100px 1fr 100px 28px", gap: 6, marginBottom: 6 }}>
            <input value={x.date} placeholder="Date" onChange={(e) => upd({ date: e.target.value })} style={field} />
            <div>
              <input value={x.event} placeholder="Event" onChange={(e) => upd({ event: e.target.value })} style={{ ...field, marginBottom: 4 }} />
              {area(x.note, (v) => upd({ note: v }), 2, "Why it matters")}
            </div>
            <select value={x.alert} onChange={(e) => upd({ alert: e.target.value as typeof x.alert })} style={field}>{["Low", "Moderate", "High", "Extreme"].map((l) => <option key={l}>{l}</option>)}</select>
            <button style={btn()} onClick={() => set({ calendar: (d.calendar ?? []).filter((_, j) => j !== i) })}>✕</button>
          </div>
        );
      })}
      <button style={btn()} onClick={() => set({ calendar: [...(d.calendar ?? []), { date: "", event: "", note: "", alert: "Moderate" }] })}>+ Calendar date</button>
      <H>OUTLOOK</H>
      {area(d.outlook ?? "", (v) => set({ outlook: v }), 5)}
      <H>INDICATORS AND WARNINGS</H>
      {(d.indicators ?? []).map((x, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 28px", gap: 6, marginBottom: 4 }}>
          <input value={x} onChange={(e) => set({ indicators: (d.indicators ?? []).map((y, j) => (j === i ? e.target.value : y)) })} style={field} />
          <button style={btn()} onClick={() => set({ indicators: (d.indicators ?? []).filter((_, j) => j !== i) })}>✕</button>
        </div>
      ))}
      <button style={btn()} onClick={() => set({ indicators: [...(d.indicators ?? []), ""] })}>+ Indicator</button>
    </div>
  );
}
