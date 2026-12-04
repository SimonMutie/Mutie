import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, type AfrTask } from "../api";
import DeckStudio from "../deck/DeckStudio";
import type { DeckData } from "../deck/types";
import { addArea, addArrow, addPin, addText, beginMove, colorOf, deletable, isText, labelOf, movable, pick, recolor, resizeShape, resizeText, serializeMap, sizable, svgPoint, tooSmall, type EditTool } from "./mapEditor";

/** The map's layers the viewer can switch, by the data-layer names the map is drawn with (lib/taskMap.ts). */
const LAYERS: { key: string; label: string }[] = [
  { key: "annotations", label: "Annotations" },
  { key: "incidents", label: "Incidents" },
  { key: "route", label: "Route & risk" },
  { key: "corridor", label: "Corridor / area" },
  { key: "towns", label: "Towns" },
  { key: "endpoints", label: "Start & end" },
  { key: "labels", label: "Place names" },
  { key: "grid", label: "Grid" },
  { key: "user", label: "Your additions" },
];
const TOOLS: { key: EditTool; label: string; hint: string }[] = [
  { key: "select", label: "Select", hint: "Click to select; drag labels and callouts to move them" },
  { key: "text", label: "Text", hint: "Click where the note goes" },
  { key: "arrow", label: "Arrow", hint: "Drag from the start to the point" },
  { key: "area", label: "Area", hint: "Drag from the centre outwards" },
  { key: "pin", label: "Pin", hint: "Click where the pin goes" },
];
const KIND: Record<string, { label: string; color: string }> = {
  armed_conflict: { label: "Armed clash", color: "#c62828" },
  air_strike: { label: "Air/drone strike", color: "#6a1b9a" },
  terrorism: { label: "Terrorism/IED", color: "#212121" },
  attack_civilians: { label: "Attack on civilians", color: "#ad1457" },
  intercommunal: { label: "Intercommunal", color: "#e65100" },
  crime: { label: "Crime", color: "#1565c0" },
  kidnapping: { label: "Kidnapping", color: "#00838f" },
  unrest: { label: "Unrest", color: "#f9a825" },
  security_ops: { label: "Security op", color: "#2e7d32" },
  humanitarian: { label: "Humanitarian", color: "#6d4c41" },
  other: { label: "Other", color: "#78909c" },
};

/**
 * An AfrIntel task's product, full screen. A map: every layer and every kind of incident can be switched on and
 * off, it can be zoomed, and it downloads as PNG or SVG exactly as shown, with the incidents as CSV. An analysis:
 * the report page, which prints to PDF, downloads as HTML, and its events as CSV.
 */
