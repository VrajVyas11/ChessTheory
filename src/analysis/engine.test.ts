import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { START_FEN } from '@/domain/chess';
import {
  __resetEngineForTests,
  analyseOnce,
  engineMove,
  formatEval,
  parseInfoLine,
  retryEngine,
  subscribeEngine,
  unsubscribeEngine,
  type EngineState,
} from './engine';

const AFTER_E4_FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const CHECKMATE_WHITE_MATED = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
const CHECKMATE_BLACK_MATED = 'R5k1/5ppp/8/8/8/8/8/4K3 b - - 0 1';
const STALEMATE_FEN = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';

type Listener = (ev: unknown) => void;

class FakeWorker {
  static instances: FakeWorker[] = [];
  sent: string[] = [];
  terminated = false;
  private listeners = new Map<string, Set<Listener>>();

  constructor(public url: string) {
    FakeWorker.instances.push(this);
  }

  addEventListener(type: string, fn: Listener) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: Listener) {
    this.listeners.get(type)?.delete(fn);
  }

  postMessage(cmd: string) {
    this.sent.push(cmd);
  }

  terminate() {
    this.terminated = true;
  }

  emit(data: string) {
    for (const fn of this.listeners.get('message') ?? []) {
      fn({ data });
    }
  }

  crash(message = 'OOM') {
    for (const fn of this.listeners.get('error') ?? []) {
      fn({ message });
    }
  }

  handshake() {
    this.emit('uciok');
    this.emit('readyok');
  }
}

const origWorker = globalThis.Worker;

beforeEach(() => {
  FakeWorker.instances = [];
  (globalThis as unknown as { Worker: typeof Worker }).Worker = FakeWorker as unknown as typeof Worker;
  __resetEngineForTests();
});

afterEach(() => {
  __resetEngineForTests();
  (globalThis as unknown as { Worker: typeof Worker }).Worker = origWorker;
  vi.useRealTimers();
});

describe('parseInfoLine and formatEval', () => {
  it('converts cp scores to White side for both turns', () => {
    const whiteLine = parseInfoLine(
      'info depth 12 multipv 1 score cp 45 pv e2e4 e7e5 g1f3',
      START_FEN,
    );
    expect(whiteLine).toMatchObject({ multipv: 1, cp: 45, mate: null, depth: 12, pv: ['e4', 'e5', 'Nf3'] });

    const blackLine = parseInfoLine(
      'info depth 12 multipv 1 score cp 35 pv e7e5 g1f3 b8c6',
      AFTER_E4_FEN,
    );
    expect(blackLine).toMatchObject({ multipv: 1, cp: -35, mate: null, depth: 12, pv: ['e5', 'Nf3', 'Nc6'] });
  });

  it('handles mate scores for both sides and formats them clearly', () => {
    const whiteMate = parseInfoLine('info depth 10 score mate 3 pv e2e4 e7e5 g1f3', START_FEN);
    expect(whiteMate?.mate).toBe(3);
    expect(whiteMate?.cp).toBeGreaterThan(9000);
    expect(formatEval(whiteMate!.cp, whiteMate!.mate)).toBe('+M3');

    const blackMate = parseInfoLine('info depth 10 score mate 2 pv e7e5', AFTER_E4_FEN);
    expect(blackMate?.mate).toBe(-2);
    expect(blackMate?.cp).toBeLessThan(-9000);
    expect(formatEval(blackMate!.cp, blackMate!.mate)).toBe('−M2');

    expect(formatEval(-10000, 0)).toBe('0–1');
    expect(formatEval(10000, 0)).toBe('1–0');
    expect(formatEval(0, null)).toBe('0.0');
    expect(formatEval(null, null)).toBe('—');
  });

  it('skips aspiration bound info lines', () => {
    expect(parseInfoLine('info depth 14 score cp 80 lowerbound pv e2e4', START_FEN)).toBeNull();
    expect(parseInfoLine('info depth 14 score cp 80 upperbound pv e2e4', START_FEN)).toBeNull();
  });
});

