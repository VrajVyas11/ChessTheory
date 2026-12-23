import { act, render, renderHook, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Evaluation } from '@/games/evaluator';
import { START_FEN } from '@/domain/chess';
import { makeGame, makeReview } from '@/games/testkit';
import { Study } from './Study';
import { useRetry } from './useRetry';

const engine = vi.hoisted(() => ({ answer: null as Evaluation | null }));
vi.mock('@/analysis', () => ({
  EvalBar: () => null,
  analyseOnce: async () => [engine.answer],
  // Reports a new depth eight times a second, as the real one does while it thinks.
  useEngine: () => {
    const [depth, set] = useState(0);
    useEffect(() => { const t = setInterval(() => set((d) => d + 1), 125); return () => clearInterval(t); }, []);
    return { status: 'thinking', depth, lines: [] };
  },
}));
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('plays the moves by itself while the engine keeps reporting', () => {
  const game = makeGame('e4 e5 Nf3 Nc6 Bc4 Bc5');
  const review = makeReview(game);
  const seen: number[] = [];
  function Page() {
    const [at, setAt] = useState(1);
    return <Study game={game} review={review} at={at} onJump={(ply) => { seen.push(ply); setAt(ply); }} steps={null} onSteps={() => {}} onSummary={() => {}} />;
  }
  render(<MemoryRouter><Page /></MemoryRouter>);
  act(() => screen.getByRole('button', { name: 'Play the moves' }).click());
  for (let i = 0; i < 80; i++) act(() => { vi.advanceTimersByTime(125); });
  expect(seen).toEqual([2, 3, 4, 5, 6]);
});

it.each([
  ['a move that only wins a lot', 'miss', { cp: 1500, mate: null }, 'wrong'],
  ['another mate', 'miss', { cp: 10000, mate: 4 }, 'right'],
  ['a mate for the other side', 'miss', { cp: -10000, mate: -2 }, 'wrong'],
  ['a good move where no mate was missed', 'mistake', { cp: 1500, mate: null }, 'right'],
] as const)('retrying a missed chance: %s', async (_name, cls, answer, state) => {
  engine.answer = { depth: 18, line: [], ...answer };
  const move = makeReview(makeGame('e4 e5 Nf3 Nc6'), { 1: { cls, before: cls === 'miss' ? 10000 : 1500, after: 300, best: { uci: 'e2e4', san: 'e4', line: ['e4'] } } }).moves[0]!;
  const { result } = renderHook(() => useRetry());
  act(() => result.current.begin(move, START_FEN));
  await act(async () => { result.current.attempt('g1f3', 'a2a3'); });
  expect(result.current.retry?.state).toBe(state);
});
