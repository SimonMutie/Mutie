import { useState, type CSSProperties } from "react";
import { api, type Poi, type PoiAnalysis, type PoiBranding, type PoiShare } from "../../api";
import { FATAL, INK, MUTED, mix, usePoiTheme, type PoiChartTheme } from "./PoiCharts";

/**
 * The point-of-interest dashboard's three working sections:
 *   AnalysisSection  AfrIntel drafts the assessment; the analyst edits every part of it, then saves
 *   BrandPanel       the client's name, logo and colours for the dashboard and its link
 *   SharePanel       publish the dashboard as a read-only link, choosing what it shows, or withdraw it
 */

export const DEFAULT_BRAND: PoiBranding = { client_name: null, logo_data: null, primary: "#14213d", accent: "#d4af37" };
export const RISK_COLOR: Record<PoiAnalysis["risk_level"], string> = { Extreme: "#b71c1c", High: "#ef6c00", Moderate: "#f9a825", Low: "#2e7d32" };
const TREND_ARROW: Record<PoiAnalysis["trend"], string> = { Rising: "▲", Stable: "▶", Falling: "▼" };

const field: CSSProperties = { width: "100%", boxSizing: "border-box", padding: "8px 10px", fontSize: 13.5, fontFamily: "inherit", border: "1px solid #d7dbe3", borderRadius: 8, background: "#fff", color: INK, lineHeight: 1.5 };
const small: CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: MUTED };
export const button = (tone: "primary" | "plain" | "danger", accent = "#14213d"): CSSProperties => ({
  padding: "7px 14px", fontSize: 13, fontWeight: 600, fontFamily: "inherit", borderRadius: 8, cursor: "pointer",
  border: `1px solid ${tone === "primary" ? accent : tone === "danger" ? "#e0b4b4" : "#d7dbe3"}`,
  background: tone === "primary" ? accent : "#fff", color: tone === "primary" ? "#fff" : tone === "danger" ? FATAL : INK,
});

/** The same controls in the dashboard theme's colours, so they read on dark themes too. */
function themed(th: PoiChartTheme, accent: string) {
  return {
    field: { ...field, background: th.surface, color: th.ink, border: `1px solid ${th.border}` } as CSSProperties,
    small: { ...small, color: th.muted } as CSSProperties,
    button: (tone: "primary" | "plain" | "danger"): CSSProperties => ({
      ...button(tone, accent),
      background: tone === "primary" ? accent : th.surface,
      color: tone === "primary" ? "#fff" : tone === "danger" ? th.fatal : th.ink,
      border: `1px solid ${tone === "primary" ? accent : tone === "danger" ? mix(th.fatal, th.surface, 0.5) : th.border}`,
    }),
  };
}

function ListEditor({ items, onChange, placeholder }: { items: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const th = usePoiTheme();
  const ui = themed(th, th.accent);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {items.map((t, i) => (
        <div key={i} style={{ display: "flex", gap: 6 }}>
          <textarea value={t} rows={2} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} style={{ ...ui.field, resize: "vertical" }} />
          <button onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove" style={{ ...button("plain"), padding: "0 10px" }}>×</button>
        </div>
      ))}
      <button onClick={() => onChange([...items, ""])} style={{ ...button("plain"), alignSelf: "flex-start" }}>+ {placeholder}</button>
    </div>
  );
}

