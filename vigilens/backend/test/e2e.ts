// End-to-end test against a running `wrangler dev` (default http://localhost:8787).
// Run: node --experimental-strip-types test/e2e.ts
import { encodeStatus } from '../../shared/codec.ts';

const API = process.env.API || 'http://localhost:8787';
let fails = 0;
const check = (c: unknown, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const LENS = 'dev-lens-key';
// Duty officers come through The Lens: the Lens Worker's key plus the signed-in Lens user.
const lensUser = (u: object) => 'lens:' + btoa(JSON.stringify(u));
async function call(method: string, path: string, opts: { token?: string; json?: unknown; form?: Record<string, string> } = {}) {
  const headers: Record<string, string> = {};
  if (opts.token?.startsWith('lens:')) { headers.Authorization = 'Bearer ' + LENS; headers['X-Lens-User'] = opts.token.slice(5); }
  else if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
  let body: BodyInit | undefined;
  if (opts.json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.json); }
  if (opts.form) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(opts.form); }
  const r = await fetch(API + path, { method, headers, body });
  const txt = await r.text();
  try { return { status: r.status, data: JSON.parse(txt) }; } catch { return { status: r.status, data: txt }; }
}
const KEY = 'dev-ingest-key', GW = 'dev-gateway-token';

const T = lensUser({ id: 'u-admin', name: 'Ops Admin', role: 'admin', clientId: null, clientName: null, clientAdmin: false, readOnly: false });
check((await call('GET', '/api/ops/orgs', { token: T })).data.orgs?.some((o: { lens_client_id: string }) => o.lens_client_id === 'house'), 'Lens admin sees the Afrilens house organisation');
const bare = await fetch(API + '/api/ops/orgs', { headers: { 'X-Lens-User': btoa(JSON.stringify({ id: 'x', role: 'admin' })) } });
check(bare.status === 403, 'console routes refuse anyone but The Lens');
const ngo = await call('POST', '/api/ops/orgs', { token: T, json: { name: 'Test NGO ' + Date.now(), dutyPhones: '0712000001' } });
const org = ngo.data.id;
check(org, 'create client organisation');
await call('PATCH', `/api/ops/orgs/${org}`, { token: T, json: { dutyPhones: '0712000001, +254733000002' } });

const add = await call('POST', '/api/ops/staff', { token: T, json: { org, name: 'Halima Noor', role: 'Protection officer', phone: '0722 111222', base: 'Dadaab', kit: 'mesh,sat', satImei: '300434060000001', interval: 240 } });
check(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(add.data.enrollCode), 'staff added with enrollment code ' + add.data.enrollCode);
const enr = await call('POST', '/api/enroll', { json: { code: add.data.enrollCode.toLowerCase().replace('-', ' ') } });
check(enr.data.secret && enr.data.deviceId, `device enrolled as #${enr.data.deviceId}`);
check((await call('POST', '/api/enroll', { json: { code: add.data.enrollCode } })).status === 404, 'enrollment code is single-use');
const { secret, deviceId, token: DT } = enr.data;

const t0 = Math.floor(Date.now() / 60000) * 60000;
const p1 = await encodeStatus({ type: 'ok', deviceId, seq: 1, lat: -0.0617, lon: 40.3127, sentAt: t0 - 120000 }, secret);
const r1 = await call('POST', '/api/device/messages', { token: DT, json: { packets: [p1] } });
check(r1.data.results?.[0]?.ok && !r1.data.results[0].duplicate, 'check-in over internet');

const sms = await call('POST', `/api/ingest/sms?key=${KEY}`, { form: { from: '+254722111222', text: p1 } });
check(sms.data === 'ok', 'same packet via SMS accepted as duplicate');
check((await call('POST', '/api/ingest/sms?key=wrong', { form: { from: '+254722111222', text: p1 } })).status === 403, 'webhook with bad key refused');

const p2 = await encodeStatus({ type: 'sos', deviceId, seq: 2, lat: 0.0587, lon: 40.3101, sentAt: t0 }, secret);
const hex = [...new TextEncoder().encode(p2)].map((b) => b.toString(16).padStart(2, '0')).join('');
const ir = await call('POST', `/api/ingest/iridium?key=${KEY}`, { form: { imei: '300434060000001', momsn: '12', data: hex } });
check(ir.data.results?.[0]?.ok && ir.data.results[0].type === 'sos', 'SOS via Iridium satellite');

