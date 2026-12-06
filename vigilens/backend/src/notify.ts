import { Env } from './lib';

/** Send an SMS through Africa's Talking. Returns a short status string; never throws. */
export async function sendSms(env: Env, to: string[], message: string): Promise<{ ok: boolean; detail: string }> {
  const nums = to.filter(Boolean);
  if (!nums.length) return { ok: false, detail: 'no number' };
  if (!env.AT_USERNAME || !env.AT_API_KEY) {
    console.log(`[sms:dry-run] to=${nums.join(',')} :: ${message}`);
    return { ok: true, detail: 'dry-run (SMS not configured)' };
  }
  const host = env.AT_SANDBOX === '1' ? 'api.sandbox.africastalking.com' : 'api.africastalking.com';
  const form = new URLSearchParams({ username: env.AT_USERNAME, to: nums.join(','), message: message.slice(0, 459) });
  if (env.AT_SENDER) form.set('from', env.AT_SENDER);
  try {
    const r = await fetch(`https://${host}/version1/messaging`, {
      method: 'POST',
      headers: { apiKey: env.AT_API_KEY, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
    });
    const txt = await r.text();
    return { ok: r.ok, detail: r.ok ? 'sent' : `AT ${r.status}: ${txt.slice(0, 120)}` };
  } catch (e) {
    return { ok: false, detail: `AT error: ${(e as Error).message}` };
  }
}

/** Send a mobile-terminated Iridium SBD message through RockBLOCK. Max 270 bytes. */
export async function sendSat(env: Env, imei: string, message: string): Promise<{ ok: boolean; detail: string }> {
  if (!imei) return { ok: false, detail: 'no IMEI' };
  const bytes = new TextEncoder().encode(message).slice(0, 270);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!env.ROCKBLOCK_USER || !env.ROCKBLOCK_PASS) {
    console.log(`[sat:dry-run] imei=${imei} :: ${message}`);
    return { ok: true, detail: 'dry-run (RockBLOCK not configured)' };
  }
  try {
    const r = await fetch('https://rockblock.rock7.com/rockblock/MT', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ imei, username: env.ROCKBLOCK_USER, password: env.ROCKBLOCK_PASS, data: hex }),
    });
    const txt = (await r.text()).trim();
    return { ok: txt.startsWith('OK'), detail: txt.slice(0, 120) };
  } catch (e) {
    return { ok: false, detail: `RockBLOCK error: ${(e as Error).message}` };
  }
}
