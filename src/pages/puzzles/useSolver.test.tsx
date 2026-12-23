import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/puzzles';
import { useSolver } from './useSolver';

// 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#, starting before 2... Nc6.
const puzzle: Puzzle = {
  id: 'x', fen: 'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2', moves: ['b8c6', 'd1h5', 'g8f6', 'h5f7'],
  rating: 900, themes: ['attackingF2F7'], game: '', color: 'white', ours: false,
};
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const wait = () => act(() => { vi.advanceTimersByTime(1000); });

it('plays the opponent\'s moves and counts a clean solve', () => {
  const first = vi.fn();
  const { result } = renderHook(() => useSolver(puzzle, first));
  expect(result.current.phase).toBe('reply');
  wait();
  act(() => result.current.onMove('d1h5'));
  expect(result.current.phase).toBe('reply');
  wait();
  act(() => result.current.onMove('h5f7'));
  expect(result.current).toMatchObject({ phase: 'over', clean: true, at: 4 });
  expect(first.mock.calls).toEqual([[true]]);
});
it('takes a wrong move back and reports the miss once', () => {
  const first = vi.fn();
  const { result } = renderHook(() => useSolver(puzzle, first));
  wait();
  act(() => result.current.onMove('d1g4'));
  expect(result.current.board.feedback).toEqual({ square: 'g4', tone: 'bad' });
  wait();
  expect(result.current).toMatchObject({ phase: 'play', at: 1 });
  act(() => result.current.onMove('d1h5'));
  wait();
  act(() => result.current.onMove('h5f7'));
  expect(result.current).toMatchObject({ phase: 'over', clean: false });
  expect(first.mock.calls).toEqual([[false]]);
});
it('accepts another checkmate', () => {
  const first = vi.fn();
  const { result } = renderHook(() => useSolver({ ...puzzle, moves: ['b8c6', 'd1h5', 'g8f6', 'c4f7'] }, first));
  wait();
  act(() => result.current.onMove('d1h5'));
  wait();
  act(() => result.current.onMove('h5f7'));
  expect(result.current.phase).toBe('over');
  expect(first.mock.calls).toEqual([[true]]);
});
it('marks the piece, then the move, and shows the solution', () => {
  const { result } = renderHook(() => useSolver(puzzle, vi.fn()));
  wait();
  act(() => result.current.hint());
  expect(result.current.board.shapes.marks).toEqual([{ square: 'd1', tone: 'good' }]);
  act(() => result.current.hint());
  expect(result.current.board.shapes.arrows).toEqual([{ from: 'd1', to: 'h5', tone: 'good' }]);
  act(() => result.current.show());
  expect(result.current).toMatchObject({ phase: 'over', shown: true, clean: false });
});
it('goes from the end of a long solution to a shorter puzzle', () => {
  const short: Puzzle = { ...puzzle, id: 'short', moves: puzzle.moves.slice(0, 2) };
  const { result, rerender } = renderHook(({ now }) => useSolver(now, vi.fn()), { initialProps: { now: puzzle } });
  wait();
  act(() => result.current.show());
  expect(result.current.at).toBe(4);
  rerender({ now: short });
  expect(result.current).toMatchObject({ phase: 'reply', at: 0, shown: false, clean: true, hints: 0 });
  expect(result.current.board.fen).toBe(short.fen);
});
