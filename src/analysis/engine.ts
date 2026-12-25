import { Chess } from 'chess.js';
import { playLine, positionKey, turnOf } from '@/domain/chess';
import { boardOptions, engineFile, engineStarted, nextBest, useFullEngine, watchStart } from './build';

export interface EngineLine {
  multipv: number;
  cp: number;
  mate: number | null;
  depth: number;
  pv: string[];
  uci: string[];
}

export type EngineState = {
  status: 'off' | 'loading' | 'thinking' | 'done' | 'error';
  depth: number;
  lines: EngineLine[];
  error?: string;
};

const THROTTLE_MS = 125; // ~8 updates/sec
const CACHE_LIMIT = 64;
const DEFAULT_ONCE_DEPTH = 18;
const DEFAULT_MOVE_DEPTH = 10;
/** Single questions stop here on a slow computer, whatever their depth. */
const ONCE_MS = 5000;
const MATE_SCORE = 10000;

interface OneOffJob {
  kind: 'analyse' | 'move';
  fen: string;
  depth: number;
  multipv: number;
  skill: number;
  signal?: AbortSignal;
  aborted: boolean;
  lines: Map<number, EngineLine>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  cleanupAbort?: () => void;
}

interface ContinuousSub {
  id: string;
  fen: string;
  /** How long to search. Without it the engine goes on until the position changes. */
  seconds?: number;
  /** Stop at this depth instead of after a time. */
  depth?: number;
  multipv: number;
  onUpdate: (state: EngineState) => void;
  done: boolean;
  lines: Map<number, EngineLine>;
  depthReached: number;
  dirty: boolean;
  throttleTimer: ReturnType<typeof setTimeout> | null;
  lastEmit: number;
  activatedAt: number;
  /** Milliseconds searched so far, and when the running search began. */
  spent: number;
  since: number | null;
}

type ActiveJob =
  | { kind: 'oneoff'; job: OneOffJob; stopping: boolean }
  | { kind: 'continuous'; subId: string; fen: string; seconds?: number; depth?: number; multipv: number; stopping: boolean; lines: Map<number, EngineLine>; depthReached: number };

let worker: Worker | null = null;
/** Set while the downloaded engine is being opened. */
let opening = false;
let ready = false;
let uciSent = false;
let currentMultiPv = 1;
let currentSkill = 20;
let activeJob: ActiveJob | null = null;
let activationSeq = 0;

const oneOffQueue: OneOffJob[] = [];
const continuousSubs = new Map<string, ContinuousSub>();
const cache = new Map<string, EngineLine[]>();

function abortError(): Error {
  const err = new Error('Analysis aborted');
  err.name = 'AbortError';
  return err;
}

function cloneLine(line: EngineLine): EngineLine {
  return { ...line, pv: [...line.pv], uci: [...line.uci] };
}

function sortedLines(map: Map<number, EngineLine>, limit: number): EngineLine[] {
  return [...map.values()]
    .filter((l) => l.multipv >= 1 && l.multipv <= limit)
    .sort((a, b) => a.multipv - b.multipv)
    .map(cloneLine);
}

function cacheKey(fen: string, depth: number, multipv: number): string {
  return `${positionKey(fen)}|${depth}|${multipv}`;
}

function readCache(key: string): EngineLine[] | null {
  const hit = cache.get(key);
  if (!hit) return null;
  // Refresh LRU order.
  cache.delete(key);
  cache.set(key, hit);
  return hit.map(cloneLine);
}

function writeCache(key: string, lines: EngineLine[]): void {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, lines.map(cloneLine));
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** Check if position is invalid or terminal (no legal moves). */
function inspectPosition(fen: string): { kind: 'ok' } | { kind: 'invalid'; error: string } | { kind: 'terminal'; lines: EngineLine[] } {
  try {
    const chess = new Chess(fen);
    if (chess.moves().length === 0) {
      if (chess.isCheckmate()) {
        const whiteToMove = chess.turn() === 'w';
        const cp = whiteToMove ? -MATE_SCORE : MATE_SCORE;
        return { kind: 'terminal', lines: [{ multipv: 1, cp, mate: 0, depth: 0, pv: [], uci: [] }] };
      }
      return { kind: 'terminal', lines: [{ multipv: 1, cp: 0, mate: null, depth: 0, pv: [], uci: [] }] };
    }
    return { kind: 'ok' };
  } catch {
    return { kind: 'invalid', error: 'Invalid chess position.' };
  }
}

