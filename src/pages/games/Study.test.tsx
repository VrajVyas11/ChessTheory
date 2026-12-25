import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Evaluation } from '@/games/evaluator';
import { START_FEN } from '@/domain/chess';
import { useGames } from '@/games';
import { makeGame, makeReview } from '@/games/testkit';
import { Study } from './Study';
import { useRetry } from './useRetry';
import { useStore } from '@/store';

const engine = vi.hoisted(() => ({ answer: null as Evaluation | null, asked: null as { seconds?: number; depth?: number; multipv?: number } | null }));
vi.mock('@/analysis', () => ({
  EvalBar: () => null,
  analyseOnce: async () => [engine.answer],
  // Reports a new depth eight times a second, as the real one does while it thinks.
  useEngine: (_fen: string, asked: { seconds?: number }) => {
    engine.asked = asked;
    const [depth, set] = useState(0);
    useEffect(() => { const t = setInterval(() => set((d) => d + 1), 125); return () => clearInterval(t); }, []);
    return { status: 'thinking', depth, lines: [] };
  },
}));
beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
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

describe('a move that was good but not the best', () => {
  const game = makeGame('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 h3 Be7', { color: 'white' });
  const review = makeReview(game, { 9: { cls: 'good', judgement: 'good', before: 40, after: 10, loss: 3, causes: [], why: '', best: { uci: 'e1g1', san: 'O-O', line: ['O-O', 'Be7', 'Re1', 'b5'] }, reply: { uci: 'f8c5', san: 'Bc5', line: ['Bc5'] } } }, { version: 2 });
  const show = () => render(<MemoryRouter><Study game={game} review={review} at={9} onJump={() => {}} steps={null} onSteps={() => {}} onSummary={() => {}} /></MemoryRouter>);
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  it('hints at the idea first, then names the move and plays its line on the board', () => {
    show();
    expect(screen.getByText(/It was a good moment to castle\. The difference is small, about 0\.3 pawns\./)).toBeInTheDocument();
    expect(screen.queryByText(/O-O/)).toBeNull();
    press('Better move');
    expect(screen.getByText(/O-O brings your king to safety first/)).toBeInTheDocument();
    press('Play the line up to Be7');
    expect(screen.getByRole('heading', { name: 'The line with O-O' })).toBeInTheDocument();
    press('Next move');
    expect(screen.getByRole('button', { name: /Re1/ })).toHaveAttribute('aria-current', 'step');
    press('Back to the game');
    expect(screen.getByRole('heading', { name: 'h3 is a good move' })).toBeInTheDocument();
  });

  it('changes how far the engine looks in place, in step with the settings', () => {
    act(() => useStore.getState().updateSettings({ engineSeconds: 30 }));
    const choose = (box: string, option: string) => { fireEvent.click(screen.getByRole('combobox', { name: box })); fireEvent.click(screen.getByRole('option', { name: option })); };
    const { unmount } = show();
    expect(engine.asked).toMatchObject({ seconds: 30, multipv: 3 });
    choose('How far the engine looks', 'To depth 22');
    choose('Number of engine lines', '1 line');
    expect(engine.asked).toMatchObject({ depth: 22, multipv: 1 });
    expect(engine.asked!.seconds).toBeUndefined();
    expect(useStore.getState().settings.engineSeconds).toBe(30);
    unmount();
    show();
    expect(engine.asked).toMatchObject({ depth: 22, multipv: 1 });
    // A time chosen in Settings counts here too, and a time chosen here is the one in Settings.
    act(() => useStore.getState().updateSettings({ engineSeconds: 10 }));
    expect(engine.asked).toMatchObject({ seconds: 10 });
    expect(engine.asked!.depth).toBeUndefined();
    choose('How far the engine looks', '1 minute');
    expect(useStore.getState().settings.engineSeconds).toBe(60);
  });

  it('reviews the game again on request, not by one press', () => {
    const analyse = vi.fn();
    useGames.setState({ analyse, games: [game] });
    show();
    press('Review again');
    expect(analyse).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: 'Thorough', hidden: true }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Review again', hidden: true }).at(-1)!);
    expect(analyse).toHaveBeenCalledWith([game.id]);
  });
});