/** The assessment: shown as written, or open for editing; nothing reaches the saved dashboard until Save. */
export function AnalysisSection({ poi, analysis, onSaved, days, rings, sources, accent, readOnly }: { poi: Poi; analysis: PoiAnalysis | null; onSaved: (p: Poi) => void; days: number | null; rings: number[]; sources: string; accent: string; readOnly?: boolean }) {
  const th = usePoiTheme();
  const ui = themed(th, accent);
  const [draft, setDraft] = useState<PoiAnalysis | null>(null);
  const [busy, setBusy] = useState<"draft" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const askAfrIntel = async () => {
    setBusy("draft");
    setError(null);
    try {
      setDraft(await api.draftPoiAnalysis(poi.id, { days, rings, sources }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "AfrIntel could not draft the assessment.");
    } finally {
      setBusy(null);
    }
  };
  const save = async () => {
    if (!draft) return;
    setBusy("save");
    setError(null);
    try {
      onSaved(await api.savePoiAnalysis(poi.id, draft));
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the assessment.");
    } finally {
      setBusy(null);
    }
  };
  const blank: PoiAnalysis = { headline: "", risk_level: "Moderate", trend: "Stable", summary: "", key_points: [""], recommendations: [""], days, rings };

  if (draft) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ fontSize: 12.5, color: th.muted, background: mix("#f9a825", th.surface, 0.85), border: `1px solid ${mix("#f9a825", th.surface, 0.55)}`, borderRadius: 8, padding: "8px 12px" }}>
          Draft — review and change anything below. It is saved to the dashboard (and any shared link) only when you press <b>Save assessment</b>.
        </div>
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={ui.small}>Headline</span><input value={draft.headline} onChange={(e) => setDraft({ ...draft, headline: e.target.value })} style={{ ...ui.field, fontWeight: 700, fontSize: 15 }} /></label>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={ui.small}>Risk level</span>
            <select value={draft.risk_level} onChange={(e) => setDraft({ ...draft, risk_level: e.target.value as PoiAnalysis["risk_level"] })} style={{ ...ui.field, width: 160 }}>{(["Extreme", "High", "Moderate", "Low"] as const).map((l) => <option key={l}>{l}</option>)}</select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={ui.small}>Trend</span>
            <select value={draft.trend} onChange={(e) => setDraft({ ...draft, trend: e.target.value as PoiAnalysis["trend"] })} style={{ ...ui.field, width: 160 }}>{(["Rising", "Stable", "Falling"] as const).map((l) => <option key={l}>{l}</option>)}</select>
          </label>
        </div>
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={ui.small}>Assessment</span><textarea value={draft.summary} rows={6} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} style={{ ...ui.field, resize: "vertical" }} /></label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
          <div><div style={{ ...ui.small, marginBottom: 6 }}>Key points</div><ListEditor items={draft.key_points} onChange={(v) => setDraft({ ...draft, key_points: v })} placeholder="Add a point" /></div>
          <div><div style={{ ...ui.small, marginBottom: 6 }}>Recommendations</div><ListEditor items={draft.recommendations} onChange={(v) => setDraft({ ...draft, recommendations: v })} placeholder="Add a recommendation" /></div>
        </div>
        {error && <div style={{ color: th.fatal }}>{error}</div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={ui.button("primary")} disabled={busy !== null} onClick={save}>{busy === "save" ? "Saving…" : "Save assessment"}</button>
          <button style={ui.button("plain")} disabled={busy !== null} onClick={askAfrIntel}>{busy === "draft" ? "Drafting…" : "Redraft with AfrIntel"}</button>
          <button style={ui.button("plain")} onClick={() => setDraft(null)}>Discard changes</button>
        </div>
      </div>
    );
  }

  if (!analysis) {
    if (readOnly) return null;
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 240, color: th.muted, fontSize: 13.5 }}>No assessment yet. AfrIntel can draft one from the incidents shown below; you review and edit it before it is saved.</div>
        <button style={ui.button("primary")} disabled={busy !== null} onClick={askAfrIntel}>{busy === "draft" ? "Drafting…" : "Draft with AfrIntel"}</button>
        <button style={ui.button("plain")} onClick={() => setDraft(blank)}>Write it myself</button>
        {error && <div style={{ color: th.fatal, width: "100%" }}>{error}</div>}
      </div>
    );
  }

  const col = RISK_COLOR[analysis.risk_level];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 16, alignItems: "stretch", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <div style={{ fontSize: 19, fontWeight: 800, color: th.ink, letterSpacing: "-0.01em", lineHeight: 1.3 }}>{analysis.headline}</div>
          <p style={{ margin: "8px 0 0", fontSize: 14, lineHeight: 1.6, color: th.ink, whiteSpace: "pre-wrap" }}>{analysis.summary}</p>
        </div>
        <div style={{ background: col, color: "#fff", borderRadius: 10, padding: "12px 18px", minWidth: 150, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ fontSize: 10.5, letterSpacing: "0.16em", fontWeight: 800, opacity: 0.85 }}>SITE RISK</div>
          <div style={{ fontSize: 26, fontWeight: 800 }}>{analysis.risk_level.toUpperCase()}</div>
          <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>{TREND_ARROW[analysis.trend]} {analysis.trend}</div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
        {analysis.key_points.length > 0 && (
          <div><div style={{ ...ui.small, marginBottom: 6 }}>Key points</div><ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.55 }}>{analysis.key_points.map((t, i) => <li key={i} style={{ marginBottom: 4 }}>{t}</li>)}</ul></div>
        )}
        {analysis.recommendations.length > 0 && (
          <div><div style={{ ...ui.small, marginBottom: 6 }}>Recommendations</div><ol style={{ margin: 0, paddingLeft: 20, fontSize: 13.5, lineHeight: 1.55 }}>{analysis.recommendations.map((t, i) => <li key={i} style={{ marginBottom: 4 }}>{t}</li>)}</ol></div>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12, color: th.muted }}>
        <span>
          Assessment{analysis.edited_by ? ` by ${analysis.edited_by}` : ""}{analysis.updated_at ? `, ${new Date(analysis.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}
          {analysis.days ? ` · covers the past ${analysis.days} days` : ""}
        </span>
        {!readOnly && (
          <>
            <span style={{ flex: 1 }} />
            <button style={ui.button("plain")} onClick={() => setDraft({ ...analysis, key_points: analysis.key_points.length ? analysis.key_points : [""], recommendations: analysis.recommendations.length ? analysis.recommendations : [""] })}>Edit</button>
            <button style={ui.button("plain")} disabled={busy !== null} onClick={askAfrIntel}>{busy === "draft" ? "Drafting…" : "Redraft with AfrIntel"}</button>
            <button style={ui.button("danger")} onClick={async () => window.confirm("Remove the assessment from this dashboard?") && onSaved(await api.savePoiAnalysis(poi.id, null))}>Remove</button>
          </>
        )}
      </div>
      {error && <div style={{ color: th.fatal }}>{error}</div>}
    </div>
  );
}

/** Shrinks an uploaded logo to at most 480×160 so it stays small. */
async function logoDataUrl(file: File): Promise<string> {
  if (file.type === "image/svg+xml") {
    const text = await file.text();
    return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text)))}`;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("That file could not be read as an image."));
      i.src = url;
    });
    const k = Math.min(1, 480 / img.naturalWidth, 160 / img.naturalHeight);
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

