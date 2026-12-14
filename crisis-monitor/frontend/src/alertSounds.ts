/**
 * The alert sounds (14 Dec 2026). Each client can give its own criteria their own sound (Admin → client → Escalation):
 *  - standard: the level's own tone (Elevated two-tone; Critical siren);
 *  - siren: the Critical siren, whatever the level;
 *  - aid: the aid-worker call — three rising notes and a long high one;
 *  - bell: a low double bell;
 *  - pulse: fast repeated pulses.
 */
export type AlertSoundName = "standard" | "aid" | "siren" | "bell" | "pulse";

let audio: AudioContext | null = null;
function ctxOrNull(): AudioContext | null {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  audio = audio ?? new Ctx();
  void audio.resume();
  return audio;
}

/** Plays notes: [frequency, length in seconds, wave, volume]. Calls onNote at each note (for the card's blink). */
function play(notes: [number, number, OscillatorType, number][], onNote?: () => void, overtone = false) {
  const ctx = ctxOrNull();
  if (!ctx) return;
  try {
    let t = ctx.currentTime;
    for (const [hz, len, wave, vol] of notes) {
      const layers: [number, number][] = overtone ? [[1, vol], [2.01, vol * 0.3]] : [[1, vol]];
      for (const [mult, v] of layers) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.value = hz * mult;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(v, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + len * (overtone ? 1.6 : 0.9));
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + len * (overtone ? 1.7 : 1));
      }
      if (onNote) setTimeout(onNote, (t - ctx.currentTime) * 1000);
      t += len;
    }
  } catch {
    /* audio not available */
  }
}

/** Plays a sound for an alert of this level. Fails silently when the browser has not yet allowed audio. */
export function playAlertSound(sound: AlertSoundName | undefined, level: "critical" | "elevated" | "watch" | "info" | string, onNote?: () => void): void {
  const s = !sound || sound === "standard" ? (level === "critical" ? "siren" : "standard") : sound;
  if (s === "siren") play([880, 1100, 1320, 880, 1100, 1320].map((hz) => [hz, 0.2, "square", 0.12]), onNote);
  else if (s === "aid") play([[784, 0.18, "triangle", 0.11], [988, 0.18, "triangle", 0.11], [1175, 0.18, "triangle", 0.11], [1568, 0.55, "triangle", 0.11]], onNote, true);
  else if (s === "bell") play([[523, 0.6, "sine", 0.14], [392, 0.9, "sine", 0.12]], onNote, true);
  else if (s === "pulse") play(Array.from({ length: 6 }, () => [1046, 0.09, "square", 0.08] as [number, number, OscillatorType, number]).flatMap((n) => [n, [1, 0.06, "sine", 0.0002] as [number, number, OscillatorType, number]]), onNote);
  else play(level === "elevated" ? [[740, 0.26, "sine", 0.1], [988, 0.26, "sine", 0.1]] : [[660, 0.26, "sine", 0.1]], onNote);
}

/** How often a sound repeats while its card is open, in milliseconds. */
export const repeatEvery = (sound: AlertSoundName | undefined, level: string) => (sound === "aid" ? 3000 : sound === "pulse" ? 2400 : sound === "bell" ? 3400 : level === "critical" ? 2600 : 3200);
export const SOUND_LABELS: Record<AlertSoundName, string> = {
  standard: "Standard (by level)",
  siren: "Siren",
  aid: "Aid-worker call",
  bell: "Bell",
  pulse: "Pulse",
};
