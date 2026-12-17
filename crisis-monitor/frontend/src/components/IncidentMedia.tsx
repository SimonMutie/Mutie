import { useEffect, useRef, useState } from "react";
import { api, type IncidentMediaItem } from "../api";
import "./IncidentMedia.css";

/**
 * Photos, videos and voice notes on an incident report: a gallery (photos load at once; video and audio load when
 * played, so a list of reports doesn't pull megabytes) and, where the person may add, buttons to take a photo,
 * record video or a voice note, or pick files. Used on incidents, review rows and Duty of Care field reports.
 */

export interface PendingFile { name: string; blob: Blob; kind: "photo" | "video" | "audio"; url: string }
const LIMITS = { photo: 15e6, video: 80e6, audio: 25e6 };
const kindOf = (t: string): PendingFile["kind"] | null => (t.startsWith("image/") ? "photo" : t.startsWith("video/") ? "video" : t.startsWith("audio/") ? "audio" : null);
const mb = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

/** Scale big photos to 2400 px JPEG before upload. */
async function shrink(f: Blob): Promise<Blob> {
  if (!f.type.startsWith("image/") || f.size < 2e6 || f.type === "image/gif") return f;
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
    return out && out.size < f.size ? out : f;
  } catch { return f; }
}

export async function toPending(list: FileList | File[] | null): Promise<{ files: PendingFile[]; errors: string[] }> {
  const files: PendingFile[] = [], errors: string[] = [];
  for (const f of Array.from(list || [])) {
    const kind = kindOf(f.type);
    if (!kind) { errors.push(`${f.name}: only photos, videos and voice notes`); continue; }
    const blob = kind === "photo" ? await shrink(f) : f;
    if (blob.size > LIMITS[kind]) { errors.push(`${f.name} is too large (limit ${LIMITS[kind] / 1e6} MB)`); continue; }
    files.push({ name: f.name, blob, kind, url: URL.createObjectURL(blob) });
  }
  return { files, errors };
}

/** The add buttons: photo, video, voice note, files. */
export function MediaPicker({ onFiles, disabled }: { onFiles: (f: PendingFile[], errors: string[]) => void; disabled?: boolean }) {
  const cam = useRef<HTMLInputElement>(null), vid = useRef<HTMLInputElement>(null), pick = useRef<HTMLInputElement>(null);
  const take = async (l: FileList | null) => { const r = await toPending(l); onFiles(r.files, r.errors); };
  return (
    <div className="im-picker">
      <button type="button" disabled={disabled} onClick={() => cam.current?.click()}>📷 Photo</button>
      <button type="button" disabled={disabled} onClick={() => vid.current?.click()}>🎥 Video</button>
      <VoiceNote disabled={disabled} onDone={(blob) => onFiles([{ name: `voice-note.${blob.type.includes("mp4") ? "m4a" : "webm"}`, blob, kind: "audio", url: URL.createObjectURL(blob) }], [])} />
      <button type="button" disabled={disabled} onClick={() => pick.current?.click()}>📎 Files</button>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void take(e.target.files); e.target.value = ""; }} />
      <input ref={vid} type="file" accept="video/*" capture="environment" hidden onChange={(e) => { void take(e.target.files); e.target.value = ""; }} />
      <input ref={pick} type="file" accept="image/*,video/*,audio/*" multiple hidden onChange={(e) => { void take(e.target.files); e.target.value = ""; }} />
    </div>
  );
}

function VoiceNote({ onDone, disabled }: { onDone: (b: Blob) => void; disabled?: boolean }) {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (!rec) return;
    const t = window.setInterval(() => setSecs((s) => { if (s + 1 >= 600) rec.stop(); return s + 1; }), 1000);
    return () => window.clearInterval(t);
  }, [rec]);
  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
      const r = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 48000 } : undefined);
      const parts: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRec(null); setSecs(0);
        const b = new Blob(parts, { type: (r.mimeType || "audio/webm").split(";")[0] });
        if (b.size) onDone(b);
      };
      r.start(1000);
      setRec(r);
    } catch { setErr(true); }
  }
  if (rec) return <button type="button" className="im-rec" onClick={() => rec.stop()}>■ Stop {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</button>;
  return <button type="button" disabled={disabled} onClick={start} title={err ? "Microphone not available" : "Record a voice note"}>{err ? "🎙 No microphone" : "🎙 Voice note"}</button>;
}

