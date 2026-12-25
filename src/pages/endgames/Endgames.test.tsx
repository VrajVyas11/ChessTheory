import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import type { EngineLine } from '@/analysis';
import { ENDGAMES, useEndgames } from '@/endgames';
import { db } from '@/store/db';
import Endgames from './Endgames';

const engine = vi.hoisted(() => ({ answers: [] as { cp: number; uci: string }[] }));
vi.mock('@/analysis', async (original) => ({
  ...await original<object>(),
  analyseOnce: async (): Promise<EngineLine[]> => {
    const next = engine.answers.shift();
    if (!next) throw new Error('No engine');
    return [{ multipv: 1, cp: next.cp, mate: null, depth: 22, pv: [], uci: [next.uci] }];
  },
}));

beforeEach(async () => { engine.answers = []; await db.kv.clear(); useEndgames.setState({ progress: { solved: [] } }); });
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><Endgames /></MemoryRouter>);
const move = (...squares: string[]) => squares.forEach((name) => {
  const square = document.querySelector<HTMLElement>(`[data-square="${name}"]`)!;
  act(() => square.focus());
  fireEvent.keyDown(square, { key: 'Enter' });
});

it('lists every endgame with its goal, and the way to the endgame puzzles', () => {
  open('/endgames');
  expect(screen.getAllByRole('link', { name: /to move and (win|draw)/ })).toHaveLength(ENDGAMES.length);
  expect(screen.getByRole('link', { name: /Endgame puzzles/ })).toHaveAttribute('href', '/puzzles?theme=endgame');
});

it('says when the win is gone, takes the move back and goes on to the goal', async () => {
  open('/endgames?position=opposition');
  engine.answers = [{ cp: 0, uci: 'c8b8' }];
  move('c5', 'c6');
  expect(await screen.findByRole('heading', { name: 'The win is gone' })).toBeInTheDocument();
  expect(useEndgames.getState().progress.solved).toEqual([]);
  act(() => screen.getAllByRole('button', { name: 'Take back' })[0]!.click());
  expect(screen.getByRole('heading', { name: 'Your move' })).toBeInTheDocument();
  engine.answers = [{ cp: 900, uci: 'c8d8' }];
  move('b6', 'c6');
  await vi.waitFor(() => expect(screen.getByRole('heading', { name: 'Your move' })).toBeInTheDocument());
  expect(screen.getByText('Kd8')).toBeInTheDocument();
});

it('remembers a draw that was held', async () => {
  open('/endgames?position=queen-against-bishop-pawn');
  engine.answers = [{ cp: 0, uci: 'b3c2' }];
  move('b1', 'a1');
  expect(await screen.findByRole('heading', { name: 'Stalemate' })).toBeInTheDocument();
  expect(useEndgames.getState().progress.solved).toEqual(['queen-against-bishop-pawn']);
  expect(screen.getByRole('link', { name: /Next endgame/ })).toHaveAttribute('href', '/endgames?position=lucena');
});

it('offers another try when the engine does not answer', async () => {
  open('/endgames?position=lucena');
  move('c1', 'd1');
  expect(await screen.findByRole('heading', { name: /didn’t answer/ })).toBeInTheDocument();
  engine.answers = [{ cp: 600, uci: 'd8e7' }];
  act(() => screen.getByRole('button', { name: 'Try again' }).click());
  expect(await screen.findByRole('heading', { name: 'Your move' })).toBeInTheDocument();
});