/** Parse a UCI `info` line into an EngineLine with White-relative scores and SAN PV. */
export function parseInfoLine(raw: string, fen: string): EngineLine | null {
  if (!raw.startsWith('info ')) return null;
  const tokens = raw.trim().split(/\s+/);
  const pvIdx = tokens.indexOf('pv');
  if (pvIdx === -1 || pvIdx + 1 >= tokens.length) return null;

  const scoreIdx = tokens.indexOf('score');
  if (scoreIdx === -1 || scoreIdx + 2 >= tokens.length) return null;

  // Skip aspiration-window bounds so partial estimates do not overwrite exact scores.
  const boundToken = tokens[scoreIdx + 3];
  if (boundToken === 'lowerbound' || boundToken === 'upperbound') return null;

  const depthIdx = tokens.indexOf('depth');
  const depth = depthIdx !== -1 ? Number.parseInt(tokens[depthIdx + 1] ?? '', 10) : 0;
  if (!Number.isFinite(depth) || depth < 0) return null;

  const mpvIdx = tokens.indexOf('multipv');
  const multipv = mpvIdx !== -1 ? Number.parseInt(tokens[mpvIdx + 1] ?? '', 10) : 1;
  if (!Number.isFinite(multipv) || multipv < 1) return null;

  const scoreType = tokens[scoreIdx + 1];
  const scoreVal = Number.parseInt(tokens[scoreIdx + 2] ?? '', 10);
  if (!Number.isFinite(scoreVal)) return null;

  const sign = turnOf(fen) === 'black' ? -1 : 1;
  let cp: number;
  let mate: number | null = null;
  if (scoreType === 'mate') {
    mate = scoreVal * sign;
    const mag = Math.max(0, MATE_SCORE - Math.abs(scoreVal));
    cp = mate === 0 ? -sign * MATE_SCORE : mate > 0 ? mag : -mag;
  } else if (scoreType === 'cp') {
    cp = scoreVal * sign;
  } else {
    return null;
  }

  const rawUci = tokens.slice(pvIdx + 1).filter((t) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t));
  if (rawUci.length === 0) return null;

  const played = playLine(fen, rawUci);
  if (played.length === 0) return null;

  return {
    multipv,
    cp,
    mate,
    depth,
    pv: played.map((p) => p.san),
    uci: played.map((p) => p.uci),
  };
}

/** Format an evaluation score for display, from White's perspective. */
export function formatEval(cp: number | null, mate?: number | null): string {
  if (mate !== null && mate !== undefined) {
    if (mate === 0) {
      if (cp !== null && cp > 0) return '1–0';
      if (cp !== null && cp < 0) return '0–1';
      return 'M0';
    }
    return `${mate > 0 ? '+' : '−'}M${Math.abs(mate)}`;
  }
  if (cp === null) return '—';
  if (Math.abs(cp) >= 9000) return cp > 0 ? '+M' : '−M';
  const abs = Math.abs(cp / 100).toFixed(1);
  return abs === '0.0' ? '0.0' : `${cp > 0 ? '+' : '−'}${abs}`;
}

function clearThrottle(sub: ContinuousSub): void {
  if (sub.throttleTimer !== null) {
    clearTimeout(sub.throttleTimer);
    sub.throttleTimer = null;
  }
  sub.dirty = false;
}

function emitSub(sub: ContinuousSub, status: EngineState['status'], immediate = false, error?: string, recordThrottle = true): void {
  const send = () => {
    clearThrottle(sub);
    if (recordThrottle) sub.lastEmit = Date.now();
    const state: EngineState = {
      status,
      depth: sub.depthReached,
      lines: sortedLines(sub.lines, sub.multipv),
    };
    if (error !== undefined) state.error = error;
    sub.onUpdate(state);
  };

  if (immediate) {
    send();
    return;
  }

  const elapsed = Date.now() - sub.lastEmit;
  if (elapsed >= THROTTLE_MS) {
    send();
    return;
  }

  sub.dirty = true;
  if (sub.throttleTimer === null) {
    sub.throttleTimer = setTimeout(() => {
      sub.throttleTimer = null;
      if (sub.dirty && continuousSubs.has(sub.id)) {
        send();
      }
    }, THROTTLE_MS - elapsed);
  }
}

