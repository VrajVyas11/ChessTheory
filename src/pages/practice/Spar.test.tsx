import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLine, createRepertoire, positionIndex } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import Spar from './Spar';

const mocks = vi.hoisted(() => ({ grade: vi.fn(), engineMove: vi.fn(), sound: vi.fn(), rep: null as Repertoire | null }));
vi.mock('@/store', () => ({
  sideName: (side: string) => side, getIndex: positionIndex, useActive: () => mocks.rep, useLevel: () => 4,
  useStore: (select: (s: { grade: typeof mocks.grade; settings: { coordinates: boolean } }) => unknown) => select({ grade: mocks.grade, settings: { coordinates: false } }),
}));
vi.mock('@/analysis', () => ({ engineMove: mocks.engineMove }));
vi.mock('@/board', () => ({
  playSound: mocks.sound,
  Board: ({ fen, onMove, coordinates }: { fen: string; coordinates: boolean; onMove: (move: string) => void }) => <div data-testid="board" data-fen={fen} data-coordinates={coordinates}>
    <button onClick={() => onMove('d7d6')}>Correct</button><button onClick={() => onMove('a7a6')}>Wrong</button>
    <button onClick={() => { onMove('d7d6'); onMove('d7d6'); }}>Duplicate</button>
  </div>,
}));
const setup = () => render(<StrictMode><MemoryRouter><Spar /></MemoryRouter></StrictMode>);
const tick = async () => act(async () => { await vi.advanceTimersByTimeAsync(1000); });
beforeEach(() => {
  vi.useFakeTimers();
  mocks.grade.mockReset(); mocks.sound.mockReset(); mocks.engineMove.mockReset();
  mocks.rep = addLine(createRepertoire({ id: 'spar', name: '', color: 'black' }), 'root', ['e4', 'd6']).rep;
});
afterEach(() => vi.useRealTimers());
describe('spar lifecycle', () => {
  it.each([
    ['7k/6Q1/5K2/8/8/8/8/8 b - - 0 42', 'Checkmate. You lost'],
    ['7k/5Q2/6K1/8/8/8/8/8 b - - 0 42', 'Draw by stalemate'],
    ['7k/8/6K1/8/8/8/8/8 b - - 0 42', 'Draw by insufficient material'],
  ])('recognises a finished position without needing a previous move: %s', (startFen, result) => {
    mocks.rep = createRepertoire({ id: 'spar', name: '', color: 'black', startFen });
    setup();
    expect(screen.getByRole('heading', { name: result })).toBeInTheDocument();
    expect(mocks.engineMove).not.toHaveBeenCalled();
  });
  it('does not claim a perfect score for an empty repertoire', () => {
    mocks.rep = createRepertoire({ id: 'empty', name: '', color: 'white' });
    setup();
    expect(screen.getByText('No opening moves to practise')).toBeInTheDocument();
    expect(screen.getByText('Play on')).toBeEnabled();
  });
  it('numbers a practice game from its starting position, including a Black first move', async () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 12';
    mocks.rep = addLine(createRepertoire({ id: 'spar', name: '', color: 'black', startFen }), 'root', ['d6', 'd4']).rep;
    setup();
    fireEvent.click(screen.getByText('Correct'));
    expect(screen.getByText('1 of 1 correct so far.')).toBeInTheDocument();
    await tick();
    const rows = screen.getAllByRole('listitem');
    expect(rows.map(row => Array.from(row.children, cell => cell.textContent))).toEqual([['12', '', 'd6'], ['13', 'd4', '']]);
  });
  it('plays one automatic move under StrictMode and accepts each human move once', async () => {
    setup();
    await tick();
    expect(screen.getByTestId('board')).toHaveAttribute('data-coordinates', 'false');
    expect(mocks.sound).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Duplicate'));
    expect(mocks.grade).toHaveBeenCalledTimes(1);
    expect(mocks.sound).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Every opening move was right')).toBeInTheDocument();
  });
  it('counts a wrong move once despite StrictMode replaying state updaters', async () => {
    setup(); await tick();
    fireEvent.click(screen.getByText('Wrong'));
    fireEvent.click(screen.getByText('Try again'));
    fireEvent.click(screen.getByText('Correct'));
    expect(mocks.grade.mock.calls[0]![2]).toBe('again');
    expect(screen.getByText('0 of 1 correct')).toBeInTheDocument();
  });
  it('keeps a wrong move when the learner starts over right after it', async () => {
    setup();
    await tick();
    fireEvent.click(screen.getByText('Wrong'));
    expect(mocks.grade.mock.calls.map((c) => c[2])).toEqual(['again']);
    fireEvent.click(screen.getByText('Restart'));
    await tick();
    fireEvent.click(screen.getByText('Correct'));
    expect(mocks.grade.mock.calls.map((c) => c[2])).toEqual(['again', 'good']);
  });
  it('ignores a late engine reply after leaving the page', async () => {
    let resolve!: (move: string) => void;
    mocks.engineMove.mockImplementation(() => new Promise<string>((r) => { resolve = r; }));
    const view = setup(); await tick();
    fireEvent.click(screen.getByText('Correct'));
    fireEvent.click(screen.getByText('Play on'));
    expect(mocks.engineMove).toHaveBeenCalled();
    const before = mocks.sound.mock.calls.length;
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => { resolve('d2d4'); await vi.runOnlyPendingTimersAsync(); });
    expect(mocks.sound).toHaveBeenCalledTimes(before);
  });
  it('handles engine failures without an unhandled rejection', async () => {
    mocks.engineMove.mockRejectedValue(new Error('Engine stopped'));
    const view = setup(); await tick();
    fireEvent.click(screen.getByText('Correct'));
    fireEvent.click(screen.getByText('Play on'));
    await tick();
    expect(mocks.sound).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('alert')).toHaveTextContent('Stockfish could not reply');
    expect(screen.getByText('Play on')).toBeInTheDocument();
    view.unmount();
  });
});