let ov = await call('GET', `/api/ops/overview?org=${org}`, { token: T });
let h = ov.data.staff.find((s: { name: string }) => s.name === 'Halima Noor');
check(h.status === 'sos' && h.channel === 'Satellite', `dashboard shows SOS via ${h.channel}`);
check(ov.data.escalation?.alarms?.[h.id]?.level === 1 && ov.data.escalation.alarms[h.id].next?.level === 2, 'SOS opens the escalation matrix at level 1 with level 2 next');
const em = await call('GET', `/api/ops/escalation?org=${org}`, { token: T });
check(em.data.levels?.length === 4 && em.data.custom === false, 'default four-level escalation matrix');
const put = await call('PUT', '/api/ops/escalation', { token: T, json: { org, levels: [{ title: 'Duty officer', afterMin: 5 }, { title: 'Country director', afterMin: 0, phones: '0711000003' }, { title: '' }] } });
check(put.data.levels?.length === 2 && put.data.levels[0].afterMin === 0 && put.data.levels[1].afterMin === 1 && put.data.levels[1].phones === '+254711000003', 'matrix saved, cleaned and renumbered');

const g = await call('POST', '/api/ingest/gateway', { token: GW, json: { gateway: 'dadaab', packets: [p2, p1] } });
check(g.data.results.length === 2 && g.data.results.every((x: { duplicate: boolean }) => x.duplicate), 'mesh gateway relay deduplicated');
const msgs = await call('GET', `/api/ops/staff/${h.id}/trail?org=${org}`, { token: T });
const sosRow = msgs.data.messages.find((m: { seq: number }) => m.seq === 2);
check(sosRow.channels === 'sat,mesh', 'trail records every channel the SOS arrived by: ' + sosRow.channels);

// Older packet arriving late must not overwrite a newer SOS
const late = await encodeStatus({ type: 'ok', deviceId, seq: 3, lat: null, lon: null, sentAt: t0 - 600000 }, secret);
await call('POST', `/api/ingest/sms?key=${KEY}`, { form: { from: '+254722111222', text: 'fwd ' + late } });
ov = await call('GET', `/api/ops/overview?org=${org}`, { token: T });
h = ov.data.staff.find((s: { name: string }) => s.name === 'Halima Noor');
check(h.status === 'sos', 'late, older check-in does not clear an SOS');

const tampered = p2.slice(0, 20) + (p2[20] === 'A' ? 'B' : 'A') + p2.slice(21);
const tr = await call('POST', '/api/device/messages', { token: DT, json: { packets: [tampered] } });
check(tr.data.results[0].ok === false, 'tampered packet rejected');

const ack = await call('POST', `/api/ops/staff/${h.id}/ack`, { token: T, json: { org } });
check(ack.data.ok && ack.data.paths.length === 2, 'acknowledgement sent down by SMS and satellite');
const sync1 = await call('GET', '/api/device/sync', { token: DT });
check(sync1.data.alerts.some((a: { kind: string }) => a.kind === 'ack') && sync1.data.received.length >= 2, 'device sync gets HQ ack and receipt list');
await call('POST', `/api/ops/staff/${h.id}/resolve`, { token: T, json: { org, note: 'Team reached her' } });

// Basic-phone keyword path
const add2 = await call('POST', '/api/ops/staff', { token: T, json: { org, name: 'Joseph Kiprop', role: 'Driver', phone: '+254700333444', base: 'Marsabit' } });
const kw = await call('POST', `/api/ingest/sms?key=${KEY}`, { form: { from: '0700333444', text: 'salama' } });
check(kw.data === 'ok', 'basic phone keyword SALAMA (Swahili) accepted');
ov = await call('GET', `/api/ops/overview?org=${org}`, { token: T });
const j = ov.data.staff.find((s: { id: number }) => s.id === add2.data.id);
check(j.status === 'ok' && j.channel === 'SMS (keyword)', 'keyword check-in shown with lower-assurance label');
check((await call('POST', `/api/ingest/sms?key=${KEY}`, { form: { from: '+254799999999', text: 'SOS' } })).data === 'unknown sender', 'unknown number ignored');