function pickContinuousSub(): ContinuousSub | null {
  let picked: ContinuousSub | null = null;
  for (const sub of continuousSubs.values()) {
    if (sub.done) continue;
    if (!picked || sub.activatedAt > picked.activatedAt) {
      picked = sub;
    }
  }
  return picked;
}

function post(cmd: string): void {
  worker?.postMessage(cmd);
}

let stopWatching: (() => void) | null = null;

function teardownWorker(): void {
  stopWatching?.();
  stopWatching = null;
  if (worker) {
    try { worker.terminate(); } catch { /* ignore */ }
  }
  worker = null;
  ready = false;
  uciSent = false;
  currentMultiPv = 1;
  currentSkill = 20;
  activeJob = null;
}

/** Stops the board's engine while nobody asks it anything. The full one takes about 500 MB, and a review brings its own. */
export function restEngine(): void {
  if (worker && !activeJob && !oneOffQueue.length && !pickContinuousSub()) teardownWorker();
}

function handleCrash(message: string): void {
  const crashedJob = activeJob;
  teardownWorker();
  const err = new Error(message);

  if (crashedJob?.kind === 'oneoff') {
    crashedJob.job.cleanupAbort?.();
    if (!crashedJob.job.aborted) crashedJob.job.reject(err);
  }

  while (oneOffQueue.length > 0) {
    const job = oneOffQueue.shift()!;
    job.cleanupAbort?.();
    if (!job.aborted) job.reject(err);
  }

  for (const sub of continuousSubs.values()) {
    sub.done = true;
    emitSub(sub, 'error', true, message);
  }
}

function ensureWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === 'undefined') {
    handleCrash('This browser does not support background engine workers.');
    return null;
  }
  if (opening) return null;
  try {
    const file = engineFile();
    if (typeof file !== 'string') {
      opening = true;
      void file.catch(() => undefined).then(() => { opening = false; pump(); });
      return null;
    }
    const w = new Worker(file);
    worker = w;
    ready = false;
    uciSent = false;

    w.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (worker !== w) return;
      const text = typeof event.data === 'string' ? event.data : String(event.data ?? '');
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (line) handleEngineOutput(line);
      }
    });

    /** Starts over with a version that asks less of the browser. */
    const startOver = () => { if (worker === w) teardownWorker(); pump(); };
    stopWatching = watchStart(file, (reason) => {
      if (worker !== w) return;
      if (reason) handleCrash(reason); else startOver();
    });

    w.addEventListener('error', (event: ErrorEvent) => {
      if (worker !== w) return;
      if (!ready && nextBest(file)) return startOver();
      const detail = event.message ? ` (${event.message})` : '';
      handleCrash(`The engine stopped unexpectedly${detail}. Try again to restart it.`);
    });

    w.addEventListener('messageerror', () => {
      if (worker !== w) return;
      handleCrash('The engine sent an unreadable message. Try again to restart it.');
    });

    uciSent = true;
    w.postMessage('uci');
    return w;
  } catch (e) {
    const detail = e instanceof Error && e.message ? ` (${e.message})` : '';
    handleCrash(`Could not start the engine${detail}.`);
    return null;
  }
}

function stopActive(): void {
  if (!activeJob || activeJob.stopping) return;
  activeJob.stopping = true;
  post('stop');
}

