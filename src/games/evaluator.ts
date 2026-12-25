import { Chess } from 'chess.js';
import { engineStarted, nextBest, reviewCores, reviewFile, useFullEngine, watchStart } from '@/analysis/build';
import { restEngine } from '@/analysis/engine';
import { MATE } from './judge';

/** What the engine says about one position. Scores are from White's side. */
export interface Evaluation {
  cp: number;
  /** Moves to mate, positive when White mates. */
  mate: number | null;
  depth: number;
  /** Best play from here, in UCI. Empty when the game is over. */
  line: string[];
}
/** Best move first; more than one only when `count` asks for it. */
export type Evaluate = (fen: string, limit: { nodes: number; count?: number }, signal?: AbortSignal) => Promise<Evaluation[]>;
export interface Evaluator { evaluate: Evaluate; close: () => void }

/** Stops a search that a slow computer would drag out. */
const MAX_MS = 4000;
const HASH_MB = 64;

/** The result when the game is over in this position, else null. */
export function finished(fen: string): Evaluation | null {
  const chess = new Chess(fen);
  if (chess.moves().length) return null;
  const cp = !chess.isCheckmate() ? 0 : chess.turn() === 'w' ? -MATE : MATE;
  return { cp, mate: chess.isCheckmate() ? 0 : null, depth: 0, line: [] };
}

/** Reads one "info" line. Null for lines without an exact score. */
export function readInfo(text: string, whiteToMove: boolean): (Evaluation & { rank: number }) | null {
  const m = /^info .*?\bdepth (\d+)(?:.*?\bmultipv (\d+))?.*?\bscore (cp|mate) (-?\d+)(?!\d| (?:lower|upper)bound).*? pv (.+)$/.exec(text);
  if (!m) return null;
  const score = Number(m[4]) * (whiteToMove ? 1 : -1);
  const mate = m[3] === 'mate' ? score : null;
  return { rank: Number(m[2] ?? 1), depth: Number(m[1]), mate, cp: mate === null ? score : mate > 0 ? MATE : -MATE, line: m[5]!.trim().split(' ') };
}

/** An engine of its own, so reviewing games never interrupts the analysis on the board. */
export function createEvaluator(threads = 1): Evaluator {
  let worker: Worker | null = null;
  let count = 1;
  let listen: ((line: string) => void) | null = null;
  let fail: ((e: Error) => void) | null = null;
  let starting: Promise<void> | null = null;

  const close = () => {
    worker?.terminate();
    worker = null;
    starting = null;
    count = 1;
    fail?.(new Error('The engine was stopped.'));
  };
  const until = (last: string, each?: (line: string) => void) => new Promise<void>((resolve, reject) => {
    const end = () => { listen = null; fail = null; };
    listen = (line) => {
      if (line.startsWith(last)) { end(); resolve(); } else each?.(line);
    };
    fail = (e) => { end(); reject(e); };
  });
  const launch = async (): Promise<void> => {
    const file = await reviewFile();
    if (file.startsWith('/engine/full.js')) restEngine();
    const w = new Worker(file);
    worker = w;
    let started = false, again = false;
    const giveUp = (reason: string | null) => {
      if (worker !== w) return;
      again = reason === null;
      const report = fail;
      fail = null;
      close();
      report?.(new Error(reason ?? 'Another version is tried.'));
    };
    const stopWatching = watchStart(file, giveUp);
    w.onmessage = (e: MessageEvent<unknown>) => String(e.data).split(/\r?\n/).forEach((line) => line && listen?.(line));
    w.onerror = () => giveUp(!started && nextBest(file) ? null : 'The engine stopped unexpectedly. Start the review again.');
    try {
      const hello = until('uciok');
      w.postMessage('uci');
      await hello;
      const ready = until('readyok');
      w.postMessage(`setoption name Threads value ${threads}`);
      w.postMessage(`setoption name Hash value ${HASH_MB}`);
      w.postMessage('isready');
      await ready;
    } catch (e) {
      if (again) return (starting = launch());
      starting = null;
      throw e;
    } finally {
      stopWatching();
    }
    started = true;
    engineStarted();
  };

  return {
    close,
    async evaluate(fen, limit, signal) {
      signal?.throwIfAborted();
      const over = finished(fen);
      if (over) return [over];
      await (starting ??= launch());
      signal?.throwIfAborted();
      const w = worker!;
      const wanted = limit.count ?? 1;
      if (wanted !== count) w.postMessage(`setoption name MultiPV value ${(count = wanted)}`);
      const white = fen.split(' ')[1] === 'w';
      const latest: string[] = [];
      const stop = () => w.postMessage('stop');
      signal?.addEventListener('abort', stop, { once: true });
      const done = until('bestmove', (line) => {
        const info = / pv /.test(line) && readInfo(line, white);
        if (info) latest[info.rank - 1] = line;
      });
      w.postMessage(`position fen ${fen}`);
      w.postMessage(`go nodes ${limit.nodes} movetime ${MAX_MS}`);
      try {
        await done;
      } finally {
        signal?.removeEventListener('abort', stop);
      }
      signal?.throwIfAborted();
      const found = latest.filter(Boolean).map((line) => readInfo(line, white)!);
      if (!found.length) throw new Error('The engine gave no answer. Start the review again.');
      return found;
    },
  };
}

/** Several engines behind one door. Positions are taken in the order they were asked. */
export function createPool(size = reviewCores(), create: (threads: number) => Evaluator = createEvaluator): Evaluator {
  // The full engine needs a lot of memory, so there is only one of it, with all the cores. It still needs the queue below:
  // a review asks about all positions at once, and an engine can only answer one at a time.
  const single = useFullEngine.getState().status === 'ready';
  const engines = Array.from({ length: single ? 1 : size }, () => create(single ? size : 1));
  const idle = [...engines];
  const queue: ((e: Evaluator) => void)[] = [];
  let closed = false;
  const free = (e: Evaluator) => { const next = queue.shift(); if (next) next(e); else idle.push(e); };
  return {
    close: () => { closed = true; engines.forEach((e) => e.close()); },
    async evaluate(fen, limit, signal) {
      const engine = idle.shift() ?? await new Promise<Evaluator>((resolve) => { queue.push(resolve); });
      try {
        // Positions still in the queue must not start an engine again.
        if (closed) throw new Error('The engine was stopped.');
        return await engine.evaluate(fen, limit, signal);
      } finally {
        free(engine);
      }
    },
  };
}
