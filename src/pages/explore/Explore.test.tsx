import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { addLine, addMove, createRepertoire } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import Explore from './Explore';
import { idOf, loadStore, smallRepertoire, stored } from './fixture';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
});

const open = (rep: Repertoire, line = '') => {
  loadStore(rep);
  const query = line ? `?node=${idOf(rep, line)}` : '';
  return render(<MemoryRouter initialEntries={[`/explore${query}`]}><Explore /></MemoryRouter>);
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const tree = () => within(screen.getByRole('navigation', { name: 'All moves' }));
const selected = () => document.querySelector('nav [aria-current]')?.textContent;
const square = (name: string) => screen.getByRole('gridcell', { name });
const drag = async (from: string, to: string) => { await userEvent.click(square(from)); await userEvent.click(square(to)); };

it.each([
  ['Qg7#', 'Checkmate.'],
  ['Qf7', 'Draw by stalemate.'],
])('explains why a line ends with %s', (move, result) => {
  const rep = createRepertoire({ id: 'end', name: 'End', color: 'white', startFen: '7k/8/5KQ1/8/8/8/8/8 w - - 0 42' });
  open(addLine(rep, 'root', [move]).rep, move);
  expect(screen.getByText(result)).toBeInTheDocument();
});

it('invites a first move in an empty repertoire and saves it', async () => {
  open(createRepertoire({ id: 'test', name: 'Mine', color: 'white' }));
  expect(screen.getByText('Play a move on the board to begin')).toBeInTheDocument();
  await drag('e2, white pawn', 'e4');
  await drag('e7, black pawn', 'e5');
  expect(screen.getByText('2 moves not in your repertoire yet')).toBeInTheDocument();
  await userEvent.click(button('Save to repertoire'));
  expect(Object.values(stored().nodes).map((n) => n.san)).toEqual(['', 'e4', 'e5']);
  expect(selected()).toBe('e5');
});

it('walks with the keyboard, but not while typing', async () => {
  open(smallRepertoire());
  await userEvent.keyboard('{ArrowRight}{ArrowRight}');
  expect(selected()).toBe('1…d6');
  await userEvent.click(button('Edit note'));
  await userEvent.type(screen.getByLabelText('Your note'), 'x{ArrowLeft}{Home}');
  expect(selected()).toBe('1…d6');
});

it("names whose moves they are and plays them", async () => {
  open(smallRepertoire());
  expect(screen.getByRole('heading', { name: 'What White can play' })).toBeInTheDocument();
  await userEvent.click(button(/^1\.d4 .*2 lines/));
  expect(screen.getByRole('heading', { name: 'Your move' })).toBeInTheDocument();
});

it('warns about a second answer before saving', async () => {
  open(smallRepertoire(), 'e4');
  await drag('c7, black pawn', 'c5');
  await userEvent.click(button('Save to repertoire'));
  expect(screen.getByText('You already have a move here')).toBeInTheDocument();
  await userEvent.click(button('Make it my main move'));
  const rep = stored();
  expect(rep.nodes[idOf(rep, 'e4')]!.children.map((c) => rep.nodes[c]!.san)).toEqual(['c5', 'd6']);
});

it('saves a note on blur, after a pause and when moving on', async () => {
  const rep = smallRepertoire();
  open(rep, 'e4 d6');
  await userEvent.click(button('Edit note'));
  const field = () => screen.getByLabelText<HTMLTextAreaElement>('Your note');
  const note = (line: string) => stored().nodes[idOf(rep, line)]!.comment;
  expect(field().value).toBe('The Pirc.');

  // Navigation without a blur first.
  fireEvent.change(field(), { target: { value: 'Flexible.' } });
  fireEvent.keyDown(document.body, { key: 'ArrowRight' });
  expect(note('e4 d6')).toBe('Flexible.');
  expect(note('e4 d6 d4')).toBeUndefined();
  expect(field().value).toBe('');

  fireEvent.change(field(), { target: { value: 'Big centre ' } });
  await waitFor(() => expect(note('e4 d6 d4')).toBe('Big centre'), { timeout: 2000 });
  expect(field().value).toBe('Big centre ');
  fireEvent.change(field(), { target: { value: '' } });
  fireEvent.blur(field());
  expect(note('e4 d6 d4')).toBeUndefined();
});

it('says how many moves a delete takes, and brings them back', async () => {
  const rep = smallRepertoire();
  open(rep, 'e4 d6 d4 Nf6 Nc3 g6 Be3');
  await userEvent.click(button('Edit note'));
  await userEvent.click(button('Delete move'));
  expect(screen.getByText('This deletes Be3 and the 3 moves after it. You can undo it.')).toBeInTheDocument();
  await userEvent.click(button('Delete 4 moves'));
  expect(selected()).toContain('g6');
  expect(Object.keys(stored().nodes)).toHaveLength(Object.keys(rep.nodes).length - 4);
  await userEvent.click(button('Undo'));
  expect(stored()).toBe(rep);
  expect(selected()).toContain('Be3');
});

it('makes, edits and removes a chapter', async () => {
  open(smallRepertoire(), 'e4 d6');
  await userEvent.click(button('Edit note'));
  await userEvent.click(button('Make this a chapter'));
  await userEvent.type(screen.getByLabelText('Name'), 'The Pirc');
  await userEvent.click(button('Save chapter'));
  expect(stored().chapters).toMatchObject([{ name: 'The Pirc', nodeId: idOf(stored(), 'e4 d6') }]);
  expect(screen.getByRole('heading', { level: 1, name: 'The Pirc' })).toBeInTheDocument();
  await userEvent.click(button('Edit chapter'));
  await userEvent.click(button('Remove chapter'));
  expect(stored().chapters).toHaveLength(0);
});

it('turns the engine on with E and shows the bar', async () => {
  open(smallRepertoire());
  expect(screen.queryByRole('meter')).toBeNull();
  await userEvent.keyboard('e');
  expect(screen.getByRole('switch', { name: 'Engine analysis' })).toBeChecked();
  expect(screen.getByRole('meter')).toBeInTheDocument();
  await userEvent.keyboard('e');
  expect(screen.queryByRole('meter')).toBeNull();
});

it('renders a large repertoire folded, with the selected move in view', async () => {
  // 40 White tries at different points, each with 50 more moves.
  let rep = createRepertoire({ id: 'test', name: 'Large', color: 'black' });
  const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  let last = '';
  let trunk = rep.rootId;
  for (let i = 0; i < 20; i++) {
    const next = addLine(rep, trunk, i % 2 ? shuffle.slice(2) : shuffle.slice(0, 2));
    rep = next.rep;
    for (const first of ['a2a3', 'h2h3']) {
      const branch = addMove(rep, trunk, first)!;
      const line = addLine(branch.rep, branch.id, ['b8c6', 'b1c3', ...Array.from({ length: 48 }, (_, k) => ['c6b8', 'c3b1', 'b8c6', 'b1c3'][k % 4]!)]);
      rep = line.rep;
      last = line.id;
    }
    trunk = next.id;
  }
  expect(Object.keys(rep.nodes).length).toBeGreaterThan(2000);
  loadStore(rep);
  render(<MemoryRouter initialEntries={[`/explore?node=${last}`]}><Explore /></MemoryRouter>);
  expect(tree().getAllByRole('button').length).toBeLessThan(300);
  expect(document.querySelector('nav [aria-current]')).toHaveAttribute('data-move', last);
  const folds = tree().getAllByRole('button', { name: /^Unfold/ });
  await userEvent.click(folds[0]!);
  expect(tree().getAllByRole('button', { name: /^Unfold/ })).toHaveLength(folds.length - 1);
});

it('merges database moves, previews just one arrow and drops stale results immediately', async () => {
  const mock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({
    white: 3_800_000_000, moves: [
      { uci: 'e2e4', san: 'e4', white: 6, draws: 1, black: 3 },
      { uci: 'a2a3', san: 'a3', white: 2, draws: 1, black: 1 },
    ],
  })));
  try {
    open(smallRepertoire());
    await userEvent.click(screen.getByRole('radio', { name: 'Database' }));
    expect(await screen.findByText('3.8B games')).toBeInTheDocument();
    const moves = within(screen.getByLabelText('Opening database'));
    const row = moves.getByRole('button', { name: /^1\.e4/ });
    expect(moves.getByRole('button', { name: /a3.*Not covered/ })).toBeInTheDocument();
    expect(within(row).getByLabelText('White 60%, draw 10%, Black 30%')).toBeInTheDocument();
    fireEvent.focus(row);
    expect(document.querySelectorAll('[data-arrow]')).toHaveLength(1);
    fireEvent.click(row);
    expect(moves.queryByText('Not covered')).toBeNull();
    expect(document.querySelector('[data-arrow]')).toBeNull();
    expect(screen.getByRole('group', { name: 'Move path' })).toHaveTextContent('1.e4');
  } finally {
    mock.mockRestore();
  }
});
