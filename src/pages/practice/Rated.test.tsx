import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { play } from '@/domain/chess';
import { addLine, createRepertoire, positionIndex } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import { useRatings } from '@/ratings';
import Spar from './Spar';

const mocks = vi.hoisted(() => ({ grade: vi.fn(), engineMove: vi.fn(), analyseOnce: vi.fn(), queryDatabase: vi.fn(), rep: null as Repertoire | null }));
vi.mock('@/store', () => ({
  sideName: (side: string) => (side === 'white' ? 'White' : 'Black'), getIndex: positionIndex, useActive: () => mocks.rep, useLevel: () => 4,
  useStore: (select: (s: unknown) => unknown) => select({ grade: mocks.grade, settings: { coordinates: false } }),
}));
vi.mock('@/analysis', () => ({ engineMove: mocks.engineMove, analyseOnce: mocks.analyseOnce, queryDatabase: mocks.queryDatabase, RATING_BANDS: [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500] }));
let move: (uci: string) => void;
vi.mock('@/board', () => ({
  playSound: vi.fn(),
  Board: ({ fen, onMove, movable }: { fen: string; movable: string | null; onMove?: (move: string) => void }) => { move = (uci) => onMove?.(uci); return <div data-testid="board" data-fen={fen} data-movable={movable} />; },
}));

