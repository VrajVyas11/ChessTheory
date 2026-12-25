import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addLine, createRepertoire, linesOf } from '@/domain/tree';
import type { Trainer } from './useTrainer';
import { useReplay } from './useReplay';

vi.mock('@/board', () => ({ playSound: vi.fn() }));
const { rep } = addLine(createRepertoire({ id: 'a', name: 'A', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6']);
const line = linesOf(rep)[0]!;
const run = { line, startAt: 3, graded: new Set<string>(), guided: false };
const trainer = (over: Partial<Trainer> = {}) => ({ phase: 'recall', run, queue: [run], at: 3, hint: 0, ourTurn: true, landing: false, miss: null, lineDone: false, ...over }) as unknown as Trainer;
const setup = (t = trainer()) => renderHook(({ t }) => useReplay(rep, t, false), { initialProps: { t } });
const tick = () => act(() => { vi.runOnlyPendingTimers(); });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());

it('plays the moves before the question and ends on it', () => {
  const { result } = setup();
  expect(result.current).toMatchObject({ shown: true, ready: true, now: null });
  act(() => result.current.toggle());
  const seen = [];
  while (result.current.now) { seen.push(result.current.now.node.san); tick(); }
  expect(seen).toEqual(['', 'e4', 'd6']);
  tick();
  expect(result.current.now).toBeNull();
});

it('goes back to the question on a second press, a hint or a new question', () => {
  const { result, rerender } = setup();
  act(() => result.current.toggle());
  act(() => result.current.toggle());
  expect(result.current.now).toBeNull();
  act(() => result.current.toggle());
  rerender({ t: trainer({ hint: 1 }) });
  expect(result.current.now).toBeNull();
  rerender({ t: trainer() });
  act(() => result.current.toggle());
  rerender({ t: trainer({ at: 2, ourTurn: false }) });
  rerender({ t: trainer() });
  expect(result.current.now).toBeNull();
});

it('keeps its place but waits while the opponent replies, and stays away from lessons that show the moves', () => {
  expect(setup(trainer({ landing: true })).result.current).toMatchObject({ shown: true, ready: false });
  expect(setup(trainer({ at: 0 })).result.current).toMatchObject({ shown: true, ready: false });
  expect(setup(trainer({ run: { ...run, guided: true } })).result.current.shown).toBe(false);
});