function pump(): void {
  // Drop aborted queued one-off jobs immediately.
  while (oneOffQueue.length > 0 && oneOffQueue[0]!.aborted) {
    const dead = oneOffQueue.shift()!;
    dead.cleanupAbort?.();
  }

  const desiredSub = pickContinuousSub();
  const hasOneOff = oneOffQueue.length > 0;

  // If something is running, check whether it needs to be pre-empted or stopped.
  if (activeJob) {
    if (activeJob.stopping) return;
    if (activeJob.kind === 'continuous') {
      const stale =
        hasOneOff ||
        !desiredSub ||
        desiredSub.id !== activeJob.subId ||
        desiredSub.fen !== activeJob.fen ||
        desiredSub.seconds !== activeJob.seconds ||
        desiredSub.depth !== activeJob.depth ||
        desiredSub.multipv !== activeJob.multipv;
      if (stale) stopActive();
    }
    return;
  }

  // Nothing needs the worker right now.
  if (!hasOneOff && !desiredSub) return;

  const w = ensureWorker();
  if (!w) return;
  if (!ready) {
    if (desiredSub && !hasOneOff) emitSub(desiredSub, 'loading', true, undefined, false);
    if (!uciSent) {
      uciSent = true;
      w.postMessage('uci');
    }
    return;
  }

  if (hasOneOff) {
    const job = oneOffQueue.shift()!;
    if (job.aborted) {
      job.cleanupAbort?.();
      pump();
      return;
    }

    const clampedMpv = Math.max(1, Math.min(5, Math.round(job.multipv)));
    if (currentMultiPv !== clampedMpv) {
      post(`setoption name MultiPV value ${clampedMpv}`);
      currentMultiPv = clampedMpv;
    }
    const clampedSkill = job.kind === 'move' ? Math.max(0, Math.min(20, Math.round(job.skill))) : 20;
    if (currentSkill !== clampedSkill) {
      post(`setoption name Skill Level value ${clampedSkill}`);
      currentSkill = clampedSkill;
    }

    activeJob = { kind: 'oneoff', job, stopping: false };
    post(`position fen ${job.fen}`);
    post(`go depth ${Math.max(1, Math.round(job.depth))} movetime ${ONCE_MS}`);
    return;
  }

  if (desiredSub) {
    const clampedMpv = Math.max(1, Math.min(5, Math.round(desiredSub.multipv)));
    if (currentMultiPv !== clampedMpv) {
      post(`setoption name MultiPV value ${clampedMpv}`);
      currentMultiPv = clampedMpv;
    }
    if (currentSkill !== 20) {
      post('setoption name Skill Level value 20');
      currentSkill = 20;
    }

    activeJob = {
      kind: 'continuous',
      subId: desiredSub.id,
      fen: desiredSub.fen,
      seconds: desiredSub.seconds,
      depth: desiredSub.depth,
      multipv: clampedMpv,
      stopping: false,
      lines: new Map(desiredSub.lines),
      depthReached: desiredSub.depthReached,
    };
    emitSub(desiredSub, 'thinking', true, undefined, false);
    post(`position fen ${desiredSub.fen}`);
    desiredSub.since = Date.now();
    post(desiredSub.depth ? `go depth ${desiredSub.depth}` : desiredSub.seconds ? `go movetime ${Math.round(desiredSub.seconds * 1000)}` : 'go infinite');
  }
}

function handleEngineOutput(line: string): void {
  if (line === 'uciok') {
    boardOptions().forEach(post);
    post('isready');
    return;
  }
  if (line === 'readyok') {
    ready = true;
    stopWatching?.();
    engineStarted();
    pump();
    return;
  }

  if (line.startsWith('info ')) {
    if (!activeJob || activeJob.stopping) return;
    if (activeJob.kind === 'oneoff') {
      if (activeJob.job.kind !== 'analyse' || activeJob.job.aborted) return;
      const parsed = parseInfoLine(line, activeJob.job.fen);
      if (parsed && parsed.multipv <= activeJob.job.multipv) {
        activeJob.job.lines.set(parsed.multipv, parsed);
      }
      return;
    }

    const sub = continuousSubs.get(activeJob.subId);
    if (!sub || sub.fen !== activeJob.fen || sub.multipv !== activeJob.multipv) return;
    const parsed = parseInfoLine(line, activeJob.fen);
    // A search that starts over on the same position first repeats depths that are on the screen already.
    if (parsed && parsed.multipv <= activeJob.multipv && parsed.depth >= (sub.lines.get(parsed.multipv)?.depth ?? 0)) {
      activeJob.lines.set(parsed.multipv, parsed);
      sub.lines.set(parsed.multipv, parsed);
      if (parsed.depth > activeJob.depthReached) activeJob.depthReached = parsed.depth;
      if (parsed.depth > sub.depthReached) sub.depthReached = parsed.depth;
      emitSub(sub, 'thinking', false);
    }
    return;
  }

  if (line.startsWith('bestmove')) {
    const finished = activeJob;
    activeJob = null;
    const searched = finished?.kind === 'continuous' ? continuousSubs.get(finished.subId) : null;
    if (searched) pauseClock(searched);

    if (finished?.kind === 'oneoff') {
      const { job } = finished;
      job.cleanupAbort?.();
      // Always restore Skill Level to 20 immediately after a strength-limited move search.
      if (job.kind === 'move' && currentSkill !== 20) {
        post('setoption name Skill Level value 20');
        currentSkill = 20;
      }

      if (!job.aborted && !finished.stopping) {
        if (job.kind === 'move') {
          const mv = line.split(/\s+/)[1];
          job.resolve(mv && mv !== '(none)' ? mv : null);
        } else {
          const lines = sortedLines(job.lines, job.multipv);
          writeCache(cacheKey(job.fen, job.depth, job.multipv), lines);
          job.resolve(lines);
        }
      }
    } else if (finished?.kind === 'continuous' && !finished.stopping) {
      const sub = continuousSubs.get(finished.subId);
      if (sub && sub.fen === finished.fen && sub.multipv === finished.multipv && sub.seconds === finished.seconds && sub.depth === finished.depth) {
        sub.done = true;
        emitSub(sub, 'done', true);
      }
    }

    pump();
  }
}

