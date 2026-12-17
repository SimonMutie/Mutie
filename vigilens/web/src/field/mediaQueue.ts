import { API_BASE } from '../api';

/**
 * Photos, videos and voice notes waiting to go to HQ. A report's code can leave by SMS, mesh or satellite, but its
 * files need internet, so they wait here (IndexedDB survives the app closing) and upload whenever a sync finds a
 * connection. Each file is tied to its report by the report's sequence number and time.
 */

export interface QueuedMedia { id?: number; seq: number; at: number; name: string; mime: string; blob: Blob; addedAt: number }

const DB = 'vigilens-media', STORE = 'q';
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const r = f(t.objectStore(STORE));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export const LIMITS = { photo: 12e6, video: 60e6, audio: 20e6 };
export function kindOf(mime: string): 'photo' | 'video' | 'audio' | null {
  return mime.startsWith('image/') ? 'photo' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : null;
}

/** Large photos are scaled to 1920 px and saved as JPEG, so they upload over a weak connection. */
export async function shrinkPhoto(f: File | Blob): Promise<Blob> {
  if (!f.type.startsWith('image/') || f.size < 1.2e6 || f.type === 'image/gif') return f;
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.82));
    return out && out.size < f.size ? out : f;
  } catch { return f; }
}

export async function queueMedia(seq: number, at: number, files: { name: string; blob: Blob }[]) {
  for (const f of files) await tx('readwrite', (s) => s.add({ seq, at, name: f.name, mime: f.blob.type || 'application/octet-stream', blob: f.blob, addedAt: Date.now() } as QueuedMedia));
}

export async function pendingMedia(): Promise<QueuedMedia[]> {
  try { return await tx('readonly', (s) => s.getAll() as IDBRequest<QueuedMedia[]>); } catch { return []; }
}

/** Upload everything waiting. Returns how many went up; stops at the first network failure. */
export async function uploadMedia(token: string): Promise<{ sent: number; left: number }> {
  const items = await pendingMedia();
  let sent = 0;
  for (const m of items) {
    const q = new URLSearchParams({ seq: String(m.seq), at: String(m.at), name: m.name });
    let r: Response;
    try {
      r = await fetch(`${API_BASE}/api/device/media?${q}`, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': m.mime }, body: m.blob });
    } catch { break; }
    // Accepted, or refused for good (wrong type, too large): either way it leaves the queue.
    if (r.ok || r.status === 413 || r.status === 415 || r.status === 400) {
      await tx('readwrite', (s) => s.delete(m.id!));
      if (r.ok) sent++;
    } else if (r.status === 401) break;
  }
  return { sent, left: (await pendingMedia()).length };
}

/** How many files are still waiting, per report ("seq-at" key). */
export async function waitingByReport(): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const m of await pendingMedia()) {
    const k = `${m.seq}-${Math.floor(m.at / 60000) * 60000}`;
    out.set(k, (out.get(k) || 0) + 1);
  }
  return out;
}