const PRESETS: { name: string; primary: string; accent: string }[] = [
  { name: "The Lens", primary: "#14213d", accent: "#d4af37" },
  { name: "UN blue", primary: "#0b4f8a", accent: "#4ea4dd" },
  { name: "Red cross", primary: "#7a0c0c", accent: "#e30613" },
  { name: "Forest", primary: "#1b4332", accent: "#52b788" },
  { name: "Slate", primary: "#1f2937", accent: "#f59e0b" },
  { name: "Teal", primary: "#0f3d3e", accent: "#14b8a6" },
];

export function BrandPanel({ poi, branding, onSaved, onClose }: { poi: Poi; branding: PoiBranding | null; onSaved: (p: Poi) => void; onClose: () => void }) {
  const [b, setB] = useState<PoiBranding>(branding ?? DEFAULT_BRAND);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (next: PoiBranding | null) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.savePoiBranding(poi.id, next));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the branding.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Drawer title="Client branding" onClose={onClose}>
      <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={small}>Client name</span><input value={b.client_name ?? ""} onChange={(e) => setB({ ...b, client_name: e.target.value || null })} placeholder="e.g. Acme Relief" style={field} /></label>
      <div>
        <div style={{ ...small, marginBottom: 6 }}>Logo</div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ width: 150, height: 60, borderRadius: 8, border: "1px dashed #c9ced8", display: "flex", alignItems: "center", justifyContent: "center", background: b.primary }}>
            {b.logo_data ? <img src={b.logo_data} alt="Client logo" style={{ maxWidth: 136, maxHeight: 48 }} /> : <span style={{ color: "#fff", fontSize: 11.5, opacity: 0.7 }}>No logo</span>}
          </div>
          <label style={{ ...button("plain"), display: "inline-block" }}>
            Upload…
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setB({ ...b, logo_data: await logoDataUrl(f) }); } catch (err) { setError(err instanceof Error ? err.message : "Could not read the logo."); } } }} />
          </label>
          {b.logo_data && <button style={button("plain")} onClick={() => setB({ ...b, logo_data: null })}>Remove</button>}
        </div>
      </div>
      <div>
        <div style={{ ...small, marginBottom: 6 }}>Colours</div>
        <div style={{ display: "flex", gap: 14 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}><input type="color" value={b.primary} onChange={(e) => setB({ ...b, primary: e.target.value })} /> Main</label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}><input type="color" value={b.accent} onChange={(e) => setB({ ...b, accent: e.target.value })} /> Accent</label>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
          {PRESETS.map((p) => (
            <button key={p.name} onClick={() => setB({ ...b, primary: p.primary, accent: p.accent })} style={{ ...button("plain"), padding: "4px 8px", fontSize: 11.5, display: "inline-flex", gap: 5, alignItems: "center" }}>
              <i style={{ width: 12, height: 12, borderRadius: 3, background: p.primary }} /><i style={{ width: 12, height: 12, borderRadius: 3, background: p.accent }} />{p.name}
            </button>
          ))}
        </div>
      </div>
      <div style={{ borderRadius: 8, overflow: "hidden", border: "1px solid #e6e8ee" }}>
        <div style={{ background: b.primary, color: "#fff", padding: "10px 12px", borderBottom: `3px solid ${b.accent}`, display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ flex: 1 }}><div style={{ fontSize: 10, letterSpacing: "0.14em", color: b.accent, fontWeight: 800 }}>PREVIEW</div><b>{poi.name}</b></div>
          {b.logo_data && <img src={b.logo_data} alt="" style={{ maxHeight: 30, maxWidth: 110 }} />}
        </div>
      </div>
      {error && <div style={{ color: FATAL }}>{error}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        <button style={button("primary", b.primary)} disabled={busy} onClick={() => save(b)}>{busy ? "Saving…" : "Save branding"}</button>
        <button style={button("plain")} disabled={busy} onClick={() => save(null)}>Back to The Lens style</button>
      </div>
    </Drawer>
  );
}

