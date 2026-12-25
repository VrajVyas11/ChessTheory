import { StrictMode, type PropsWithChildren } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLine, createRepertoire, linesOf, positionIndex, removeNode } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import { lessonRuns, lineRun } from '@/train';
import { initTrainer, nextUp, reduceTrainer, useTrainer } from './useTrainer';

const { grade } = vi.hoisted(() => ({ grade: vi.fn() }));
vi.mock('@/store', () => ({ getIndex: positionIndex, useStore: (select: (s: { grade: typeof grade }) => unknown) => select({ grade }) }));
vi.mock('@/board', () => ({ playSound: vi.fn() }));
const wrapper = ({ children }: PropsWithChildren) => <StrictMode>{children}</StrictMode>;
const fixture = (color: 'white' | 'black' = 'black') => addLine(createRepertoire({ id: 'test', name: '', color }), 'root', ['e4', 'd6', 'd4', 'Nf6']).rep;
const setup = (guided = false, color: 'white' | 'black' = 'black') => {
  const rep = fixture(color);
  const runs = [lineRun(rep, linesOf(rep)[0]!, guided, {})];
  return { rep, ...renderHook(() => useTrainer(rep, runs), { wrapper }) };
};
const tick = () => act(() => { vi.runOnlyPendingTimers(); });

