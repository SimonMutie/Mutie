import { useCallback, useEffect, useRef, useState } from 'react';
import { encodeStatus, encodeIncident, encodeNote, decodeNote, noteBytes, NOTE_RE, NOTE_MAX_BYTES, TYPE_LABEL, type MsgType } from '../../../shared/codec';
import { MeshRadio, meshSupported } from './mesh';
import { NativeLoRa, isNative } from './native';
import { NativeSatLink, WebSatLink, satLinkAvailable, type SatLink, type SatStatus, type SatEvents } from './satLink';
import { hold, sharePhoneMesh, startPhoneMesh, uploadHeld } from './relay';
import { enablePushAlerts, pushState, startAlarm, unlockAudio } from './alerts';
import { getFix, lastFix, onFix, primeLocation, startTracking, stopTracking, type Fix } from './location';
import { IncidentForm, tacticLabel, type Report, type IncidentDraft, type Attachment } from './IncidentForm';
import { queueMedia, uploadMedia, waitingByReport } from './mediaQueue';
import { api, ApiError, store, hhmm, ago } from '../api';
import { HqAlert, splitPlace, type HqMessage } from './HqAlert';

interface Device {
  orgId?: number; orgKey?: string;
  deviceId: number; secret: string; token: string; org: string; smsNumber: string; ingestEmail: string;
  staff: { name: string; role: string; base: string; kit: string; interval: number };
}
interface OutItem { seq: number; type: MsgType; text: string; createdAt: number; delivered: boolean; via: string; attempts: string[] }
type Alert = HqMessage;
interface BoardNote { key: string; deviceId: number; author: string; text: string; sentAt: number; packet: string; mine: boolean; state: 'phone' | 'mesh' | 'hq'; attempts: string[] }
interface Sheet { text: string; noun: string; onAttempt: (how: string) => void }
interface Me { status: string; lastSentAt: number | null; sosAckedAt: number | null; interval: number; at?: number }

export default function FieldApp() {
  const [device, setDevice] = useState<Device | null>(() => store.get<Device | null>('device', null));
  if (!device) return <Enroll onDone={(d) => { store.set('device', d); store.set('seq', 0); store.set('outbox', []); store.set('inbox', []); store.set('lastAlert', 0); primeLocation(); setDevice(d); }} />;
  return <Home device={device} onReset={() => { ['device', 'seq', 'outbox', 'inbox', 'lastAlert', 'me', 'lastLocal', 'board', 'boardAfter', 'orgKey', 'orgId', 'tab', 'reports'].forEach(store.del); setDevice(null); }} />;
}

