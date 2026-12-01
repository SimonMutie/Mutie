import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../../api";
import { usePoiTheme } from "./PoiCharts";
import type { PoiCard } from "./PoiBoard";

/**
 * The analyst's own cards on a point's dashboard: a text box for reflection points, and a picture of something that
 * happened, with its caption. Both are sized and moved like any visual, can be grouped with one, and show on the
 * shared link as they are.
 */

/** Plain text with light structure: "- ", "• " or "* " starts a bullet, "1. " a numbered point, "# " a heading. */
export function RichText({ text, color }: { text: string; color?: string }) {
  const th = usePoiTheme();
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(<Tag key={blocks.length} style={{ margin: "2px 0 6px", paddingLeft: 20 }}>{list.items.map((it, k) => <li key={k} style={{ margin: "2px 0" }}>{it}</li>)}</Tag>);
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-•*]\s+(.*)$/.exec(line);
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const head = /^\s*#{1,3}\s+(.*)$/.exec(line);
    if (bullet || num) {
      const ordered = !!num;
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push((bullet ?? num)![1]);
      continue;
    }
    flush();
    if (head) blocks.push(<div key={blocks.length} style={{ fontWeight: 800, fontSize: 14, margin: "6px 0 2px", color: color ?? th.ink }}>{head[1]}</div>);
    else if (line.trim()) blocks.push(<p key={blocks.length} style={{ margin: "0 0 6px" }}>{line}</p>);
    else blocks.push(<div key={blocks.length} style={{ height: 6 }} />);
  }
  flush();
  return <div style={{ fontSize: 13.5, lineHeight: 1.55, color: th.ink, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{blocks}</div>;
}

/** Text that the owner edits in place: click to type, click away to save. */
function InlineText({ value, placeholder, editable, onSave, minRows = 4, small = false }: { value: string; placeholder: string; editable: boolean; onSave: (v: string) => void; minRows?: number; small?: boolean }) {
  const th = usePoiTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (editing) ref.current?.focus();
  }, [editing]);
  if (editing)
    return (
      <textarea
        ref={ref}
        className="poi-nodrag"
        value={draft}
        rows={minRows}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setEditing(false);
          if (draft !== value) onSave(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
        placeholder={placeholder}
        style={{ width: "100%", flex: small ? undefined : 1, minHeight: small ? 0 : 80, resize: "none", boxSizing: "border-box", padding: "8px 10px", borderRadius: 8, border: `1px solid ${th.accent}`, background: th.surface, color: th.ink, font: `${small ? 12.5 : 13.5}px/1.5 ${th.font}`, outline: "none" }}
      />
    );
  if (!value.trim())
    return editable ? (
      <button className="poi-nodrag poi-noprint" onClick={() => setEditing(true)} style={{ textAlign: "left", padding: small ? "4px 0" : "10px 12px", border: small ? "none" : `1px dashed ${th.border}`, borderRadius: 8, background: "transparent", color: th.muted, cursor: "text", font: `${small ? 12 : 13}px ${th.font}`, flex: small ? undefined : 1 }}>
        {placeholder}
      </button>
    ) : null;
  return (
    <div className={editable ? "poi-nodrag" : undefined} onClick={editable ? () => setEditing(true) : undefined} title={editable ? "Click to edit" : undefined} style={{ cursor: editable ? "text" : "default" }}>
      {small ? <div style={{ fontSize: 12.5, color: th.muted, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{value}</div> : <RichText text={value} />}
    </div>
  );
}

/** A text box for reflection points. */
export function NoteCard({ card, editable, onPatch }: { card: PoiCard; editable: boolean; onPatch: (p: Partial<PoiCard>) => void }) {
  return (
    <InlineText
      value={card.text ?? ""}
      placeholder={"Click to type your reflection points…\n- a dash starts a bullet\n# a hash starts a heading"}
      editable={editable}
      onSave={(text) => onPatch({ text })}
      minRows={6}
    />
  );
}

/** Makes a picture small enough to keep with the dashboard: at most 1,800 px across, as JPEG (PNG if it has see-through parts and is small). */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That file could not be read as a picture."));
      i.src = url;
    });
    const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d")!;
    const keepPng = file.type === "image/png" && file.size < 600_000;
    if (!keepPng) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const q of [0.86, 0.75, 0.62, 0.5]) {
      const data = keepPng ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", q);
      if (data.length < 2_600_000 || keepPng) return data;
    }
    return canvas.toDataURL("image/jpeg", 0.4);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Asks for a picture file and stores it with the point; resolves to its id, or null if none was chosen. */