beforeEach(() => { vi.useFakeTimers(); grade.mockClear(); });
afterEach(() => vi.useRealTimers());
describe('trainer reducer', () => {
  it('handles empty sessions and switches guided runs to recall', () => {
    expect(initTrainer([]).finished).toBe(true);
    const rep = fixture();
    const run = lineRun(rep, linesOf(rep)[0]!, true, {});
    let s = initTrainer([run]);
    s = reduceTrainer(s, { type: 'end-run' });
    expect(s.phase).toBe('recall');
    expect(s.at).toBe(0);
    expect(reduceTrainer(s, { type: 'end-run' }).finished).toBe(true);
  });
  it('reasks a missed decision after its preceding move and never schedules a third pass', () => {
    const rep = fixture();
    const run = lineRun(rep, linesOf(rep)[0]!, false, {});
    const decision = run.line.decisions[1]!;
    let s = initTrainer([run]);
    s = reduceTrainer(s, { type: 'miss', decision, miss: { verdict: { kind: 'off-book', san: 'a6', uci: 'a7a6' }, uci: 'a7a6', fen: '' } });
    s = reduceTrainer(s, { type: 'end-run' });
    expect(s.at).toBe(2);
    expect(s.queue[1]!.graded.size).toBe(0);
    s = reduceTrainer(s, { type: 'miss', decision, miss: { verdict: { kind: 'off-book', san: 'a6', uci: 'a7a6' }, uci: 'a7a6', fen: '' } });
    expect(reduceTrainer(s, { type: 'end-run' }).finished).toBe(true);
  });
});
describe('steps', () => {
  const two = () => {
    const rep = addLine(fixture(), 'root', ['e4', 'd6', 'Nc3', 'g6']).rep;
    const runs = lessonRuns(rep, linesOf(rep), {}, 3);
    return { rep, runs, a: runs[0]!, b: runs[1]! };
  };
  const off = { verdict: { kind: 'off-book' as const, san: 'a6', uci: 'a7a6' }, uci: 'a7a6', fen: '' };
  const toEnd = (s: ReturnType<typeof initTrainer>) => {
    while (s.at < s.queue[s.run]!.line.nodeIds.length) s = reduceTrainer(s, { type: 'advance' });
    return s;
  };

  it('goes from seeing to recalling to done, then to the next line and the results', () => {
    const { runs, a, b } = two();
    let s = toEnd(initTrainer(runs));
    expect(s).toMatchObject({ phase: 'guide', run: 0, completed: [] });
    expect(nextUp(s)).toEqual({ kind: 'recall' });
    s = toEnd(reduceTrainer(s, { type: 'end-run' }));
    expect(s).toMatchObject({ phase: 'recall', run: 0, completed: [a.line.id] });
    expect(nextUp(s)).toEqual({ kind: 'line', run: b });
    s = reduceTrainer(s, { type: 'end-run' });
    expect(s).toMatchObject({ phase: 'guide', run: 1 });
    s = toEnd(reduceTrainer(toEnd(s), { type: 'end-run' }));
    expect(nextUp(s)).toEqual({ kind: 'end' });
    expect(reduceTrainer(s, { type: 'end-run' })).toMatchObject({ finished: true, completed: [a.line.id, b.line.id] });
  });

  it('takes every lesson from the first move, and starts other passes one move early', () => {
    const { runs, b } = two();
    expect(initTrainer(runs).at).toBe(0);
    expect(b.startAt).toBe(3);
    const s = initTrainer([b]);
    expect(s.at).toBe(0);
    expect(reduceTrainer(toEnd(s), { type: 'end-run' })).toMatchObject({ phase: 'recall', at: 0 });
    // So the opponent's move is seen being played.
    expect(initTrainer([{ ...b, guided: false }]).at).toBe(2);
  });

  it('repeats a line without asking its missed moves again once they are right', () => {
    const { runs, a } = two();
    let s = reduceTrainer(initTrainer(runs), { type: 'end-run' });
    s = toEnd(reduceTrainer(s, { type: 'miss', decision: a.line.decisions[0]!, miss: off }));
    expect(nextUp(s).kind).toBe('line');
    expect(reduceTrainer(s, { type: 'end-run' }).queue).toHaveLength(3);
    s = reduceTrainer(s, { type: 'go', phase: 'guide' });
    expect(s).toMatchObject({ phase: 'guide', run: 0, at: 0, completed: [a.line.id] });
    s = toEnd(reduceTrainer(toEnd(s), { type: 'end-run' }));
    expect(reduceTrainer(s, { type: 'end-run' }).queue).toHaveLength(2);
  });

  it('comes back to missed moves after the last line', () => {
    const { a } = two();
    let s = reduceTrainer(initTrainer([a]), { type: 'end-run' });
    s = toEnd(reduceTrainer(s, { type: 'miss', decision: a.line.decisions[0]!, miss: off }));
    expect(nextUp(s)).toMatchObject({ kind: 'missed', run: { line: a.line } });
    s = toEnd(reduceTrainer(s, { type: 'end-run' }));
    expect(nextUp(s)).toEqual({ kind: 'end' });
  });

  it('finishes early and keeps what was done', () => {
    const { runs, a } = two();
    let s = toEnd(reduceTrainer(initTrainer(runs), { type: 'end-run' }));
    s = reduceTrainer(reduceTrainer(s, { type: 'answered', decision: a.line.decisions[0]!, clean: true }), { type: 'finish' });
    expect(s).toMatchObject({ finished: true, completed: [a.line.id], score: { right: 1 } });
  });
});
describe('useTrainer', () => {
  it('takes a review and weak spots from move 1 when the session is whole', () => {
    const rep = addLine(createRepertoire({ id: 'whole', name: '', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6']).rep;
    const line = linesOf(rep)[0]!;
    const last = line.decisions.at(-1)!;
    const asks = (why?: ReadonlyMap<string, string>) => {
      const { result, unmount } = renderHook(() => useTrainer(rep, [{ line, startAt: 5, graded: new Set([last]), guided: false, whole: true, why }]), { wrapper });
      expect(result.current.at).toBe(0);
      const asked: string[] = [];
      while (!result.current.lineDone) {
        tick();
        if (!result.current.ourTurn) continue;
        asked.push(result.current.expected!.san);
        act(() => result.current.onMove(result.current.expected!.uci));
      }
      unmount();
      return asked;
    };
    expect(asks()).toEqual(['d6', 'Nf6', 'g6']);
    // Between weak spots the learner's moves are played on the board.
    expect(asks(new Map([[last, 'Missed before.']]))).toEqual(['g6']);
  });

  it('lets the learner play every move of a new line, also the ones an earlier line had', () => {
    const rep = addLine(createRepertoire({ id: 'known', name: '', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6']).rep;
    const line = linesOf(rep)[0]!;
    const { result } = renderHook(() => useTrainer(rep, [{ line, startAt: 5, graded: new Set([line.decisions.at(-1)!]), guided: true }]), { wrapper });
    for (const phase of ['guide', 'recall'] as const) {
      act(() => result.current.go(phase));
      expect(result.current.at).toBe(0);
      const asked: string[] = [];
      while (!result.current.lineDone) {
        tick();
        if (!result.current.ourTurn) continue;
        asked.push(result.current.expected!.san);
        act(() => result.current.onMove(result.current.expected!.uci));
      }
      expect(asked).toEqual(['d6', 'Nf6', 'g6']);
    }
  });

  it('still counts a wrong move after going back to see the moves, and keeps grades already given', () => {
    const { result } = setup(true);
    act(() => result.current.go('recall'));
    tick();
    act(() => result.current.onMove('d7d6'));
    expect(grade.mock.calls.map((c) => c[2])).toEqual(['good']);
    tick();
    act(() => result.current.onMove('a7a6'));
    act(() => result.current.go('guide'));
    expect(result.current).toMatchObject({ phase: 'guide', at: 0, miss: null });
    act(() => result.current.go('recall'));
    tick();
    act(() => result.current.onMove('d7d6'));
    tick();
    act(() => result.current.onMove('g8f6'));
    expect(grade.mock.calls.map((c) => c[2])).toEqual(['good', 'again']);
    expect(result.current.score).toMatchObject({ right: 1, wrong: 1 });
  });
  it('counts looking the moves up in the middle of a line as a hint', () => {
    const { result } = setup(true);
    act(() => result.current.go('recall'));
    tick();
    act(() => result.current.go('guide'));
    act(() => result.current.go('recall'));
    tick();
    act(() => result.current.onMove('d7d6'));
    tick();
    act(() => result.current.onMove('g8f6'));
    expect(grade.mock.calls.map((c) => c[2])).toEqual(['hard', 'good']);
  });
  it('lets the opponent move first again when a step is started over on its first move', () => {
    const { result } = setup(true);
    tick();
    expect(result.current).toMatchObject({ at: 1, landing: true });
    act(() => vi.advanceTimersByTime(600));
    expect(result.current.landing).toBe(false);
    act(() => result.current.go('guide'));
    expect(result.current).toMatchObject({ at: 0, ourTurn: false });
    tick();
    expect(result.current).toMatchObject({ at: 1, landing: true });
  });
  it('guides first, then recalls and grades each decision once', () => {
    const { result } = setup(true);
    tick();
    expect(result.current.ourTurn).toBe(true);
    act(() => result.current.onMove('d7d6'));
    tick();
    act(() => result.current.onMove('g8f6'));
    expect(result.current.lineDone).toBe(true);
    expect(grade).not.toHaveBeenCalled();
    act(() => result.current.endRun());
    expect(result.current.phase).toBe('recall');
    tick();
    act(() => result.current.onMove('d7d6'));
    tick();
    act(() => result.current.onMove('g8f6'));
    expect(grade).toHaveBeenCalledTimes(2);
    act(() => result.current.endRun());
    expect(result.current.finished).toBe(true);
    expect(result.current.score).toMatchObject({ right: 2, wrong: 0 });
  });
  it('grades hints hard and errors again, reasks misses without another grade', () => {
    const { result } = setup();
    tick();
    act(() => result.current.giveHint());
    act(() => result.current.onMove('d7d6'));
    expect(grade.mock.calls[0]![2]).toBe('hard');
    tick();
    act(() => result.current.onMove('a7a6'));
    expect(result.current.miss?.verdict.kind).toBe('off-book');
    act(() => result.current.retry());
    act(() => result.current.onMove('g8f6'));
    expect(grade.mock.calls[1]![2]).toBe('again');
    act(() => result.current.endRun());
    expect(result.current.at).toBe(2);
    tick();
    act(() => result.current.onMove('g8f6'));
    act(() => result.current.endRun());
    expect(result.current.finished).toBe(true);
    expect(grade).toHaveBeenCalledTimes(2);
  });
  it('counts a wrong move at once, so that leaving does not lose it', () => {
    const { result, unmount } = setup();
    tick();
    act(() => result.current.onMove('a7a6'));
    expect(grade.mock.calls.map((c) => c[2])).toEqual(['again']);
    expect(result.current.score).toMatchObject({ right: 0, wrong: 1 });
    act(() => result.current.retry());
    act(() => result.current.onMove('b7b6'));
    unmount();
    expect(grade).toHaveBeenCalledTimes(1);
  });
  it('does not count a sound move that the repertoire answers differently', () => {
    const made = fixture();
    const first = made.nodes.root!.children[0]!;
    const rep = { ...made, nodes: { ...made.nodes, [first]: { ...made.nodes[first]!, alts: ['c5'] } } };
    const { result } = renderHook(() => useTrainer(rep, [lineRun(rep, linesOf(rep)[0]!, false, {})]), { wrapper });
    tick();
    act(() => result.current.onMove('c7c5'));
    expect(result.current.miss?.verdict.kind).toBe('alternative');
    act(() => result.current.retry());
    act(() => result.current.onMove('d7d6'));
    expect(grade.mock.calls.map((c) => c[2])).toEqual(['good']);
    expect(result.current.wrong).toEqual([]);
  });
  const partly = (answer: (t: ReturnType<typeof useTrainer>) => void) => {
    const rep = fixture();
    const line = linesOf(rep)[0]!;
    const { result } = renderHook(() => useTrainer(rep, [{ line, startAt: 0, graded: new Set([line.decisions[1]!]), guided: false }]), { wrapper });
    tick();
    act(() => answer(result.current));
    return { result, line };
  };
  it('counts a mistake on the way to the due move, and asks for it again', () => {
    const { result, line } = partly((t) => t.onMove('a7a6'));
    expect(grade.mock.calls.map((c) => [c[1], c[2]])).toEqual([[line.decisions[0], 'again']]);
    act(() => result.current.retry());
    act(() => result.current.onMove('d7d6'));
    tick();
    act(() => result.current.onMove('g8f6'));
    expect(result.current.score).toMatchObject({ right: 1, wrong: 1 });
    expect(result.current.next.kind).toBe('missed');
  });
  it('counts help on the way, and leaves an easy move there uncounted', () => {
    partly((t) => t.onMove('d7d6'));
    expect(grade).not.toHaveBeenCalled();
    const { result } = partly((t) => t.giveHint());
    act(() => result.current.onMove('d7d6'));
    expect(grade.mock.calls.map((c) => c[2])).toEqual(['hard']);
  });
  it('plays the moves between two weak spots by itself', () => {
    const rep = addLine(createRepertoire({ id: 'w', name: '', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6']).rep;
    const line = linesOf(rep)[0]!;
    const asked = [line.decisions[0]!, line.decisions[2]!];
    const { result } = renderHook(() => useTrainer(rep, [{ line, startAt: 1, graded: new Set(asked), guided: false, why: new Map(asked.map((d) => [d, 'x'])) }]), { wrapper });
    tick();
    act(() => result.current.onMove('d7d6'));
    expect(result.current.passing).toBe(false);
    tick();
    expect(result.current).toMatchObject({ at: 3, ourTurn: false, passing: true });
    tick();
    expect(result.current).toMatchObject({ at: 4, passing: true });
    tick();
    expect(result.current).toMatchObject({ at: 5, ourTurn: true, passing: false });
    act(() => result.current.onMove('g7g6'));
    expect(result.current.lineDone).toBe(true);
    expect(grade.mock.calls.map((c) => c[1])).toEqual(asked);
  });
  it('counts a look at the engine as help without showing a hint', () => {
    const { result } = setup();
    tick();
    act(() => { result.current.markHelped(result.current.node.id); result.current.markHelped(result.current.node.id); });
    expect(result.current).toMatchObject({ hint: 0, miss: null, at: 1 });
    expect(result.current.helped).toHaveLength(1);
    act(() => result.current.onMove('d7d6'));
    expect(grade.mock.calls.map((c) => c[2])).toEqual(['hard']);
  });
  it('starts with White, prevents duplicate callbacks and cancels opponent timers on unmount', () => {
    const { result, unmount } = setup(false, 'white');
    expect(result.current.node.parentId).toBeNull();
    act(() => { result.current.onMove('e2e4'); result.current.onMove('e2e4'); });
    expect(result.current.at).toBe(1);
    expect(grade).toHaveBeenCalledTimes(1);
    tick();
    expect(result.current.at).toBe(2);
    act(() => result.current.onMove('d2d4'));
    unmount();
    tick();
    expect(grade).toHaveBeenCalledTimes(2);
  });
  it('retains the planned repertoire when edited during a session', () => {
    const rep = fixture();
    const runs = [lineRun(rep, linesOf(rep)[0]!, false, {})];
    const { result, rerender } = renderHook(({ current }: { current: Repertoire }) => useTrainer(current, runs), { initialProps: { current: rep }, wrapper });
    rerender({ current: removeNode(rep, runs[0]!.line.nodeIds[0]!) });
    tick();
    expect(result.current.expected?.san).toBe('d6');
    act(() => result.current.onMove('d7d6'));
    expect(grade).toHaveBeenCalledTimes(1);
  });
  it('does not grade a shared decision again in another run or after restart', () => {
    const rep = fixture();
    const run = lineRun(rep, linesOf(rep)[0]!, false, {});
    const { result } = renderHook(() => useTrainer(rep, [run, run]), { wrapper });
    tick();
    act(() => result.current.onMove('d7d6'));
    act(() => result.current.go('recall'));
    tick();
    act(() => result.current.onMove('d7d6'));
    tick();
    act(() => result.current.onMove('g8f6'));
    act(() => result.current.endRun());
    tick();
    act(() => result.current.onMove('d7d6'));
    expect(grade).toHaveBeenCalledTimes(2);
  });
  it('grades the position being answered when the expected move comes from a transposition', () => {
    const a = addLine(createRepertoire({ id: 'transposed', name: '', color: 'black' }), 'root', ['Nf3', 'Nf6', 'g3', 'g6', 'Bg2', 'Bg7']);
    const b = addLine(a.rep, 'root', ['g3', 'g6', 'Nf3', 'Nf6', 'Bg2']);
    const path = linesOf(b.rep).find((l) => l.id === b.id)!;
    const line = { ...path, nodeIds: [...path.nodeIds, a.id], sans: [...path.sans, 'Bg7'], decisions: [b.id] };
    const run = { line, startAt: 5, graded: new Set([b.id]), guided: false };
    const { result } = renderHook(() => useTrainer(b.rep, [run]), { wrapper });
    tick();
    act(() => result.current.onMove('f8g7'));
    expect(grade).toHaveBeenCalledWith(b.rep, b.id, 'good');
    expect(result.current.lineDone).toBe(true);
  });
});
