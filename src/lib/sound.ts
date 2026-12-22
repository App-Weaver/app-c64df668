/**
 * Synthesized Web Audio feedback & safe haptics.
 * Ascending pitch shifts on combo streaks, crisp mechanical key clicks,
 * stage clear chords, and respectful mute persistence.
 */

const MUTE_KEY = "sigma20_muted_v1";

let audioCtx: AudioContext | null = null;
let mutedState: boolean | null = null;

export function isSoundMuted(): boolean {
  if (mutedState !== null) return mutedState;
  if (typeof window === "undefined") return false;
  try {
    mutedState = window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    mutedState = false;
  }
  return mutedState;
}

export function setSoundMuted(muted: boolean): void {
  mutedState = muted;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    } catch {
      // ignore
    }
  }
}

function getContext(): AudioContext | null {
  if (typeof window === "undefined" || isSoundMuted()) return null;
  if (!audioCtx) {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      audioCtx = new AudioCtor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function triggerHaptic(pattern: number | number[]): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore
    }
  }
}

export function playKeyTap(): void {
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(520, now);
  osc.frequency.exponentialRampToValueAtTime(220, now + 0.03);
  gain.gain.setValueAtTime(0.055, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.035);
}

export function playCorrectSound(streak: number, overclocked: boolean): void {
  triggerHaptic(overclocked ? [16, 24, 22] : 14);
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Ascend +1.5 semitones per streak step (clamped to +14 semitones)
  const semitoneShift = Math.min(14, Math.max(0, streak - 1) * 1.5);
  const baseFreq = 440 * Math.pow(2, semitoneShift / 12);
  const notes = overclocked ? [baseFreq, baseFreq * 1.25, baseFreq * 1.5] : [baseFreq, baseFreq * 1.25];

  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = overclocked ? "triangle" : "sine";
    const start = now + i * 0.055;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.24);
  });
}

export function playWrongSound(): void {
  triggerHaptic([30, 35, 45]);
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(195, now);
  osc.frequency.exponentialRampToValueAtTime(98, now + 0.24);
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.28);
}

export function playStageClearSound(): void {
  triggerHaptic([18, 28, 18, 28, 30]);
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const chord = [523.25, 659.25, 783.99, 1046.5];
  chord.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    const t = now + idx * 0.065;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.1, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.38);
  });
}

export function playToggleSound(active: boolean): void {
  triggerHaptic(8);
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(active ? 380 : 480, now);
  osc.frequency.exponentialRampToValueAtTime(active ? 640 : 300, now + 0.08);
  gain.gain.setValueAtTime(0.07, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.1);
}