export default function TaskMapViewer({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const [task, setTask] = useState<AfrTask | null>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [deck, setDeck] = useState<DeckData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hiddenKinds, setHiddenKinds] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState(1);
  const holder = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  // ── Editing the map before download (mapEditor.ts). Edits are saved with the task, so the map reopens as edited.
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<EditTool>("select");
  const [color, setColor] = useState("#b71c1c");
  const [sel, setSel] = useState<SVGGraphicsElement | null>(null);
  const [selBox, setSelBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [textEdit, setTextEdit] = useState<{ el: SVGTextElement; value: string; before: string } | null>(null);
  const [saveState, setSaveState] = useState<"saving" | "saved" | "unsaved" | "error" | null>(null);
  const [saveError, setSaveError] = useState("");
  const [undoCount, setUndoCount] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const undoStack = useRef<string[]>([]);
  // ── The map's public link.
  const [shareOpen, setShareOpen] = useState(false);
  const [shareToken, setShareToken] = useState<string | null | undefined>(undefined);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareMsg, setShareMsg] = useState("");
  const shareUrl = shareToken ? `${window.location.origin}/map/${shareToken}` : "";
  const openShare = () => {
    setShareOpen(!shareOpen);
    setShareMsg("");
    if (shareToken === undefined) api.afrIntelMapShare(taskId).then((s) => setShareToken(s.token)).catch(() => setShareToken(null));
  };
  const shareAct = async (make: boolean) => {
    setShareBusy(true);
    setShareMsg("");
    try {
      if (make) {
        if (saveState === "unsaved" || saveTimer.current) saveRef.current(); // the link shows the latest edits
        const s = await api.shareAfrIntelMap(taskId);
        setShareToken(s.token);
        await navigator.clipboard?.writeText(`${window.location.origin}/map/${s.token}`).then(() => setShareMsg("Link copied.")).catch(() => undefined);
      } else {
        await api.unshareAfrIntelMap(taskId);
        setShareToken(null);
        setShareMsg("The link no longer works.");
      }
    } catch (e) {
      setShareMsg(e instanceof Error ? e.message : "Could not change the link.");
    } finally {
      setShareBusy(false);
    }
  };
  const saveTimer = useRef<number | null>(null);
  const drag = useRef<
    | { kind: "move"; apply: (dx: number, dy: number) => void; x: number; y: number; before: string; moved: boolean }
    | { kind: "draw"; el: Element; update: (x: number, y: number) => void; before: string }
    | null
  >(null);

  useEffect(() => {
    let live = true;
    api.afrIntelTask(taskId).then((t) => {
      if (!live) return;
      setTask(t);
      if (t.status !== "done") return;
      if (t.result?.kind === "presentation" || t.spec.kind === "presentation") {
        api.afrIntelTaskDeck(taskId).then((d) => live && setDeck(d)).catch((e) => live && setError(e.message));
        return;
      }
      const analysis = t.result?.kind === "analysis" || t.spec.kind === "analysis";
      (analysis ? api.afrIntelTaskReport(taskId).then((h) => live && setHtml(h)) : api.afrIntelTaskSvg(taskId).then((s) => live && setSvg(s))).catch((e) => live && setError(e.message));
    }).catch((e) => live && setError(e instanceof Error ? e.message : "Could not open the task."));
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      live = false;
      window.removeEventListener("keydown", key);
    };
  }, [taskId, onClose]);

  const name = (task?.result?.title ?? "afrintel").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
  const save = (blob: Blob, file: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  /** The map as currently shown: hidden layers and kinds left out. */
  const shownSvg = (): string | null => {
    const el = holder.current?.querySelector("svg");
    if (!el) return svg;
    const copy = el.cloneNode(true) as SVGSVGElement;
    copy.querySelectorAll("[data-layer],[data-cls]").forEach((n) => {
      const l = n.getAttribute("data-layer"), c = n.getAttribute("data-cls");
      if ((l && hidden.has(l)) || (c && hiddenKinds.has(c))) n.remove();
    });
    const w = svg?.match(/width="(\d+)"/)?.[1], h = svg?.match(/height="([\d.]+)"/)?.[1];
    if (w && h) {
      copy.setAttribute("width", w);
      copy.setAttribute("height", h);
    }
    copy.removeAttribute("style");
    return new XMLSerializer().serializeToString(copy);
  };
  const png = () => {
    const s = shownSvg();
    if (!s) return;
    const img = new Image();
    const url = URL.createObjectURL(new Blob([s], { type: "image/svg+xml" }));
    img.onload = () => {
      const scale = 2;
      const c = document.createElement("canvas");
      c.width = img.naturalWidth * scale;
      c.height = img.naturalHeight * scale;
      const g = c.getContext("2d")!;
      g.scale(scale, scale);
      g.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      c.toBlob((b) => b && save(b, `${name}.png`), "image/png");
    };
    img.src = url;
  };
  const csv = () => {
    const rows = task?.result?.incidents ?? [];
    const analysis = task?.result?.kind === "analysis";
    const head = analysis
      ? ["Date", "Kind", "Severity", "Place", "Latitude", "Longitude", "Killed", "Source", "Description"]
      : ["No.", "Date", "Kind", "Severity", "Type", "Place", "Latitude", "Longitude", "Distance from road (km)", "Km along route", "Side", "Killed", "Injured", "Abducted", "Source", "Description", "Link"];
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const src = (s: string) => (s === "lens" ? "Lens monitoring" : "Your incident database");
    const lines = [
      head.map(q).join(","),
      ...rows.map((r) =>
        (analysis
          ? [r.date, KIND[r.cls ?? ""]?.label ?? r.type, r.severity, r.place, r.lat, r.lon, r.deaths, src(r.source), r.description]
          : [r.n ?? "", r.date, KIND[r.cls ?? ""]?.label ?? "", r.severity, r.type, r.place, r.lat, r.lon, r.distanceKm.toFixed(2), r.chainageKm?.toFixed(1) ?? "", r.side ?? "", r.deaths, r.injured, r.abducted, src(r.source), r.description, r.url ?? ""]
        ).map(q).join(",")
      ),
    ];
    save(new Blob(["﻿" + lines.join("\n")], { type: "text/csv" }), `${name}-${analysis ? "events" : "incidents"}.csv`);
  };

  const size = useMemo(() => ({ w: svg?.match(/width="(\d+)"/)?.[1] ?? null, h: svg?.match(/height="([\d.]+)"/)?.[1] ?? null }), [svg]);
  const live = () => holder.current?.querySelector("svg") ?? null;
  const display = (s: string) => s.replace(/<svg ([^>]*?)width="\d+" height="[\d.]+"/, '<svg $1width="100%" height="auto"');
  // The map is put on the page once per version (load, reset), then edited in place.
  useEffect(() => {
    if (!svg || !holder.current) return;
    holder.current.innerHTML = display(svg);
    undoStack.current = [];
    setUndoCount(0);
    setSel(null);
  }, [svg]);
  const placeSel = () => {
    const w = wrap.current;
    if (!sel || !w || !sel.isConnected) return setSelBox(null);
    const r = sel.getBoundingClientRect(), o = w.getBoundingClientRect();
    setSelBox({ left: r.left - o.left - 4, top: r.top - o.top - 4, width: r.width + 8, height: r.height + 8 });
  };
  useEffect(placeSel, [sel, zoom, hidden, hiddenKinds]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveEdits = () => {
    const el = live();
    if (!el) return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
    setSaveState("saving");
    api
      .saveAfrIntelMap(taskId, serializeMap(el, size.w, size.h))
      .then(() => setSaveState("saved"))
      .catch((e) => {
        setSaveState("error");
        setSaveError(e instanceof Error ? e.message : "Could not save.");
      });
  };
  const saveRef = useRef(saveEdits);
  saveRef.current = saveEdits;
  useEffect(() => () => {
    // Closing with an edit not yet saved: save it now.
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveRef.current();
    }
  }, []);
  /** Records a change: undo goes back to `before`, and the map is saved shortly. */
  const changed = (before: string) => {
    undoStack.current.push(before);
    if (undoStack.current.length > 60) undoStack.current.shift();
    setUndoCount(undoStack.current.length);
    setSaveState("unsaved");
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => saveRef.current(), 1200);
    requestAnimationFrame(placeSel);
  };
  const snapshot = () => live()?.outerHTML ?? "";
  const undo = () => {
    const prev = undoStack.current.pop();
    if (prev === undefined || !holder.current) return;
    holder.current.innerHTML = prev;
    setUndoCount(undoStack.current.length);
    setSel(null);
    setSaveState("unsaved");
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => saveRef.current(), 1200);
  };
  const reset = async () => {
    setConfirmReset(false);
    try {
      await api.saveAfrIntelMap(taskId, null);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
      setSvg(await api.afrIntelTaskSvgOriginal(taskId));
      setSaveState(null);
    } catch (e) {
      setSaveState("error");
      setSaveError(e instanceof Error ? e.message : "Could not reset.");
    }
  };
  const openText = (el: SVGTextElement) => {
    setSel(el);
    setTextEdit({ el, value: el.textContent ?? "", before: snapshot() });
  };
  const finishText = (keep: boolean) => {
    const t = textEdit;
    setTextEdit(null);
    if (!t || !keep) return;
    const v = t.value.trim();
    if (v === (t.el.textContent ?? "")) return;
    if (!v && t.el.hasAttribute("data-user")) {
      t.el.remove();
      setSel(null);
    } else t.el.textContent = v || " ";
    changed(t.before);
  };
  const removeSel = () => {
    const el = live();
    if (!sel || !el || !deletable(sel, el)) return;
    const before = snapshot();
    sel.remove();
    setSel(null);
    changed(before);
  };
  const recolorSel = (c: string) => {
    setColor(c);
    if (!sel) return;
    const before = snapshot();
    recolor(sel, c);
    changed(before);
  };
  const resizeSel = (by: number) => {
    if (!sel || (!isText(sel) && !sizable(sel))) return;
    const before = snapshot();
    if (isText(sel)) resizeText(sel, by);
    else resizeShape(sel, by > 0 ? 1.25 : 0.8);
    changed(before);
  };
  useEffect(() => {
    if (!editing) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input,textarea,select")) return;
      if ((e.key === "Delete" || e.key === "Backspace") && sel) {
        e.preventDefault();
        removeSel();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const onDown = (e: React.PointerEvent) => {
    const el = live();
    if (!editing || !el || e.button !== 0) return;
    if (textEdit) return finishText(true);
    const p = svgPoint(el, e.clientX, e.clientY);
    const before = snapshot();
    if (tool === "text" || tool === "pin") {
      e.preventDefault();
      const made = tool === "text" ? addText(el, p.x, p.y, color) : addPin(el, p.x, p.y, color);
      setTool("select");
      changed(before);
      if (isText(made)) openText(made);
      else setSel(made);
      return;
    }
    if (tool === "arrow" || tool === "area") {
      e.preventDefault();
      const d = tool === "arrow" ? addArrow(el, p.x, p.y, color) : addArea(el, p.x, p.y, color);
      drag.current = { kind: "draw", el: d.el, update: d.update, before };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    const target = pick(e.target as Element, el);
    setSel(target);
    if (target && movable(target)) {
      e.preventDefault();
      drag.current = { kind: "move", apply: beginMove(target), x: p.x, y: p.y, before, moved: false };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current, el = live();
    if (!d || !el) return;
    const p = svgPoint(el, e.clientX, e.clientY);
    if (d.kind === "draw") d.update(p.x, p.y);
    else {
      d.apply(p.x - d.x, p.y - d.y);
      d.moved = true;
      placeSel();
    }
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === "draw") {
      setTool("select");
      if (tooSmall(d.el)) d.el.remove();
      else {
        setSel(d.el as SVGGraphicsElement);
        changed(d.before);
      }
    } else if (d.moved) changed(d.before);
  };
  const onDouble = (e: React.MouseEvent) => {
    const el = live();
    if (!editing || !el) return;
    // The pointer is captured by the editor while dragging, so the double-click's own target is the editor: look
    // at what is under the pointer instead.
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const direct = under?.closest("text");
    if (direct && el.contains(direct)) return openText(direct as SVGTextElement);
    const t = labelOf(under ? pick(under, el) : null);
    if (t) openText(t);
  };
  const textBox = () => {
    const w = wrap.current, el = live();
    if (!textEdit || !w || !el) return null;
    const r = textEdit.el.getBoundingClientRect(), o = w.getBoundingClientRect();
    const scale = el.getBoundingClientRect().width / Number(size.w ?? el.viewBox.baseVal.width ?? 1);
    const fs = Number(textEdit.el.getAttribute("font-size") ?? 12) * scale;
    return { left: r.left - o.left - 6, top: r.top - o.top - 4, width: Math.max(r.width + 60, 220), fontSize: Math.max(12, fs) };
  };

  const kinds = useMemo(() => Object.entries(task?.result?.counts.byKind ?? {}).filter(([, n]) => n).sort((a, b) => b[1] - a[1]), [task]);
  const presentLayers = useMemo(() => LAYERS.filter((l) => svg?.includes(`data-layer="${l.key}"`) || (l.key === "user" && undoCount >= 0 && !!holder.current?.querySelector('[data-layer="user"]'))), [svg, undoCount]);
  const toggle = (set: Set<string>, k: string, apply: (s: Set<string>) => void) => {
    const n = new Set(set);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    apply(n);
  };
  const hideCss = [...[...hidden].map((l) => `.tmv [data-layer="${l}"]`), ...[...hiddenKinds].map((c) => `.tmv [data-cls="${c}"]`)].join(",");

  const btn = { padding: "7px 14px", fontSize: 13, cursor: "pointer", borderRadius: 6, border: "1px solid #d4af37", background: "rgba(212,175,55,0.15)", color: "#f3e3a6", fontWeight: 600 } as const;
  const chip = (on: boolean) => ({ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", fontSize: 12, cursor: "pointer", borderRadius: 999, border: `1px solid ${on ? "rgba(212,175,55,0.7)" : "rgba(255,255,255,0.18)"}`, background: on ? "rgba(212,175,55,0.14)" : "transparent", color: on ? "#f3e3a6" : "#8b93a3", fontWeight: 600, textDecoration: on ? "none" : "line-through" }) as const;
  const risk = task?.result?.risk;
  const riskColor = risk ? { Extreme: "#b71c1c", High: "#ef6c00", Moderate: "#f9a825", Low: "#2e7d32" }[risk.level] : null;

  return createPortal(
    <div role="dialog" aria-label={task?.result?.title ?? "AfrIntel"} onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(5,8,16,0.88)", zIndex: 5000, display: "flex", flexDirection: "column", padding: 18 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, color: "#e8e6e0", flexWrap: "wrap" }}>
        <b style={{ fontSize: 15, flex: 1, minWidth: 200 }}>
          {task?.result?.title ?? (task?.status === "failed" ? "The task could not be finished" : "Loading…")}
          {risk && riskColor && <span style={{ marginLeft: 10, fontSize: 11, letterSpacing: "0.1em", padding: "3px 8px", borderRadius: 4, background: riskColor, color: "#fff", verticalAlign: "middle" }}>{task?.result?.kind === "analysis" || task?.result?.kind === "presentation" ? "OUTLOOK" : "RISK"} {risk.level.toUpperCase()}</span>}
        </b>
        {svg && (
          <>
            <button
              style={{ ...btn, ...(editing ? { background: "#d4af37", color: "#14213d" } : {}) }}
              onClick={() => {
                setEditing(!editing);
                setSel(null);
                setTool("select");
                setTextEdit(null);
              }}
              aria-pressed={editing}
            >
              {editing ? "Done editing" : "Edit map"}
            </button>
            <span style={{ position: "relative" }}>
              <button style={{ ...btn, ...(shareToken ? { background: "rgba(34,197,94,0.15)", borderColor: "#22c55e", color: "#bbf7d0" } : {}) }} onClick={openShare} aria-expanded={shareOpen}>
                {shareToken ? "Shared link" : "Share link"}
              </button>
              {shareOpen && (
                <div style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", width: 380, zIndex: 10, background: "#0f1626", border: "1px solid rgba(212,175,55,0.5)", borderRadius: 8, padding: 12, boxShadow: "0 8px 30px rgba(0,0,0,0.5)", fontSize: 12.5, color: "#cbd5e1", fontWeight: 400 }}>
                  <div style={{ fontWeight: 700, color: "#f3e3a6", marginBottom: 6 }}>Publish this map by link</div>
                  <div style={{ marginBottom: 8, lineHeight: 1.45 }}>Anyone with the link can view and download the map, without signing in. They see it as you last edited it, and cannot change it.</div>
                  {shareToken === undefined && <div>Checking…</div>}
                  {shareToken === null && (
                    <button style={btn} disabled={shareBusy} onClick={() => void shareAct(true)}>
                      {shareBusy ? "Creating…" : "Create link"}
                    </button>
                  )}
                  {shareToken && (
                    <>
                      <input readOnly value={shareUrl} onFocus={(e) => e.target.select()} style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", borderRadius: 5, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(0,0,0,0.3)", color: "#e6edf7", fontSize: 12 }} />
                      <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                        <button style={btn} onClick={() => void navigator.clipboard?.writeText(shareUrl).then(() => setShareMsg("Link copied."))}>Copy</button>
                        <a href={shareUrl} target="_blank" rel="noreferrer" style={{ ...btn, textDecoration: "none" }}>Open</a>
                        <button style={{ ...btn, borderColor: "rgba(239,68,68,0.6)", color: "#fca5a5", background: "rgba(239,68,68,0.1)" }} disabled={shareBusy} onClick={() => void shareAct(false)}>
                          Stop sharing
                        </button>
                      </div>
                    </>
                  )}
                  {shareMsg && <div style={{ marginTop: 7, color: "#a7f3d0" }}>{shareMsg}</div>}
                </div>
              )}
            </span>
            <button style={btn} onClick={png}>Download PNG</button>
            <button style={btn} onClick={() => { const s = shownSvg(); if (s) save(new Blob([s], { type: "image/svg+xml" }), `${name}.svg`); }}>Download SVG</button>
            <button style={btn} onClick={csv}>Incidents (CSV)</button>
          </>
        )}
        {html && (
          <>
            <button style={btn} onClick={() => frame.current?.contentWindow?.print()}>Print / Save as PDF</button>
            <button style={btn} onClick={() => save(new Blob([html], { type: "text/html" }), `${name}.html`)}>Download HTML</button>
            <button style={btn} onClick={csv}>Events (CSV)</button>
          </>
        )}
        <button style={{ ...btn, borderColor: "#888", background: "transparent", color: "#ddd" }} onClick={onClose}>Close</button>
      </div>
      {svg && editing && (
        <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6, flexWrap: "wrap", padding: "6px 8px", borderRadius: 6, background: "rgba(212,175,55,0.08)", border: "1px solid rgba(212,175,55,0.35)" }}>
          <span style={{ fontSize: 11, letterSpacing: "0.12em", color: "#d4af37", fontWeight: 700, marginRight: 2 }}>EDIT</span>
          {TOOLS.map((t) => (
            <button key={t.key} title={t.hint} style={{ ...chip(tool === t.key), textDecoration: "none" }} onClick={() => setTool(t.key)} aria-pressed={tool === t.key}>
              {t.label}
            </button>
          ))}
          <label title={sel ? "Colour of the selected item" : "Colour for new items"} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "#cbd5e1", marginLeft: 6 }}>
            Colour
            <input type="color" value={sel ? colorOf(sel) : color} onChange={(e) => recolorSel(e.target.value)} style={{ width: 30, height: 22, padding: 0, border: "none", background: "none", cursor: "pointer" }} />
          </label>
          {labelOf(sel) && (
            <button style={{ ...chip(true), textDecoration: "none" }} onClick={() => openText(labelOf(sel)!)}>
              Edit text
            </button>
          )}
          {(isText(sel) || sizable(sel)) && (
            <>
              <button style={{ ...chip(true), textDecoration: "none" }} onClick={() => resizeSel(-1)} title="Smaller">
                {isText(sel) ? "A−" : "Smaller"}
              </button>
              <button style={{ ...chip(true), textDecoration: "none" }} onClick={() => resizeSel(1)} title="Larger">
                {isText(sel) ? "A+" : "Larger"}
              </button>
            </>
          )}
          {sel && live() && deletable(sel, live()!) && (
            <button style={{ ...chip(true), textDecoration: "none", borderColor: "rgba(239,68,68,0.6)", color: "#fca5a5", background: "rgba(239,68,68,0.1)" }} onClick={removeSel}>
              Delete
            </button>
          )}
          <button style={{ ...chip(undoCount > 0), textDecoration: "none" }} disabled={!undoCount} onClick={undo} title="Undo (Ctrl+Z)">
            Undo
          </button>
          <button style={{ ...chip(confirmReset), textDecoration: "none" }} onClick={() => (confirmReset ? void reset() : setConfirmReset(true))} onBlur={() => setConfirmReset(false)}>
            {confirmReset ? "Click again to reset" : "Reset to original"}
          </button>
          <span style={{ marginLeft: "auto", fontSize: 11.5, color: saveState === "error" ? "#f87171" : "#8b93a3" }}>
            {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Edits saved" : saveState === "unsaved" ? "Unsaved changes…" : saveState === "error" ? saveError : "Double-click any text to change it · Delete removes the selected item"}
          </span>
        </div>
      )}
      {svg && (
        <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11, letterSpacing: "0.12em", color: "#8b93a3", fontWeight: 700, marginRight: 2 }}>LAYERS</span>
          {presentLayers.map((l) => (
            <button key={l.key} style={chip(!hidden.has(l.key))} onClick={() => toggle(hidden, l.key, setHidden)} aria-pressed={!hidden.has(l.key)}>{l.label}</button>
          ))}
          {kinds.length > 1 && <span style={{ fontSize: 11, letterSpacing: "0.12em", color: "#8b93a3", fontWeight: 700, margin: "0 2px 0 10px" }}>KINDS</span>}
          {kinds.length > 1 && kinds.map(([k, n]) => (
            <button key={k} style={chip(!hiddenKinds.has(k))} onClick={() => toggle(hiddenKinds, k, setHiddenKinds)} aria-pressed={!hiddenKinds.has(k)}>
              <i style={{ width: 9, height: 9, borderRadius: "50%", background: KIND[k]?.color ?? "#888", display: "inline-block" }} />{KIND[k]?.label ?? k} {n}
            </button>
          ))}
          <span style={{ marginLeft: "auto", display: "inline-flex", gap: 4 }}>
            {[1, 1.5, 2.5].map((z) => (
              <button key={z} style={chip(zoom === z)} onClick={() => setZoom(z)}>{z === 1 ? "Fit" : `${z * 100}%`}</button>
            ))}
          </span>
        </div>
      )}
      <div onClick={(e) => e.stopPropagation()} style={{ flex: 1, overflow: deck ? "hidden" : "auto", background: deck ? "#0d1220" : html ? "#eef0f3" : "#fff", borderRadius: 6 }}>
        {deck && <DeckStudio deck={deck} fileBase={name} />}
        {error && <div style={{ padding: 20, color: "#b91c1c" }}>{error}</div>}
        {task?.status === "failed" && <div style={{ padding: 20, color: "#b91c1c" }}>{task.error}</div>}
        {task && (task.status === "queued" || task.status === "running") && <div style={{ padding: 20 }}>AfrIntel is still working on this…</div>}
        {svg && (
          <>
            {hideCss && <style>{`${hideCss}{display:none}`}</style>}
            <div
              ref={wrap}
              style={{ position: "relative", width: `${zoom * 100}%`, cursor: editing ? (tool === "select" ? "default" : "crosshair") : undefined, userSelect: editing ? "none" : undefined, touchAction: editing ? "none" : undefined }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onDoubleClick={onDouble}
            >
              {/* While editing, a callout is picked by its box: its ring and leader let clicks through to the incident
                  and places beneath them. */}
              {editing && <style>{`.tmv [data-callout] > :not([data-box]) { pointer-events: none; }`}</style>}
              <div ref={holder} className="tmv" />
              {editing && sel && selBox && !textEdit && (
                <div style={{ position: "absolute", left: selBox.left, top: selBox.top, width: selBox.width, height: selBox.height, border: "1.5px dashed #d4af37", borderRadius: 3, pointerEvents: "none", boxShadow: "0 0 0 1px rgba(20,33,61,0.35)" }} />
              )}
              {editing && textEdit && (() => {
                const b = textBox();
                return b ? (
                  <input
                    autoFocus
                    onFocus={(e) => e.target.select()}
                    value={textEdit.value}
                    onChange={(e) => setTextEdit({ ...textEdit, value: e.target.value })}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Enter") finishText(true);
                      if (e.key === "Escape") finishText(false);
                    }}
                    onBlur={() => finishText(true)}
                    onPointerDown={(e) => e.stopPropagation()}
                    style={{ position: "absolute", left: b.left, top: b.top, width: b.width, fontSize: b.fontSize, padding: "2px 5px", border: "2px solid #d4af37", borderRadius: 4, background: "#fff", color: "#14213d", fontWeight: 600, zIndex: 2, outline: "none" }}
                  />
                ) : null;
              })()}
            </div>
          </>
        )}
        {html && <iframe ref={frame} title={task?.result?.title ?? "Analysis"} srcDoc={html} sandbox="allow-same-origin allow-modals" style={{ width: "100%", height: "100%", border: 0, background: "#eef0f3" }} />}
      </div>
    </div>,
    document.body
  );
}
