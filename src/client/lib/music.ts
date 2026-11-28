import { audioContext, onSfx } from './sound';

/**
 * Original background music, generated live (no audio files, no licence issues):
 * a slow spooky waltz in A minor with a music-box arpeggio, a soft organ pad,
 * a bass note on the downbeat and a sparse celesta melody, through an echo.
 * It fades in, stays quiet, and ducks under sound effects.
 */

const BPM = 76;
const BEAT = 60 / BPM;
const BAR = BEAT * 3;

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

// Am, F, Dm, E (harmonic minor gives it that haunted-house lift), twice with a turn.
const CHORDS: number[][] = [
  [57, 60, 64],
  [53, 57, 60],
  [50, 53, 57],
  [52, 56, 59],
  [57, 60, 64],
  [53, 57, 60],
  [52, 56, 59],
  [52, 56, 59],
];
// Melody: one note per beat, 0 = rest.
const MELODY: number[] = [
  76, 0, 72, 77, 0, 76, 74, 0, 69, 71, 0, 68,
  76, 0, 79, 77, 0, 72, 71, 0, 68, 69, 0, 0,
];

let on = true;
let started = false;
let musicGain: GainNode | null = null;
let duckGain: GainNode | null = null;
let echoIn: GainNode | null = null;
let nextBar = 0;
let bar = 0;
let timer = 0;

const voice = (
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  at: number,
  dur: number,
  opts: { type?: OscillatorType; gain: number; attack?: number; detune?: number }
) => {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.value = freq;
  if (opts.detune) o.detune.value = opts.detune;
  const a = opts.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(opts.gain, at + a);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(dest);
  o.start(at);
  o.stop(at + dur + 0.05);
};

const build = (ctx: AudioContext) => {
  musicGain = ctx.createGain();
  musicGain.gain.value = 0.0001;
  duckGain = ctx.createGain();
  duckGain.gain.value = 1;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 2600;
  musicGain.connect(duckGain).connect(tone).connect(ctx.destination);
  // echo for the music box and melody
  echoIn = ctx.createGain();
  const delay = ctx.createDelay(1);
  delay.delayTime.value = BEAT / 2;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.32;
  const wet = ctx.createGain();
  wet.gain.value = 0.4;
  echoIn.connect(musicGain);
  echoIn.connect(delay);
  delay.connect(feedback).connect(delay);
  delay.connect(wet).connect(musicGain);
  onSfx(() => {
    if (!duckGain) return;
    const t = ctx.currentTime;
    duckGain.gain.cancelScheduledValues(t);
    duckGain.gain.setTargetAtTime(0.35, t, 0.03);
    duckGain.gain.setTargetAtTime(1, t + 0.35, 0.4);
  });
};

const scheduleBar = (ctx: AudioContext, at: number, i: number) => {
  const dry = musicGain;
  const echo = echoIn;
  if (!dry || !echo) return;
  const chord = CHORDS[i % CHORDS.length] ?? [57, 60, 64];
  const root = chord[0] ?? 57;
  // bass on the downbeat
  voice(ctx, dry, midi(root - 12), at, BAR * 0.95, { type: 'triangle', gain: 0.09, attack: 0.02 });
  // organ pad
  for (const n of chord) {
    voice(ctx, dry, midi(n), at, BAR * 1.05, { type: 'triangle', gain: 0.025, attack: 0.5, detune: -6 });
    voice(ctx, dry, midi(n), at, BAR * 1.05, { type: 'triangle', gain: 0.025, attack: 0.5, detune: 6 });
  }
  // music-box arpeggio: six eighth notes
  const arp = [chord[0], chord[1], chord[2], (chord[0] ?? 57) + 12, chord[2], chord[1]];
  arp.forEach((n, k) => {
    if (n === undefined) return;
    voice(ctx, echo, midi(n + 12), at + k * (BEAT / 2), 1.1, { gain: 0.045 });
  });
  // celesta melody
  for (let b = 0; b < 3; b++) {
    const n = MELODY[(i * 3 + b) % MELODY.length] ?? 0;
    if (n > 0) voice(ctx, echo, midi(n), at + b * BEAT, 1.6, { gain: 0.05 });
  }
};

const tick = () => {
  const ctx = audioContext();
  if (!ctx || !on) return;
  while (nextBar < ctx.currentTime + 0.6) {
    scheduleBar(ctx, nextBar, bar);
    nextBar += BAR;
    bar++;
  }
};

/** Starts the music (call from a user gesture). Safe to call repeatedly. */
export const startMusic = () => {
  if (!on) return;
  const ctx = audioContext();
  if (!ctx) return;
  if (!musicGain) build(ctx);
  if (!musicGain) return;
  if (!started) {
    started = true;
    nextBar = ctx.currentTime + 0.1;
    // fade in gently over a few seconds
    musicGain.gain.cancelScheduledValues(ctx.currentTime);
    musicGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    musicGain.gain.exponentialRampToValueAtTime(0.55, ctx.currentTime + 4);
    window.clearInterval(timer);
    timer = window.setInterval(tick, 120);
    tick();
  }
};

export const setMusicOn = (v: boolean) => {
  on = v;
  // Before the first tap there is no music graph yet: just remember the choice,
  // so the browser isn't asked to create audio without a user gesture.
  if (!musicGain) return;
  const ctx = audioContext();
  if (!ctx) return;
  if (!v) {
    window.clearInterval(timer);
    started = false;
    musicGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.4);
  } else {
    startMusic();
  }
};

export const isMusicOn = () => on;