const rc = await call('POST', '/api/ops/alerts', { token: T, json: { org, kind: 'rollcall' } });
check(rc.data.id && rc.data.sms === 2 && rc.data.sat === 1, `roll call fanned out (sms ${rc.data.sms}, sat ${rc.data.sat})`);
const p4 = await encodeStatus({ type: 'ok', deviceId, seq: 4, lat: -0.06, lon: 40.31, sentAt: Date.now() }, secret);
await call('POST', '/api/device/messages', { token: DT, json: { packets: [p4] } });
ov = await call('GET', `/api/ops/overview?org=${org}`, { token: T });
check(ov.data.rollcall?.replied.includes(h.id) && ov.data.rollcall.total === 2, `roll call tally ${ov.data.rollcall?.replied.length}/${ov.data.rollcall?.total}`);
const out = await call('GET', '/api/ingest/gateway/outbox?after=0', { token: GW });
check(out.data.alerts.length > 0, 'gateway outbox serves alerts for mesh rebroadcast');

const re = await call('POST', `/api/ops/staff/${h.id}/reenroll`, { token: T, json: { org } });
check(re.data.enrollCode && (await call('GET', '/api/device/sync', { token: DT })).status === 401, 're-enrollment revokes the old device');

// Tenant isolation: a Lens client login sees only its own client's organisation
const C1 = lensUser({ id: 'u-c1', name: 'Client Officer', role: 'client', clientId: 'client-' + Date.now(), clientName: 'Client One', clientAdmin: false, readOnly: false });
const co = await call('GET', '/api/ops/orgs', { token: C1 });
check(co.data.orgs.length === 1 && co.data.orgs[0].name === 'Client One', 'client login gets its own organisation, created on first use');
check((await call('GET', `/api/ops/overview?org=${org}`, { token: C1 })).data.org.id !== org, 'client login cannot open another organisation');
const RO = lensUser({ id: 'u-ro', name: 'Viewer', role: 'client', clientId: 'client-ro', clientName: 'RO', clientAdmin: false, readOnly: true });
check((await call('POST', '/api/ops/alerts', { token: RO, json: { kind: 'rollcall' } })).status === 403, 'read-only Lens login cannot send');
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
if (fails) process.exit(1);

