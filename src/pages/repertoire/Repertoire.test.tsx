import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import type { Repertoire as Rep } from '@/domain/types';
import { getLines, useStore } from '@/store';
import { idOf, repertoireOf, withChapters } from './fixture';
import Repertoire from './Repertoire';

let address = '';
function Address() {
  const { pathname, search } = useLocation();
  address = pathname + search;
  return null;
}
let made = 0;
/** Every test gets a repertoire of its own, because the page remembers what was unfolded. */
const open = (lines: string[], { at = '', color = 'black' as const, change = (r: Rep) => r }: { at?: string; color?: 'black' | 'white'; change?: (r: Rep) => Rep } = {}) => {
  const rep = { ...change(repertoireOf(color, lines)), id: `test-${++made}` };
  useStore.setState({ ready: true, repertoires: { [rep.id]: rep }, activeId: rep.id, undoStack: {}, saved: [], cards: {} });
  render(<MemoryRouter initialEntries={[`/repertoire${at && `?node=${idOf(rep, at)}`}`]}><Address /><Repertoire /></MemoryRouter>);
  return rep;
};
const LINES = ['e4 d6 d4 Nf6 Nc3 g6', 'e4 d6 d4 Nf6 Bd3 e5', 'e4 d6 Nf3 Nf6', 'd4 Nf6 c4 g6'];
const item = (name: RegExp) => screen.getByRole('treeitem', { name });
const none = (name: RegExp) => expect(screen.queryByRole('treeitem', { name })).not.toBeInTheDocument();
const chosen = () => within(screen.getByRole('region', { name: 'Chosen move' }));
const learn = (rep: Rep, line: number) => act(() => { for (const d of getLines(rep, 4)[line]!.decisions) useStore.getState().grade(rep, d, 'good'); });

