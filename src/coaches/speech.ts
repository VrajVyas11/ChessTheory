import { useEffect } from 'react';
import { useStore } from '@/store';

/**
 * The coaches' voices. Every line was recorded in advance by tools/voices, one small file each, so a voice sounds the same
 * on every device and starts at once. A missing file or a browser without sound only means that nobody speaks.
 */
const fileOf = (id: string) => `/voice/${id}.mp3`;
let ctx: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
/** Goes up with every line and every stop, so that a line that arrives late stays silent. */
let turn = 0;
const held = new Map<string, Promise<AudioBuffer | null>>();
const HELD = 24;

function load(audio: AudioContext, id: string): Promise<AudioBuffer | null> {
  const known = held.get(id);
  if (known) return known;
  const made = fetch(fileOf(id)).then(async (r) => (r.ok ? audio.decodeAudioData(await r.arrayBuffer()) : null)).catch(() => null);
  held.set(id, made);
  void made.then((sound) => { if (!sound) held.delete(id); });
  if (held.size > HELD) held.delete(held.keys().next().value!);
  return made;
}

export function stopTalking(): void {
  turn++;
  if (!playing) return;
  try { playing.stop(); } catch { /* It had not started yet. */ }
  playing = null;
}

/** Says a line, by its id: `<coach>/<situation>-<number>`. Whoever is still talking stops. */
export async function sayNow(id: string): Promise<void> {
  stopTalking();
  const mine = turn;
  try {
    ctx ??= new AudioContext();
    // Browsers keep a page silent until the first press.
    if (ctx.state === 'suspended') await Promise.race([ctx.resume(), new Promise((done) => { setTimeout(done, 300); })]);
    const sound = await load(ctx, id);
    if (!sound || mine !== turn || ctx.state !== 'running') return;
    const source = ctx.createBufferSource();
    source.buffer = sound;
    source.connect(ctx.destination);
    source.onended = () => { if (playing === source) playing = null; };
    playing = source;
    source.start();
  } catch { /* No sound here. */ }
}

/** Says a line once when it changes, if the learner has switched the voices on. It stops with the next one and when the screen closes. */
export function useReadAloud(id: string | null): void {
  const on = useStore((st) => st.settings.speak);
  useEffect(() => {
    if (!on || !id) return;
    // The sound of the piece comes first. Somebody who steps through a game quickly hears nothing.
    const wait = setTimeout(() => void sayNow(id), 350);
    addEventListener('pagehide', stopTalking);
    return () => { clearTimeout(wait); removeEventListener('pagehide', stopTalking); stopTalking(); };
  }, [on, id]);
}