const periodName = (d: number | null | undefined) => (d == null ? "All time" : d === 30 ? "30 days" : d === 90 ? "90 days" : d === 182 || d === 180 ? "6 months" : d === 365 ? "12 months" : `${d} days`);

export const shareUrl = (token: string) => `${window.location.origin}/shared-poi/${token}`;

export function SharePanel({ poi, onSaved, onClose, defaults, accent, beforeApply }: { poi: Poi; onSaved: (p: Poi) => void; onClose: () => void; defaults: PoiShare; accent: string; beforeApply?: () => Promise<void> }) {
  const [opts, setOpts] = useState<PoiShare>(poi.share ?? defaults);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const token = poi.share_token;
  const apply = async (on: boolean) => {
    setBusy(true);
    setError(null);
    try {
      // Publishing (or updating) takes the dashboard as it is on screen: its period and rings.
      if (on && beforeApply) await beforeApply();
      onSaved(await api.setPoiShare(poi.id, { on, ...opts }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change the link.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Drawer title="Publish and share" onClose={onClose}>
      <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.5 }}>Anyone with the link sees this dashboard read-only, in your branding, with the saved assessment. They cannot edit anything or see your other data.</div>
      <div style={{ fontSize: 13, lineHeight: 1.5, background: "#f4f6fb", borderRadius: 8, padding: "10px 12px" }}>
        <b>Opens on:</b> {periodName(poi.layout?.days !== undefined ? poi.layout.days : opts.days)}, with the rings you saved. Publishing or <b>Update what it shows</b> takes the period and rings on your screen now; so does <b>Save this view</b>. Charts, layout, theme, colours and the assessment always match what you see. Viewers can switch to any period, All time included.
      </div>
      <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={small}>Incidents from</span>
        <select value={opts.sources} onChange={(e) => setOpts({ ...opts, sources: e.target.value as PoiShare["sources"] })} style={field}>
          <option value="all">Your incidents and Lens monitoring</option>
          <option value="database">Your incidents only (entered and uploaded)</option>
          <option value="lens">Lens monitoring only</option>
        </select>
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13 }}>
        <input type="checkbox" checked={opts.show_list} onChange={(e) => setOpts({ ...opts, show_list: e.target.checked })} style={{ marginTop: 3 }} />
        <span>Show incident details (titles, places, actors, descriptions). Off: charts and map only, each incident shown by its kind.</span>
      </label>
      {token ? (
        <>
          <div style={{ display: "flex", gap: 6 }}>
            <input readOnly value={shareUrl(token)} style={{ ...field, fontSize: 12.5 }} onFocus={(e) => e.target.select()} />
            <button style={button("primary", accent)} onClick={() => navigator.clipboard.writeText(shareUrl(token)).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1800)))}>{copied ? "Copied" : "Copy"}</button>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <a href={shareUrl(token)} target="_blank" rel="noreferrer" style={{ ...button("plain"), textDecoration: "none" }}>Open link</a>
            <button style={button("plain")} disabled={busy} onClick={() => apply(true)}>Update what it shows</button>
            <button style={button("danger")} disabled={busy} onClick={() => apply(false)}>Stop sharing</button>
          </div>
        </>
      ) : (
        <button style={button("primary", accent)} disabled={busy} onClick={() => apply(true)}>{busy ? "Publishing…" : "Publish link"}</button>
      )}
      {error && <div style={{ color: FATAL }}>{error}</div>}
    </Drawer>
  );
}

function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 4600, background: "rgba(10,15,30,0.35)", display: "flex", justifyContent: "flex-end" }}>
      <aside onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title} style={{ width: "min(420px, 100%)", height: "100%", overflowY: "auto", background: "#fff", boxShadow: "-8px 0 30px rgba(0,0,0,0.15)", padding: 22, display: "flex", flexDirection: "column", gap: 16, color: INK, fontFamily: "Inter, Helvetica, Arial, sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <h2 style={{ margin: 0, fontSize: 18, flex: 1 }}>{title}</h2>
          <button onClick={onClose} aria-label="Close" style={{ border: "none", background: "none", fontSize: 22, cursor: "pointer", color: MUTED }}>×</button>
        </div>
        {children}
      </aside>
    </div>
  );
}
