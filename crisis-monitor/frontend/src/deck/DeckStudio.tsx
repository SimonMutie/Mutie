import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api } from "../api";
import DeckSlide, { DECK_CSS } from "./DeckSlide";
import { layoutDeck, type DeckImages } from "./layout";
import { buildPptx } from "./pptx";
import { logoImage, readFile, svgToPng } from "./images";
import { BRAND_PRESETS, SAFE_FONTS, SLIDE_H, SLIDE_W, type Brand, type DeckData } from "./types";

/**
 * An AfrIntel presentation: the slides, animated as they will be in PowerPoint, with a strip of every slide, a
 * full-screen presenter, the brand kit (colours, fonts, logos, organisation name; saved to the user's account and
 * used for every deck after), and the animated PowerPoint download.
 */
export default function DeckStudio({ deck, fileBase }: { deck: DeckData; fileBase: string }) {
  const [brand, setBrand] = useState<Brand>(BRAND_PRESETS[0]);
  const [saved, setSaved] = useState<Brand | null>(null);
  const [maps, setMaps] = useState<{ riskMap: DeckImages["riskMap"]; incidentMap: DeckImages["incidentMap"] } | null>(null);
  const [logos, setLogos] = useState<{ logo: DeckImages["logo"]; logoDark: DeckImages["logoDark"] }>({ logo: null, logoDark: null });
  const [cur, setCur] = useState(0);
  const [play, setPlay] = useState(0);
  const [showBrand, setShowBrand] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [stageW, setStageW] = useState(900);
  const presenter = useRef<HTMLDivElement>(null);

  // The saved brand kit, and the maps drawn as pictures.
  useEffect(() => {
    api.afrIntelGetBrand().then((r) => {
      if (r.brand) {
        setBrand({ ...BRAND_PRESETS[0], ...r.brand });
        setSaved(r.brand);
      }
    }).catch(() => undefined);
    Promise.all([deck.maps.risk ? svgToPng(deck.maps.risk, 2600) : null, deck.maps.incidents ? svgToPng(deck.maps.incidents, 3100) : null])
      .then(([riskMap, incidentMap]) => setMaps({ riskMap, incidentMap }))
      .catch(() => setMaps({ riskMap: null, incidentMap: null }));
  }, [deck]);
  useEffect(() => {
    let live = true;
    Promise.all([brand.logo ? logoImage(brand.logo).catch(() => null) : null, brand.logoOnDark ? logoImage(brand.logoOnDark).catch(() => null) : null]).then(([logo, logoDark]) => live && setLogos({ logo, logoDark }));
    return () => {
      live = false;
    };
  }, [brand.logo, brand.logoOnDark]);

  const slides = useMemo(() => (maps ? layoutDeck(deck, brand, { ...maps, ...logos }) : []), [deck, brand, maps, logos]);
  const go = useCallback((i: number) => {
    setCur((c) => Math.max(0, Math.min(slides.length - 1, typeof i === "number" ? i : c)));
    setPlay((p) => p + 1);
  }, [slides.length]);

  // Fit the stage to its box.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setStageW(Math.max(320, Math.min(r.width - 24, ((r.height - 24) * SLIDE_W) / SLIDE_H)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [showBrand]);

  // Keys: arrows and space move through the slides; Escape leaves the presenter.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && presenting)) {
        e.preventDefault();
        e.stopPropagation();
        go(cur + 1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        e.stopPropagation();
        go(cur - 1);
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [cur, go, presenting]);
  useEffect(() => {
    const off = () => setPresenting(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", off);
    return () => document.removeEventListener("fullscreenchange", off);
  }, []);

  const present = async () => {
    setPresenting(true);
    go(cur);
    await presenter.current?.requestFullscreen?.().catch(() => undefined);
  };

  const download = async () => {
    setBusy("Building the PowerPoint…");
    setNote(null);
    try {
      const blob = await buildPptx(slides, { title: deck.title, author: brand.orgName || "Afrilens Consulting", headingFont: brand.headingFont, bodyFont: brand.bodyFont });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${fileBase}.pptx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setNote(`Downloaded: ${slides.length} slides, animated, charts editable in PowerPoint.`);
    } catch (e) {
      setNote(e instanceof Error ? `The PowerPoint could not be built: ${e.message}` : "The PowerPoint could not be built.");
    } finally {
      setBusy(null);
    }
  };

  const saveBrand = async () => {
    setBusy("Saving…");
    try {
      const r = await api.afrIntelSaveBrand(brand);
      setSaved(r.brand);
      setNote("Brand kit saved: your next presentations will open in it.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "The brand kit could not be saved.");
    } finally {
      setBusy(null);
    }
  };

  const slide = slides[cur];
  const btn: CSSProperties = { padding: "7px 14px", fontSize: 13, cursor: "pointer", borderRadius: 6, border: "1px solid #d4af37", background: "rgba(212,175,55,0.15)", color: "#f3e3a6", fontWeight: 600 };
  const thumbW = 168;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#0d1220" }}>
      <style>{DECK_CSS}</style>
      <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 12px", borderBottom: "1px solid rgba(255,255,255,0.08)", flexWrap: "wrap" }}>
        <button style={btn} onClick={() => go(cur - 1)} disabled={cur === 0} aria-label="Previous slide">◀</button>
        <span style={{ color: "#cfd6e4", fontSize: 13, minWidth: 64, textAlign: "center" }}>{slides.length ? `${cur + 1} / ${slides.length}` : "…"}</span>
        <button style={btn} onClick={() => go(cur + 1)} disabled={cur >= slides.length - 1} aria-label="Next slide">▶</button>
        <button style={btn} onClick={() => go(cur)} title="Play this slide's animations again">↻ Replay</button>
        <button style={btn} onClick={() => void present()} disabled={!slides.length}>▶ Present</button>
        <button style={{ ...btn, background: showBrand ? "rgba(212,175,55,0.35)" : btn.background }} onClick={() => setShowBrand((v) => !v)}>🎨 Brand colours & logo</button>
        <button style={{ ...btn, background: "#d4af37", color: "#14213d" }} onClick={() => void download()} disabled={!slides.length || !!busy}>⬇ Download PowerPoint</button>
        {busy && <span style={{ color: "#f3e3a6", fontSize: 12 }}>{busy}</span>}
        {note && !busy && <span style={{ color: /could not/.test(note) ? "#fca5a5" : "#a7f3d0", fontSize: 12 }}>{note}</span>}
      </div>
      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        <div style={{ width: thumbW + 24, overflowY: "auto", padding: "10px 12px", borderRight: "1px solid rgba(255,255,255,0.08)" }}>
          {slides.map((s, i) => (
            <button
              key={s.id}
              onClick={() => go(i)}
              style={{ display: "block", padding: 0, marginBottom: 10, border: `2px solid ${i === cur ? "#d4af37" : "transparent"}`, borderRadius: 4, cursor: "pointer", background: "none", textAlign: "left" }}
              title={s.name}
            >
              <div style={{ pointerEvents: "none" }}>
                <DeckSlide slide={s} width={thumbW} />
              </div>
              <div style={{ fontSize: 11, color: i === cur ? "#f3e3a6" : "#8b93a3", padding: "3px 2px" }}>{i + 1}. {s.name}</div>
            </button>
          ))}
        </div>
        <div ref={stage} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", minWidth: 0, padding: 12 }}>
          {!maps && <div style={{ color: "#cfd6e4" }}>Drawing the maps and laying out the slides…</div>}
          {slide && (
            <div key={`${cur}-${play}`} style={{ boxShadow: "0 10px 40px rgba(0,0,0,0.5)" }} onClick={() => go(cur + 1)}>
              <DeckSlide slide={slide} width={stageW} animate />
            </div>
          )}
        </div>
        {showBrand && <BrandPanel brand={brand} saved={saved} onChange={setBrand} onSave={() => void saveBrand()} busy={!!busy} />}
      </div>
      <div ref={presenter} onClick={() => go(cur + 1)} style={{ display: presenting ? "flex" : "none", position: "fixed", inset: 0, background: "#000", alignItems: "center", justifyContent: "center", zIndex: 6000, cursor: "pointer" }}>
        {presenting && slide && (
          <div key={`p-${cur}-${play}`}>
            <DeckSlide slide={slide} width={Math.min(window.innerWidth, (window.innerHeight * SLIDE_W) / SLIDE_H)} animate />
          </div>
        )}
      </div>
    </div>
  );
}

function BrandPanel({ brand, saved, onChange, onSave, busy }: { brand: Brand; saved: Brand | null; onChange: (b: Brand) => void; onSave: () => void; busy: boolean }) {
  const set = <K extends keyof Brand>(k: K, v: Brand[K]) => onChange({ ...brand, [k]: v });
  const [err, setErr] = useState<string | null>(null);
  const label: CSSProperties = { display: "block", fontSize: 11, letterSpacing: "0.08em", color: "#8b93a3", fontWeight: 700, margin: "12px 0 4px", textTransform: "uppercase" };
  const input: CSSProperties = { width: "100%", boxSizing: "border-box", padding: "6px 8px", borderRadius: 5, border: "1px solid #334155", background: "#111827", color: "#e5e7eb", fontSize: 13 };
  const pickLogo = async (k: "logo" | "logoOnDark", f: File | undefined) => {
    setErr(null);
    if (!f) return;
    if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(f.type)) return setErr("Use a PNG, JPEG, SVG or WebP logo.");
    if (f.size > 700_000) return setErr("Use a logo under 700 KB.");
    set(k, await readFile(f));
  };
  const colour = (k: "primary" | "accent" | "secondary" | "background" | "text", name: string, hint: string) => (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }} title={hint}>
      <input type="color" value={brand[k]} onChange={(e) => set(k, e.target.value)} style={{ width: 34, height: 28, border: "none", background: "none", padding: 0, cursor: "pointer" }} />
      <span style={{ fontSize: 13, color: "#e5e7eb", flex: 1 }}>{name}</span>
      <input value={brand[k]} onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && set(k, e.target.value)} style={{ ...input, width: 86, fontFamily: "monospace" }} />
    </div>
  );
  return (
    <div style={{ width: 310, overflowY: "auto", padding: "8px 14px 20px", borderLeft: "1px solid rgba(255,255,255,0.08)", color: "#e5e7eb" }}>
      <span style={label}>Themes</span>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        {BRAND_PRESETS.map((p) => (
          <button
            key={p.name}
            onClick={() => onChange({ ...p, logo: brand.logo, logoOnDark: brand.logoOnDark, orgName: brand.orgName || p.orgName, footer: brand.footer || p.footer })}
            style={{ textAlign: "left", padding: 6, borderRadius: 6, border: "1px solid #334155", background: "#111827", cursor: "pointer", color: "#e5e7eb", fontSize: 11 }}
          >
            <div style={{ display: "flex", height: 16, borderRadius: 3, overflow: "hidden", marginBottom: 4 }}>
              <i style={{ flex: 3, background: p.primary }} />
              <i style={{ flex: 1, background: p.accent }} />
              <i style={{ flex: 1, background: p.secondary }} />
            </div>
            {p.name}
          </button>
        ))}
      </div>
      <span style={label}>Colours</span>
      {colour("primary", "Main (dark)", "Cover, titles and dark cards")}
      {colour("accent", "Accent", "Kickers, rules, highlights")}
      {colour("secondary", "Second data colour", "The previous period in charts")}
      {colour("background", "Slide background", "Content slides")}
      {colour("text", "Body text", "Paragraphs")}
      <span style={label}>Fonts</span>
      <div style={{ display: "flex", gap: 6 }}>
        <select value={brand.headingFont} onChange={(e) => set("headingFont", e.target.value)} style={input} title="Headings">
          {SAFE_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <select value={brand.bodyFont} onChange={(e) => set("bodyFont", e.target.value)} style={input} title="Body text">
          {SAFE_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      </div>
      <div style={{ fontSize: 11, color: "#8b93a3", marginTop: 4 }}>Headings · body. Fonts every PowerPoint has, so the deck looks the same anywhere.</div>
      <span style={label}>Logo (light slides)</span>
      <LogoPick value={brand.logo} onPick={(f) => void pickLogo("logo", f)} onClear={() => set("logo", null)} bg="#ffffff" />
      <span style={label}>Logo for dark slides (optional)</span>
      <LogoPick value={brand.logoOnDark ?? null} onPick={(f) => void pickLogo("logoOnDark", f)} onClear={() => set("logoOnDark", null)} bg={brand.primary} />
      {err && <div style={{ color: "#fca5a5", fontSize: 12, marginTop: 4 }}>{err}</div>}
      <span style={label}>Organisation</span>
      <input value={brand.orgName} onChange={(e) => set("orgName", e.target.value)} placeholder="Organisation name" style={input} />
      <span style={label}>Closing slide line</span>
      <input value={brand.footer} onChange={(e) => set("footer", e.target.value)} placeholder="Contact, website…" style={input} />
      <button onClick={onSave} disabled={busy} style={{ marginTop: 16, width: "100%", padding: "9px 12px", borderRadius: 6, border: "none", background: "#d4af37", color: "#14213d", fontWeight: 700, cursor: "pointer" }}>
        Save as my brand kit
      </button>
      {saved && (
        <button onClick={() => onChange({ ...BRAND_PRESETS[0], ...saved })} style={{ marginTop: 6, width: "100%", padding: "7px 12px", borderRadius: 6, border: "1px solid #334155", background: "transparent", color: "#cfd6e4", cursor: "pointer", fontSize: 12 }}>
          Back to my saved kit
        </button>
      )}
    </div>
  );
}

function LogoPick({ value, onPick, onClear, bg }: { value: string | null; onPick: (f: File | undefined) => void; onClear: () => void; bg: string }) {
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
      <div style={{ width: 120, height: 44, borderRadius: 5, background: bg, border: "1px solid #334155", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        {value ? <img src={value} alt="" style={{ maxWidth: "92%", maxHeight: "86%" }} /> : <span style={{ fontSize: 10, color: "#94a3b8" }}>No logo</span>}
      </div>
      <label style={{ fontSize: 12, color: "#f3e3a6", cursor: "pointer", textDecoration: "underline" }}>
        Upload
        <input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" style={{ display: "none" }} onChange={(e) => onPick(e.target.files?.[0])} />
      </label>
      {value && <button onClick={onClear} style={{ fontSize: 12, color: "#94a3b8", background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}>Remove</button>}
    </div>
  );
}
