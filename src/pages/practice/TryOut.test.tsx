import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BoardProps } from '@/board';
import { addLine, createRepertoire, linesOf, positionIndex } from '@/domain/tree';
import { lineNames } from '@/shared';
import { lineRun } from '@/train';
import { TrainerView } from './TrainerView';

const { grade, engine, board } = vi.hoisted(() => ({ grade: vi.fn(), engine: vi.fn(), board: { now: null as unknown as BoardProps } }));
vi.mock('@/store', () => ({
  getIndex: positionIndex, sideName: (c: string) => (c === 'white' ? 'White' : 'Black'),
  useStore: (select: (s: unknown) => unknown) => select({ grade, settings: { coordinates: true, engineSeconds: 30 } }),
}));
vi.mock('@/board', () => ({ Board: (p: BoardProps) => { board.now = p; return null; }, MiniBoard: () => null, playSound: vi.fn() }));
vi.mock('@/analysis', () => ({ analyseOnce: () => new Promise(() => {}), useEngine: engine, EvalBar: () => null }));

const { rep } = addLine(createRepertoire({ id: 'try', name: 'Pirc', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6']);
const lines = linesOf(rep);
const info = { title: 'Test', names: lineNames(rep, lines), back: { to: '/practice', label: 'Back to Practice' }, after: vi.fn(), start: vi.fn() };
const start = (guided: boolean) => render(<MemoryRouter><TrainerView rep={rep} runs={[lineRun(rep, lines[0]!, guided, {})]} info={info} /></MemoryRouter>);
const settle = () => { for (let i = 0; i < 4; i++) act(() => { vi.advanceTimersByTime(800); }); };
const move = (uci: string) => act(() => board.now.onMove!(uci));
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const title = () => screen.getByRole('heading', { level: 2 }).textContent;
const running = () => (engine.mock.lastCall![1] as { enabled: boolean }).enabled;

beforeEach(() => {
  vi.useFakeTimers();
  grade.mockClear();
  engine.mockReset().mockImplementation((fen: string, o: { enabled: boolean }) => (o.enabled
    ? { status: 'done', depth: 20, lines: [{ multipv: 1, cp: 160, mate: null, depth: 20, ...(fen.includes(' w ') ? { pv: ['d4'], uci: ['d2d4'] } : { pv: ['d5', 'exd5'], uci: ['d7d5', 'e4d5'] }) }] } : { status: 'off', depth: 0, lines: [] }));
});
afterEach(() => vi.useRealTimers());

it('goes from a wrong move to a free board and back to the same question', () => {
  start(true);
  settle();
  const question = board.now.fen;
  expect(running()).toBe(false);
  move('a7a6');
  expect(title()).toBe("a6 isn't the move");
  press('See why');
  expect(title()).toBe('Try it out');
  expect(running()).toBe(true);
  expect(board.now).toMatchObject({ movable: 'both', shapes: { arrows: [{ from: 'd2', to: 'd4', tone: 'plan' }] } });
  expect(screen.getByRole('status')).toHaveTextContent('White is clearly better. The best reply is 2.d4.');
  expect(screen.getByRole('link', { name: 'Open in Explore' })).toHaveAttribute('href', `/explore?node=${lines[0]!.nodeIds[0]}&try=a7a6`);

  // Both sides move, and the moves can be stepped through.
  move('d2d4');
  move('b7b5');
  expect(screen.getByRole('list', { name: 'Moves tried' })).toHaveTextContent('1…a62.d4b5');
  const tried = board.now.fen;
  press('Previous move');
  expect(board.now.fen).not.toBe(tried);
  fireEvent.keyDown(document.body, { key: 'ArrowRight' });
  expect(board.now.fen).toBe(tried);

  press('Back to the lesson');
  expect(running()).toBe(false);
  expect(title()).toBe('Play 1…d6');
  expect(board.now).toMatchObject({ fen: question, movable: 'black' });
  expect(grade).not.toHaveBeenCalled();
});

it('says that it counts as a hint from memory, and counts it once', () => {
  start(false);
  settle();
  const button = screen.getByRole('button', { name: /^Try other moves/ });
  expect(button).toHaveTextContent('counts as a hint');
  fireEvent.click(button);
  fireEvent.keyDown(document.body, { key: 'h' });
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(title()).toBe('Your move');
  expect(screen.getByRole('button', { name: 'Give me a hint' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Try other moves/ })).not.toHaveTextContent('hint');
  move('d7d6');
  settle();
  move('g8f6');
  expect(grade.mock.calls.map((c) => c[2])).toEqual(['hard', 'good']);
  // The line is over: nothing left to give away.
  expect(screen.getByRole('button', { name: /^Try other moves/ })).not.toHaveTextContent('hint');
});

it('waits for the reply to land when it is opened too early', () => {
  start(false);
  press(/^Try other moves/);
  expect(title()).toBe("Watch White's move");
  settle();
  expect(title()).toBe('Try it out');
  expect(board.now.fen).toBe(rep.nodes[lines[0]!.nodeIds[0]!]!.fen);
  press('Back to the lesson');
  move('d7d6');
  expect(grade.mock.calls.map((c) => c[2])).toEqual(['hard']);
});

it('follows an engine line, and leaves the engine alone once the game is over', () => {
  start(true);
  settle();
  press(/^Try other moves/);
  press('2.exd5');
  expect(screen.getByRole('list', { name: 'Moves tried' })).toHaveTextContent('1…d52.exd5');
  press('Back to the lesson');
  press(/^Try other moves/);
  for (const m of ['g7g5', 'd2d4', 'f7f6', 'd1h5']) move(m);
  expect(screen.getByRole('status')).toHaveTextContent('Checkmate.');
  expect(screen.queryByRole('list', { name: 'Best moves here' })).toBeNull();
});