/** One-shot analysis that shares the engine queue and pre-empts continuous analysis. */
export function analyseOnce(
  fen: string,
  opts?: { depth?: number; multipv?: number; signal?: AbortSignal },
): Promise<EngineLine[]> {
  const depth = Math.max(1, Math.round(opts?.depth ?? DEFAULT_ONCE_DEPTH));
  const multipv = Math.max(1, Math.min(5, Math.round(opts?.multipv ?? 3)));
  const signal = opts?.signal;

  if (signal?.aborted) return Promise.reject(abortError());

  const check = inspectPosition(fen);
  if (check.kind === 'invalid') return Promise.reject(new Error(check.error));
  if (check.kind === 'terminal') return Promise.resolve(check.lines.map(cloneLine));

  const key = cacheKey(fen, depth, multipv);
  const cached = readCache(key);
  if (cached) return Promise.resolve(cached);

  return new Promise<EngineLine[]>((resolve, reject) => {
    const job: OneOffJob = {
      kind: 'analyse',
      fen,
      depth,
      multipv,
      skill: 20,
      signal,
      aborted: false,
      lines: new Map(),
      resolve: resolve as (v: unknown) => void,
      reject,
    };

    if (signal) {
      const onAbort = () => {
        if (job.aborted) return;
        job.aborted = true;
        job.cleanupAbort?.();
        const qIdx = oneOffQueue.indexOf(job);
        if (qIdx !== -1) oneOffQueue.splice(qIdx, 1);
        if (activeJob?.kind === 'oneoff' && activeJob.job === job) {
          stopActive();
        }
        reject(abortError());
      };
      signal.addEventListener('abort', onAbort, { once: true });
      job.cleanupAbort = () => signal.removeEventListener('abort', onAbort);
    }

    oneOffQueue.push(job);
    pump();
  });
}

/** Ask Stockfish for a move at the requested Skill Level (0–20). Resets Skill Level to 20 afterwards. */
export function engineMove(
  fen: string,
  opts: { skill: number; depth?: number },
): Promise<string | null> {
  const check = inspectPosition(fen);
  if (check.kind === 'invalid') return Promise.reject(new Error(check.error));
  if (check.kind === 'terminal') return Promise.resolve(null);

  const depth = Math.max(1, Math.round(opts.depth ?? DEFAULT_MOVE_DEPTH));
  const skill = Math.max(0, Math.min(20, Math.round(opts.skill)));

  return new Promise<string | null>((resolve, reject) => {
    const job: OneOffJob = {
      kind: 'move',
      fen,
      depth,
      multipv: 1,
      skill,
      aborted: false,
      lines: new Map(),
      resolve: resolve as (v: unknown) => void,
      reject,
    };
    oneOffQueue.push(job);
    pump();
  });
}

function pauseClock(sub: ContinuousSub): void {
  if (sub.since !== null) sub.spent += Date.now() - sub.since;
  sub.since = null;
}

/** What has been searched already is enough for this limit. */
function reached(sub: ContinuousSub, seconds: number | undefined, depth: number | undefined): boolean {
  if (!sub.lines.size) return false;
  if (depth) return [...sub.lines.values()].every((l) => l.depth >= depth);
  return !!seconds && sub.spent + (sub.since === null ? 0 : Date.now() - sub.since) >= seconds * 1000;
}

