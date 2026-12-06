import { encodeStatus, decodeStatus, peekHeader, randomSecret, PACKET_RE } from './codec.ts';

const secret = randomSecret();
const sentAt = Math.floor(Date.now() / 60000) * 60000;
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

const text = await encodeStatus({ type: 'sos', deviceId: 4242, seq: 77, lat: -0.45312, lon: 39.64601, sentAt }, secret);
ok(text.length === 32, `32 chars: ${text}`);
ok(`SMS body: hello ${text} bye`.match(PACKET_RE)?.[0] === text, 'found inside surrounding text');
const h = peekHeader(text)!;
ok(h.deviceId === 4242 && h.seq === 77 && h.type === 'sos', 'header readable without key');
const d = await decodeStatus(text, secret);
ok(d.type === 'sos' && d.lat === -0.45312 && d.lon === 39.64601 && d.sentAt === sentAt, 'round trip');
const nofix = await decodeStatus(await encodeStatus({ type: 'ok', deviceId: 1, seq: 1, lat: null, lon: null, sentAt }, secret), secret);
ok(nofix.lat === null && nofix.lon === null, 'no GPS fix');
let threw = false;
try { await decodeStatus(text, randomSecret()); } catch { threw = true; }
ok(threw, 'wrong key rejected');
const t2 = text.slice(0, 10) + (text[10] === 'A' ? 'B' : 'A') + text.slice(11);
threw = false;
try { await decodeStatus(t2, secret); } catch { threw = true; }
ok(threw, 'tampered packet rejected');
if (fails) process.exit(1);

// ── board notes ──
const { encodeNote, decodeNote, peekNote, NOTE_RE, noteBytes } = await import('./codec.ts');
const orgKey = randomSecret();
const note = await encodeNote({ orgId: 7, deviceId: 12, seq: 3, sentAt, author: 'Abdi H.', text: 'Roadblock at Modika junction, use the airport road. Asante 🙏' }, orgKey);
ok(note.length < 228, `note fits one mesh message (${note.length} chars)`);
ok(`relay: ${note} end`.match(NOTE_RE)?.[0] === note, 'note found inside text');
const nd = await decodeNote(note, orgKey);
ok(nd.author === 'Abdi H.' && nd.text.endsWith('Asante 🙏') && nd.orgId === 7 && nd.deviceId === 12 && nd.sentAt === sentAt, 'note round trip with emoji');
ok(peekNote(note)?.orgId === 7, 'note header readable');
threw = false; try { await decodeNote(note, randomSecret()); } catch { threw = true; }
ok(threw, 'other organisation cannot read');
threw = false; try { await encodeNote({ orgId: 1, deviceId: 1, seq: 1, sentAt, author: 'x', text: 'y'.repeat(200) }, orgKey); } catch { threw = true; }
ok(threw && noteBytes('x', 'y'.repeat(138)) === 140, 'length limit enforced');
if (fails) process.exit(1);

// ── field incidents ──
const { encodeIncident, decodeIncident, peekIncident, INCIDENT_RE } = await import('./codec.ts');
const dsec = randomSecret();
const inc = await encodeIncident({ deviceId: 9, seq: 44, occurredAt: sentAt - 30 * 60000, lat: 3.9366, lon: 41.867, tactic: 'AOG-01-07', actor: 'al-Shabaab', killed: 2, injured: 5, kidnapped: null, details: 'Mortar rounds hit near Mandera market, two traders dead' }, dsec);
ok(inc.length < 228, `incident fits one mesh message (${inc.length} chars)`);
ok(`x ${inc} y`.match(INCIDENT_RE)?.[0] === inc, 'incident found inside text');
const di = await decodeIncident(inc, dsec);
ok(di.tactic === 'AOG-01-07' && di.killed === 2 && di.injured === 5 && di.kidnapped === null && di.lat === 3.9366 && di.details.startsWith('Mortar') && di.occurredAt === sentAt - 30 * 60000, 'incident round trip');
ok(peekIncident(inc)?.deviceId === 9, 'incident header readable');
threw = false; try { await decodeIncident(inc, randomSecret()); } catch { threw = true; }
ok(threw, 'incident from wrong key rejected');
if (fails) process.exit(1);
