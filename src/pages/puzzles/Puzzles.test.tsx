import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NEW_PROGRESS, usePuzzles, type Puzzle } from '@/puzzles';
import Puzzles from './Puzzles';

// 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#, starting before 2... Nc6. The same position every time, so the answer is known.
const set = vi.hoisted((): Puzzle[] => Array.from({ length: 12 }, (_, i) => ({
  id: `p${i}`, fen: 'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2', moves: ['b8c6', 'd1h5', 'g8f6', 'h5f7'],
  rating: 900 + i, themes: ['attackingF2F7'], game: '', color: 'white', ours: false,
})));
const ofItalian = vi.hoisted(() => ['i0', 'i1']);
vi.mock('@/puzzles', async (original) => ({
  ...await original<object>(), loadPuzzles: async () => set, openingPuzzleCount: (id: string) => (id === 'italian' ? 2 : 0),
  loadOpeningPuzzles: async () => ofItalian.map((id) => ({ ...set[0]!, id, openings: ['italian'] })),
}));

beforeEach(() => { vi.useFakeTimers(); usePuzzles.setState({ ready: true, progress: NEW_PROGRESS }); });
afterEach(() => { vi.useRealTimers(); });
const wait = (ms = 700) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/** The pause after a puzzle, then the opponent's first move in the next one. */
const nextUp = async () => { await wait(); await wait(); };
const move = (...squares: string[]) => squares.forEach((name) => {
  const square = document.querySelector<HTMLElement>(`[data-square="${name}"]`)!;
  act(() => square.focus());
  fireEvent.keyDown(square, { key: 'Enter' });
});
const open = async (path: string) => { const page = render(<MemoryRouter initialEntries={[path]}><Puzzles /></MemoryRouter>); await wait(); return page; };
const click = (name: string | RegExp) => act(() => screen.getByRole('button', { name }).click());

it('keeps the keyboard on the board from one puzzle to the next', async () => {
  await open('/puzzles');
  click('Show solution');
  expect(screen.getByRole('button', { name: /Next puzzle/ })).toHaveFocus();
  click(/Next puzzle/);
  await wait();
  expect(document.activeElement).toHaveAttribute('data-square');
});

it('saves a Rush after every puzzle, keeps the focus and says how it went', async () => {
  const page = await open('/puzzles?mode=rush');
  click(/Start Rush/);
  await wait();
  move('d1', 'h5');
  await wait();
  move('h5', 'f7');
  expect(screen.getByRole('status')).toHaveTextContent('Solved. 1 solved, 0 of 3 misses.');
  await nextUp();
  expect(document.activeElement).toHaveAttribute('data-square', 'f7');
  move('d1', 'g4');
  expect(screen.getByRole('status')).toHaveTextContent('Missed. 1 solved, 1 of 3 misses.');
  page.unmount();
  const { bestRush, done, tries } = usePuzzles.getState().progress;
  expect({ bestRush, tries, missed: Object.values(done) }).toEqual({ bestRush: 1, tries: 0, missed: ['failed'] });
});

it('ends a Rush at the third miss and calls it a record only when it is one', async () => {
  usePuzzles.setState({ progress: { ...NEW_PROGRESS, bestRush: 1 } });
  await open('/puzzles?mode=rush');
  click(/Start Rush/);
  await wait();
  move('d1', 'h5');
  await wait();
  move('h5', 'f7');
  await nextUp();
  for (let i = 0; i < 3; i++) { move('d1', 'g4'); await nextUp(); }
  expect(screen.getByRole('heading', { name: '1 solved' })).toBeInTheDocument();
  expect(screen.getByText('Your best is 1.')).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: /Rated/ })).toHaveLength(3);
});

/** Both moves of the test's puzzle, the first a wrong one if asked. */
const solve = async (missFirst = false) => {
  await wait();
  if (missFirst) { move('d1', 'g4'); await wait(1000); }
  move('d1', 'h5');
  await wait();
  move('h5', 'f7');
};

it('opens the puzzles of an opening from its address and counts them apart from the 1,000', async () => {
  usePuzzles.setState({ progress: { ...NEW_PROGRESS, done: { p1: 'solved' } } });
  await open('/puzzles?opening=italian');
  expect(screen.getByRole('combobox', { name: 'Theme' })).toHaveTextContent('Italian Game');
  expect(screen.getByText('Solved').nextSibling).toHaveTextContent('0 of 2');
  await solve();
  expect(screen.getByText('Solved', { selector: 'dt' }).nextSibling).toHaveTextContent('1 of 2');
  act(() => screen.getByRole('combobox', { name: 'Theme' }).click());
  act(() => screen.getByRole('option', { name: 'All puzzles' }).click());
  await wait();
  expect(screen.getByText('Solved', { selector: 'dt' }).nextSibling).toHaveTextContent('1 of 12');
  expect(Object.keys(usePuzzles.getState().progress.done)).toHaveLength(2);
});

it('brings back a missed opening puzzle among the missed ones, and ignores an unknown opening', async () => {
  usePuzzles.setState({ progress: { ...NEW_PROGRESS, done: { i1: 'failed' } } });
  const page = await open('/puzzles?theme=missed');
  expect(screen.getByText(/You have tried this one before/)).toBeInTheDocument();
  page.unmount();
  await open('/puzzles?opening=my-own');
  expect(screen.getByRole('combobox', { name: 'Theme' })).toHaveTextContent('All puzzles');
});

it('counts the first try at the daily puzzle and lets a miss be played again', async () => {
  await open('/puzzles?daily=1');
  const today = () => screen.getByText('Today', { selector: 'dt' }).nextSibling;
  expect(today()).toHaveTextContent('Open');
  await solve(true);
  expect(today()).toHaveTextContent('Missed');
  click('Try again');
  await wait();
  await solve();
  expect(screen.getByRole('heading', { name: 'Solved' })).toBeInTheDocument();
  expect(today()).toHaveTextContent('Missed');
  expect(Object.values(usePuzzles.getState().progress.daily)).toEqual(['failed']);
  click(/More puzzles/);
  expect(screen.getByRole('radio', { name: 'Rated' })).toBeChecked();
});