// ── team board ──
{
  const { encodeNote, decodeNote } = await import('../../shared/codec.ts');
  const a = await call('POST', '/api/ops/staff', { token: T, json: { org, name: 'Board Tester', phone: '+254700555666', base: 'Garissa' } });
  const e = await call('POST', '/api/enroll', { json: { code: a.data.enrollCode } });
  check(e.data.orgKey && e.data.orgId === org, 'enrollment hands out the organisation board key');
  const basic = await call('POST', '/api/ops/staff', { token: T, json: { org, name: 'Basic Phone', phone: '+254700777888' } });
  void basic;
  const n1 = await encodeNote({ orgId: org, deviceId: e.data.deviceId, seq: 1, sentAt: Date.now(), author: 'Board T.', text: 'Roadblock at Modika junction, use the airport road' }, e.data.orgKey);
  const r1 = await call('POST', '/api/device/messages', { token: e.data.token, json: { packets: [n1] } });
  check(r1.data.results.some((x: { board?: boolean; ok: boolean }) => x.board && x.ok), 'note posted over internet');
  const gw = await call('POST', '/api/ingest/gateway', { token: GW, json: { packets: [n1] } });
  check(gw.data.results[0].duplicate, 'same note relayed by mesh gateway counted once');
  const forged = await encodeNote({ orgId: org, deviceId: e.data.deviceId + 1000, seq: 1, sentAt: Date.now(), author: 'x', text: 'spoof' }, e.data.orgKey);
  const rf = await call('POST', '/api/device/messages', { token: e.data.token, json: { packets: [forged] } });
  check(rf.data.results[0].ok === false, 'phone cannot post as another device');
  const n2 = await encodeNote({ orgId: org, deviceId: e.data.deviceId, seq: 2, sentAt: Date.now(), author: 'Board T.', text: 'Safe at the compound' }, e.data.orgKey);
  const s2 = await call('POST', `/api/ingest/sms?key=${KEY}`, { form: { from: '+254700555666', text: n2 } });
  check(s2.status === 200, 'note posted by SMS');
  const hq = await call('POST', '/api/ops/board', { token: T, json: { org, text: 'All teams: curfew from 19:00 tonight' } });
  check(hq.data.ok, 'HQ posts to the board');
  const board = await call('GET', `/api/ops/board?org=${org}`, { token: T });
  check(board.data.notes.length === 3 && board.data.notes.some((x: { author: string }) => x.author.startsWith('HQ')), `console shows ${board.data.notes.length} notes`);
  const sync = await call('GET', '/api/device/sync?board=0', { token: e.data.token });
  const texts = await Promise.all(sync.data.board.map(async (b: { packet: string }) => (await decodeNote(b.packet, sync.data.orgKey)).text));
  check(texts.includes('All teams: curfew from 19:00 tonight') && texts.length === 3, 'phone syncs and decrypts every note');
  const out = await call('GET', '/api/ingest/gateway/outbox?after=0&board=0', { token: GW });
  check(out.data.board.some((b: { packet: string }) => b.packet === n1), 'gateway outbox carries encrypted notes for mesh rebroadcast');
  const hex = [...new TextEncoder().encode(n2.replace('VGB', 'VGB'))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const ir = await call('POST', `/api/ingest/iridium?key=${KEY}`, { form: { imei: '300434069999999', data: hex } });
  check(ir.data.results[0].duplicate, 'note via Iridium deduplicated');
}
console.log(fails ? `\n${fails} FAILED` : '\nBOARD PASSED');
if (fails) process.exit(1);

// ── field incident reports and the Lens link ──
{
  const { encodeIncident } = await import('../../shared/codec.ts');
  const a = await call('POST', '/api/ops/staff', { token: T, json: { org, name: 'Reporter One', phone: '+254700999111', base: 'Mandera' } });
  const e = await call('POST', '/api/enroll', { json: { code: a.data.enrollCode } });
  const before = await call('GET', '/api/lens/incidents?after=0', { token: LENS });
  const cursor = Math.max(0, ...before.data.incidents.map((x: { id: number }) => x.id));
  const occ = Date.now() - 20 * 60000;
  // A photo uploaded before the report itself gets through links up when the report arrives.
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);
  const up = await fetch(`${API}/api/device/media?seq=1&at=${occ}&name=scene.jpg`, { method: 'POST', headers: { Authorization: 'Bearer ' + e.data.token, 'Content-Type': 'image/jpeg' }, body: jpeg }).then((x) => x.json());
  check(up.ok && up.linked === false, 'photo uploaded ahead of its report');
  const bad = await fetch(`${API}/api/device/media?seq=1&at=${occ}&name=x.exe`, { method: 'POST', headers: { Authorization: 'Bearer ' + e.data.token, 'Content-Type': 'application/x-msdownload' }, body: jpeg });
  check(bad.status === 415, 'anything but photos, video and audio refused');
  const pkt = await encodeIncident({ deviceId: e.data.deviceId, seq: 1, occurredAt: occ, lat: 3.9366, lon: 41.867, tactic: 'AOG-01-07', actor: 'al-Shabaab', killed: 2, injured: 5, kidnapped: null, details: 'Mortar rounds near Mandera market' }, e.data.secret);
  const r = await call('POST', `/api/ingest/sms?key=${KEY}`, { form: { from: '+254700999111', text: pkt } });
  check(r.status === 200, 'incident report accepted by SMS');
  const r2 = await call('POST', '/api/device/messages', { token: e.data.token, json: { packets: [pkt] } });
  check(r2.data.results.some((x: { incident?: boolean; duplicate?: boolean }) => x.incident && x.duplicate), 'same report over internet counted once');
  const list = await call('GET', `/api/ops/incidents?org=${org}`, { token: T });
  const got = list.data.incidents.find((x: { reporter: string }) => x.reporter === 'Reporter One');
  check(got && got.coded?.sectorCode === 'AOG' && got.killed === 2 && got.channels === 'sms,internet', `console shows the coded report (${got?.coded?.operation} — ${got?.coded?.tactic})`);
  check(got?.media?.length === 1 && got.media[0].kind === 'photo', 'report carries its photo once the report arrives');
  const raw = await fetch(`${API}/api/ops/media/${got.media[0].id}?org=${org}`, { headers: { Authorization: 'Bearer ' + LENS, 'X-Lens-User': T.slice(5) } });
  check(raw.status === 200 && raw.headers.get('Content-Type') === 'image/jpeg' && (await raw.arrayBuffer()).byteLength === 10, 'console can open the photo');
  const lm = await call('GET', '/api/lens/media?since=0', { token: LENS });
  check(lm.data.media.some((m: { id: number; incidentId: number }) => m.id === got.media[0].id && m.incidentId === got.id), 'The Lens can collect the media with its report');
  const lensPull = await call('GET', `/api/lens/incidents?after=${cursor}`, { token: LENS });
  check(lensPull.data.incidents.length === 1 && lensPull.data.incidents[0].org, 'The Lens can collect new field reports with their organisation');
  check((await call('GET', '/api/lens/incidents?after=0', { token: 'wrong' })).status === 403, 'collection refuses without the link key');
  const urgent = await call('GET', '/api/lens/urgent?after=0', { token: LENS });
  check(urgent.data.events.some((x: { kind: string }) => x.kind === 'incident') && urgent.data.events.some((x: { kind: string }) => x.kind === 'sos'), 'urgent feed carries SOS and field reports for the Lens bell');
  const sync = await call('GET', '/api/device/sync', { token: e.data.token });
  check(sync.data.incidents.some((x: { seq: number }) => x.seq === 1), 'phone learns its report reached HQ');
  // Targeted alert: only the person named receives it, and it is not put out on the mesh
  const tgt = await call('POST', '/api/ops/alerts', { token: T, json: { org, body: 'Escalation 5 km from you. Stay inside.', staffIds: [a.data.id] } });
  check(tgt.data.staff === 1, 'targeted alert goes to the one person named');
  const s2 = await call('GET', '/api/device/sync?after=0', { token: e.data.token });
  check(s2.data.alerts.some((x: { body: string }) => x.body.startsWith('Escalation 5 km')), 'named person receives the targeted alert');
  const outbox = await call('GET', '/api/ingest/gateway/outbox?after=0', { token: GW });
  check(!outbox.data.alerts.some((x: { id: number }) => x.id === tgt.data.id), 'targeted alert is not broadcast on the mesh');
}
console.log(fails ? `\n${fails} FAILED` : '\nLENS LINK PASSED');
if (fails) process.exit(1);

