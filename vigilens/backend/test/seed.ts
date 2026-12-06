// Seed a local dev database with sample Kenya staff and traffic. Sample data only.
// Run against `wrangler dev`: node --experimental-strip-types test/seed.ts
import { encodeStatus, type MsgType } from '../../shared/codec.ts';

const API = process.env.API || 'http://localhost:8787';
const ADMIN = btoa(JSON.stringify({ id: 'u-admin', name: 'Ops Admin', role: 'admin', clientId: null, clientName: null, clientAdmin: false, readOnly: false }));
async function call(method: string, path: string, token?: string, json?: unknown) {
  const auth: Record<string, string> = token === 'lens' ? { Authorization: 'Bearer dev-lens-key', 'X-Lens-User': ADMIN } : token ? { Authorization: 'Bearer ' + token } : {};
  const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...auth }, body: json ? JSON.stringify(json) : undefined });
  return r.json();
}
const token = 'lens';
await call('GET', '/api/ops/orgs', token);
await call('PATCH', '/api/ops/orgs/1', token, { dutyPhones: '+254712000001' });

const people: [string, string, string, string, string, number, number, MsgType, number][] = [
  // name, role, base, phone, kit, lat, lon, last type, minutes ago
  ['Wanjiru Kamau', 'Security analyst', 'Nairobi', '+254711000101', 'mesh', -1.2864, 36.8172, 'ok', 25],
  ['Otieno Ochieng', 'Field monitor', 'Kisumu', '+254711000102', 'sat', -0.0917, 34.768, 'ok', 70],
  ['Abdi Hassan', 'Field monitor', 'Garissa', '+254711000103', 'mesh', -0.4532, 39.646, 'sos', 4],
  ['Ekai Lokwang', 'Field monitor', 'Lodwar', '+254711000104', 'mesh,sat', 3.1191, 35.5973, 'ok', 255],
  ['Fatuma Said', 'Researcher', 'Lamu', '+254711000105', 'sat', -2.2717, 40.902, 'ok', 330],
  ['Halima Noor', 'Protection officer', 'Dadaab', '+254711000106', 'mesh,sat', 0.0587, 40.3101, 'help', 12],
  ['Joseph Kiprop', 'Driver', 'Marsabit', '+254711000107', '', 2.3284, 37.9899, 'ok', 140],
  ['Amina Abdullahi', 'Health officer', 'Mandera', '+254711000108', 'sat', 3.9366, 41.867, 'ok', 50],
];
const channels = ['internet', 'sms', 'sat', 'mesh'];
let i = 0;
for (const [name, role, base, phone, kit, lat, lon, type, ago] of people) {
  const s = await call('POST', '/api/ops/staff', token, { org: 1, name, role, base, phone, kit, interval: 240, satImei: kit.includes('sat') ? '30043406000' + (1000 + i) : '' });
  const d = await call('POST', '/api/enroll', undefined, { code: s.enrollCode });
  const sentAt = Date.now() - ago * 60000;
  const packet = await encodeStatus({ type, deviceId: d.deviceId, seq: 1, lat, lon, sentAt }, d.secret);
  const ch = channels[i % channels.length];
  if (ch === 'internet') await call('POST', '/api/device/messages', d.token, { packets: [packet] });
  else if (ch === 'mesh') await call('POST', '/api/ingest/gateway', 'dev-gateway-token', { packets: [packet] });
  else if (ch === 'sms') await fetch(API + '/api/ingest/sms?key=dev-ingest-key', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ from: phone, text: packet }) });
  else {
    const hex = [...new TextEncoder().encode(packet)].map((b) => b.toString(16).padStart(2, '0')).join('');
    await fetch(API + '/api/ingest/iridium?key=dev-ingest-key', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ imei: '30043406000' + (1000 + i), data: hex }) });
  }
  if (name === 'Wanjiru Kamau') console.log(JSON.stringify(d));
  i++;
}
await call('POST', '/api/ops/staff', token, { org: 1, name: 'Grace Njeri', role: 'Duty officer', base: 'Nairobi', phone: '+254711000109' });
console.log('seeded');
