import { api } from '../api';

/** Turn on HQ alerts that reach this phone even when Vigilens is closed (Web Push). Returns a status for the screen. */
export async function enablePushAlerts(token: string): Promise<'on' | 'denied' | 'unsupported' | 'failed'> {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported';
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') return 'denied';
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { publicKey } = await api<{ publicKey: string }>('/api/device/push-key', { token });
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) as unknown as BufferSource });
    }
    await api('/api/device/push', { token, json: { subscription: sub.toJSON() } });
    return 'on';
  } catch {
    return 'failed';
  }
}

export function pushState(): 'on' | 'off' | 'denied' | 'unsupported' {
  if (!('Notification' in window) || !('PushManager' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' ? 'on' : 'off';
}

function b64ToBytes(s: string): Uint8Array {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  return Uint8Array.from(atob((s + pad).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

/**
 * The alarm: two-tone beeps every 1.5 s plus vibration, until stopped. Browsers allow sound only after the person has
 * touched the page once, so the audio is unlocked on the first touch anywhere in the app.
 */
let ctx: AudioContext | null = null;
export function unlockAudio() {
  try {
    ctx = ctx || new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch { /* no audio on this device */ }
}
export function startAlarm(): () => void {
  let stopped = false;
  const ring = () => {
    if (stopped) return;
    navigator.vibrate?.([500, 150, 500]);
    try {
      ctx = ctx || new AudioContext();
      if (ctx.state === 'suspended') void ctx.resume();
      const t = ctx.currentTime;
      for (const [f, at] of [[988, 0], [740, 0.28], [988, 0.56]] as const) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'square'; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.35, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.24);
        o.start(t + at); o.stop(t + at + 0.26);
      }
    } catch { /* vibration still works */ }
  };
  ring();
  const i = window.setInterval(ring, 1500);
  return () => { stopped = true; window.clearInterval(i); navigator.vibrate?.(0); };
}
