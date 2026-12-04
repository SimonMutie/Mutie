import { useEffect, useRef, useState } from "react";
import { api } from "../api";

/**
 * An AfrIntel map opened from its public link (/map/<token>): the map as its owner last edited it, with nothing
 * else from the platform. It can be zoomed and downloaded as PNG or SVG.
 */
export default function SharedAfrMap({ token }: { token: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.sharedAfrIntelMap>> | null>(null);
  const [missing, setMissing] = useState(false);
  const [zoom, setZoom] = useState(1);
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    api
      .sharedAfrIntelMap(token)
      .then((d) => {
        if (!alive) return;
        setData(d);
        document.title = `${d.title} · Afrilens Consulting`;
      })
      .catch(() => alive && setMissing(true));
    return () => {
      alive = false;
    };
  }, [token]);

  useEffect(() => {
    if (data && holder.current) holder.current.innerHTML = data.svg.replace(/<svg ([^>]*?)width="\d+" height="[\d.]+"/, '<svg $1width="100%" height="auto"');
  }, [data]);

  const name = (data?.title ?? "map").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
  const save = (blob: Blob, file: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const png = () => {
    if (!data) return;
    const img = new Image();
    const url = URL.createObjectURL(new Blob([data.svg], { type: "image/svg+xml" }));
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth * 2;
      c.height = img.naturalHeight * 2;
      const g = c.getContext("2d")!;
      g.scale(2, 2);
      g.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      c.toBlob((b) => b && save(b, `${name}.png`), "image/png");
    };
    img.src = url;
  };
  const btn = { padding: "6px 12px", fontSize: 13, cursor: "pointer", borderRadius: 6, border: "1px solid #14213d", background: "#fff", color: "#14213d", fontWeight: 600 } as const;

  return (
    <main style={{ minHeight: "100vh", background: "#eef0f3", color: "#0f172a", padding: "18px 14px", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: 1600, margin: "0 auto" }}>
        {missing && <p>This link is not active. Ask whoever sent it for a new one.</p>}
        {!missing && !data && <p>Loading…</p>}
        {data && (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              <div style={{ flex: 1, minWidth: 240 }}>
                <h1 style={{ margin: 0, fontSize: 20 }}>{data.title}</h1>
                <p style={{ margin: "3px 0 0", fontSize: 12.5, color: "#64748b" }}>
                  Afrilens Consulting{data.sharedAt ? ` · shared ${new Date(data.sharedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : ""}
                </p>
              </div>
              {[1, 1.5, 2.5].map((z) => (
                <button key={z} style={{ ...btn, ...(zoom === z ? { background: "#14213d", color: "#fff" } : {}) }} onClick={() => setZoom(z)}>
                  {z === 1 ? "Fit" : `${z * 100}%`}
                </button>
              ))}
              <button style={btn} onClick={png}>Download PNG</button>
              <button style={btn} onClick={() => save(new Blob([data.svg], { type: "image/svg+xml" }), `${name}.svg`)}>Download SVG</button>
            </div>
            <div style={{ overflow: "auto", background: "#fff", borderRadius: 6, boxShadow: "0 1px 4px rgba(0,0,0,0.12)" }}>
              <div ref={holder} style={{ width: `${zoom * 100}%` }} />
            </div>
          </>
        )}
      </div>
    </main>
  );
}
