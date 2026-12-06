import { NOTE_RE, PACKET_RE, INCIDENT_RE, peekNote } from '../../../shared/codec';
import { api, store } from '../api';
import { Native, ensureLinkPermission, fromB64, isNative, toB64 } from './native';

/**
 * Store and forward between phones (Android app only). Every Vigilens phone carries the encrypted codes it has seen
 * — its own and everyone else's: check-ins, SOS, reports, board notes, HQ alerts — and swaps them with every
 * Vigilens phone that comes within Bluetooth / Wi-Fi range. A code hops person to person until some phone in the
 * chain has internet, which hands everything it carries to HQ (and so to The Lens). Codes are encrypted and
 * authenticated end to end, so a phone carrying someone else's codes can neither read nor alter them.
 */

interface Held { c: string; at: number; up: boolean }
const KEY = 'relay';
const KEEP_MS = 72 * 3600e3;
const ALL_RE = new RegExp(`${PACKET_RE.source}|${NOTE_RE.source}|${INCIDENT_RE.source}`, 'g');

const held = (): Held[] => store.get<Held[]>(KEY, []).filter((h) => Date.now() - h.at < KEEP_MS);
const save = (h: Held[]) => store.set(KEY, h.slice(-800));

/** HQ alerts travel as board-key notes written by "HQ ALERT"/"HQ ROLL CALL" (device 0): never sent back to HQ. */
const isHqAlert = (code: string) => code.startsWith('VGB.') && peekNote(code)?.deviceId === 0;

/** Remember codes; returns the ones this phone had not seen before. */
export function hold(codes: string[], fromServer = false): string[] {
  const list = held();
  const known = new Set(list.map((h) => h.c));
  const fresh = [...new Set(codes)].filter((c) => !known.has(c));
  if (fresh.length) save([...list, ...fresh.map((c) => ({ c, at: Date.now(), up: fromServer || isHqAlert(c) }))]);
  return fresh;
}

/** Hand everything carried for others to HQ. Called whenever this phone has internet. */
export async function uploadHeld(token: string): Promise<number> {
  const list = held();
  const todo = list.filter((h) => !h.up).map((h) => h.c);
  if (!todo.length) return 0;
  await api('/api/device/relay', { token, json: { packets: todo.slice(0, 200) } });
  const done = new Set(todo.slice(0, 200));
  save(list.map((h) => (done.has(h.c) ? { ...h, up: true } : h)));
  return done.size;
}

// ───────────── phone-to-phone mesh ─────────────

let running = false;
let peers = 0;
let ownCodes: () => string[] = () => [];
let onNew: (codes: string[]) => void = () => undefined;
let onPeers: (n: number) => void = () => undefined;

async function send(codes: string[], id?: string) {
  if (!running || !codes.length) return;
  // Nearby payloads are at most 32 KB: send in chunks of whole lines.
  let chunk: string[] = [], size = 0;
  const flush = async () => { if (chunk.length) await Native.sendPeers({ data: toB64(new TextEncoder().encode(chunk.join('\n'))), id }).catch(() => undefined); chunk = []; size = 0; };
  for (const c of codes) {
    if (size + c.length + 1 > 30_000) await flush();
    chunk.push(c); size += c.length + 1;
  }
  await flush();
}

/** Everything worth giving a phone that just came into range. */
function bundle(): string[] {
  return [...new Set([...ownCodes(), ...held().map((h) => h.c)])];
}

/**
 * Start the phone mesh. `own` returns this phone's own codes to share (pending check-ins, its notes and reports);
 * `onNewCodes` gets codes heard from other phones for the first time (to show notes and alerts).
 */
export async function startPhoneMesh(opts: { own: () => string[]; onNewCodes: (codes: string[]) => void; onPeerCount: (n: number) => void }): Promise<boolean> {
  if (!isNative) return false;
  ownCodes = opts.own; onNew = opts.onNewCodes; onPeers = opts.onPeerCount;
  if (running) return true;
  if (!(await ensureLinkPermission())) return false;
  let name = store.get<string>('meshName', '');
  if (!name) { name = 'vg-' + Math.random().toString(36).slice(2, 10); store.set('meshName', name); } // never the person's name
  await Native.addListener('peerConnected', (e) => { peers = e.count; onPeers(peers); void send(bundle(), e.id); });
  await Native.addListener('peerLost', (e) => { peers = e.count; onPeers(peers); });
  await Native.addListener('peerData', (e) => {
    const text = new TextDecoder().decode(fromB64(e.data));
    const fresh = hold(text.match(ALL_RE) || []);
    if (fresh.length) {
      onNew(fresh);
      void send(fresh); // pass them on to everyone else in range
    }
  });
  await Native.startPeers({ name });
  running = true;
  return true;
}

/** Share new codes of this phone's own with every phone in range at once. */
export function sharePhoneMesh(codes: string[]) {
  void send(codes);
}

export const phoneMeshPeers = () => peers;
