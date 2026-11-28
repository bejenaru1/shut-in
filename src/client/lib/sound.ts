// Tiny synthesized sound kit (no audio files to load).
// The AudioContext is created lazily on the first user gesture.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
const lastPlayed = new Map<string, number>();

/** True once the page has had a tap or key press (browsers block audio before that). */
const gestureSeen = (): boolean => {
  try {
    return !('userActivation' in navigator) || navigator.userActivation.hasBeenActive;
  } catch {
    return true;
  }
};

const ensure = (): AudioContext | null => {
  if (muted) return null;
  // e.g. a resumed try restarts the night before any tap: stay silent until one.
  if (!ctx && !gestureSeen()) return null;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
};

/** Skip a sound if the same one played very recently (keeps 4× speed calm). */
const throttle = (name: string, ms: number): boolean => {
  const now = performance.now();
  if (now - (lastPlayed.get(name) ?? 0) < ms) return true;
  lastPlayed.set(name, now);
  return false;
};

const tone = (
  c: AudioContext,
  freq: number,
  start: number,
  dur: number,
  opts: { type?: OscillatorType; gain?: number; to?: number } = {}
) => {
  if (!master) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, start);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.3, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(master);
  o.start(start);
  o.stop(start + dur + 0.05);
};

const noise = (c: AudioContext, start: number, dur: number, filter: BiquadFilterType, freq: number, gain = 0.3) => {
  if (!master) return;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(master);
  src.start(start);
};

export type Sfx =
  | 'place'
  | 'remove'
  | 'shove'
  | 'break'
  | 'beam'
  | 'chime'
  | 'rest'
  | 'splinter'
  | 'flash'
  | 'repair'
  | 'win'
  | 'lose'
  | 'error'
  | 'wail'
  | 'split'
  | 'grab'
  | 'stairs';

let duck: (() => void) | null = null;
/** The music module registers here so effects briefly lower the music. */
export const onSfx = (fn: () => void) => {
  duck = fn;
};

export const audioContext = (): AudioContext | null => ensure();

export const play = (name: Sfx) => {
  const c = ensure();
  if (!c) return;
  if (name !== 'beam') duck?.();
  const t = c.currentTime;
  switch (name) {
    case 'wail':
      if (throttle('wail', 300)) return;
      tone(c, 900, t, 0.9, { type: 'sawtooth', gain: 0.05, to: 1500 });
      tone(c, 1350, t + 0.05, 0.8, { gain: 0.06, to: 700 });
      noise(c, t, 0.6, 'bandpass', 2400, 0.08);
      break;
    case 'split':
      tone(c, 700, t, 0.15, { gain: 0.1, to: 1400 });
      tone(c, 700, t + 0.08, 0.15, { gain: 0.1, to: 1050 });
      break;
    case 'grab':
      tone(c, 523, t, 0.1, { type: 'triangle', gain: 0.16 });
      tone(c, 784, t + 0.08, 0.14, { type: 'triangle', gain: 0.14 });
      break;
    case 'stairs':
      for (let i = 0; i < 5; i++) noise(c, t + i * 0.13, 0.08, 'lowpass', 500 + i * 60, 0.45);
      break;
    case 'place':
      noise(c, t, 0.06, 'lowpass', 900, 0.4);
      tone(c, 180, t, 0.08, { type: 'triangle', gain: 0.25 });
      break;
    case 'remove':
      tone(c, 320, t, 0.08, { type: 'triangle', gain: 0.15, to: 200 });
      break;
    case 'shove':
      noise(c, t, 0.25, 'lowpass', 300, 0.5);
      break;
    case 'break':
      noise(c, t, 0.18, 'bandpass', 1200, 0.5);
      noise(c, t + 0.06, 0.14, 'lowpass', 500, 0.4);
      break;
    case 'beam':
      if (throttle('beam', 90)) return;
      tone(c, 1500, t, 0.05, { type: 'triangle', gain: 0.06, to: 900 });
      break;
    case 'chime':
      if (throttle('chime', 120)) return;
      tone(c, 880, t, 0.9, { gain: 0.18 });
      tone(c, 1320, t, 0.6, { gain: 0.08 });
      tone(c, 2210, t, 0.3, { gain: 0.04 });
      break;
    case 'rest':
      if (throttle('rest', 70)) return;
      tone(c, 660, t, 0.5, { gain: 0.1, to: 1320 });
      noise(c, t, 0.4, 'highpass', 3000, 0.06);
      break;
    case 'splinter':
      if (throttle('splinter', 80)) return;
      noise(c, t, 0.2, 'bandpass', 900, 0.45);
      tone(c, 120, t, 0.12, { type: 'square', gain: 0.08, to: 60 });
      break;
    case 'flash':
      noise(c, t, 0.35, 'highpass', 2500, 0.25);
      tone(c, 2400, t, 0.3, { gain: 0.06, to: 4000 });
      break;
    case 'repair':
      tone(c, 220, t, 0.06, { type: 'triangle', gain: 0.2 });
      tone(c, 220, t + 0.1, 0.06, { type: 'triangle', gain: 0.2 });
      break;
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => tone(c, f, t + i * 0.12, 0.6, { gain: 0.14 }));
      break;
    case 'lose':
      tone(c, 220, t, 0.9, { type: 'triangle', gain: 0.15, to: 110 });
      tone(c, 233, t + 0.05, 0.9, { type: 'triangle', gain: 0.1, to: 116 });
      break;
    case 'error':
      tone(c, 160, t, 0.12, { type: 'square', gain: 0.05 });
      break;
  }
};

/** The audio engine itself only starts on the first sound after a tap. */
export const setMuted = (m: boolean) => {
  muted = m;
  if (m && ctx && ctx.state === 'running') void ctx.suspend();
};

export const isMuted = () => muted;
