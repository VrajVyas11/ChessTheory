/** Board sounds, made from scratch with WebAudio. Nothing here may throw: a missing sound is never worth a crash. */
export type SoundKind = 'move' | 'capture' | 'check' | 'good' | 'bad' | 'done';

let enabled = true;
let ctx: AudioContext | null = null;
let master: AudioNode | null = null;

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

function audio(): { ctx: AudioContext; out: AudioNode } | null {
  if (!ctx) {
    if (typeof AudioContext === 'undefined') return null;
    ctx = new AudioContext();
    const gain = ctx.createGain();
    gain.gain.value = 0.5;
    const limiter = ctx.createDynamicsCompressor();
    gain.connect(limiter).connect(ctx.destination);
    master = gain;
  }
  return { ctx, out: master! };
}

/** One decaying sine partial. */
function tone(c: AudioContext, out: AudioNode, t: number, hz: number, level: number, decay: number, attack = 0.002, glideTo = hz) {
  const osc = c.createOscillator();
  const env = c.createGain();
  osc.frequency.setValueAtTime(hz, t);
  if (glideTo !== hz) osc.frequency.exponentialRampToValueAtTime(glideTo, t + decay);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(level, t + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  osc.connect(env).connect(out);
  osc.start(t);
  osc.stop(t + attack + decay + 0.02);
}

/** Wood on wood: a short filtered click over two damped, slightly inharmonic body tones. */
function tap(c: AudioContext, out: AudioNode, t: number, level = 1, pitch = 1) {
  const size = Math.ceil(c.sampleRate * 0.03);
  const buffer = c.createBuffer(1, size, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / size) ** 6;
  const click = c.createBufferSource();
  click.buffer = buffer;
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1900 * pitch;
  band.Q.value = 0.8;
  const gain = c.createGain();
  gain.gain.value = 0.55 * level;
  click.connect(band).connect(gain).connect(out);
  click.start(t);
  tone(c, out, t, 235 * pitch, 0.55 * level, 0.075, 0.001, 180 * pitch);
  tone(c, out, t, 610 * pitch, 0.2 * level, 0.035, 0.001);
}

/** A soft mallet note. */
function note(c: AudioContext, out: AudioNode, t: number, hz: number, level = 0.22, decay = 0.32) {
  tone(c, out, t, hz, level, decay, 0.006);
  tone(c, out, t, hz * 3, level * 0.12, decay * 0.35, 0.003);
}

const SOUNDS: Record<SoundKind, (c: AudioContext, out: AudioNode, t: number) => void> = {
  move: (c, o, t) => tap(c, o, t),
  capture: (c, o, t) => { tap(c, o, t, 0.75, 1.35); tap(c, o, t + 0.045, 1.1, 0.85); },
  check: (c, o, t) => { tap(c, o, t); note(c, o, t + 0.05, 740, 0.16, 0.22); },
  good: (c, o, t) => { note(c, o, t, 587.3, 0.18, 0.2); note(c, o, t + 0.085, 880, 0.2, 0.34); },
  bad: (c, o, t) => { note(c, o, t, 246.9, 0.24, 0.18); note(c, o, t + 0.1, 196, 0.26, 0.3); },
  done: (c, o, t) => [523.3, 659.3, 784, 1046.5].forEach((hz, i) => note(c, o, t + i * 0.085, hz, 0.17, i === 3 ? 0.6 : 0.3)),
};

export function playSound(kind: SoundKind): void {
  if (!enabled) return;
  try {
    const a = audio();
    if (!a) return;
    const play = () => SOUNDS[kind](a.ctx, a.out, a.ctx.currentTime + 0.005);
    if (a.ctx.state === 'running') return play();
    // Browsers hold audio until the first click. A sound that would come late is dropped.
    const asked = Date.now();
    a.ctx.resume().then(() => { if (enabled && Date.now() - asked < 300) play(); }).catch(() => {});
  } catch { /* no audio here */ }
}