function Enroll({ onDone }: { onDone: (d: Device) => void }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try { onDone(await api<Device>('/api/enroll', { json: { code } })); }
    catch (e) { setErr(e instanceof ApiError && e.status === 0 ? 'No connection. Enroll while you still have internet, before deploying.' : (e as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <div className="f-wrap f-enroll">
      <Logo />
      <h1>Stay reachable when the network isn't</h1>
      <p className="f-mute">Vigilens sends your check-ins and SOS to your duty officer over the internet, SMS, satellite or a local mesh radio — whichever is working.</p>
      <form onSubmit={submit} className="f-card">
        <label htmlFor="code">Enrollment code from your duty officer</label>
        <input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD-2345" autoComplete="one-time-code" autoCapitalize="characters" inputMode="text" maxLength={12} />
        {err && <p className="f-err" role="alert">{err}</p>}
        <button className="f-btn f-primary" disabled={busy || code.replace(/[^A-Z0-9]/gi, '').length < 8}>{busy ? 'Enrolling…' : 'Enroll this phone'}</button>
      </form>
      <p className="f-mute f-small">Enroll before you travel: the code works once and needs internet. After that, the app opens and sends with no network.</p>
      <GetAndroidApp />
    </div>
  );
}

function Logo() {
  return <div className="f-logo"><img src="/icon.svg" alt="" width={34} height={34} /><span>Vigilens</span></div>;
}

function Home({ device, onReset }: { device: Device; onReset: () => void }) {
  const [outbox, setOutbox] = useState<OutItem[]>(() => store.get('outbox', []));
  const [inbox, setInbox] = useState<Alert[]>(() => store.get('inbox', []));
  const [me, setMe] = useState<Me | null>(() => store.get('me', null));
  const [lastLocal, setLastLocal] = useState<{ type: MsgType; at: number } | null>(() => store.get('lastLocal', null));
  const [online, setOnline] = useState(navigator.onLine);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [tab, setTab] = useState<'status' | 'report' | 'board'>(() => store.get('tab', 'status'));
  const [reports, setReports] = useState<Report[]>(() => store.get('reports', []));
  const repRef = useRef(reports);
  const sendMediaRef = useRef<(() => Promise<void>) | null>(null);
  const [reporting, setReporting] = useState(false);
  const [board, setBoard] = useState<BoardNote[]>(() => store.get('board', []));
  const [seenBoard, setSeenBoard] = useState<number>(() => store.get('seenBoard', 0));
  const [draft, setDraft] = useState('');
  const [orgKey, setOrgKey] = useState<string>(() => device.orgKey || store.get('orgKey', ''));
  const [orgId, setOrgId] = useState<number>(() => device.orgId || store.get('orgId', 0));
  const [radio, setRadio] = useState<{ connected: boolean; name: string; error?: string }>({ connected: false, name: '' });
  const radioRef = useRef<MeshRadio | NativeLoRa | null>(null);
  const [radioChoices, setRadioChoices] = useState<{ id: string; name: string }[] | null>(null);
  // Pocket satellite link (vigilens/satlink): codes go by Iridium from anywhere with open sky.
  const [sat, setSat] = useState<SatState>({ connected: false, name: '' });
  const satRef = useRef<SatLink | null>(null);
  const [satChoices, setSatChoices] = useState<{ id: string; name: string }[] | null>(null);
  const [peerCount, setPeerCount] = useState(0);
  const boardRef = useRef(board);
  const keyRef = useRef(orgKey);
  keyRef.current = orgKey;
  const [busy, setBusy] = useState<MsgType | null>(null);
  const [toast, setToast] = useState('');
  const [tick, setTick] = useState(Date.now());
  const [confirmReset, setConfirmReset] = useState(false);
  // First run of this version: alerts already in the inbox count as read, so only new ones ring.
  const [readAlerts, setReadAlerts] = useState<number[]>(() => store.get<number[] | null>('readAlerts', null) ?? (() => { const ids = store.get<Alert[]>('inbox', []).map((a) => a.id); store.set('readAlerts', ids); return ids; })());
  const [alertsOn, setAlertsOn] = useState(pushState());
  const markRead = (id: number) => { const r = [id, ...readAlerts].slice(0, 300); setReadAlerts(r); store.set('readAlerts', r); };
  const addToInbox = useCallback((a: Alert) => {
    const cur = store.get<Alert[]>('inbox', []);
    if (cur.some((x) => x.id === a.id)) return;
    const merged = [a, ...cur].slice(0, 40);
    store.set('inbox', merged); setInbox(merged);
  }, []);
  const outRef = useRef(outbox);

  const saveOut = useCallback((o: OutItem[]) => { outRef.current = o; setOutbox(o); store.set('outbox', o); }, []);
  const saveBoard = useCallback((b: BoardNote[]) => { boardRef.current = b; setBoard(b); store.set('board', b); }, []);
  const saveReports = useCallback((r: Report[]) => { repRef.current = r; setReports(r); store.set('reports', r); }, []);

  /** Add notes from any source (server, mesh) — decrypted on this phone, deduplicated by author+number+time. */
  const mergePackets = useCallback(async (packets: string[], state: BoardNote['state']) => {
    if (!keyRef.current) return 0;
    let list = boardRef.current, added = 0;
    for (const p of packets) {
      try {
        const n = await decodeNote(p, keyRef.current);
        // An HQ alert or roll call carried phone to phone: it rings like any HQ alert, it isn't a board note.
        if (n.deviceId === 0 && /^HQ (ALERT|ROLL CALL)/.test(n.author)) {
          const { body, place } = splitPlace(n.text);
          addToInbox({ id: n.seq, kind: n.author === 'HQ ROLL CALL' ? 'rollcall' : 'alert', body, place, created_at: n.sentAt, via: state === 'hq' ? 'Internet' : state === 'mesh' ? 'Radio mesh' : 'Phone mesh' });
          continue;
        }
        const key = `${n.deviceId}-${n.seq}-${n.sentAt}`;
        const ex = list.find((x) => x.key === key);
        if (ex) { if (state === 'hq' && ex.state !== 'hq') list = list.map((x) => (x.key === key ? { ...x, state: 'hq' } : x)); continue; }
        list = [{ key, deviceId: n.deviceId, author: n.author, text: n.text, sentAt: n.sentAt, packet: p, mine: n.deviceId === device.deviceId, state, attempts: [] }, ...list];
        added++;
      } catch { /* not ours or tampered */ }
    }
    list = list.sort((a, b) => b.sentAt - a.sentAt).slice(0, 300);
    saveBoard(list);
    return added;
  }, [device.deviceId, saveBoard, addToInbox]);

  const flush = useCallback(async (): Promise<boolean> => {
    const pending = outRef.current.filter((m) => !m.delivered);
    const notes = boardRef.current.filter((n) => n.mine && n.state !== 'hq');
    const reps = repRef.current.filter((r) => r.state !== 'hq');
    if (!pending.length && !notes.length && !reps.length) return true;
    try {
      const r = await api<{ results: { ok: boolean; seq?: number; board?: boolean; incident?: boolean; error?: string }[] }>('/api/device/messages', { token: device.token, json: { packets: [...pending.map((p) => p.text), ...notes.map((n) => n.packet), ...reps.map((r) => r.packet)] }, timeoutMs: 9000 });
      const okSeqs = new Set(r.results.filter((x) => x.ok && !x.board && !x.incident).map((x) => x.seq));
      const repOk = r.results.filter((x) => x.incident).every((x) => x.ok);
      if (reps.length && repOk) saveReports(repRef.current.map((x) => (x.state !== 'hq' ? { ...x, state: 'hq', via: x.via || 'Internet' } : x)));
      saveOut(outRef.current.map((m) => (okSeqs.has(m.seq) ? { ...m, delivered: true, via: m.via || 'Internet' } : m)));
      const boardOk = r.results.filter((x) => x.board).every((x) => x.ok);
      if (notes.length && boardOk) saveBoard(boardRef.current.map((n) => (notes.some((x) => x.key === n.key) ? { ...n, state: 'hq' } : n)));
      setOnline(true);
      return okSeqs.size === pending.length && boardOk && repOk;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setToast('This phone is no longer enrolled. Ask your duty officer for a new code.');
      setOnline(false);
      return false;
    }
  }, [device.token, saveOut, saveBoard, saveReports]);

  const sync = useCallback(async () => {
    if (await flush()) void sendMediaRef.current?.();
    try {
      const after = store.get('lastAlert', 0);
      const boardAfter = store.get('boardAfter', 0);
      const r = await api<{ alerts: Alert[]; received: { seq: number; channels: string }[]; me: Me; board: { id: number; packet: string }[]; incidents?: { seq: number; occurred_at: number; channels: string }[]; alertCodes?: string[]; orgKey: string; orgId: number; mapKey?: string | null }>(`/api/device/sync?after=${after}&board=${boardAfter}`, { token: device.token, timeoutMs: 9000 });
      if (r.incidents?.length) {
        const got = new Map(r.incidents.map((x) => [`${x.seq}-${x.occurred_at}`, x.channels]));
        const names: Record<string, string> = { internet: 'Internet', sms: 'SMS', sat: 'Satellite', mesh: 'Mesh', email: 'Satellite messenger', voice: 'Radio relay' };
        saveReports(repRef.current.map((x) => {
          const ch = got.get(`${x.seq}-${Math.floor(x.occurredAt / 60000) * 60000}`);
          return ch && x.state !== 'hq' ? { ...x, state: 'hq', via: ch.split(',').map((c) => names[c] || c).join(' + ') } : x;
        }));
      }
      if (r.orgKey && r.orgKey !== keyRef.current) { keyRef.current = r.orgKey; setOrgKey(r.orgKey); store.set('orgKey', r.orgKey); }
      if (r.orgId) { setOrgId(r.orgId); store.set('orgId', r.orgId); }
      if (r.mapKey) store.set('mapKey', r.mapKey);
      // Carry what HQ has (board notes, alerts) to phones that have no internet, over the phone mesh.
      if (r.board?.length) hold(r.board.map((b) => b.packet), true);
      if (r.alertCodes?.length) { hold(r.alertCodes, true); await mergePackets(r.alertCodes, 'hq'); }
      void uploadHeld(device.token).catch(() => undefined);
      if (r.board?.length) {
        const added = await mergePackets(r.board.map((b) => b.packet).reverse(), 'hq');
        store.set('boardAfter', Math.max(boardAfter, ...r.board.map((b) => b.id)));
        if (added && boardAfter) navigator.vibrate?.(80);
      }
      if (r.alerts.length) {
        // The internet copy replaces one that came phone to phone first (same number), keeping the area and its route.
        const fresh = r.alerts.map((a) => ({ ...a, via: 'Internet' }));
        const same = (x: Alert) => fresh.some((f) => f.id === x.id || (x.via !== 'Internet' && x.id === (f.id & 0xffff) && f.kind === x.kind));
        const merged = [...fresh, ...store.get<Alert[]>('inbox', []).filter((x) => !same(x))].slice(0, 40);
        store.set('inbox', merged); setInbox(merged);
        store.set('lastAlert', Math.max(after, ...r.alerts.map((a) => a.id)));
        if (r.alerts.some((a) => a.kind !== 'info')) navigator.vibrate?.([200, 100, 200]);
      }
      const rec = new Map(r.received.map((x) => [x.seq, x.channels]));
      const names: Record<string, string> = { internet: 'Internet', sms: 'SMS', sat: 'Satellite', mesh: 'Mesh', email: 'Satellite messenger', voice: 'Radio relay' };
      saveOut(outRef.current.map((m) => (!m.delivered && rec.has(m.seq) ? { ...m, delivered: true, via: rec.get(m.seq)!.split(',').map((c) => names[c] || c).join(' + ') } : m)));
      const m2 = { ...r.me, at: Date.now() }; setMe(m2); store.set('me', m2);
      setLastSync(Date.now()); setOnline(true);
      if (pushState() === 'on' && !store.get('pushOk', false)) enablePushAlerts(device.token).then((r) => { if (r === 'on') store.set('pushOk', true); });
    } catch { setOnline(false); }
  }, [device.token, flush, saveOut, mergePackets, saveReports]);

  useEffect(() => {
    sync();
    const i = setInterval(sync, 30000);
    const t = setInterval(() => setTick(Date.now()), 15000);
    const on = () => { setOnline(true); sync(); };
    const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
    return () => { clearInterval(i); clearInterval(t); window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [sync]);

  async function send(type: MsgType) {
    setBusy(type);
    // SOS goes out within seconds with the best fix there is; position updates follow while it is active.
    const fix = await getFix(type === 'sos' ? 5000 : type === 'help' ? 8000 : 15000);
    const seq = (store.get('seq', 0) + 1) & 0xffff || 1;
    store.set('seq', seq);
    const createdAt = Date.now();
    const text = await encodeStatus({ type, deviceId: device.deviceId, seq, lat: fix?.lat ?? null, lon: fix?.lon ?? null, sentAt: createdAt }, device.secret);
    const item: OutItem = { seq, type, text, createdAt, delivered: false, via: '', attempts: [] };
    saveOut([item, ...outRef.current].slice(0, 50));
    sharePhoneMesh([text]);
    const ll = { type, at: createdAt };
    setLastLocal(ll); store.set('lastLocal', ll);
    const ok = await flush();
    setBusy(null);
    navigator.vibrate?.(type === 'sos' ? [300, 100, 300, 100, 300] : 120);
    if (ok) { setToast(`${TYPE_LABEL[type]} received by HQ${fix ? '' : ' (no GPS fix)'}.`); sync(); return; }
    const urgent = type === 'sos' || type === 'help';
    let bySat = false;
    if (satRef.current?.connected) {
      try { await satRef.current.send([text]); attempted(item, 'sat'); bySat = true; setToast(`No internet: ${TYPE_LABEL[type]} handed to the satellite link — it goes as soon as the sky is clear.`); if (!urgent && !radioRef.current?.connected) return; } catch { /* fall through */ }
    }
    if (radioRef.current?.connected) {
      try { await radioRef.current.send(text); attempted(item, 'mesh'); if (!bySat) setToast(`No internet: ${TYPE_LABEL[type]} sent over the mesh radio.`); if (!urgent) return; } catch { /* fall through */ }
    }
    if (!urgent && bySat) return;
    setSheet({ text, noun: NOUN[type], onAttempt: (h) => attempted(item, h) });
  }

  async function postNote() {
    const text = draft.trim();
    if (!text || !keyRef.current || !orgId) return;
    const author = device.staff.name.split(' ').map((w, i) => (i === 0 ? w : w[0] + '.')).join(' ');
    if (noteBytes(author, text) > NOTE_MAX_BYTES) return;
    const seq = (store.get('seq', 0) + 1) & 0xffff || 1;
    store.set('seq', seq);
    const sentAt = Date.now();
    const packet = await encodeNote({ orgId, deviceId: device.deviceId, seq, sentAt, author, text }, keyRef.current);
    const note: BoardNote = { key: `${device.deviceId}-${seq}-${Math.floor(sentAt / 60000) * 60000}`, deviceId: device.deviceId, author, text, sentAt: Math.floor(sentAt / 60000) * 60000, packet, mine: true, state: 'phone', attempts: [] };
    saveBoard([note, ...boardRef.current]);
    sharePhoneMesh([packet]);
    setDraft('');
    // Mesh first when a radio is linked: colleagues nearby see it even if HQ can't be reached.
    if (radioRef.current?.connected) {
      try { await radioRef.current.send(packet); saveBoard(boardRef.current.map((n) => (n.key === note.key ? { ...n, state: 'mesh' } : n))); } catch { /* ignore */ }
    }
    const ok = await flush();
    if (!ok && !radioRef.current?.connected) setToast('No internet. Your note is saved and will post when a route opens — or tap it to send another way.');
  }

  async function sendReport(d: IncidentDraft, files: Attachment[] = []) {
    setReporting(true);
    try {
      const fix = d.useLocation ? await getFix(15000) : null;
      const seq = (store.get('seq', 0) + 1) & 0xffff || 1;
      store.set('seq', seq);
      const occurredAt = Date.now() - d.minutesAgo * 60000;
      const packet = await encodeIncident({ deviceId: device.deviceId, seq, occurredAt, lat: fix?.lat ?? null, lon: fix?.lon ?? null, tactic: d.tactic, actor: d.actor, killed: d.killed, injured: d.injured, kidnapped: d.kidnapped, details: d.details }, device.secret);
      const toll = [d.killed ? `${d.killed} killed` : '', d.injured ? `${d.injured} injured` : '', d.kidnapped ? `${d.kidnapped} kidnapped` : ''].filter(Boolean).join(', ');
      const rep: Report = { seq, occurredAt, packet, summary: tacticLabel(d.tactic) + (toll ? ` · ${toll}` : ''), state: 'phone', via: '', attempts: [], media: files.length || undefined };
      if (files.length) {
        await queueMedia(seq, occurredAt, files.map((f) => ({ name: f.name, blob: f.blob })));
        files.forEach((f) => URL.revokeObjectURL(f.url));
      }
      saveReports([rep, ...repRef.current].slice(0, 100));
      sharePhoneMesh([packet]);
      if (radioRef.current?.connected) {
        try { await radioRef.current.send(packet); saveReports(repRef.current.map((x) => (x.seq === seq ? { ...x, state: 'mesh' } : x))); } catch { /* ignore */ }
      }
      const ok = await flush();
      if (!ok && satRef.current?.connected) {
        try { await satRef.current.send([packet]); reportAttempt(rep, 'sat'); } catch { /* ignore */ }
      }
      if (files.length) void sendMedia();
      navigator.vibrate?.(120);
      if (ok) setToast(`Report received by HQ${fix || !d.useLocation ? '' : ' (no GPS fix — HQ will rely on the place you named)'}.`);
      else if (satRef.current?.connected) setToast('No internet: report handed to the satellite link. Photos and recordings wait for the internet.');
      else if (!radioRef.current?.connected) setSheet({ text: packet, noun: 'report', onAttempt: (h) => reportAttempt(rep, h) });
      else setToast('No internet: report sent over the mesh radio.');
    } finally { setReporting(false); }
  }

  const [waiting, setWaiting] = useState<Map<string, number>>(new Map());
  const mediaBusy = useRef(false);
  async function sendMedia() {
    if (mediaBusy.current) return;
    mediaBusy.current = true;
    try {
      const r = await uploadMedia(device.token);
      setWaiting(await waitingByReport());
      if (r.sent) setToast(`${r.sent} file${r.sent === 1 ? '' : 's'} sent to HQ${r.left ? `, ${r.left} still waiting` : ''}.`);
    } finally { mediaBusy.current = false; }
  }
  sendMediaRef.current = sendMedia;
  useEffect(() => { void waitingByReport().then(setWaiting); }, []);

  function reportAttempt(r: Report, how: string) {
    saveReports(repRef.current.map((x) => (x.seq === r.seq && !x.attempts.includes(how) ? { ...x, attempts: [...x.attempts, how] } : x)));
  }

  function noteAttempt(n: BoardNote, how: string) {
    saveBoard(boardRef.current.map((x) => (x.key === n.key && !x.attempts.includes(how) ? { ...x, attempts: [...x.attempts, how] } : x)));
  }

  function onRadioText(text: string) {
    const notes = text.match(NOTE_RE);
    if (notes) mergePackets(notes, 'mesh').then((n) => { if (n) { navigator.vibrate?.(80); setToast('New note over the mesh'); } });
    // HQ alerts and roll calls rebroadcast by a base gateway arrive as plain text over the mesh.
    const m = text.match(/^VIGILENS (ALERT|ROLL CALL)\b[^:]*:\s*([\s\S]+)/);
    if (m) {
      let h = 0; for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
      addToInbox({ id: -Math.abs(h || 1), kind: m[1] === 'ROLL CALL' ? 'rollcall' : 'alert', body: m[2].trim(), created_at: Date.now() });
    }
  }

  async function connectRadio() {
    try {
      if (isNative) {
        // Android app: find Meshtastic radios over the phone's own Bluetooth, then let the person pick one.
        setRadio({ connected: false, name: '', error: 'Looking for radios…' });
        const found = await NativeLoRa.scan();
        setRadio({ connected: false, name: '', error: found.length ? '' : 'No radio found. Switch the radio on, keep it close, and try again.' });
        setRadioChoices(found);
        return;
      }
      const r = new MeshRadio(onRadioText, (connected, name) => setRadio({ connected, name }));
      radioRef.current = r;
      await r.connect();
    } catch (e) { setRadio({ connected: false, name: '', error: (e as Error).message }); }
  }

  async function pickRadio(id: string) {
    setRadioChoices(null);
    try {
      setRadio({ connected: false, name: '', error: 'Connecting… if the radio asks for a PIN, enter the one it shows.' });
      const r = new NativeLoRa(onRadioText, (connected, name) => setRadio({ connected, name }));
      radioRef.current = r;
      await r.connect(id);
    } catch (e) { setRadio({ connected: false, name: '', error: (e as Error).message }); }
  }

  const satEvents: SatEvents = {
    onMessage: (text) => { onRadioText(text); navigator.vibrate?.(200); },
    onState: (connected, name) => setSat((s) => ({ ...s, connected, name, error: connected ? '' : s.error })),
    onStatus: (st) => setSat((s) => ({ ...s, status: st })),
    onSent: (n) => setToast(`${n} message${n === 1 ? '' : 's'} sent by satellite.`),
    onError: (reason) => setSat((s) => ({ ...s, error: reason === 'no satellite in view' ? 'No satellite in view yet — take the link outside with a clear view of the sky. Messages wait on it.' : `Satellite link: ${reason}` })),
  };

  async function connectSat() {
    try {
      if (isNative) {
        setSat({ connected: false, name: '', error: 'Looking for your satellite link…' });
        const found = await NativeSatLink.scan();
        setSat({ connected: false, name: '', error: found.length ? '' : 'No satellite link found. Switch it on, keep it close, and try again.' });
        setSatChoices(found);
        return;
      }
      const l = new WebSatLink(satEvents);
      satRef.current = l;
      await l.connect();
    } catch (e) { setSat({ connected: false, name: '', error: (e as Error).message }); }
  }

  async function pickSat(id: string) {
    setSatChoices(null);
    try {
      setSat({ connected: false, name: '', error: 'Connecting…' });
      const l = new NativeSatLink(satEvents);
      satRef.current = l;
      await l.connect(id);
    } catch (e) { setSat({ connected: false, name: '', error: (e as Error).message }); }
  }

  // While offline, hand check-ins and reports HQ hasn't confirmed to the satellite link once. Team-board notes stay
  // off the satellite to save message credits: they travel by phone mesh and radio.
  useEffect(() => {
    if (!sat.connected || online || !satRef.current) return;
    const outs = outRef.current.filter((x) => !x.delivered && !x.attempts.includes('sat') && Date.now() - x.createdAt < 24 * 3600e3);
    const reps = repRef.current.filter((x) => x.state === 'phone' && !x.attempts.includes('sat'));
    if (!outs.length && !reps.length) return;
    satRef.current.send([...outs.map((m) => m.text), ...reps.map((r) => r.packet)]).then(() => {
      outs.forEach((m) => attempted(m, 'sat'));
      reps.forEach((r) => reportAttempt(r, 'sat'));
    }).catch(() => { /* next time */ });
  }, [sat.connected, online]); // eslint-disable-line react-hooks/exhaustive-deps

  // Android app: the phone-to-phone mesh runs whenever Vigilens is open, carrying this phone's own codes and
  // everyone else's between phones in Bluetooth / Wi-Fi range.
  useEffect(() => {
    if (!isNative) return;
    const DAY = 24 * 3600e3;
    void startPhoneMesh({
      own: () => [
        ...outRef.current.filter((m) => !m.delivered || Date.now() - m.createdAt < DAY).map((m) => m.text),
        ...boardRef.current.filter((n) => n.mine && Date.now() - n.sentAt < 3 * DAY).map((n) => n.packet),
        ...repRef.current.filter((r) => Date.now() - r.occurredAt < 3 * DAY).map((r) => r.packet),
      ],
      onNewCodes: (codes) => {
        const notes = codes.filter((c) => c.startsWith('VGB.'));
        if (notes.length) mergePackets(notes, 'mesh').then((n) => { if (n) { navigator.vibrate?.(80); setToast('New note from a nearby phone'); } });
      },
      onPeerCount: setPeerCount,
    }).then((ok) => { if (!ok) setToast('Allow Bluetooth and nearby devices so Vigilens can reach other phones without internet.'); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // While offline, push anything HQ hasn't confirmed out over the mesh once; a gateway relays it by satellite.
  useEffect(() => {
    if (!radio.connected || online) return;
    (async () => {
      for (const m of outRef.current.filter((x) => !x.delivered && !x.attempts.includes('mesh'))) {
        try { await radioRef.current!.send(m.text); attempted(m, 'mesh'); } catch { return; }
      }
      for (const r of repRef.current.filter((x) => x.state === 'phone')) {
        try { await radioRef.current!.send(r.packet); saveReports(repRef.current.map((x) => (x.seq === r.seq ? { ...x, state: 'mesh' } : x))); } catch { return; }
      }
      for (const n of boardRef.current.filter((x) => x.mine && x.state === 'phone')) {
        try { await radioRef.current!.send(n.packet); saveBoard(boardRef.current.map((x) => (x.key === n.key ? { ...x, state: 'mesh' } : x))); } catch { return; }
      }
    })();
  }, [radio.connected, online]); // eslint-disable-line react-hooks/exhaustive-deps

  function attempted(item: OutItem, how: string) {
    saveOut(outRef.current.map((m) => (m.seq === item.seq && !m.attempts.includes(how) ? { ...m, attempts: [...m.attempts, how] } : m)));
  }

  // Status shown on this phone: the latest of what HQ confirmed and what was sent from here.
  const lastType: MsgType | 'none' = lastLocal?.type ?? 'none';
  const localUnconfirmed = !!lastLocal && (!me || (me.at || 0) < lastLocal.at);
  const sosActive = localUnconfirmed ? (lastType === 'sos' || lastType === 'help') : (me?.status === 'sos' || me?.status === 'help');
  const lastCheck = Math.max(me?.lastSentAt || 0, ...outbox.filter((m) => m.type !== 'ping').map((m) => m.createdAt), 0) || null;
  const interval = (me?.interval || device.staff.interval) * 60000;
  const due = lastCheck ? lastCheck + interval : null;
  const left = due ? due - tick : 0;
  const pct = due ? Math.max(0, Math.min(1, left / interval)) : 0;
  const pending = outbox.filter((m) => !m.delivered);

  useEffect(() => {
    if (!due || !('Notification' in window) || Notification.permission !== 'granted') return;
    const ms = due - Date.now() - 10 * 60000;
    if (ms < 0 || ms > 24 * 3600e3) return;
    const t = setTimeout(() => {
      navigator.serviceWorker?.ready.then((r) => r.showNotification('Vigilens check-in due in 10 minutes', { body: 'Open Vigilens and tap I’m safe.', tag: 'checkin' }));
    }, ms);
    return () => clearTimeout(t);
  }, [due]);

  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 5000); return () => clearTimeout(t); } }, [toast]);

  // A push from HQ while the app is open: fetch it now (and keep its text in case the fetch fails).
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data?.data;
      if (e.data?.type !== 'vg-push' || !d) return;
      if (d.id && d.body) addToInbox({ id: d.id, kind: d.kind || 'alert', body: d.body, created_at: d.at || Date.now() });
      void sync();
    };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock);
    return () => { navigator.serviceWorker?.removeEventListener('message', onMsg); window.removeEventListener('pointerdown', unlock); };
  }, [addToInbox, sync]);

  // An HQ alert, roll call or acknowledgement not yet confirmed: full-screen, alarm sound and vibration until tapped.
  const pendingAlert = inbox.filter((a) => (a.kind === 'alert' || a.kind === 'rollcall' || a.kind === 'ack') && !readAlerts.includes(a.id) && !readAlerts.includes(a.id & 0xffff)).sort((a, b) => a.created_at - b.created_at)[0];
  const unreadCount = inbox.filter((a) => a.kind !== 'info' && !readAlerts.includes(a.id)).length;
  useEffect(() => {
    if (!pendingAlert) return;
    return startAlarm();
  }, [pendingAlert?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live GPS while the app is open (GPS needs no network), paused when the phone hides the app.
  const [fixNow, setFixNow] = useState<Fix | null>(lastFix());
  useEffect(() => {
    const off = onFix(setFixNow);
    const vis = () => (document.hidden ? stopTracking() : startTracking());
    startTracking();
    document.addEventListener('visibilitychange', vis);
    return () => { off(); stopTracking(); document.removeEventListener('visibilitychange', vis); };
  }, []);

  // While an SOS or help request is active, send a fresh position every 2 minutes so HQ can follow on the map.
  // Only the newest position waits in the outbox: an older one is replaced, never piled up.
  useEffect(() => {
    if (!sosActive) return;
    const tick = async () => {
      const fix = await getFix(20000);
      if (!fix) return;
      const seq = (store.get('seq', 0) + 1) & 0xffff || 1;
      store.set('seq', seq);
      const text = await encodeStatus({ type: 'ping', deviceId: device.deviceId, seq, lat: fix.lat, lon: fix.lon, sentAt: Date.now() }, device.secret);
      const item: OutItem = { seq, type: 'ping', text, createdAt: Date.now(), delivered: false, via: '', attempts: [] };
      saveOut([item, ...outRef.current.filter((m) => !(m.type === 'ping' && !m.delivered))].slice(0, 50));
      const ok = await flush();
      if (!ok && radioRef.current?.connected) {
        try { await radioRef.current.send(text); attempted(item, 'mesh'); } catch { /* next tick */ }
      }
    };
    const t = window.setInterval(tick, 120_000);
    return () => window.clearInterval(t);
  }, [sosActive]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="f-wrap">
      <header className="f-head">
        <Logo />
        <span className={'f-net ' + (online ? 'on' : 'off')}>{online ? 'Online' : 'No internet'}</span>
      </header>
      <div className="f-who"><b>{device.staff.name}</b><span>{device.org}{device.staff.base ? ' · ' + device.staff.base : ''}</span></div>
      <nav className="f-tabs" aria-label="Sections">
        <button className={tab === 'status' ? 'on' : ''} onClick={() => { setTab('status'); store.set('tab', 'status'); }}>My status</button>
        <button className={tab === 'report' ? 'on' : ''} onClick={() => { setTab('report'); store.set('tab', 'report'); }}>Report</button>
        <button className={tab === 'board' ? 'on' : ''} onClick={() => { setTab('board'); store.set('tab', 'board'); const t = Date.now(); setSeenBoard(t); store.set('seenBoard', t); }}>
          Team board{tab !== 'board' && board.filter((n) => !n.mine && n.sentAt > seenBoard).length > 0 ? <span className="f-badge">{board.filter((n) => !n.mine && n.sentAt > seenBoard).length}</span> : null}
        </button>
      </nav>

      {tab === 'report' ? (
        <IncidentForm onSend={sendReport} busy={reporting} reports={reports} waiting={waiting} onSendAnother={(r) => setSheet({ text: r.packet, noun: 'report', onAttempt: (h) => reportAttempt(r, h) })} />
      ) : tab === 'board' ? (
        <BoardView
          notes={board} draft={draft} setDraft={setDraft} onPost={postNote} ready={!!orgKey && !!orgId}
          author={device.staff.name} radio={radio} onConnect={connectRadio} choices={radioChoices} onPick={pickRadio} peers={peerCount}
          sat={sat} onConnectSat={connectSat} satChoices={satChoices} onPickSat={pickSat} onCheckSat={() => void satRef.current?.checkMailbox().then(() => setToast('Checking for messages from HQ…')).catch(() => {})}
          onSendAnother={(n) => setSheet({ text: n.packet, noun: 'note', onAttempt: (h) => noteAttempt(n, h) })}
        />
      ) : (<>

      <section className={'f-status ' + (sosActive ? 'alarm' : left < 0 ? 'late' : 'fine')} aria-live="polite">
        {sosActive ? (
          <>
            <h2>{(localUnconfirmed ? lastType : me?.status) === 'help' ? 'Help requested' : 'SOS active'}</h2>
            <p>{me?.sosAckedAt ? `HQ acknowledged at ${hhmm(me.sosAckedAt)}. Help is being coordinated.` : pending.some((m) => m.type === 'sos' || m.type === 'help') ? 'Not yet confirmed by HQ. Use “Send another way” below.' : 'HQ has it. Waiting for the duty officer to acknowledge.'}</p>
          </>
        ) : due ? (
          <>
            <h2>{left >= 0 ? `Next check-in by ${hhmm(due)}` : `Check-in overdue since ${hhmm(due)}`}</h2>
            <div className="f-bar"><i style={{ width: `${pct * 100}%` }} /></div>
            <p>Last check-in {ago(lastCheck)}. You check in every {Math.round(interval / 3600000 * 10) / 10} hours.</p>
          </>
        ) : (
          <><h2>Send your first check-in</h2><p>HQ will expect one every {Math.round(interval / 3600000 * 10) / 10} hours.</p></>
        )}
        <p className="f-gps">{fixNow
          ? <>Location: ±{fixNow.acc} m · {ago(fixNow.at)}{sosActive ? ' · sent to HQ every 2 minutes while this is on' : ''}</>
          : <>No GPS position yet. Turn on Location and allow it for Vigilens; outdoors works best. GPS works without internet.</>}</p>
      </section>

      <div className="f-actions">
        <button className="f-btn f-ok" disabled={!!busy} onClick={() => send('ok')}>{busy === 'ok' ? 'Sending…' : 'I’m safe'}</button>
        <button className="f-btn f-help" disabled={!!busy} onClick={() => send('help')}>{busy === 'help' ? 'Sending…' : 'I need help'}</button>
        <SosButton disabled={!!busy} busy={busy === 'sos'} onFire={() => send('sos')} />
        {sosActive && <button className="f-btn f-ghost" disabled={!!busy} onClick={() => send('cancel')}>I’m safe now — cancel SOS</button>}
      </div>

      {pending.length > 0 && (
        <section className="f-card">
          <h3>Waiting for HQ ({pending.length})</h3>
          <ul className="f-list">
            {pending.map((m) => (
              <li key={m.seq}>
                <div><b>{TYPE_LABEL[m.type]}</b> · {hhmm(m.createdAt)}<span className="f-small f-mute">{m.attempts.length ? ' · tried ' + m.attempts.join(', ') : ' · not sent yet'}</span></div>
                <button className="f-btn f-small-btn" onClick={() => setSheet({ text: m.text, noun: NOUN[m.type], onAttempt: (h) => attempted(m, h) })}>Send another way</button>
              </li>
            ))}
          </ul>
          <p className="f-small f-mute">These go automatically when the internet returns. HQ ignores duplicates, so sending by more than one route is safe.</p>
        </section>
      )}

      <section className="f-card">
        <h3>From HQ</h3>
        {inbox.length === 0 ? <p className="f-mute f-small">No messages yet.{lastSync ? ` Checked ${ago(lastSync)}.` : ''}</p> : (
          <ul className="f-inbox">
            {inbox.slice(0, 8).map((a) => (
              <li key={a.id} className={'k-' + a.kind}>
                <span className="f-small f-mute">{a.kind === 'rollcall' ? 'Roll call' : a.kind === 'ack' ? 'Duty officer' : 'Alert'} · {hhmm(a.created_at)}</span>
                <p>{a.body}</p>
                {a.kind === 'rollcall' && !outbox.some((m) => m.createdAt > a.created_at) && <button className="f-btn f-ok f-small-btn" onClick={() => send('ok')}>Reply: I’m safe</button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="f-card f-small">
        <h3>Routes on this phone</h3>
        <ul className="f-routes">
          <li><b>Internet</b> — automatic</li>
          <li><b>SMS</b> — {device.smsNumber ? `to ${device.smsNumber}` : 'not configured by HQ'}; works when data is cut but the cell network is up</li>
          <li><b>Satellite link</b> — {sat.connected ? `linked to ${sat.name}; check-ins, SOS and reports go by satellite from anywhere with open sky` : 'link a Vigilens Sat Link on the Team board tab; it reaches HQ from anywhere on earth with a view of the sky'}</li>
          <li><b>Phone’s own satellite SMS</b> — recent iPhones, Pixels and Galaxys can text by satellite when there is no signal: tap “Send another way”, choose SMS{device.smsNumber ? '' : ' (once HQ sets an SMS number)'}, and follow the phone’s prompts to point it at the sky</li>
          <li><b>Satellite messenger</b> — {device.ingestEmail ? `share the code to your inReach or sat phone, addressed to ${device.ingestEmail}` : 'not configured by HQ'}</li>
          <li><b>Mesh radio</b> — {radio.connected ? `linked to ${radio.name}; used automatically when there is no internet` : meshSupported() ? 'link your radio on the Team board tab, or share the code into the Meshtastic app' : 'share the code into the Meshtastic app'}; a base gateway relays it by satellite</li>
          <li><b>Voice or radio</b> — read the code out to the duty officer</li>
        </ul>
        <div className="f-row">
          <span><b>HQ alerts on this phone</b> — {isNative ? 'they ring in Vigilens while it is open (also when they arrive from a nearby phone or the radio); when it is closed they come by SMS' : alertsOn === 'on' ? <span className="f-on">on, even when Vigilens is closed</span> : alertsOn === 'denied' ? <span className="f-err">blocked in this browser’s settings: allow notifications for this site</span> : alertsOn === 'unsupported' ? 'install Vigilens to your home screen first' : 'off'}</span>
          {!isNative && alertsOn !== 'on' && alertsOn !== 'unsupported' && (
            <button className="f-btn f-primary f-small-btn" onClick={async () => {
              const r = await enablePushAlerts(device.token);
              setAlertsOn(r === 'on' ? 'on' : pushState());
              setToast(r === 'on' ? 'HQ alerts are on.' : r === 'denied' ? 'Notifications are blocked: allow them for this site in your browser settings.' : r === 'failed' ? 'Could not turn alerts on — connect to the internet and try again.' : 'Install Vigilens to your home screen, then turn alerts on.');
              if (r === 'on') store.set('pushOk', true);
            }}>Turn on alerts</button>
          )}
        </div>
        <GetAndroidApp />
        <p className="f-mute">Device #{device.deviceId}. {confirmReset ? (
          <>Remove enrollment from this phone? <button className="f-link" onClick={onReset}>Yes, remove</button> <button className="f-link" onClick={() => setConfirmReset(false)}>Keep</button></>
        ) : <button className="f-link" onClick={() => setConfirmReset(true)}>Remove this phone</button>}</p>
      </section>

      </>)}

      {pendingAlert && <HqAlert a={pendingAlert} more={unreadCount - 1} onRead={() => markRead(pendingAlert.id)} onReply={(t) => void send(t)} />}

      {sheet && <Fallback sheet={sheet} device={device} onClose={() => setSheet(null)} />}
      {toast && <div className="f-toast" role="status">{toast}</div>}
    </div>
  );
}

function SosButton({ onFire, disabled, busy }: { onFire: () => void; disabled: boolean; busy: boolean }) {
  const [p, setP] = useState(0);
  const timer = useRef<number | null>(null);
  const start = () => {
    if (disabled) return;
    const t0 = Date.now();
    navigator.vibrate?.(40);
    timer.current = window.setInterval(() => {
      const v = (Date.now() - t0) / 1500;
      if (v >= 1) { stop(); onFire(); } else setP(v);
    }, 30);
  };
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; setP(0); };
  return (
    <button
      className="f-btn f-sos" disabled={disabled}
      onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start(); }} onKeyUp={stop}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="SOS. Press and hold for one and a half seconds."
      style={{ ['--p' as string]: p }}
    >
      <span className="f-sos-fill" />
      <span className="f-sos-text">{busy ? 'Sending SOS…' : p > 0 ? 'Keep holding…' : 'SOS'}</span>
      <span className="f-sos-hint">{busy ? '' : 'Press and hold'}</span>
    </button>
  );
}

/** On an Android phone in the browser: offer the Android app, which adds the phone-to-phone mesh. */
function GetAndroidApp() {
  if (isNative || !/Android/i.test(navigator.userAgent)) return null;
  return (
    <p className="f-small f-getapp">
      <a className="f-btn f-small-btn" href="/download/vigilens.apk">Get the Vigilens Android app</a>
      <span className="f-mute">It adds phone-to-phone messaging with no internet and works with LoRa radios. Allow installs from your browser when Android asks, then open the app and enroll with a new code.</span>
    </p>
  );
}

type SatState = { connected: boolean; name: string; error?: string; status?: SatStatus };

function BoardView({ notes, draft, setDraft, onPost, ready, author, radio, onConnect, onSendAnother, choices, onPick, peers, sat, onConnectSat, satChoices, onPickSat, onCheckSat }: {
  notes: BoardNote[]; draft: string; setDraft: (s: string) => void; onPost: () => void; ready: boolean; author: string;
  radio: { connected: boolean; name: string; error?: string }; onConnect: () => void; onSendAnother: (n: BoardNote) => void;
  choices: { id: string; name: string }[] | null; onPick: (id: string) => void; peers: number;
  sat: SatState; onConnectSat: () => void; satChoices: { id: string; name: string }[] | null; onPickSat: (id: string) => void; onCheckSat: () => void;
}) {
  const short = author.split(' ').map((w, i) => (i === 0 ? w : w[0] + '.')).join(' ');
  const left = NOTE_MAX_BYTES - noteBytes(short, draft);
  const STATE: Record<BoardNote['state'], string> = { phone: 'On this phone only — will post when a route opens', mesh: 'Sent over the mesh — waiting for HQ', hq: 'Delivered' };
  return (
    <>
      <section className="f-card">
        <label htmlFor="note" className="f-small f-mute">Post to everyone in your organisation. Works with no internet: nearby phones get it over the mesh radio, and bases relay it by satellite.</label>
        <textarea id="note" className="f-note-input" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="e.g. Roadblock at Modika junction — use the airport road." />
        <div className="f-row">
          <span className={'f-small ' + (left < 0 ? 'f-err' : 'f-mute')}>{left < 0 ? `${-left} too long` : `${left} left`}</span>
          <button className="f-btn f-primary f-small-btn" disabled={!ready || !draft.trim() || left < 0} onClick={onPost}>Post</button>
        </div>
        {!ready && <p className="f-small f-mute">Connect to the internet once so this phone receives your organisation’s board key.</p>}
      </section>
      <section className="f-card f-small">
        {isNative && (
          <div className="f-row">
            <span><b>Nearby phones</b> · {peers ? <span className="f-on">{peers} Vigilens {peers === 1 ? 'phone' : 'phones'} in range — notes pass between you with no internet</span> : <span className="f-mute">none in range yet (Bluetooth and Wi-Fi on)</span>}</span>
          </div>
        )}
        <div className="f-row">
          <span><b>LoRa radio</b> · {radio.connected ? <span className="f-on">linked to {radio.name}</span> : <span className="f-mute">not linked</span>}</span>
          {!radio.connected && (isNative || meshSupported()
            ? <button className="f-btn f-small-btn" onClick={onConnect}>Link radio</button>
            : <span className="f-mute">Needs the Vigilens Android app or Chrome on Android</span>)}
        </div>
        {choices && (
          <div className="f-choices">
            {choices.map((c) => <button key={c.id} className="f-btn f-small-btn" onClick={() => onPick(c.id)}>{c.name}</button>)}
          </div>
        )}
        {radio.error && <p className={radio.error.endsWith('…') || radio.error.startsWith('Connecting') ? 'f-mute' : 'f-err'}>{radio.error}</p>}
        <div className="f-row">
          <span><b>Satellite link</b> · {sat.connected
            ? <span className="f-on">linked to {sat.name}{sat.status ? ` · signal ${sat.status.signal}/5${sat.status.queued ? ` · ${sat.status.queued} waiting` : ''}` : ''}</span>
            : <span className="f-mute">not linked</span>}</span>
          {sat.connected
            ? <button className="f-btn f-small-btn" onClick={onCheckSat}>Check for HQ messages</button>
            : satLinkAvailable()
              ? <button className="f-btn f-small-btn" onClick={onConnectSat}>Link satellite</button>
              : <span className="f-mute">Needs the Vigilens Android app or Chrome</span>}
        </div>
        {satChoices && (
          <div className="f-choices">
            {satChoices.map((c) => <button key={c.id} className="f-btn f-small-btn" onClick={() => onPickSat(c.id)}>{c.name}</button>)}
          </div>
        )}
        {sat.error && <p className={sat.error.endsWith('…') ? 'f-mute' : 'f-err'}>{sat.error}</p>}
        {sat.connected && sat.status?.imei && <p className="f-mute">Satellite IMEI {sat.status.imei} — HQ puts this on your record so alerts reach you by satellite.</p>}
        <p className="f-mute">Check-ins, SOS and incident reports go by satellite when there is no internet; team notes stay on the mesh to save credits.</p>
      </section>
      <ul className="f-board" aria-label="Team board">
        {notes.length === 0 && <li className="f-mute f-small">No notes yet.</li>}
        {notes.map((n) => (
          <li key={n.key} className={n.mine ? 'mine' : n.deviceId === 0 ? 'hq' : ''}>
            <div className="f-note-head"><b>{n.mine ? 'You' : n.author || 'Unknown'}</b><span>{hhmm(n.sentAt)} · {new Date(n.sentAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' })}</span></div>
            <p>{n.text}</p>
            {n.mine && (
              <div className="f-row f-small">
                <span className={n.state === 'hq' ? 'f-on' : 'f-mute'}>{STATE[n.state]}{n.attempts.length ? ' · tried ' + n.attempts.join(', ') : ''}</span>
                {n.state !== 'hq' && <button className="f-link" onClick={() => onSendAnother(n)}>Send another way</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

const NOUN: Record<MsgType, string> = { ok: 'check-in', help: 'help request', sos: 'SOS', cancel: 'SOS cancellation', ping: 'location update' };

function Fallback({ sheet, device, onClose }: { sheet: Sheet; device: Device; onClose: () => void }) {
  const item = sheet, onAttempt = sheet.onAttempt;
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator.share === 'function';
  const smsHref = device.smsNumber ? `sms:${device.smsNumber}?&body=${encodeURIComponent(item.text)}` : '';
  const mailHref = device.ingestEmail ? `mailto:${device.ingestEmail}?subject=Vigilens&body=${encodeURIComponent(item.text)}` : '';
  const spoken = item.text.slice(4).replace(/(.{4})/g, '$1 ').trim();
  const short = item.text.length <= 40;
  return (
    <div className="f-sheet-back" onClick={onClose}>
      <div className="f-sheet" role="dialog" aria-modal="true" aria-labelledby="fb-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="fb-title">No internet. Send your {item.noun} another way</h2>
        <p className="f-mute f-small">Your message is this short code. It is encrypted, and HQ accepts it from any route below. Try more than one.</p>
        <div className="f-code" aria-label="Message code">{item.text}</div>
        <div className="f-routes-btns">
          {smsHref && <a className="f-btn f-primary" href={smsHref} onClick={() => onAttempt('SMS')}>Send by SMS</a>}
          {canShare && <button className="f-btn f-primary" onClick={() => { navigator.share({ text: item.text }).then(() => onAttempt('shared')).catch(() => {}); }}>Share to Meshtastic or satellite app</button>}
          {mailHref && <a className="f-btn" href={mailHref} onClick={() => onAttempt('satellite email')}>Email via satellite messenger</a>}
          <button className="f-btn" onClick={() => { navigator.clipboard?.writeText(item.text).then(() => { setCopied(true); onAttempt('copied'); }).catch(() => {}); }}>{copied ? 'Copied' : 'Copy code'}</button>
        </div>
        {short && <details className="f-small">
          <summary>Read it out by phone or radio</summary>
          <p>Say “V G one dot”, then, in groups of four, letter by letter with case:</p>
          <p className="f-spoken">{spoken}</p>
        </details>}
        <button className="f-btn f-ghost" onClick={onClose}>Close — keep trying automatically</button>
      </div>
    </div>
  );
}
