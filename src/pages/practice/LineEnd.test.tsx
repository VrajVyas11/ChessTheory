import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { addLine, createRepertoire, linesOf, saveChapter } from '@/domain/tree';
import { LineEnd } from './LineEnd';
import { stillNew } from './useLineEnd';

vi.mock('@/analysis', () => ({ analyseOnce: () => new Promise(() => {}) }));
vi.mock('@/content', () => ({ BUNDLED_ID: 'bundled', isShipped: () => false, loadShipped: vi.fn() }));

const french = addLine(createRepertoire({ id: 'r', name: '', color: 'black' }), 'root', ['e4', 'e6', 'd4', 'd5', 'e5']).rep;
const show = (rep: typeof french, onShapes = vi.fn()) => {
  render(<MemoryRouter><LineEnd rep={rep} line={linesOf(rep)[0]!} onShapes={onShapes} /></MemoryRouter>);
  return onShapes;
};
const unfold = () => {
  const fold = screen.getByText('Show the whole plan').closest('details')!;
  fold.open = true;
  fireEvent(fold, new Event('toggle'));
};

it('gives one idea for the structure, and the rest with its arrows when unfolded', () => {
  const onShapes = show(french);
  expect(screen.getByText('French pawn chain.').parentElement).toHaveTextContent('...c5 attacks d4, the base of the chain.');
  expect(screen.queryByText('Pawn moves')).toBeNull();
  expect(onShapes).not.toHaveBeenCalled();
  unfold();
  expect(within(screen.getByText('Pawn moves').parentElement!).getByText('...c5, ...f6')).toBeInTheDocument();
  expect(onShapes.mock.lastCall![0].arrows).toContainEqual({ from: 'c7', to: 'c5', tone: 'plan' });
});

it('takes the drawing back when it goes away', () => {
  const onShapes = show(french);
  unfold();
  screen.getByText('Show the whole plan').closest('details')!.open = false;
  fireEvent(screen.getByText('Show the whole plan').closest('details')!, new Event('toggle'));
  expect(onShapes).toHaveBeenLastCalledWith(null);
});

it('does not repeat a plan of the chapter', () => {
  const rep = saveChapter(french, { id: 'c', opening: '', name: 'c', nodeId: linesOf(french)[0]!.nodeIds[0]!, summary: '', plans: ['Hit the base with ...c5, against d4.'] });
  show(rep);
  expect(screen.getByText('French pawn chain.').parentElement).not.toHaveTextContent('...c5 attacks');
  expect(stillNew([{ text: 'a', to: ['c5'] }, { text: 'b', to: ['c5', 'b6'] }, { text: 'c', to: [] }], ['Play ...c5.']).map((x) => x.text)).toEqual(['b', 'c']);
});

it('offers to play on, but not after mate', () => {
  show(french);
  expect(screen.getByRole('link', { name: 'Play on from here' })).toHaveAttribute('href', `/spar?from=${linesOf(french)[0]!.id}`);
  document.body.innerHTML = '';
  show(addLine(createRepertoire({ id: 'm', name: '', color: 'black' }), 'root', ['f3', 'e5', 'g4', 'Qh4#']).rep);
  expect(screen.queryByRole('link', { name: 'Play on from here' })).toBeNull();
  expect(screen.queryByText('Your plan from here')).toBeNull();
});