/** Subscribe a continuous analysis request (used by `useEngine`). */
export function subscribeEngine(
  id: string,
  fen: string,
  opts: { enabled: boolean; seconds?: number; depth?: number; multipv?: number },
  onUpdate: (state: EngineState) => void,
): void {
  const existing = continuousSubs.get(id);
  if (!opts.enabled) {
    if (existing) {
      clearThrottle(existing);
      continuousSubs.delete(id);
    }
    onUpdate({ status: 'off', depth: 0, lines: [] });
    pump();
    return;
  }

  const multipv = Math.max(1, Math.min(5, Math.round(opts.multipv ?? 3)));
  const check = inspectPosition(fen);
  if (check.kind === 'invalid') {
    if (existing) {
      clearThrottle(existing);
      continuousSubs.delete(id);
    }
    onUpdate({ status: 'error', depth: 0, lines: [], error: check.error });
    pump();
    return;
  }

  if (check.kind === 'terminal') {
    if (existing) {
      clearThrottle(existing);
      continuousSubs.delete(id);
    }
    onUpdate({ status: 'done', depth: 0, lines: check.lines.map(cloneLine) });
    pump();
    return;
  }

  const samePosition = existing && existing.fen === fen && existing.multipv === multipv;
  const sameRequest = samePosition && existing.seconds === opts.seconds && existing.depth === opts.depth;
  if (sameRequest && existing) {
    existing.onUpdate = onUpdate;
    existing.activatedAt = ++activationSeq;
    // Allow retry if a previous attempt crashed.
    if (existing.done && !worker) {
      existing.done = false;
      existing.lines.clear();
      existing.depthReached = 0;
    }
    if (!existing.done) pump();
    return;
  }

  // Another limit for the same position: what was found stays, and the engine only goes on if that is not enough.
  if (samePosition && existing && worker) {
    existing.onUpdate = onUpdate;
    existing.activatedAt = ++activationSeq;
    existing.done = reached(existing, opts.seconds, opts.depth);
    existing.seconds = opts.seconds;
    existing.depth = opts.depth;
    emitSub(existing, existing.done ? 'done' : ready ? 'thinking' : 'loading', true, undefined, false);
    pump();
    return;
  }

  if (existing) clearThrottle(existing);
  const sub: ContinuousSub = {
    id,
    fen,
    seconds: opts.seconds,
    depth: opts.depth,
    multipv,
    onUpdate,
    done: false,
    lines: new Map(),
    depthReached: 0,
    dirty: false,
    throttleTimer: null,
    lastEmit: 0,
    activatedAt: ++activationSeq,
    spent: 0,
    since: null,
  };
  continuousSubs.set(id, sub);
  emitSub(sub, ready ? 'thinking' : 'loading', true, undefined, false);
  pump();
}

export function unsubscribeEngine(id: string): void {
  const existing = continuousSubs.get(id);
  if (!existing) return;
  clearThrottle(existing);
  continuousSubs.delete(id);
  pump();
}

/** Retry crashed continuous subscriptions by clearing done state and spawning a fresh worker. */
export function retryEngine(): void {
  let restarted = false;
  for (const sub of continuousSubs.values()) {
    if (sub.done && !worker) {
      sub.done = false;
      sub.lines.clear();
      sub.depthReached = 0;
      sub.lastEmit = 0;
      emitSub(sub, 'loading', true, undefined, false);
      restarted = true;
    }
  }
  if (restarted) pump();
}

/** Changes over to the engine the user has just downloaded or removed. Whatever was running starts again. */
function changeEngine(): void {
  const running = activeJob;
  teardownWorker();
  cache.clear();
  if (running?.kind === 'oneoff' && !running.job.aborted) {
    running.job.lines.clear();
    oneOffQueue.unshift(running.job);
  }
  for (const sub of continuousSubs.values()) {
    sub.done = false;
    sub.lines.clear();
    sub.depthReached = 0;
    emitSub(sub, 'loading', true, undefined, false);
  }
  pump();
}
useFullEngine.subscribe((now, before) => {
  if ((now.status === 'ready') !== (before.status === 'ready')) changeEngine();
});

/** Internal test reset helper. Not re-exported from src/analysis/index.ts. */
export function __resetEngineForTests(): void {
  teardownWorker();
  for (const job of oneOffQueue) job.cleanupAbort?.();
  oneOffQueue.length = 0;
  for (const sub of continuousSubs.values()) clearThrottle(sub);
  continuousSubs.clear();
  cache.clear();
  activationSeq = 0;
}
