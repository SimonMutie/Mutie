import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, type HouseStyleExample, type HouseStyleGuide } from "../api";

/**
 * The style library (backend lib/houseStyle.ts): what the platform has learned about how the analyst writes. Every
 * save of an edited report or scenario study keeps the analyst's rewrites; articles the analyst admires are added here
 * (pasted, uploaded as PDF, Word-exported text, HTML or text, or by link). From both the AI distils the house style
 * guide that every writer follows: the weekly and monthly analysis, the daily digest and the scenario studies.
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
const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "#0f1624", color: "#e6e9ef", border: "1px solid rgba(255,255,255,0.16)", borderRadius: 6, padding: "8px 10px", fontSize: 13, fontFamily: "inherit", lineHeight: 1.5 };
const label: React.CSSProperties = { fontSize: 11, letterSpacing: "0.14em", fontWeight: 700, color: "#c9a227", textTransform: "uppercase" };
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

/** Plain text from an uploaded file: PDF (read in the browser), HTML, Markdown or plain text. */
async function textOfFile(f: File): Promise<string> {
  if (/\.pdf$/i.test(f.name) || f.type === "application/pdf") {
    const pdfjs = await import("pdfjs-dist");
    const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = worker;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      let line = "";
      const out: string[] = [];
      for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) {
        line += it.str ?? "";
        if (it.hasEOL) {
          out.push(line);
          line = "";
        } else line += it.str && !it.str.endsWith(" ") ? " " : "";
      }
      if (line) out.push(line);
      pages.push(out.join("\n"));
    }
    // Lines of a paragraph joined; blank lines kept as paragraph breaks.
    return pages.join("\n\n").replace(/-\n(?=[a-z])/g, "").replace(/([^\n.!?:])\n(?=[a-z(])/g, "$1 ").replace(/[ \t]+/g, " ");
  }
  const t = await f.text();
  if (/\.html?$/i.test(f.name) || f.type.includes("html")) {
    const d = new DOMParser().parseFromString(t, "text/html");
    d.querySelectorAll("script,style,nav,footer,header,aside").forEach((n) => n.remove());
    return [...d.querySelectorAll("h1,h2,h3,p,li,blockquote")].map((n) => n.textContent?.replace(/\s+/g, " ").trim() ?? "").filter((x) => x.split(" ").length >= 5).join("\n\n");
  }
  return t;
}

