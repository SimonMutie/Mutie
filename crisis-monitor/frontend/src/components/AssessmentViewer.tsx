import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ProductSwitch, TypePicker } from "./DigestViewer";
import StyleLibrary from "./StyleLibrary";
import AddSectionPanel from "./AddSectionPanel";
import { reportDocx } from "../report/htmlToDocx";
import { api, ApiError, type AssessmentContent, type AssessmentPageEdits, type AssessmentSummary } from "../api";

/**
 * Weekly and monthly security assessments (backend lib/periodicReport.ts): the key-incident map, the period in
 * statistics, strategic context articles and the regions at a glance. Admins write one now for any country, edit it on
 * the report itself (click and type, click a chip to change it, ▲▼ to move sections, articles and regions; the page
 * sends the changes here and they are saved), publish a link and save a PDF in the report's own design.
 */

const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const whyNotSaved = (e: unknown) =>
  e instanceof ApiError && e.status === 401
    ? "Your sign-in has lapsed. Sign in again in another tab, then press Save here again: your changes are kept."
    : e instanceof Error
      ? e.message
      : String(e);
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

export default function AssessmentViewer({ isAdmin, onClose, onSwitch, initialKind = "week", initialCountry }: { isAdmin: boolean; onClose: () => void; onSwitch?: (k: "digest" | "week" | "month" | "scenarios" | "election") => void; initialKind?: "week" | "month"; initialCountry?: string }) {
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
  const [addSec, setAddSec] = useState(false);
  // Editing on the page itself: the editing copy of the report, shown in place of the published one.
  const [editHtml, setEditHtml] = useState<string | null>(null);
  const editing = editHtml !== null;
  const setEditing = (on: boolean) => {
    if (!on) return setEditHtml(null);
    if (!id) return;
    setBusy("edit");
    api
      .assessmentForEditing(id)
      .then((r) => (r.editHtml ? setEditHtml(r.editHtml) : setMsg("Editing is for admins")))
      .catch((e) => setMsg(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(null));
  };
  const [styleOpen, setStyleOpen] = useState(false);
  const [pick, setPick] = useState(initialCountry && initialCountry !== "AFR" ? initialCountry : "KE");
  const [kind, setKind] = useState<"week" | "month">(initialKind);
  const [period, setPeriod] = useState<"last" | "current" | "custom">("last");
  // Custom dates: any span, compared with the span of the same length before it.
  const [cFrom, setCFrom] = useState("");
  const [cTo, setCTo] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);
  const editFrame = useRef<HTMLIFrameElement>(null);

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
    const key = (e: KeyboardEvent) => e.key === "Escape" && !editing && !styleOpen && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, editing, styleOpen]);

  const ready = useMemo(() => list.filter((r) => r.status === "ready"), [list]);
  const nameOf = (code: string) => available.find((a) => a.code === code)?.name ?? code;
  const fileName = content ? `${content.countryName.replace(/\s+/g, "_")}_${content.kind === "week" ? "Weekly" : "Monthly"}_Assessment_${content.from}_${content.to}` : "Assessment";

  const write = async () => {
    setBusy("write");
    setError(null);
    setHtml(null);
    setEditing(false);
    try {
      if (period === "custom" && (!cFrom || !cTo)) throw new Error("Choose the first and last day of the custom period.");
      const r = await api.assessmentRun(pick, kind, period === "custom" ? `${cFrom}..${cTo}` : period);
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
  const save = async (edits: AssessmentPageEdits) => {
    if (!id) return;
    setBusy("save");
    try {
      const r = await api.assessmentEdit(id, edits);
      setContent(r.content);
      setHtml(r.html);
      setMsg("Saved and republished");
      setEditHtml(null);
    } catch (e) {
      const why = whyNotSaved(e);
      setMsg(why);
      // The page keeps what was typed; its Save button can be pressed again.
      editFrame.current?.contentWindow?.postMessage({ type: "lens-edit-failed", why }, "*");
    }
    setBusy(null);
  };
  // The editing page posts its changes (Save) or asks to stop (Cancel). Only messages from that frame count.
  useEffect(() => {
    if (!editing) return;
    const on = (e: MessageEvent) => {
      if (e.source !== editFrame.current?.contentWindow) return;
      const m = e.data as { type?: string } & Partial<AssessmentPageEdits>;
      if (m?.type === "lens-edit-cancel") setEditHtml(null);
      else if (m?.type === "lens-edit-save") void save({ paths: m.paths ?? (m as { edits?: Record<string, string> }).edits ?? {}, cycles: m.cycles ?? {}, order: m.order ?? {}, dropped: m.dropped ?? [], hidden: m.hidden ?? [], figs: m.figs ?? {} });
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, id]);

  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(5,9,18,0.72)", zIndex: 3001, display: "flex", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ flex: 1, display: "flex", flexDirection: "column", maxWidth: 1240, margin: "0 auto", background: "#141b2b", borderRadius: 10, border: "1px solid rgba(255,255,255,0.12)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", flexWrap: "wrap", color: "#e6e9ef" }}>
          <ProductSwitch current="analysis" onPick={(k) => (k === "digest" ? onClose() : k === "scenarios" || k === "election" ? onSwitch?.(k) : undefined)} />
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
{isAdmin && <button style={btn(styleOpen)} onClick={() => setStyleOpen(true)} title="What the platform has learned about how you write: your rewrites and the articles you admire. Add articles here.">House style</button>}
            {isAdmin && <button style={btn(editing)} disabled={!content || busy === "edit"} onClick={() => setEditing(!editing)} title="Edit on the report itself: click any text and type, click a level or confidence chip to change it, ▲▼ to move sections, articles and regions">{busy === "edit" ? "Opening…" : editing ? "Stop editing" : "✎ Edit"}</button>}
            {isAdmin && <button style={btn(addSec)} disabled={!content || editing} onClick={() => setAddSec(!addSec)} title="Add a section written from your prompt: a topic analysed, an infographic, or both. It goes before the outlook; move, edit, hide or rewrite it like any other. Later reports write it again for their period.">＋ Add section</button>}
            <button
              style={btn(true)}
              disabled={!html || editing || busy === "pdf"}
              title="Download the report as a PDF, printed as designed (A4, maps and charts, page numbers); hidden sections come closed"
              onClick={async () => {
                if (!id) return;
                setBusy("pdf");
                setMsg("Printing the PDF…");
                try {
                  saveBlob(await api.reportPdf(`/api/periodic-reports/${id}/pdf`), `${toFileName(`Afrilens ${title}`)}.pdf`);
                  setMsg("PDF downloaded");
                } catch (e) {
                  setMsg(`${e instanceof Error ? e.message : String(e)} Opening the print window instead.`);
                  pdf();
                } finally {
                  setBusy(null);
                }
              }}
            >
              {busy === "pdf" ? "Printing…" : "PDF"}
            </button>
            <button
              style={btn()}
              disabled={!html || editing || busy === "word"}
              title="Download the report as a Word document: headings, text, tables, and the charts as pictures"
              onClick={async () => {
                if (!html) return;
                setBusy("word");
                try {
                  saveBlob(await reportDocx(html, title), `${toFileName(`Afrilens ${title}`)}.docx`);
                  setMsg("Word document downloaded");
                } catch (e) {
                  setMsg(e instanceof Error ? e.message : String(e));
                } finally {
                  setBusy(null);
                }
              }}
            >
              {busy === "word" ? "Preparing…" : "Word"}
            </button>
            <button style={btn()} disabled={!html || editing} onClick={pdf} title="Print, or save as PDF from the print window">Print</button>
            {isAdmin && (
              <button style={btn(!!shareUrl)} disabled={!html || busy === "share"} onClick={() => void share()} title="Publish a link anyone can open, no account needed, with every animation, map and hover card">
                {busy === "share" ? "Publishing…" : shareUrl ? "Copy share link" : "Share link"}
              </button>
            )}
            {isAdmin && shareUrl && <button style={btn()} onClick={() => void unshare()}>Unpublish</button>}
            <button style={btn()} disabled={!html || editing} onClick={download}>Download</button>
            <button style={btn()} onClick={onClose} aria-label="Close">✕</button>
          </span>
        </div>
        {isAdmin && addSec && id && (
          <AddSectionPanel
            onClose={() => setAddSec(false)}
            onAdd={async (prompt, mode) => {
              const r = await api.assessmentAddSection(id, { prompt, mode });
              await open(id);
              setMsg(`Added “${r.section}”: move, edit or rewrite it in ✎ Edit.`);
              return r.section;
            }}
          />
        )}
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
              {(["last", "current", "custom"] as const).map((p, i) => (
                <button key={p} style={{ ...btn(period === p), borderRadius: i === 0 ? "6px 0 0 6px" : i === 2 ? "0 6px 6px 0" : 0 }} onClick={() => setPeriod(p)}>
                  {p === "last" ? `Last full ${kind}` : p === "current" ? `This ${kind} so far` : "Custom dates"}
                </button>
              ))}
            </span>
            {period === "custom" && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                <input type="date" value={cFrom} max={cTo || undefined} onChange={(e) => setCFrom(e.target.value)} style={dateInput} aria-label="First day" />
                <span>to</span>
                <input type="date" value={cTo} min={cFrom || undefined} onChange={(e) => setCTo(e.target.value)} style={dateInput} aria-label="Last day" />
              </span>
            )}
            <button style={{ ...btn(true), fontWeight: 700 }} disabled={!!busy} onClick={() => void write()}>{busy === "write" ? "Writing…" : `Write the ${kind === "week" ? "weekly" : "monthly"} analysis`}</button>
          </div>
        )}
        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          <div style={{ flex: 1, background: "#e9ebef", overflow: "hidden", position: "relative" }}>
            {error && <div style={{ padding: 20, color: "#b91c1c", background: "#fff" }}>{error}</div>}
            {!error && !html && busy !== "write" && <div style={{ padding: 20, color: "#5b6573" }}>{id ? "Loading…" : isAdmin ? "No report yet: pick a country and write one." : "No report has been published yet."}</div>}
            {busy === "write" && <div style={{ padding: 20, color: "#5b6573" }}>Writing the {nameOf(pick)} {kind === "week" ? "weekly" : "monthly"} assessment: counting the incidents, drawing the maps and writing the analysis takes a minute or two…</div>}
            {editing && <iframe ref={editFrame} key="edit" title={`${title} (editing)`} srcDoc={editHtml!} sandbox="allow-scripts allow-modals" style={{ width: "100%", height: "100%", border: 0 }} />}
            {busy === "save" && <div style={{ position: "absolute", top: 12, right: 18, background: "#0d1b2a", color: "#f3d77a", padding: "6px 12px", borderRadius: 6, fontSize: 12.5 }}>Saving and republishing…</div>}
            {html && !editing && <iframe ref={frame} title={title} srcDoc={html} sandbox="allow-same-origin allow-modals allow-popups allow-popups-to-escape-sandbox" style={{ width: "100%", height: "100%", border: 0 }} />}
          </div>
        </div>
      </div>
      {styleOpen && <StyleLibrary onClose={() => setStyleOpen(false)} />}
    </div>,
    document.body
  );
}

const dateInput: React.CSSProperties = { background: "#0f172a", color: "#e6e9ef", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 6, padding: "4px 6px", fontSize: 12, colorScheme: "dark" };

/** Saves a file the browser holds. */
function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const toFileName = (s: string) => s.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 90) || "report";