describe('analyseOnce and engineMove', () => {
  it('does not hang on checkmate or stalemate positions', async () => {
    const whiteMated = await analyseOnce(CHECKMATE_WHITE_MATED);
    expect(whiteMated).toHaveLength(1);
    expect(whiteMated[0]?.mate).toBe(0);
    expect(whiteMated[0]?.cp).toBe(-10000);
    expect(whiteMated[0]?.pv).toEqual([]);

    const blackMated = await analyseOnce(CHECKMATE_BLACK_MATED);
    expect(blackMated[0]?.mate).toBe(0);
    expect(blackMated[0]?.cp).toBe(10000);

    const stalemate = await analyseOnce(STALEMATE_FEN);
    expect(stalemate[0]?.cp).toBe(0);
    expect(stalemate[0]?.mate).toBeNull();

    expect(await engineMove(CHECKMATE_WHITE_MATED, { skill: 10 })).toBeNull();
    expect(await engineMove(STALEMATE_FEN, { skill: 10 })).toBeNull();
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it('caches analyseOnce results in an LRU cache', async () => {
    const p1 = analyseOnce(START_FEN, { depth: 8, multipv: 2 });
    const w = FakeWorker.instances[0]!;
    w.handshake();
    w.emit('info depth 8 multipv 1 score cp 30 pv e2e4 e7e5');
    w.emit('info depth 8 multipv 2 score cp 25 pv d2d4 d7d5');
    w.emit('bestmove e2e4');
    const r1 = await p1;
    expect(r1.map((l) => l.pv[0])).toEqual(['e4', 'd4']);

    const sentCount = w.sent.length;
    const r2 = await analyseOnce(START_FEN, { depth: 8, multipv: 2 });
    expect(r2).toEqual(r1);
    expect(w.sent.length).toBe(sentCount);
  });

  it('sets Skill Level for engineMove and resets it to 20 afterwards', async () => {
    const movePromise = engineMove(START_FEN, { skill: 5, depth: 6 });
    const w = FakeWorker.instances[0]!;
    w.handshake();
    expect(w.sent).toContain('setoption name Skill Level value 5');
    expect(w.sent).toContain('go depth 6 movetime 5000');
    w.emit('bestmove d2d4');
    expect(await movePromise).toBe('d2d4');
    expect(w.sent.at(-1)).toBe('setoption name Skill Level value 20');
  });

  it('handles abort for queued and active analyseOnce requests', async () => {
    const ac1 = new AbortController();
    const ac2 = new AbortController();

    const p1 = analyseOnce(START_FEN, { depth: 10, multipv: 1, signal: ac1.signal });
    const p2 = analyseOnce(AFTER_E4_FEN, { depth: 10, multipv: 1, signal: ac2.signal });

    const w = FakeWorker.instances[0]!;
    w.handshake();
    expect(w.sent).toContain(`position fen ${START_FEN}`);

    // Abort queued request before it starts.
    ac2.abort();
    await expect(p2).rejects.toMatchObject({ name: 'AbortError' });

    // Abort active request while running; worker stops and waits for bestmove.
    ac1.abort();
    await expect(p1).rejects.toMatchObject({ name: 'AbortError' });
    expect(w.sent).toContain('stop');

    const p3 = analyseOnce(AFTER_E4_FEN, { depth: 8, multipv: 1 });
    // Still waiting for bestmove before starting p3.
    expect(w.sent.filter((c) => c === `position fen ${AFTER_E4_FEN}`)).toHaveLength(0);

    w.emit('info depth 10 score cp 99 pv g1f3');
    w.emit('bestmove e2e4');
    expect(w.sent).toContain(`position fen ${AFTER_E4_FEN}`);
    w.emit('info depth 8 score cp 40 pv e7e5');
    w.emit('bestmove e7e5');
    const res = await p3;
    expect(res[0]?.pv).toEqual(['e5']);
    expect(res[0]?.cp).toBe(-40);
  });

  it('discards stale output and waits for bestmove when position changes', async () => {
    const states: EngineState[] = [];
    subscribeEngine('sub1', START_FEN, { enabled: true, multipv: 1 }, (s) => states.push(s));
    const w = FakeWorker.instances[0]!;
    w.handshake();

    expect(w.sent).toContain(`position fen ${START_FEN}`);
    expect(w.sent).toContain('go infinite');

    subscribeEngine('sub1', AFTER_E4_FEN, { enabled: true, multipv: 1 }, (s) => states.push(s));
    expect(w.sent).toContain('stop');
    // Must not start new position before bestmove arrives.
    expect(w.sent.some((c) => c === `position fen ${AFTER_E4_FEN}`)).toBe(false);

    // Late info from old position must be ignored.
    w.emit('info depth 9 score cp 123 pv e2e4');
    expect(states.at(-1)?.lines).toEqual([]);

    w.emit('bestmove e2e4');
    expect(w.sent).toContain(`position fen ${AFTER_E4_FEN}`);

    w.emit('info depth 7 score cp 20 pv e7e5');
    expect(states.at(-1)?.lines[0]?.pv).toEqual(['e5']);
    expect(states.at(-1)?.lines[0]?.cp).toBe(-20);
    unsubscribeEngine('sub1');
  });

  it('pre-empts continuous analysis for a one-off request and resumes afterwards', async () => {
    const states: EngineState[] = [];
    subscribeEngine('sub1', START_FEN, { enabled: true, multipv: 2 }, (s) => states.push(s));
    const w = FakeWorker.instances[0]!;
    w.handshake();
    w.emit('info depth 6 multipv 1 score cp 25 pv e2e4');
    const goCountBefore = w.sent.filter((c) => c === 'go infinite').length;
    expect(goCountBefore).toBe(1);

    const oncePromise = analyseOnce(AFTER_E4_FEN, { depth: 8, multipv: 1 });
    expect(w.sent).toContain('stop');
    expect(w.sent.filter((c) => c === `position fen ${AFTER_E4_FEN}`)).toHaveLength(0);

    // Bestmove for pre-empted continuous search triggers one-off request.
    w.emit('bestmove e2e4');
    expect(w.sent).toContain(`position fen ${AFTER_E4_FEN}`);
    expect(w.sent).toContain('setoption name MultiPV value 1');

    // Output from one-off must not leak into continuous sub.
    w.emit('info depth 8 multipv 1 score cp 50 pv e7e5');
    expect(states.every((s) => s.lines.every((l) => l.pv[0] !== 'e5'))).toBe(true);

    w.emit('bestmove e7e5');
    const onceRes = await oncePromise;
    expect(onceRes[0]?.pv).toEqual(['e5']);

    // Continuous search resumes automatically.
    const goCountAfter = w.sent.filter((c) => c === 'go infinite').length;
    expect(goCountAfter).toBe(2);
    expect(w.sent.at(-2)).toBe(`position fen ${START_FEN}`);
    unsubscribeEngine('sub1');
  });

  it('stops at a depth, and changing the limit keeps what was found', () => {
    const states: EngineState[] = [];
    const ask = (opts: { depth?: number; seconds?: number }) => subscribeEngine('sub1', START_FEN, { enabled: true, multipv: 1, ...opts }, (s) => states.push(s));
    ask({ depth: 18 });
    const w = FakeWorker.instances[0]!;
    w.handshake();
    const searches = () => w.sent.filter((c) => c.startsWith('go '));
    expect(searches()).toEqual(['go depth 18']);
    w.emit('info depth 18 score cp 30 pv e2e4');
    w.emit('bestmove e2e4');
    expect(states.at(-1)).toMatchObject({ status: 'done', depth: 18 });

    // Deeper: goes on at once, and the first shallow answers don't replace the deep one.
    ask({ depth: 22 });
    expect(searches()).toEqual(['go depth 18', 'go depth 22']);
    expect(states.at(-1)).toMatchObject({ status: 'thinking', depth: 18, lines: [{ cp: 30 }] });
    w.emit('info depth 3 score cp 99 pv d2d4');
    w.emit('info depth 20 score cp 25 pv e2e4');
    ask({ depth: 22 });
    expect(states.every((s) => s.lines.every((l) => l.cp !== 99))).toBe(true);

    // Less than what is there already: done without another search.
    ask({ depth: 18 });
    expect(states.at(-1)).toMatchObject({ status: 'done', depth: 20, lines: [{ cp: 25 }] });
    expect(w.sent.at(-1)).toBe('stop');
    w.emit('bestmove e2e4');
    expect(searches()).toHaveLength(2);

    ask({ seconds: 30 });
    expect(searches().at(-1)).toBe('go movetime 30000');
    unsubscribeEngine('sub1');
  });

  it('recovers from worker crash and restarts on retry', async () => {
    const states: EngineState[] = [];
    subscribeEngine('sub1', START_FEN, { enabled: true, multipv: 1 }, (s) => states.push(s));
    const w1 = FakeWorker.instances[0]!;
    w1.handshake();
    w1.crash('Out of memory');

    expect(w1.terminated).toBe(true);
    expect(states.at(-1)?.status).toBe('error');
    expect(states.at(-1)?.error).toMatch(/stopped unexpectedly/i);

    retryEngine();
    expect(FakeWorker.instances).toHaveLength(2);
    const w2 = FakeWorker.instances[1]!;
    w2.handshake();
    w2.emit('info depth 5 score cp 15 pv d2d4');
    expect(states.at(-1)?.status).toBe('thinking');
    expect(states.at(-1)?.lines[0]?.pv).toEqual(['d4']);
    unsubscribeEngine('sub1');
  });
});

describe('an engine that does not start', () => {
  const states: EngineState[] = [];
  const ask = () => { states.length = 0; subscribeEngine('start', START_FEN, { enabled: true }, (s) => states.push(s)); };
  beforeEach(() => { vi.useFakeTimers(); FakeWorker.instances = []; vi.stubGlobal('Worker', FakeWorker); });
  afterEach(() => { unsubscribeEngine('start'); __resetEngineForTests(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('is reported when its file cannot be had, and starts on a retry', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    ask();
    await vi.advanceTimersByTimeAsync(7000);
    expect(states.at(-1)).toMatchObject({ status: 'error', error: expect.stringContaining('could not be downloaded') });
    retryEngine();
    FakeWorker.instances.at(-1)!.handshake();
    expect(states.at(-1)?.status).toBe('thinking');
  });

  it('gets time while its file is still on the way', async () => {
    let arrive = (_: Response) => {};
    vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => { arrive = resolve; }));
    ask();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(states.at(-1)?.status).toBe('loading');
    arrive(new Response('wasm'));
    await vi.advanceTimersByTimeAsync(5000);
    FakeWorker.instances.at(-1)!.handshake();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(states.at(-1)?.status).toBe('thinking');
  });

  it('is replaced by the one for a single core, and reported when that one stays silent too', async () => {
    vi.stubGlobal('crossOriginIsolated', true);
    vi.stubGlobal('fetch', async () => new Response('wasm'));
    ask();
    expect(FakeWorker.instances.map((w) => w.url)).toEqual(['/engine/lite.js']);
    await vi.advanceTimersByTimeAsync(22_000);
    expect(FakeWorker.instances.map((w) => w.url)).toEqual(['/engine/lite.js', '/engine/lite-single.js']);
    expect(states.at(-1)?.status).toBe('loading');
    await vi.advanceTimersByTimeAsync(22_000);
    expect(states.at(-1)).toMatchObject({ status: 'error', error: expect.stringContaining('does not start in this browser') });
  });
});
