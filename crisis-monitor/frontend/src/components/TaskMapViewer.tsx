import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, type AfrTask } from "../api";
import DeckStudio from "../deck/DeckStudio";
import type { DeckData } from "../deck/types";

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
  const frame = useRef<HTMLIFrameElement>(null);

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

  const kinds = useMemo(() => Object.entries(task?.result?.counts.byKind ?? {}).filter(([, n]) => n).sort((a, b) => b[1] - a[1]), [task]);
  const presentLayers = useMemo(() => LAYERS.filter((l) => svg?.includes(`data-layer="${l.key}"`)), [svg]);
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
            <div ref={holder} className="tmv" style={{ width: `${zoom * 100}%` }} dangerouslySetInnerHTML={{ __html: svg.replace(/<svg ([^>]*?)width="\d+" height="[\d.]+"/, '<svg $1width="100%" height="auto"') }} />
          </>
        )}
        {html && <iframe ref={frame} title={task?.result?.title ?? "Analysis"} srcDoc={html} sandbox="allow-same-origin allow-modals" style={{ width: "100%", height: "100%", border: 0, background: "#eef0f3" }} />}
      </div>
    </div>,
    document.body
  );
}
