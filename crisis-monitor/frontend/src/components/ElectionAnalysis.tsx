import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ProductSwitch } from "./DigestViewer";
import StyleLibrary from "./StyleLibrary";
import { reportDocx } from "../report/htmlToDocx";
import { api, ApiError, type AssessmentPageEdits, type ElectionReportSummary } from "../api";
import ElectionIncidentForm from "./ElectionIncidentForm";

/**
 * Election analysis (backend lib/electionReport.ts), first for Kenya's 2027 General Election: political violence and
 * incitement collected, curated, counted and mapped; the electoral timeline; the analyst's own assessments, set in word
 * for word with infographics from their figures; the period's key developments; the outlook. Admins write one now
 * (choosing the period and pasting their assessments), edit it on the page itself, publish a link and save a PDF.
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
const PERIODS = [30, 60, 90] as const;
const whyNotSaved = (e: unknown) =>
  e instanceof ApiError && e.status === 401
    ? "Your sign-in has lapsed. Sign in again in another tab, then press Save here again: your changes are kept."
    : e instanceof Error
      ? e.message
      : String(e);


export default function ElectionAnalysis({ isAdmin, onClose, onSwitch }: { isAdmin: boolean; onClose: () => void; onSwitch?: (k: "digest" | "week" | "month" | "scenarios" | "election") => void }) {
  const [list, setList] = useState<ElectionReportSummary[]>([]);
  const [id, setId] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [title, setTitle] = useState("Election analysis");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [days, setDays] = useState<number>(60);
  // Custom dates (days = 0): any span.
  const [cFrom, setCFrom] = useState("");
  const [cTo, setCTo] = useState("");
  const [writeups, setWriteups] = useState("");
  const [showWriteups, setShowWriteups] = useState(false);
  const [editHtml, setEditHtml] = useState<string | null>(null);
  const [styleOpen, setStyleOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [hasRisk, setHasRisk] = useState(false);
  // A section written from the analyst's prompt.
  const [addSec, setAddSec] = useState(false);
  const [secPrompt, setSecPrompt] = useState("");
  const [secMode, setSecMode] = useState<"analysis" | "infographic" | "both">("analysis");
  const frame = useRef<HTMLIFrameElement>(null);
  const editFrame = useRef<HTMLIFrameElement>(null);
  const editing = editHtml !== null;

  const loadList = useCallback(async () => {
    const r = await api.electionReports();
    setList(r.reports);
    setWriteups((w) => w || r.writeups);
    return r.reports;
  }, []);
  useEffect(() => {
    loadList()
      .then((l) => setId((cur) => cur ?? l.find((x) => x.status === "ready")?.id ?? null))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [loadList]);
  useEffect(() => {
    if (!id) return;
    setHtml(null);
    setError(null);
    setEditHtml(null);
    api
      .electionReport(id)
      .then((r) => {
        setHtml(r.html);
        setHasRisk(!!r.content?.riskMatrix);
        setTitle(r.title ?? "Election analysis");
        setShareUrl(r.share ? `${window.location.origin}${r.share}` : null);
        if (!r.html) setError(r.report.error ? `This analysis could not be written: ${r.report.error}` : "This analysis is still being written.");
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !editing && !styleOpen && !showWriteups && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, editing, styleOpen, showWriteups]);

  const write = async () => {
    setBusy("write");
    setError(null);
    setMsg("");
    setShowWriteups(false);
    try {
      if (!days && (!cFrom || !cTo)) throw new Error("Choose the first and last day of the custom period.");
      const r = await api.electionRun(days ? { days, writeups } : { days: 60, writeups, from: cFrom, to: cTo });
      await loadList();
      setId(r.report.id);
      setMsg("Written");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const startEdit = async (on: boolean) => {
    if (!on) return setEditHtml(null);
    if (!id) return;
    setBusy("edit");
    try {
      const r = await api.electionForEditing(id);
      if (r.editHtml) setEditHtml(r.editHtml);
      else setMsg("Editing is for admins");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const save = async (edits: AssessmentPageEdits) => {
    if (!id) return;
    setBusy("save");
    try {
      const r = await api.electionEdit(id, edits);
      setHtml(r.html);
      setEditHtml(null);
      setMsg(edits.removed?.length ? `Saved: ${edits.removed.length} incident${edits.removed.length === 1 ? "" : "s"} removed, map and figures recounted` : "Saved and republished");
    } catch (e) {
      const why = whyNotSaved(e);
      setMsg(why);
      editFrame.current?.contentWindow?.postMessage({ type: "lens-edit-failed", why }, "*");
    }
    setBusy(null);
  };
  useEffect(() => {
    if (!editing) return;
    const on = (e: MessageEvent) => {
      if (e.source !== editFrame.current?.contentWindow) return;
      const m = e.data as { type?: string; edits?: Record<string, string>; removed?: string[] } & Partial<AssessmentPageEdits>;
      if (m?.type === "lens-edit-cancel") setEditHtml(null);
      else if (m?.type === "lens-edit-save") void save({ paths: m.edits ?? m.paths ?? {}, cycles: m.cycles ?? {}, order: m.order ?? {}, removed: m.removed ?? [], dropped: m.dropped ?? [], hidden: m.hidden ?? [], figs: m.figs ?? {} });
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, id]);

  const share = async () => {
    if (!id) return;
    if (shareUrl) {
      await navigator.clipboard?.writeText(shareUrl).catch(() => undefined);
      setMsg("Link copied");
      return;
    }
    setBusy("share");
    try {
      const r = await api.shareElection(id);
      const url = `${window.location.origin}${r.path}`;
      setShareUrl(url);
      await navigator.clipboard?.writeText(url).catch(() => undefined);
      setMsg("Published; link copied");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const unshare = async () => {
    if (!id) return;
    await api.unshareElection(id).catch(() => undefined);
    setShareUrl(null);
    setMsg("Link withdrawn");
  };
  const pdf = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };
  const download = () => {
    if (!html) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = `afrilens-election-analysis-kenya-${list.find((x) => x.id === id)?.period_to ?? "report"}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const ready = list.filter((r) => r.status === "ready");
  const wuWords = writeups.trim() ? writeups.trim().split(/\s+/).length : 0;

  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(5,9,18,0.72)", zIndex: 3001, display: "flex", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ flex: 1, display: "flex", flexDirection: "column", maxWidth: 1240, margin: "0 auto", background: "#141b2b", borderRadius: 10, border: "1px solid rgba(255,255,255,0.12)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", flexWrap: "wrap", color: "#e6e9ef" }}>
          <ProductSwitch current="election" onPick={(k) => (k === "digest" ? onClose() : k === "election" ? undefined : onSwitch?.(k))} />
          <select value={id ?? ""} onChange={(e) => setId(e.target.value || null)} style={{ ...btn(), padding: "6px 8px", background: "#1d2638", maxWidth: 380 }} aria-label="Analysis">
            {!ready.length && <option value="">No analysis yet</option>}
            {ready.map((r) => (
              <option key={r.id} value={r.id}>
                Kenya 2027 · {fmt(r.period_from)} – {fmt(r.period_to)}{r.edited_at ? " · edited" : ""}
              </option>
            ))}
          </select>
          <span style={{ marginLeft: "auto", display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            {msg && <span style={{ fontSize: 12, color: "#9fb2c8", maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{msg}</span>}
            {isAdmin && <button style={btn(styleOpen)} onClick={() => setStyleOpen(true)} title="What the platform has learned about how you write: your rewrites and the articles you admire">House style</button>}
            {isAdmin && <button style={btn(editing)} disabled={!html || busy === "edit"} onClick={() => void startEdit(!editing)} title="Edit on the report itself: click any text and type, click a level to change it, ▲▼ to move sections and articles">{busy === "edit" ? "Opening…" : editing ? "Stop editing" : "✎ Edit"}</button>}
            <button
              style={btn(true)}
              disabled={!html || editing || busy === "pdf"}
              title="Download the report as a PDF, printed as designed (A4, maps and charts, page numbers); hidden sections come closed"
              onClick={async () => {
                if (!id) return;
                setBusy("pdf");
                setMsg("Printing the PDF…");
                try {
                  saveBlob(await api.reportPdf(`/api/election-reports/${id}/pdf`), `${toFileName(`Afrilens ${title}`)}.pdf`);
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
            {isAdmin && <button style={btn(!!shareUrl)} disabled={!html || busy === "share"} onClick={() => void share()}>{busy === "share" ? "Publishing…" : shareUrl ? "Copy share link" : "Share link"}</button>}
            {isAdmin && shareUrl && <button style={btn()} onClick={() => void unshare()}>Unpublish</button>}
            <button style={btn()} disabled={!html || editing} onClick={download}>Download</button>
            <button style={btn()} onClick={onClose} aria-label="Close">✕</button>
          </span>
        </div>
        {isAdmin && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", flexWrap: "wrap", color: "#c9d1dd", fontSize: 12.5, background: "#111827" }}>
            <span style={{ fontSize: 11, letterSpacing: "0.12em", fontWeight: 700, color: "#8b93a3" }}>WRITE NOW</span>
            <span style={{ color: "#e6e9ef", fontWeight: 600 }}>Kenya · 2027 General Election</span>
            <span style={{ display: "inline-flex" }}>
              {PERIODS.map((d, i) => (
                <button key={d} style={{ ...btn(days === d), borderRadius: i === 0 ? "6px 0 0 6px" : 0 }} onClick={() => setDays(d)}>
                  Last {d === 30 ? "month" : `${d / 30} months`}
                </button>
              ))}
              <button style={{ ...btn(days === 0), borderRadius: "0 6px 6px 0" }} onClick={() => setDays(0)}>Custom dates</button>
            </span>
            {days === 0 && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                <input type="date" value={cFrom} max={cTo || undefined} onChange={(e) => setCFrom(e.target.value)} style={dateInput} aria-label="First day" />
                <span>to</span>
                <input type="date" value={cTo} min={cFrom || undefined} onChange={(e) => setCTo(e.target.value)} style={dateInput} aria-label="Last day" />
              </span>
            )}
            <button style={btn(showWriteups || wuWords > 0)} onClick={() => setShowWriteups(!showWriteups)} title="Your own assessments, published in the report word for word, with infographics drawn from their figures">
              Your assessments{wuWords ? ` (${wuWords.toLocaleString()} words)` : ""} {showWriteups ? "▴" : "▾"}
            </button>
            <button style={{ ...btn(true), fontWeight: 700 }} disabled={!!busy} onClick={() => void write()}>{busy === "write" ? "Writing…" : "Write the election analysis"}</button>
            <button style={{ ...btn(addSec), marginLeft: "auto" }} disabled={!html || !!busy || editing} onClick={() => setAddSec(!addSec)} title="Add a section written from your prompt: a topic analysed, an infographic, or both. It goes before the outlook; move, edit, hide or rewrite it like any other. Later reports write it again for their period.">
              ＋ Add section
            </button>
            <button
              style={btn(false)}
              disabled={!html || !!busy}
              title="The Electoral Risk Observatory: the period's incidents, statements and developments placed on the strategic risk quadrant, month on month, with the eight-risk register, the convergence pathways and the strategic takeaway. It follows the violence map in the report."
              onClick={async () => {
                if (!id) return;
                setBusy("risk");
                setMsg(hasRisk ? "Reading the period again for the risk quadrant…" : "Building the risk quadrant: placing the incidents and developments, scoring the eight risks…");
                try {
                  const r = await api.electionRiskMatrix(id);
                  const again = await api.electionReport(id);
                  setHtml(again.html);
                  setHasRisk(true);
                  setMsg(`Risk quadrant ready: ${r.points} points placed. It follows the violence map.`);
                } catch (e) {
                  setMsg("");
                  setError(e instanceof Error ? e.message : String(e));
                } finally {
                  setBusy(null);
                }
              }}
            >
              {busy === "risk" ? "Building…" : hasRisk ? "↻ Refresh risk quadrant" : "＋ Add risk quadrant"}
            </button>
            <button
              style={btn(false)}
              disabled={!html || !!busy}
              title="Reads the last three months of election coverage (political, institutional and government statements, electoral processes, deadlines, procurement, contestation) into the risk quadrant, places the incidents, and writes each month's reading. It also runs on its own every 15 minutes."
              onClick={async () => {
                if (!id) return;
                setBusy("fill");
                setError(null);
                try {
                  for (let i = 0; i < 40; i++) {
                    const r = await api.electionRiskStep();
                    const pts = r.status.months.reduce((a, m) => a + m.points, 0);
                    const toWrite = r.status.months.filter((m) => m.points && m.stale).length;
                    setMsg(r.status.unread ? `Reading coverage: ${r.status.unread} stories left · ${pts} points placed` : toWrite ? `Writing the monthly readings: ${toWrite} to go · ${pts} points` : `Quadrant filled: ${pts} points over ${r.status.months.filter((m) => m.points).length} months${r.status.pending ? ` · ${r.status.pending} await your approval in ✎ Edit` : ""}`);
                    if (!r.status.unread && (!toWrite || (!r.wrote && !r.refresh.read))) break;
                  }
                  const again = await api.electionReport(id);
                  setHtml(again.html);
                } catch (e) {
                  setError(e instanceof Error ? e.message : String(e));
                } finally {
                  setBusy(null);
                }
              }}
            >
              {busy === "fill" ? "Filling…" : "⟳ Fill quadrant (3 months)"}
            </button>
            <button style={btn(adding)} disabled={!html} onClick={() => setAdding(!adding)} title="Add an incident the collection missed: it joins this report's map, figures and log, and the spotlight's live map">＋ Add incident</button>
          </div>
        )}
        {isAdmin && adding && id && (
          <div style={{ padding: "12px 14px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", background: "#0f1624" }}>
            <ElectionIncidentForm
              dark
              onAdd={async (x) => {
                const r = await api.electionAddIncident({ ...x, reportId: id });
                if (r.html) setHtml(r.html);
                return { id: r.incident?.id, message: r.inReport ? "Added: this report's map, figures and log now include it, and so does the spotlight." : "Added to the spotlight's live map; its date is outside this report's period." };
              }}
              onCancel={() => setAdding(false)}
            />
          </div>
        )}
        {isAdmin && addSec && id && (
          <div style={{ padding: "10px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", background: "#0b1220", display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ fontSize: 11, letterSpacing: "0.12em", fontWeight: 700, color: "#8b93a3" }}>ADD A SECTION · WHAT SHOULD IT COVER?</span>
            <textarea value={secPrompt} onChange={(e) => setSecPrompt(e.target.value)} rows={3} placeholder="e.g. An analysis of how the IEBC technology tender dispute could affect the credibility of the election; or: an infographic of the incidents by county and kind" style={{ width: "100%", background: "#0f172a", color: "#e6e9ef", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 6, padding: 8, fontSize: 13, fontFamily: "inherit" }} />
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {(["analysis", "infographic", "both"] as const).map((m) => (
                <button key={m} style={btn(secMode === m)} onClick={() => setSecMode(m)}>{m === "analysis" ? "Written analysis" : m === "infographic" ? "Infographic" : "Analysis with infographic"}</button>
              ))}
              <button
                style={{ ...btn(true), fontWeight: 700, marginLeft: "auto" }}
                disabled={secPrompt.trim().length < 8 || !!busy}
                onClick={async () => {
                  setBusy("section");
                  setError(null);
                  setMsg("Writing the section from the report's material…");
                  try {
                    const r = await api.electionAddSection(id, { prompt: secPrompt.trim(), mode: secMode });
                    const again = await api.electionReport(id);
                    setHtml(again.html);
                    setMsg(`Added “${r.section}” before the outlook: move, edit or rewrite it in ✎ Edit.`);
                    setSecPrompt("");
                    setAddSec(false);
                  } catch (e) {
                    setMsg("");
                    setError(e instanceof Error ? e.message : String(e));
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                {busy === "section" ? "Writing…" : "Write and add the section"}
              </button>
            </div>
          </div>
        )}
        {isAdmin && showWriteups && (
          <div style={{ padding: "10px 14px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", background: "#0f1624", color: "#c9d1dd" }}>
            <div style={{ fontSize: 12.5, marginBottom: 8, color: "#9fb2c8" }}>
              Paste your assessments. They go into the report exactly as written: a heading line starts a section, a title line starts an article, a blank line separates sections. Infographics are drawn only from figures you state. Kept for next time.
            </div>
            <textarea value={writeups} onChange={(e) => setWriteups(e.target.value)} placeholder={"Electoral Calendar Progress\nIEBC Advances 2027 Election Calendar as …\nThe Independent Electoral and Boundaries Commission (IEBC) has …\n\nOpinion Polls\n…"} style={{ width: "100%", boxSizing: "border-box", minHeight: 220, background: "#0b111c", color: "#e6e9ef", border: "1px solid rgba(255,255,255,0.16)", borderRadius: 6, padding: "10px 12px", fontSize: 13, lineHeight: 1.55, fontFamily: "inherit", resize: "vertical" }} />
          </div>
        )}
        <div style={{ flex: 1, background: "#e9ebef", overflow: "hidden", position: "relative" }}>
          {error && <div style={{ padding: 20, color: "#b91c1c", background: "#fff" }}>{error}</div>}
          {!error && !html && busy !== "write" && <div style={{ padding: 20, color: "#5b6573" }}>{id ? "Loading…" : isAdmin ? "No election analysis yet: choose the period, paste your assessments if you have them, and write the first." : "No election analysis has been published yet."}</div>}
          {busy === "write" && <div style={{ padding: 20, color: "#5b6573" }}>Writing the election analysis: topping up the collection, reading and coding every incident, drawing the maps and writing the analysis. This takes a few minutes…</div>}
          {busy === "save" && <div style={{ position: "absolute", top: 12, right: 18, background: "#0d1b2a", color: "#f3d77a", padding: "6px 12px", borderRadius: 6, fontSize: 12.5, zIndex: 2 }}>Saving and republishing…</div>}
          {editing && <iframe ref={editFrame} key="edit" title={`${title} (editing)`} srcDoc={editHtml!} sandbox="allow-scripts allow-modals" style={{ width: "100%", height: "100%", border: 0 }} />}
          {html && !editing && busy !== "write" && <iframe ref={frame} title={title} srcDoc={html} sandbox="allow-same-origin allow-modals allow-popups allow-popups-to-escape-sandbox" style={{ width: "100%", height: "100%", border: 0 }} />}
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