it('tells the opponent\'s moves and the answers apart, and folds and unfolds', async () => {
  open(LINES);
  expect(item(/^White plays 1\.e4\. You answer 1…d6/)).toHaveAttribute('aria-expanded', 'true');
  await userEvent.click(within(item(/^White plays 1\.e4\./)).getByRole('button', { name: 'Fold' }));
  none(/3\.Nc3/);
  await userEvent.click(within(item(/^White plays 1\.e4\./)).getByRole('button', { name: 'Show 3 lines' }));
  expect(item(/^White plays 2\.d4/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Fold all' }));
  expect(screen.getAllByRole('treeitem')).toHaveLength(3);
  await userEvent.click(screen.getByRole('button', { name: 'Open all' }));
  expect(item(/^White plays 3\.Nc3/)).toBeInTheDocument();
});

it('shows the chosen answer and keeps it in the address', async () => {
  const rep = open(LINES);
  await userEvent.click(item(/^White plays 1\.d4/));
  expect(chosen().getByRole('heading', { name: 'You play 1…Nf6' })).toBeInTheDocument();
  await waitFor(() => expect(address).toBe(`/repertoire?node=${idOf(rep, 'd4 Nf6')}`));
  expect(chosen().getByRole('link', { name: 'Open in Explore' })).toHaveAttribute('href', `/explore?node=${idOf(rep, 'd4 Nf6')}`);
});

it('comes back to the same place, unfolded', async () => {
  const rep = open(LINES, { at: 'e4 d6 d4 Nf6 Bd3' });
  expect(item(/^White plays 3\.Bd3/)).toHaveAttribute('aria-selected', 'true');
  expect(chosen().getByText('3…e5')).toBeInTheDocument();
  // Folding hides the chosen move, so the branch around it is chosen.
  await userEvent.click(within(item(/^White plays 1\.e4\./)).getByRole('button', { name: 'Fold' }));
  expect(item(/^White plays 1\.e4/)).toHaveAttribute('aria-selected', 'true');
  await waitFor(() => expect(address).toBe(`/repertoire?node=${idOf(rep, 'e4 d6')}`));
});

it('offers lessons while something is new, and questions once something is learned', async () => {
  const rep = open(LINES, { at: 'e4 d6 d4 Nf6' });
  const at = idOf(rep, 'e4 d6 d4 Nf6');
  const lesson = () => chosen().queryByRole('link', { name: /^Learn/ });
  const test = () => chosen().queryByRole('link', { name: /^Test me/ });
  expect(lesson()).toHaveAttribute('href', `/train?mode=learn&node=${at}&from=repertoire`);
  expect(test()).toBeNull();
  learn(rep, 0);
  expect(chosen().getByText('1 of 2 lines learned')).toBeInTheDocument();
  expect(lesson()).not.toBeNull();
  expect(test()).toHaveAttribute('href', `/test?node=${at}`);
  learn(rep, 1);
  expect(lesson()).toBeNull();
  expect(test()).not.toBeNull();
});

it('starts at the first position, with links for everything', () => {
  const rep = open(LINES);
  expect(chosen().getByRole('link', { name: 'Learn new lines' })).toHaveAttribute('href', '/train?mode=learn&from=repertoire');
  learn(rep, 3);
  expect(chosen().getByRole('link', { name: 'Test me' })).toHaveAttribute('href', '/test');
});

it('works with the keyboard', async () => {
  open(LINES);
  const tree = screen.getByRole('tree');
  act(() => tree.focus());
  const current = () => document.getElementById(tree.getAttribute('aria-activedescendant')!)!.getAttribute('aria-label');
  await userEvent.keyboard('{ArrowRight}');
  expect(current()).toMatch(/1\.e4/);
  await userEvent.keyboard('{ArrowDown}');
  expect(current()).toMatch(/1\.d4/);
  await userEvent.keyboard('{ArrowUp}{ArrowRight}');
  expect(current()).toMatch(/2\.d4/);
  await userEvent.keyboard('{Enter}');
  none(/3\.Nc3/);
  await userEvent.keyboard(' ');
  expect(item(/3\.Nc3/)).toBeInTheDocument();
  await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
  expect(current()).toMatch(/^Start/);
});

it('links a transposition to the line where it goes on', async () => {
  const rep = open(['e4 d6 d4 Nf6 Nc3 g6', 'd4 d6 e4'], { change: (r) => {
    const end = idOf(r, 'd4 d6 e4');
    return { ...r, nodes: { ...r.nodes, [end]: { ...r.nodes[end]!, transposesTo: idOf(r, 'e4 d6 d4') } } };
  } });
  await userEvent.click(within(item(/^White plays 1\.d4/)).getByRole('button', { name: 'line 1' }));
  expect(item(/^White plays 1\.e4/)).toHaveAttribute('aria-selected', 'true');
  await waitFor(() => expect(address).toContain(idOf(rep, 'e4 d6 d4')));
});

it('goes to a chapter', async () => {
  open(LINES, { change: (r) => withChapters(r, { 'Classical: 3.Nc3': 'e4 d6 d4 Nf6 Nc3', 'Queen pawn': 'd4' }) });
  await userEvent.click(screen.getByRole('button', { name: 'Fold all' }));
  await userEvent.click(screen.getByRole('combobox', { name: /Go to chapter/ }));
  await userEvent.click(screen.getByRole('option', { name: 'Classical: 3.Nc3' }));
  expect(item(/^White plays 3\.Nc3/)).toHaveAttribute('aria-selected', 'true');
});

it('starts with the own move for White', async () => {
  open(['e4 e5 Nf3', 'e4 c5 Nf3'], { color: 'white' });
  await userEvent.click(item(/^You play 1\.e4/));
  expect(chosen().getByText('Your first move')).toBeInTheDocument();
  expect(item(/^Black plays 1…c5\. You answer 2\.Nf3/)).toBeInTheDocument();
});

it('helps with an empty repertoire', () => {
  open([]);
  expect(screen.getByText('Test lines has no moves yet')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Add moves on the board' })).toHaveAttribute('href', '/explore');
});

it('on a phone, lies the chosen move at the bottom and opens on a tap', async () => {
  const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query.includes('760px'), media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
  open(LINES);
  await userEvent.click(item(/^White plays 1\.d4/));
  expect(chosen().queryByRole('link')).toBeNull();
  await userEvent.click(chosen().getByRole('button', { name: /You play 1…Nf6/ }));
  expect(chosen().getByRole('link', { name: 'Learn this line' })).toBeInTheDocument();
  media.mockRestore();
});