// ── phone mesh relay and HQ alerts as carriable codes ──
{
  const { encodeStatus, encodeNote, decodeNote } = await import('../../shared/codec.ts');
  const mk = async (name: string) => { const a = await call('POST', '/api/ops/staff', { token: T, json: { org, name, base: 'Garissa' } }); const e = await call('POST', '/api/enroll', { json: { code: a.data.enrollCode } }); return { ...e.data, staffId: a.data.id }; };
  const offline = await mk('No Signal'), carrier = await mk('Has Signal');
  const sos = await encodeStatus({ type: 'sos', deviceId: offline.deviceId, seq: 1, lat: -0.45, lon: 39.64, sentAt: Date.now() }, offline.secret);
  const note = await encodeNote({ orgId: org, deviceId: offline.deviceId, seq: 2, sentAt: Date.now(), author: 'No S.', text: 'Cut off at the compound' }, offline.orgKey);
  const rel = await call('POST', '/api/device/relay', { token: carrier.token, json: { packets: [sos, note] } });
  check(rel.data.accepted === 2, 'codes carried by another phone reach HQ (phone mesh relay)');
  const ov = await call('GET', `/api/ops/overview?org=${org}`, { token: T });
  const ns = ov.data.staff.find((s: { id: number }) => s.id === offline.staffId);
  check(ns.status === 'sos' && ns.channel === 'Phone mesh', `relayed SOS shows on the console via ${ns.channel}`);
  const rc = await call('POST', '/api/ops/alerts', { token: T, json: { org, kind: 'alert', body: 'Road to Dadaab closed after an IED. Do not travel.' } });
  const sync = await call('GET', '/api/device/sync', { token: carrier.token });
  const codes: string[] = sync.data.alertCodes;
  const dec = await Promise.all(codes.map((c) => decodeNote(c, sync.data.orgKey)));
  const hit = dec.find((d) => d.text.startsWith('Road to Dadaab'));
  check(hit && hit.deviceId === 0 && hit.author === 'HQ ALERT' && hit.seq === (rc.data.id & 0xffff), 'HQ alert comes as a code phones can pass on');
  const again = await call('GET', '/api/device/sync', { token: carrier.token });
  check(again.data.alertCodes.includes(codes[dec.indexOf(hit!)]), 'same alert gives the same code every time');
  const back = await call('POST', '/api/device/relay', { token: carrier.token, json: { packets: codes } });
  const board = await call('GET', `/api/ops/board?org=${org}`, { token: T });
  check(back.status === 200 && !board.data.notes.some((n: { body: string }) => n.body.startsWith('Road to Dadaab')), 'alert codes carried back to HQ are not posted on the board');
}
console.log(fails ? `\n${fails} FAILED` : '\nRELAY PASSED');
if (fails) process.exit(1);

