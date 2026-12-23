import { create } from 'zustand';

/**
 * Which Stockfish runs, and how much of the computer it may use.
 *
 * Standard (2 MB) starts at once. Full strength has the large network of the desktop version. It is about 95 MB, so it is
 * only downloaded when the user asks for it, and then kept in this browser. Both run on several processor cores, which
 * needs the two "Cross-Origin" headers of vercel.json. Without them the standard engine runs on one core.
 */
const FULL_FLAG = 'chess-theory:full-engine';
/** Another version of the engine gets another name, so that old files are never mixed with new ones. */
const STORE = 'chess-theory-engine-19.0.2';
const KEPT_AS = '/engine/full.wasm';

export interface FullEngine {
  status: 'none' | 'loading' | 'ready' | 'error';
  /** How much of the download is done, from 0 to 1. */
  share: number;
  error: string | null;
}
/** Set while the full engine starts. When it is still there on the next visit, the start took the whole page down. */
const START_FLAG = 'chess-theory:full-engine-starting';
const noted = (flag: string) => { try { return localStorage.getItem(flag) === '1'; } catch { return false; } };
const note = (flag: string, on: boolean) => {
  try { if (on) localStorage.setItem(flag, '1'); else localStorage.removeItem(flag); } catch { /* Asked again next time. */ }
};
export const manyCores = (): boolean => globalThis.crossOriginIsolated === true;
export const canRunFull = (): boolean => manyCores() && typeof caches !== 'undefined';

/** The full engine needs about 500 MB. Without that much free memory the browser may close the page. */
const crashed = noted(START_FLAG);
if (crashed) { note(START_FLAG, false); note(FULL_FLAG, false); }
export const useFullEngine = create<FullEngine>()(() => ({
  status: noted(FULL_FLAG) && canRunFull() ? 'ready' : 'none', share: 0,
  error: crashed ? 'The full version ran out of memory, so the standard one is in use again. Close some tabs before you switch it back on.' : null,
}));
/** Called as soon as an engine answers. */
export const engineStarted = (): void => note(START_FLAG, false);
if (typeof window !== 'undefined') window.addEventListener('pagehide', engineStarted);

let cancel: AbortController | null = null;
export async function downloadFull(): Promise<void> {
  if (useFullEngine.getState().status === 'loading') return;
  const { signal } = (cancel = new AbortController());
  useFullEngine.setState({ status: 'loading', share: 0, error: null });
  try {
    if (await openKept()) {
      note(FULL_FLAG, true);
      return useFullEngine.setState({ status: 'ready', share: 1 });
    }
    const list = await fetch('/engine/full.json', { signal });
    if (!list.ok) throw new Error();
    const { parts, size } = await list.json() as { parts: string[]; size: number };
    const pieces: Blob[] = [];
    let got = 0;
    for (const part of parts) {
      const answer = await fetch(`/engine/${part}`, { signal });
      if (!answer.ok || !answer.body) throw new Error();
      const chunks: BlobPart[] = [];
      const reader = answer.body.getReader();
      for (let next = await reader.read(); !next.done; next = await reader.read()) {
        chunks.push(next.value);
        got += next.value.length;
        useFullEngine.setState({ share: Math.min(1, got / size) });
      }
      // A blob can leave memory, a list of chunks can't.
      pieces.push(new Blob(chunks));
    }
    const wasm = new Blob(pieces, { type: 'application/wasm' });
    if (wasm.size !== size) throw new Error();
    // Asks the browser not to clear it when space runs low. It may say no.
    void navigator.storage?.persist?.().catch(() => false);
    await (await caches.open(STORE)).put(KEPT_AS, new Response(wasm, { headers: { 'content-type': 'application/wasm' } }));
    note(FULL_FLAG, true);
    useFullEngine.setState({ status: 'ready', share: 1 });
  } catch (e) {
    if (signal.aborted) return useFullEngine.setState({ status: 'none', share: 0 });
    const full = e instanceof DOMException && e.name === 'QuotaExceededError';
    useFullEngine.setState({ status: 'error', share: 0, error: full ? 'There is not enough space in this browser.' : 'The download failed. Check your connection and try again.' });
  }
}
const openKept = () => caches.open(STORE).then((c) => c.match(KEPT_AS)).catch(() => undefined);
export const cancelDownload = (): void => cancel?.abort();

