import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api, type AfrTask } from "../api";

/** An AfrIntel task's map, full screen, with downloads: PNG (print quality), SVG, and the incidents as CSV. */
export default function TaskMapViewer({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const [task, setTask] = useState<AfrTask | null>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.afrIntelTask(taskId).then((t) => {
      if (!live) return;
      setTask(t);
      if (t.status === "done") api.afrIntelTaskSvg(taskId).then((s) => live && setSvg(s)).catch((e) => live && setError(e.message));
    }).catch((e) => live && setError(e instanceof Error ? e.message : "Could not open the task."));
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      live = false;
      window.removeEventListener("keydown", key);
    };
  }, [taskId, onClose]);

  const name = (task?.result?.title ?? "afrintel-map").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
  const save = (blob: Blob, file: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const png = () => {
    if (!svg) return;
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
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
    const head = ["No.", "Date", "Severity", "Type", "Place", "Latitude", "Longitude", "Distance from road (km)", "Km along route", "Side", "Killed", "Injured", "Abducted", "Source", "Description", "Link"];
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [head.map(q).join(","), ...rows.map((r) => [r.n ?? "", r.date, r.severity, r.type, r.place, r.lat, r.lon, r.distanceKm.toFixed(2), r.chainageKm?.toFixed(1) ?? "", r.side ?? "", r.deaths, r.injured, r.abducted, r.source === "lens" ? "Lens monitoring" : "Your incident database", r.description, r.url ?? ""].map(q).join(","))];
    save(new Blob(["﻿" + lines.join("\n")], { type: "text/csv" }), `${name}-incidents.csv`);
  };

  const btn = { padding: "7px 14px", fontSize: 13, cursor: "pointer", borderRadius: 6, border: "1px solid #d4af37", background: "rgba(212,175,55,0.15)", color: "#f3e3a6", fontWeight: 600 } as const;
  return createPortal(
    <div role="dialog" aria-label="Map" onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(5,8,16,0.86)", zIndex: 5000, display: "flex", flexDirection: "column", padding: 18 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, color: "#e8e6e0", flexWrap: "wrap" }}>
        <b style={{ fontSize: 15, flex: 1, minWidth: 200 }}>{task?.result?.title ?? (task?.status === "failed" ? "The task could not be finished" : "Loading…")}</b>
        {svg && (
          <>
            <button style={btn} onClick={png}>Download PNG</button>
            <button style={btn} onClick={() => save(new Blob([svg], { type: "image/svg+xml" }), `${name}.svg`)}>Download SVG</button>
            <button style={btn} onClick={csv}>Incidents (CSV)</button>
          </>
        )}
        <button style={{ ...btn, borderColor: "#888", background: "transparent", color: "#ddd" }} onClick={onClose}>Close</button>
      </div>
      <div onClick={(e) => e.stopPropagation()} style={{ flex: 1, overflow: "auto", background: "#fff", borderRadius: 6 }}>
        {error && <div style={{ padding: 20, color: "#b91c1c" }}>{error}</div>}
        {task?.status === "failed" && <div style={{ padding: 20, color: "#b91c1c" }}>{task.error}</div>}
        {task && (task.status === "queued" || task.status === "running") && <div style={{ padding: 20 }}>AfrIntel is still making this map…</div>}
        {svg && <div style={{ width: "100%" }} dangerouslySetInnerHTML={{ __html: svg.replace(/<svg ([^>]*?)width="\d+" height="\d+"/, '<svg $1width="100%" height="auto"') }} />}
      </div>
    </div>,
    document.body
  );
}