// ── client separation and deleting staff ──
{
  const { encodeStatus, encodeIncident } = await import('../../shared/codec.ts');
  const stamp = Date.now();
  const A = lensUser({ id: 'ua', name: 'A Admin', role: 'client', clientId: 'cA' + stamp, clientName: 'Client A', clientAdmin: true, readOnly: false });
  const B = lensUser({ id: 'ub', name: 'B Admin', role: 'client', clientId: 'cB' + stamp, clientName: 'Client B', clientAdmin: true, readOnly: false });
  const Bofficer = lensUser({ id: 'ub2', name: 'B Officer', role: 'client', clientId: 'cB' + stamp, clientName: 'Client B', clientAdmin: false, readOnly: false });
  const orgA = (await call('GET', '/api/ops/orgs', { token: A })).data.orgs[0].id;
  const orgB = (await call('GET', '/api/ops/orgs', { token: B })).data.orgs[0].id;
  const sa = await call('POST', '/api/ops/staff', { token: A, json: { name: 'A Person', phone: '+254700100200' } });
  const ea = (await call('POST', '/api/enroll', { json: { code: sa.data.enrollCode } })).data;
  await call('POST', '/api/device/messages', { token: ea.token, json: { packets: [await encodeStatus({ type: 'sos', deviceId: ea.deviceId, seq: 1, lat: 1, lon: 38, sentAt: Date.now() }, ea.secret)] } });
  const repA = await encodeIncident({ deviceId: ea.deviceId, seq: 2, occurredAt: Date.now(), lat: 1, lon: 38, tactic: 'AOG-01-01', actor: '', killed: 1, injured: null, kidnapped: null, details: 'A-only report' }, ea.secret);
  await call('POST', '/api/device/messages', { token: ea.token, json: { packets: [repA] } });

  const urgA = (await call('GET', '/api/ops/urgent?after=0', { token: A })).data;
  const sosA = urgA.events.find((e: { kind: string }) => e.kind === 'sos');
  check(sosA?.staff?.name === 'A Person' && sosA.staff.lat === 1, 'pop-up feed: client A gets its SOS with the person and position');
  const repEv = urgA.events.find((e: { kind: string }) => e.kind === 'incident');
  check(repEv?.report?.details === 'A-only report' && repEv.report.killed === 1, 'pop-up feed: the field report comes with its details');
  const urgB = (await call('GET', '/api/ops/urgent?after=0', { token: B })).data;
  check(!urgB.events.some((e: { org_id: number }) => e.org_id === orgA), 'pop-up feed: client B never gets client A’s alerts');
  const urgT = (await call('GET', '/api/ops/urgent?after=0', { token: T })).data;
  check(urgT.events.length > 0 || urgT.latest > 0, 'pop-up feed: the Lens admin gets all organisations');
  const pa = await call('POST', '/api/ops/alerts', { token: A, json: { kind: 'alert', body: 'Avoid Eastleigh', sms: false, sat: false, place: { lat: -1.27, lon: 36.85, radiusKm: 2, label: 'Eastleigh' } } });
  check(pa.status === 200, 'HQ sends an alert with a marked area');
  const synA = (await call('GET', '/api/device/sync?after=0', { token: ea.token })).data;
  const got = synA.alerts.find((x: { body: string }) => x.body === 'Avoid Eastleigh');
  check(got?.place?.lat === -1.27 && got.place.radiusKm === 2 && got.place.label === 'Eastleigh', 'the phone gets the alert with its area');
  const { decodeNote } = await import('../../shared/codec.ts');
  const notes = await Promise.all(synA.alertCodes.map((c: string) => decodeNote(c, synA.orgKey)));
  check(notes.some((n: { text: string }) => n.text.startsWith('Avoid Eastleigh') && n.text.endsWith('\n@-1.2700,36.8500,2,Eastleigh')), 'the area travels inside the mesh code too');
  check((await call('PUT', '/api/lens/map-key', { token: 'lens:' + btoa('{}'), json: { maptiler: 'abcdefghijKLMNOP' } })).status === 200, 'The Lens shares its map key');
  check((await call('GET', '/api/device/sync?after=0', { token: ea.token })).data.mapKey === 'abcdefghijKLMNOP', 'phones receive the map key');
  const ovB = (await call('GET', `/api/ops/overview?org=${orgA}`, { token: B })).data;
  check(ovB.org.id === orgB && !ovB.staff.some((s: { name: string }) => s.name === 'A Person'), 'client B asking for client A’s overview gets only its own');
  const blocked = await Promise.all([
    call('GET', `/api/ops/staff/${sa.data.id}/trail?org=${orgA}`, { token: B }),
    call('POST', `/api/ops/staff/${sa.data.id}/ack`, { token: B, json: { org: orgA } }),
    call('POST', `/api/ops/staff/${sa.data.id}/resolve`, { token: B, json: { org: orgA } }),
    call('PATCH', `/api/ops/staff/${sa.data.id}`, { token: B, json: { org: orgA, name: 'x' } }),
    call('POST', `/api/ops/staff/${sa.data.id}/reenroll`, { token: B, json: { org: orgA } }),
    call('DELETE', `/api/ops/staff/${sa.data.id}?org=${orgA}`, { token: B }),
    call('POST', '/api/ops/manual', { token: B, json: { org: orgA, text: repA } }),
  ]);
  check(blocked.every((r) => r.status === 404), `client B cannot touch client A’s person by any route (${blocked.map((r) => r.status).join(',')})`);
  check(!(await call('GET', `/api/ops/incidents?org=${orgA}`, { token: B })).data.incidents.some((i: { details: string }) => i.details === 'A-only report'), 'client B never sees client A’s field reports');
  check((await call('GET', '/api/ops/orgs', { token: B })).data.orgs.length === 1, 'client B lists only its own organisation');
  check((await call('PATCH', `/api/ops/orgs/${orgA}`, { token: B, json: { name: 'hijack' } })).status === 403, 'client B cannot rename client A');
  check((await call('POST', '/api/ops/staff', { token: Bofficer, json: { name: 'Nope' } })).status === 403, 'a client officer (not admin) cannot add staff');

  const out = (await call('GET', '/api/ingest/gateway/outbox?after=0&board=0', { token: GW })).data;
  check(out.alerts.every((x: Record<string, unknown>) => typeof x.packet === 'string' && !('body' in x) && !('org' in x)), 'alerts go on the shared mesh encrypted, with no organisation name');

  const del = await call('DELETE', `/api/ops/staff/${sa.data.id}?org=${orgA}`, { token: A });
  check(del.status === 200, 'client A’s admin deletes their own person');
  check((await call('GET', '/api/device/sync', { token: ea.token })).status === 401, 'the deleted person’s phone stops working at once');
  const ovA = (await call('GET', `/api/ops/overview?org=${orgA}`, { token: A })).data;
  check(!ovA.staff.some((s: { name: string }) => s.name === 'A Person'), 'deleted person is gone from the console');
  const incA = (await call('GET', `/api/ops/incidents?org=${orgA}`, { token: A })).data.incidents;
  check(incA.some((i: { reporter: string; details: string }) => i.details === 'A-only report' && i.reporter === 'Removed staff member'), 'their field report stays, marked as from a removed staff member');
}
console.log(fails ? `\n${fails} FAILED` : '\nSEPARATION PASSED');
if (fails) process.exit(1);