const open = (at = '/spar?mode=rated') => render(<StrictMode><MemoryRouter initialEntries={[at]}><Spar /></MemoryRouter></StrictMode>);
const tick = async (ms = 1000) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const board = () => screen.getByTestId('board').dataset;
const people = (...ucis: string[]) => ({ total: 1000, moves: ucis.map((uci) => ({ uci, san: '', games: 1000 })) });
const rating = () => useRatings.getState().ratings['r|'];
const cells = () => screen.getAllByRole('listitem').map((li) => li.textContent);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.spyOn(Math, 'random').mockReturnValue(0.99);
  Object.values(mocks).forEach((m) => typeof m === 'function' && m.mockReset());
  useRatings.setState({ ready: true, ratings: {} });
  const base = createRepertoire({ id: 'r', name: 'Sicilian', color: 'black' });
  mocks.rep = [['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4'], ['e4', 'c5', 'Nc3', 'Nc6']].reduce((rep, l) => addLine(rep, 'root', l).rep, base);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('rated game', () => {
  it('starts in the opening, lets the learner leave the repertoire and only reports it at the end', async () => {
    mocks.queryDatabase.mockResolvedValue(people('g1f3'));
    open();
    expect(screen.getByText('The game starts after 1. e4 c5.')).toBeInTheDocument();
    press('Start the game'); await tick();
    expect(mocks.queryDatabase.mock.calls[0]![1]).toBe('r1000');
    expect(cells()).toEqual(['1e4c5', '2Nf3']);
    mocks.queryDatabase.mockResolvedValue(people('d2d4'));
    act(() => { move('a7a6'); move('a7a6'); }); await tick();
    expect(mocks.grade).toHaveBeenCalledTimes(1);
    expect(mocks.grade.mock.calls[0]![2]).toBe('again');
    expect(screen.queryByText(/a6/, { selector: 'p' })).toBeNull();
    expect(cells()).toEqual(['1e4c5', '2Nf3a6', '3d4']);

    press('Resign'); press('No');
    expect(rating()).toBeUndefined();
    press('Resign'); press('Yes');
    expect(screen.getByRole('heading', { name: 'You lost' })).toBeInTheDocument();
    expect(rating()).toMatchObject({ rating: 940, played: 1 });
    expect(screen.getByText(/You left it with 2…a6/)).toHaveTextContent('Your repertoire plays 2…d6');
    expect(screen.getByRole('link', { name: 'Train this line' })).toHaveAttribute('href', expect.stringMatching(/^\/train\?mode=line&line=\w+/));
    expect(board().movable).toBeUndefined();
    // 2.d4 is not in this repertoire, and the first free move always is.
    press('New game'); await tick();
    expect(cells()).toEqual(['1e4c5', '2Nc3']);
  });

  it('plays from the repertoire when Lichess does not answer, then against Stockfish, and never waits for ever', async () => {
    mocks.queryDatabase.mockImplementation(() => new Promise(() => undefined));
    mocks.engineMove.mockImplementation(() => new Promise(() => undefined));
    open(); press('Start the game'); await tick(3000);
    expect(cells()).toEqual(['1e4c5']);
    await tick(2000);
    expect(cells()).toEqual(['1e4c5', '2Nc3']);
    expect(screen.getByText(/could not be reached/)).toBeInTheDocument();
    const asked = mocks.queryDatabase.mock.calls.length;
    act(() => move('b8c6')); await tick(26_000);
    expect(mocks.queryDatabase).toHaveBeenCalledTimes(asked);
    expect(screen.getByRole('alert')).toHaveTextContent('Stockfish did not answer');
    mocks.engineMove.mockResolvedValue('g1f3');
    press('Try again'); await tick();
    expect(cells()).toEqual(['1e4c5', '2Nc3Nc6', '3Nf3']);
  });

  it.each([[-200, 'You won', 1060], [40, 'Draw', 1000], [200, 'You lost', 940]])('stops a short game after move 20 and lets Stockfish judge it: %i', async (cp, title, after) => {
    mocks.queryDatabase.mockResolvedValue({ total: 3, moves: [] });
    // Both sides only move their knights, on squares that don't repeat too often.
    const tour = ['g1f3', 'f3g1', 'b1c3', 'c3b1', 'a2a3', 'b2b3', 'c2c3', 'd2d3', 'e4e5', 'f2f3', 'g2g3', 'h2h3', 'a3a4', 'b3b4', 'g3g4', 'h3h4', 'h1h2', 'h2h1', 'a1a2', 'a2a1'];
    const legal = (fen: string, list: string[]) => list.find((m) => play(fen, m))!;
    const left = [...tour];
    const seen = new Map<string, string>();
    mocks.engineMove.mockImplementation(async (fen: string) => { if (!seen.has(fen)) { const m = legal(fen, left); left.splice(left.indexOf(m), 1); seen.set(fen, m); } return seen.get(fen); });
    mocks.analyseOnce.mockResolvedValue([{ cp }]);
    open(); press('Start the game');
    const mine = ['a7a6', 'b7b6', 'd7d6', 'e7e6', 'f7f6', 'g7g6', 'h7h6', 'a6a5', 'g8e7', 'e7g8', 'b8d7', 'd7b8', 'a8a7', 'a7a8', 'h8h7', 'h7h8', 'c8d7', 'd7c8', 'f8g7', 'g7f8', 'd8d7', 'd7d8', 'h6h5', 'e8e7', 'e7e8'];
    for (let i = 0; i < 25 && !screen.queryByRole('heading', { name: title }); i++) {
      await tick();
      const m = mine.find((x) => play(board().fen!, x));
      if (board().movable && m) { mine.splice(mine.indexOf(m), 1); act(() => move(m)); }
    }
    expect(cells().filter((c) => /^20/.test(c!))).toHaveLength(1);
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(rating()).toMatchObject({ rating: after, played: 1 });
  });

  it('ends a full game on checkmate, and praises a game that stayed in the repertoire', async () => {
    mocks.rep = addLine(createRepertoire({ id: 'r', name: 'Mate', color: 'black' }), 'root', ['f3', 'e5', 'g4', 'Qh4#']).rep;
    mocks.queryDatabase.mockResolvedValue(people('g2g4'));
    open(); fireEvent.click(screen.getByRole('radio', { name: 'Full' })); press('Start the game'); await tick();
    act(() => move('d8h4'));
    expect(screen.getByRole('heading', { name: 'You won' })).toBeInTheDocument();
    expect(screen.getByText('By checkmate.')).toBeInTheDocument();
    expect(screen.getByText(/still in your repertoire. Every move of yours was right./)).toBeInTheDocument();
    expect(rating()).toMatchObject({ rating: 1060, games: [{ length: 'full', result: 'win' }] });
    expect(mocks.grade.mock.calls.map((c) => c[2])).toEqual(['good']);
  });

  it('counts nothing when the learner leaves before the end', async () => {
    mocks.queryDatabase.mockResolvedValue(people('g1f3'));
    const view = open(); press('Start the game'); await tick();
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(rating()).toBeUndefined();
  });
});

describe('playing on from a position', () => {
  const end = () => Object.values(mocks.rep!.nodes).find((n) => n.san === 'cxd4')!.id;
  it('puts the moves so far on the sheet and goes on against Stockfish at once', async () => {
    mocks.engineMove.mockResolvedValue('f3d4');
    open(`/spar?from=${end()}`); await tick();
    expect(cells()).toEqual(['1e4c5', '2Nf3d6', '3d4cxd4', '4Nxd4']);
    expect(screen.getByRole('radiogroup', { name: 'Stockfish strength' })).toBeInTheDocument();
    expect(board().movable).toBe('black');
  });
  it('follows the repertoire from the middle of a line', async () => {
    const id = Object.values(mocks.rep!.nodes).find((n) => n.san === 'd6')!.id;
    open(`/spar?from=${id}`); await tick();
    expect(cells()).toEqual(['1e4c5', '2Nf3d6', '3d4']);
    expect(mocks.engineMove).not.toHaveBeenCalled();
  });
  it.each(['gone', 'constructor', 'root', ''])('starts a normal game for the address from=%s', async (id) => {
    open(`/spar?from=${id}`); await tick();
    expect(cells()).toEqual(['1e4']);
  });
});