export function pickPoiImage(poiId: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      try {
        const data = await shrink(f);
        resolve((await api.uploadPoiImage(poiId, data)).id);
      } catch (e) {
        reject(e);
      }
    };
    input.click();
  });
}

/** A picture of something that happened, filling its card, with a caption under it. */
export function ImageCard({ card, poiId, sharedToken, editable, onPatch }: { card: PoiCard; poiId: string; sharedToken?: string; editable: boolean; onPatch: (p: Partial<PoiCard>) => void }) {
  const th = usePoiTheme();
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setError(null);
    if (!card.imageId) return setSrc(null);
    if (sharedToken) return setSrc(api.publicPoiImageUrl(sharedToken, card.imageId));
    let url: string | null = null;
    let live = true;
    api.poiImageObjectUrl(poiId, card.imageId).then((u) => {
      url = u;
      if (live) setSrc(u);
    }, (e) => live && setError(e instanceof Error ? e.message : "The picture could not be loaded."));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [card.imageId, poiId, sharedToken]);
  const choose = async () => {
    setBusy(true);
    setError(null);
    try {
      const id = await pickPoiImage(poiId);
      if (id) {
        if (card.imageId) void api.deletePoiImage(poiId, card.imageId).catch(() => undefined);
        onPatch({ imageId: id });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "The picture could not be saved.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div style={{ flex: 1, minHeight: 80, position: "relative", borderRadius: 8, overflow: "hidden", background: card.imageId ? (th.dark ? "#000" : "#f1f3f6") : "transparent" }}>
        {src ? (
          <img src={src} alt={card.caption || card.title || "Picture"} draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: card.fit ?? "cover", display: "block" }} />
        ) : card.imageId ? (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: th.muted, fontSize: 12.5 }}>{error ?? "Loading the picture…"}</div>
        ) : editable ? (
          <button className="poi-nodrag" onClick={choose} disabled={busy} style={{ position: "absolute", inset: 0, width: "100%", border: `2px dashed ${th.border}`, borderRadius: 8, background: "transparent", color: th.muted, cursor: "pointer", font: `600 13px ${th.font}` }}>
            {busy ? "Saving the picture…" : "＋ Choose a picture (PNG, JPEG, WebP or GIF)"}
          </button>
        ) : null}
        {editable && card.imageId && (
          <div className="poi-nodrag poi-noprint poi-img-tools" style={{ position: "absolute", right: 8, bottom: 8, display: "flex", gap: 6 }}>
            <button onClick={() => onPatch({ fit: (card.fit ?? "cover") === "cover" ? "contain" : "cover" })} style={toolBtn}>{(card.fit ?? "cover") === "cover" ? "Show whole picture" : "Fill the card"}</button>
            <button onClick={choose} disabled={busy} style={toolBtn}>{busy ? "Saving…" : "Replace"}</button>
          </div>
        )}
      </div>
      {error && !card.imageId && <div style={{ color: th.fatal, fontSize: 12 }}>{error}</div>}
      <InlineText value={card.caption ?? ""} placeholder="Click to add a caption…" editable={editable} onSave={(caption) => onPatch({ caption })} minRows={2} small />
    </>
  );
}
const toolBtn = { padding: "4px 10px", fontSize: 11.5, fontWeight: 600, borderRadius: 999, border: "none", background: "rgba(15,23,42,0.78)", color: "#fff", cursor: "pointer" } as const;
