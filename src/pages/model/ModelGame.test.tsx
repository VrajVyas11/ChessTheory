import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EngineLine } from '@/analysis';
import { gameKey, useModelGames, type ModelGame as Game } from '@/modelgames';
import ModelGame from './ModelGame';

const mocks = vi.hoisted(() => ({ analyseOnce: vi.fn(), games: [] as Game[] }));
vi.mock('@/analysis', () => ({ analyseOnce: mocks.analyseOnce }));
vi.mock('@/modelgames', async (original) => ({ ...await original<object>(), loadModelGames: async () => mocks.games }));

// White finds Bc4, Qh5 and Qxf7.
const game = (id: string): Game => ({ id, white: 'Ann Example', black: 'Bob Example', year: 1990, event: 'Test Open', result: '1-0', start: 2, moves: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'] });
const scores = (cp: (fen: string) => number) => mocks.analyseOnce.mockImplementation(async (fen: string): Promise<EngineLine[]> => [{ multipv: 1, cp: cp(fen), mate: null, depth: 14, pv: [], uci: [] }]);

beforeEach(() => {
  vi.useFakeTimers();
  mocks.games = [game('one'), game('two')];
  mocks.analyseOnce.mockReset();
  scores(() => 30);
  useModelGames.setState({ ready: true, best: {}, hydrate: async () => undefined });
});
afterEach(() => vi.useRealTimers());
const wait = (ms = 600) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const move = async (...squares: string[]) => {
  squares.forEach((name) => {
    const square = document.querySelector<HTMLElement>(`[data-square="${name}"]`)!;
    act(() => square.focus());
    fireEvent.keyDown(square, { key: 'Enter' });
  });
  await wait();
};
const open = async () => {
  render(<StrictMode><MemoryRouter initialEntries={['/model/italian/one']}><Routes><Route path="/model/:opening/:game" element={<ModelGame />} /></Routes></MemoryRouter></StrictMode>);
  await wait();
};
const click = async (name: string | RegExp) => { act(() => screen.getByRole('button', { name }).click()); await wait(); };
const heading = (name: string | RegExp) => expect(screen.getByRole('heading', { name })).toBeInTheDocument();

it('plays the other side by itself, counts the moves found and keeps the result', async () => {
  await open();
  heading('Ann Example v Bob Example');
  await move('f1', 'c4');
  expect(screen.getByText('1 of 1 found so far.')).toBeInTheDocument();
  await move('d1', 'h5');
  await move('h5', 'f7');
  heading('You found 3 of 3 moves');
  expect(screen.getByRole('link', { name: /Next game/ })).toHaveAttribute('href', '/model/italian/two');
  expect(useModelGames.getState().best[gameKey('italian', 'one')]).toEqual({ found: 3, good: 0, of: 3 });
});

it('compares another move, shows the one of the game and goes on with it', async () => {
  scores((fen) => (fen.includes('2B1P2P') ? -40 : 60));
  await open();
  await move('g1', 'f3');
  heading('Nf3 is as good');
  expect(screen.getByText('2.Bc4')).toBeInTheDocument();
  await click(/Go on/);
  await move('h2', 'h4');
  heading('h4 is a little weaker');
  await click(/Go on/);
  await click('Hint');
  expect(screen.getByText(/Move the queen on h5/)).toBeInTheDocument();
  await move('h5', 'f7');
  heading('You found 0 of 3 moves');
  expect(screen.getByRole('button', { name: /3.Qh5.*h4 is a little weaker, about 1.0 pawns/ })).toBeInTheDocument();
});

it('looks back without losing its place, and skips a move', async () => {
  await open();
  await click('Skip this move');
  await click('Previous move');
  heading('After 2.Bc4');
  await click('Back to the game');
  heading('White to move');
  expect(screen.getByText('0 of 1 found so far.')).toBeInTheDocument();
});

it('works without Stockfish: only the exact moves count, and it says so', async () => {
  mocks.analyseOnce.mockRejectedValue(new Error('offline'));
  await open();
  expect(screen.getByText(/only the exact moves of the game count/)).toBeInTheDocument();
  await move('g1', 'f3');
  heading('Nf3 was not the move');
  await click(/Go on/);
  await move('d1', 'h5');
  await move('h5', 'f7');
  heading('You found 2 of 3 moves');
});