export default function StyleLibrary({ onClose }: { onClose: () => void }) {
  const [guide, setGuide] = useState<HouseStyleGuide | null>(null);
  const [examples, setExamples] = useState<HouseStyleExample[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState<"add" | "articles" | "edits">("add");
  const [art, setArt] = useState({ title: "", text: "", url: "" });
  const file = useRef<HTMLInputElement>(null);

  const load = async () => {
    try {
      const r = await api.houseStyle();
      setGuide(r.guide);
      setDraft(r.guide.guide);
      setExamples(r.examples);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  useEffect(() => {
    void load();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const run = async (what: string, f: () => Promise<unknown>, done: string) => {
    setBusy(what);
    setMsg("");
    try {
      await f();
      await load();
      setMsg(done);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const add = () =>
    run(
      "add",
      async () => {
        await api.houseStyleAddArticle({ title: art.title || undefined, text: art.text.trim() || undefined, url: art.url.trim() || undefined });
        setArt({ title: "", text: "", url: "" });
      },
      "Added. The house style has been relearned with it."
    );
  const upload = async (f: File) => {
    setBusy("read");
    setMsg(`Reading ${f.name}…`);
    try {
      const text = (await textOfFile(f)).trim();
      setArt((a) => ({ ...a, title: a.title || f.name.replace(/\.[^.]+$/, ""), text }));
      setMsg(`${f.name}: ${text.split(/\s+/).length.toLocaleString()} words read. Check it, then add it.`);
    } catch (e) {
      setMsg(`Could not read ${f.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
    setBusy(null);
  };

  const articles = examples.filter((e) => e.kind === "article");
  const edits = examples.filter((e) => e.kind === "edit");
  const words = art.text.trim() ? art.text.trim().split(/\s+/).length : 0;

  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(5,9,18,0.72)", zIndex: 3100, display: "flex", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ flex: 1, maxWidth: 1180, margin: "0 auto", background: "#141b2b", color: "#e6e9ef", borderRadius: 10, border: "1px solid rgba(255,255,255,0.12)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
          <b style={{ fontSize: 15 }}>House style</b>
          <span style={{ fontSize: 12.5, color: "#9fb2c8", flex: 1 }}>
            Learned from {guide?.learned_from.edits ?? 0} of your rewrites and {guide?.learned_from.articles ?? 0} admired articles{guide?.updated_at ? ` · updated ${day(guide.updated_at)}` : ""}. Every writer follows it: weekly and monthly analysis, daily digest, scenario studies.
          </span>
          {msg && <span style={{ fontSize: 12, color: "#f3d77a", maxWidth: 360 }}>{msg}</span>}
          <button style={btn()} onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div style={{ flex: 1, display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.15fr)", minHeight: 0 }}>
          <div style={{ padding: 16, borderRight: "1px solid rgba(255,255,255,0.08)", display: "flex", flexDirection: "column", gap: 10, minHeight: 0 }}>
            <span style={label}>The guide the writers follow</span>
            <span style={{ fontSize: 12.5, color: "#9fb2c8" }}>Distilled by the AI from your rewrites and the articles. You can correct it by hand: your words stand until it is next relearned.</span>
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Nothing learned yet. Edit a report and save it, or add an article you admire." style={{ ...field, flex: 1, minHeight: 260, resize: "none", fontSize: 13.5 }} />
            <div style={{ display: "flex", gap: 8 }}>
              <button style={btn(true)} disabled={!!busy || draft === (guide?.guide ?? "")} onClick={() => void run("guide", () => api.houseStyleSetGuide(draft), "Guide saved")}>{busy === "guide" ? "Saving…" : "Save the guide"}</button>
              <button style={btn()} disabled={!!busy || !examples.length} onClick={() => void run("learn", () => api.houseStyleLearn(), "Relearned from everything in the library")} title="Distil the guide again from all your rewrites and articles">{busy === "learn" ? "Relearning…" : "Relearn now"}</button>
            </div>
            {guide?.prefs.sectionOrder?.length ? <span style={{ fontSize: 12, color: "#9fb2c8" }}>Section order kept from your last arrangement: {guide.prefs.sectionOrder.join(" → ")}</span> : null}
          </div>
          <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10, minHeight: 0 }}>
            <div style={{ display: "flex", gap: 6 }}>
              <button style={btn(tab === "add")} onClick={() => setTab("add")}>+ Add an article</button>
              <button style={btn(tab === "articles")} onClick={() => setTab("articles")}>Articles ({articles.length})</button>
              <button style={btn(tab === "edits")} onClick={() => setTab("edits")}>Your rewrites ({edits.length})</button>
            </div>
            {tab === "add" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minHeight: 0 }}>
                <span style={{ fontSize: 12.5, color: "#9fb2c8" }}>An article whose writing you admire: the platform learns its craft (structure, voice, how it moves from fact to meaning), never its facts. Paste the text, upload a file (PDF, HTML, text) or give its link.</span>
                <input value={art.title} onChange={(e) => setArt({ ...art, title: e.target.value })} placeholder="Title (optional)" style={field} />
                <div style={{ display: "flex", gap: 8 }}>
                  <input value={art.url} onChange={(e) => setArt({ ...art, url: e.target.value })} placeholder="Link (https://…), if the text is not pasted" style={{ ...field, flex: 1 }} />
                  <button style={btn()} disabled={!!busy} onClick={() => file.current?.click()}>{busy === "read" ? "Reading…" : "Upload file"}</button>
                  <input ref={file} type="file" accept=".pdf,.txt,.md,.html,.htm,application/pdf,text/plain,text/html" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
                </div>
                <textarea value={art.text} onChange={(e) => setArt({ ...art, text: e.target.value })} placeholder="…or paste the article's text here" style={{ ...field, flex: 1, minHeight: 200, resize: "none" }} />
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <button style={{ ...btn(true), fontWeight: 700 }} disabled={!!busy || (!art.text.trim() && !art.url.trim())} onClick={() => void add()}>{busy === "add" ? "Adding and learning…" : "Add and learn"}</button>
                  {words > 0 && <span style={{ fontSize: 12, color: "#9fb2c8" }}>{words.toLocaleString()} words</span>}
                </div>
              </div>
            )}
            {tab !== "add" && (
              <div style={{ flex: 1, overflow: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
                {(tab === "articles" ? articles : edits).length === 0 && <span style={{ color: "#9fb2c8", fontSize: 13 }}>{tab === "articles" ? "No articles yet." : "No rewrites yet: edit a report on the page and save it."}</span>}
                {(tab === "articles" ? articles : edits).map((e) => (
                  <div key={e.id} style={{ background: "#0f1624", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, padding: "10px 12px", fontSize: 13, lineHeight: 1.5 }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                      <b style={{ flex: 1, fontSize: 12.5 }}>{e.url ? <a href={e.url} target="_blank" rel="noreferrer" style={{ color: "#f3d77a" }}>{e.title}</a> : e.title}</b>
                      <span style={{ fontSize: 11.5, color: "#8b93a3" }}>{e.kind === "article" ? `${e.words.toLocaleString()} words · ` : ""}{day(e.created_at)}</span>
                      <button style={{ ...btn(), padding: "2px 8px" }} disabled={!!busy} onClick={() => void run(`del-${e.id}`, () => api.houseStyleDelete(e.id), "Removed. Relearn to drop it from the guide.")} title="Remove: the platform stops learning from this">Remove</button>
                    </div>
                    {e.kind === "edit" && e.before_text && <div style={{ color: "#8b93a3", textDecoration: "line-through", marginTop: 6 }}>{e.before_text}</div>}
                    <div style={{ marginTop: 6, color: "#dfe6ef" }}>{e.after_text}{e.kind === "article" && e.words > 100 ? "…" : ""}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