let fullUrl: string | null = null;
export async function removeFull(): Promise<void> {
  note(FULL_FLAG, false);
  if (fullUrl) URL.revokeObjectURL(fullUrl);
  fullUrl = null;
  useFullEngine.setState({ status: 'none', share: 0, error: null });
  await caches.delete(STORE).catch(() => false);
}

/** Address of the downloaded engine. The browser may have thrown it away since the last visit. */
async function openFull(): Promise<string> {
  const kept = await openKept();
  if (!kept) {
    await removeFull();
    return engineFile() as string;
  }
  fullUrl ??= URL.createObjectURL(await kept.blob());
  return engineFile() as string;
}

/** Set when the engine for several cores did not start here. The one for a single core runs almost everywhere. */
let simple = false;
/** An engine that says nothing for this long after its files have arrived is not going to start. */
const PATIENCE = { lite: 15_000, full: 60_000 };

/**
 * Watches an engine that was just started, because a failure inside it is not reported by the browser. `failed` gets the
 * reason, or null when another version is ready to be tried instead. Returns how to stop watching.
 */
export function watchStart(file: string, failed: (reason: string | null) => void): () => void {
  let over = false;
  const full = file.startsWith('/engine/full.js');
  const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
  void (async () => {
    // Fast connections never get to the question below.
    await wait(6000);
    if (over) return;
    if (!full) {
      // A slow download is no failure. This waits for the same file, and finds out when it can't be had.
      const arrived = await fetch(file.replace(/\.js$/, '.wasm')).then(async (r) => r.ok && !!(await r.arrayBuffer()), () => false);
      if (over) return;
      if (!arrived) return failed('The engine could not be downloaded. Check your connection and try again.');
    }
    await wait(full ? PATIENCE.full : PATIENCE.lite);
    if (!over) failed(nextBest(file) ? null : 'The engine does not start in this browser. Update the browser, or try another one.');
  })();
  return () => { over = true; };
}

/** Goes over to a version that asks less of the browser. False when there is none. */
export function nextBest(file: string): boolean {
  if (file.startsWith('/engine/full.js')) {
    note(FULL_FLAG, false);
    note(START_FLAG, false);
    useFullEngine.setState({ status: 'none', share: 0, error: 'The full version did not start here, so the standard one is in use.' });
    return true;
  }
  if (file !== '/engine/lite.js') return false;
  simple = true;
  return true;
}

/** The worker to start for the board. A promise only until the downloaded engine has been opened. */
export function engineFile(): string | Promise<string> {
  if (useFullEngine.getState().status !== 'ready') return manyCores() && !simple ? '/engine/lite.js' : '/engine/lite-single.js';
  if (!fullUrl) return openFull();
  note(START_FLAG, true);
  return `/engine/full.js#${encodeURIComponent(fullUrl)}`;
}
/** Several small engines review games faster than one that is spread over several cores. */
export const reviewFile = (): string | Promise<string> => (useFullEngine.getState().status === 'ready' ? engineFile() : '/engine/lite-single.js');

const cores = () => navigator.hardwareConcurrency || 4;
/** Phones get hot and slow down when all cores work. */
const small = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** Half of the logical cores are usually all the real ones. More made the engine hardly faster. */
export function boardOptions(): string[] {
  const threads = manyCores() && !simple ? Math.max(1, Math.min(small() ? 3 : 8, Math.floor(cores() / 2))) : 1;
  return [`setoption name Threads value ${threads}`, `setoption name Hash value ${small() ? 32 : 128}`];
}
/** Reviews run in the background, so they take less: a third of the cores. */
export const reviewCores = (): number => Math.max(1, Math.min(small() ? 2 : 4, Math.floor(cores() / 3)));