/** Files chosen but not yet uploaded (e.g. on a new manual entry), with remove buttons. */
export function PendingList({ files, onRemove }: { files: PendingFile[]; onRemove: (i: number) => void }) {
  if (!files.length) return null;
  return (
    <ul className="im-grid">
      {files.map((f, i) => (
        <li key={f.url} className="im-item">
          {f.kind === "photo" ? <img src={f.url} alt="" /> : f.kind === "video" ? <video src={f.url} controls preload="metadata" /> : <audio src={f.url} controls />}
          <span className="im-meta">{f.kind === "audio" ? "Voice note" : f.name} · {mb(f.blob.size)}</span>
          <button type="button" className="im-x" aria-label="Remove" onClick={() => onRemove(i)}>✕</button>
        </li>
      ))}
    </ul>
  );
}

/** One stored file: photos load at once, video and audio when asked. */
function StoredItem({ m, src, onDelete }: { m: IncidentMediaItem; src: (id: IncidentMediaItem["id"]) => string; onDelete?: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [zoom, setZoom] = useState(false);
  const load = () => {
    if (url || state === "loading") return;
    setState("loading");
    api.authedObjectUrl(src(m.id)).then((u) => { setUrl(u); setState("idle"); }).catch(() => setState("error"));
  };
  useEffect(() => { if (m.kind === "photo") load(); }, [m.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return (
    <li className="im-item">
      {m.kind === "photo"
        ? url ? <img src={url} alt={m.caption || m.name} onClick={() => setZoom(true)} style={{ cursor: "zoom-in" }} /> : <div className="im-ph">{state === "error" ? "Could not load" : "Loading…"}</div>
        : url ? (m.kind === "video" ? <video src={url} controls autoPlay /> : <audio src={url} controls autoPlay />)
          : <button type="button" className="im-play" onClick={load}>{state === "loading" ? "Loading…" : state === "error" ? "Could not load — retry" : m.kind === "video" ? "▶ Play video" : "▶ Play voice note"}</button>}
      <span className="im-meta">{m.kind === "audio" ? "Voice note" : m.name} · {mb(m.size)}{m.from_field ? " · from the field" : ""}</span>
      {url && <a className="im-dl" href={url} download={m.name}>Download</a>}
      {onDelete && <button type="button" className="im-x" aria-label="Delete" onClick={() => { if (confirm("Delete this file?")) onDelete(); }}>✕</button>}
      {zoom && url && <div className="im-zoom" onClick={() => setZoom(false)}><img src={url} alt="" /></div>}
    </li>
  );
}

/** A gallery of stored files, from any source (Lens incidents or Vigilens field reports). */
export function MediaGallery({ items, src, onDelete }: { items: IncidentMediaItem[]; src: (id: IncidentMediaItem["id"]) => string; onDelete?: (m: IncidentMediaItem) => void }) {
  if (!items.length) return null;
  return <ul className="im-grid">{items.map((m) => <StoredItem key={String(m.id)} m={m} src={src} onDelete={onDelete ? () => onDelete(m) : undefined} />)}</ul>;
}

/** The files on an incident or a review row, with add and delete when allowed. */
export default function IncidentMedia({ incident, staging, canEdit, title = "Photos, video and voice notes" }: { incident?: string; staging?: string; canEdit: boolean; title?: string }) {
  const [items, setItems] = useState<IncidentMediaItem[] | null>(null);
  const [busy, setBusy] = useState(0);
  const [err, setErr] = useState("");
  const q = incident ? { incident } : { staging: staging! };
  const reload = () => api.incidentMedia(q).then((r) => setItems(r.media)).catch((e) => { setItems([]); setErr((e as Error).message); });
  useEffect(() => { void reload(); }, [incident, staging]); // eslint-disable-line react-hooks/exhaustive-deps
  async function upload(files: PendingFile[], errors: string[]) {
    setErr(errors.join(" · "));
    setBusy((b) => b + files.length);
    for (const f of files) {
      try { await api.uploadIncidentMedia(q, f.blob, f.name); } catch (e) { setErr((x) => [x, (e as Error).message].filter(Boolean).join(" · ")); }
      URL.revokeObjectURL(f.url);
      setBusy((b) => b - 1);
    }
    void reload();
  }
  if (items === null) return null;
  if (!items.length && !canEdit) return null;
  return (
    <div className="im">
      <div className="im-head"><b>{title}</b>{items.length > 0 && <span> · {items.length}</span>}{busy > 0 && <span className="im-busy"> · uploading {busy}…</span>}</div>
      <MediaGallery items={items} src={(id) => `/api/incident-media/${id}/raw`} onDelete={canEdit ? async (m) => { await api.deleteIncidentMedia(String(m.id)).catch((e) => setErr((e as Error).message)); void reload(); } : undefined} />
      {canEdit && <MediaPicker onFiles={upload} disabled={busy > 0} />}
      {err && <p className="im-err">{err}</p>}
    </div>
  );
}
