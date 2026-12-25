import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { addLine, createRepertoire, linesOf } from '@/domain/tree';
import { lineNames } from '@/shared';
import type { Trainer } from './useTrainer';
import { TrainerView, trainerShapes } from './TrainerView';

const state = vi.hoisted(() => ({ trainer: null as Trainer | null }));
vi.mock('./useTrainer', async (original) => ({ ...await original<object>(), useTrainer: () => state.trainer }));
vi.mock('./Coach', () => ({ Coach: () => null }));
vi.mock('./useTryOut', () => ({ useTryOut: () => ({ open: vi.fn(), now: null }), costsHint: () => null }));
vi.mock('@/analysis', () => ({}));
vi.mock('./useOpinion', () => ({ useOpinion: () => null }));
vi.mock('@/board', () => ({ Board: () => null, MiniBoard: ({ fen }: { fen: string }) => <span data-testid="thumb">{fen}</span>, playSound: vi.fn() }));
vi.mock('@/store', () => ({ useStore: (select: (s: { settings: { coordinates: boolean } }) => unknown) => select({ settings: { coordinates: true } }) }));

const first = addLine(createRepertoire({ id: 'view', name: 'Pirc', color: 'black' }), 'root', ['e4', 'd6']);
const { rep } = addLine(first.rep, 'root', ['d4', 'Nf6']);
const lines = linesOf(rep);
const runs = lines.map((line) => ({ line, startAt: 1, graded: new Set(line.decisions), guided: true }));
const info = { title: 'Test', names: lineNames(rep, lines), back: { to: '/practice', label: 'Back to Practice' }, after: vi.fn(), start: vi.fn() };
const trainer = (over: Partial<Trainer>) => ({
  phase: 'guide', at: 1, run: runs[0], queue: runs, node: rep.nodes[lines[0]!.nodeIds[0]!], expected: rep.nodes[lines[0]!.id], ourTurn: true, landing: false, lineDone: false,
  completed: [], hint: 0, miss: null, score: { right: 0, wrong: 0, missed: [] }, go: vi.fn(), finish: vi.fn(), ...over,
}) as unknown as Trainer;
const view = () => <MemoryRouter><TrainerView rep={rep} runs={runs} info={info} /></MemoryRouter>;
const step = () => within(screen.getByRole('list', { name: 'Steps for this line' })).getAllByRole('listitem').find((x) => x.getAttribute('aria-current'))!.textContent;

it('keeps the answers out of custom lesson titles, tooltips and board pictures', () => {
  const custom = addLine(first.rep, 'root', ['e4', 'c5']).rep;
  const choices = linesOf(custom);
  const queue = choices.map(line => ({ line, guided: true, graded: new Set(line.decisions), startAt: 1 }));
  const names = lineNames(custom, choices);
  state.trainer = trainer({ run: queue[0], queue, node: custom.nodes.root, at: 0, ourTurn: false });
  const { container } = render(<MemoryRouter><TrainerView rep={custom} runs={queue} info={{ ...info, names }} /></MemoryRouter>);
  expect(container).not.toHaveTextContent(/d6|c5/);
  expect(screen.getAllByTestId('thumb').map(t => t.textContent)).toEqual([custom.nodes.root!.fen, custom.nodes[choices[1]!.nodeIds[0]!]!.fen]);
});

it('shows which line and which step the learner is on', () => {
  state.trainer = trainer({});
  const { rerender } = render(view());
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Pirc: 1.e4');
  expect(screen.getByText('Line 1 of 2')).toBeInTheDocument();
  expect(step()).toContain('See the moves');
  fireEvent.click(screen.getByRole('button', { name: /Play it from memory/ }));
  expect(state.trainer.go).toHaveBeenCalledWith('recall');

  state.trainer = trainer({ phase: 'recall', completed: [lines[0]!.id], run: runs[1] });
  rerender(view());
  expect(step()).toContain('Play it from memory');
  fireEvent.click(screen.getByRole('button', { name: /See the moves/ }));
  expect(state.trainer.go).toHaveBeenCalledWith('guide');
  expect(screen.getByText('Line 2 of 2')).toBeInTheDocument();
  expect(within(screen.getByRole('list', { name: 'Lines in this session' })).getAllByRole('listitem')[0]).toHaveTextContent('Pirc: 1.e4 (finished)');

  state.trainer = trainer({ phase: 'recall', lineDone: true, at: 2 });
  rerender(view());
  expect(step()).toContain('Done');
});

it('does not count the extra pass over missed moves as another line', () => {
  const again = { ...runs[0]!, graded: new Set<string>(), guided: false };
  state.trainer = trainer({ phase: 'recall', queue: [...runs, again], run: again, completed: lines.map((l) => l.id) });
  render(view());
  expect(screen.getByText('Missed moves')).toBeInTheDocument();
  expect(within(screen.getByRole('list', { name: 'Lines in this session' })).getAllByRole('listitem')).toHaveLength(2);
});

it.each([
  ['seeing the moves', {}], ['the opponent replying', { ourTurn: false }], ['a wrong move', { miss: { uci: 'd7d5', fen: rep.nodes.root!.fen, verdict: { kind: 'off-book', san: 'd5', uci: 'd7d5' } } }],
  ['playing from memory', { phase: 'recall', completed: [lines[0]!.id] }], ['the end of a line', { phase: 'recall', lineDone: true, at: 2, completed: [lines[0]!.id] }],
] as [string, Partial<Trainer>][])('keeps one way out in the same place: %s', (_, over) => {
  state.trainer = trainer(over);
  const { container } = render(view());
  const back = screen.getByRole('link', { name: 'Back to Practice' });
  expect(back).toHaveAttribute('href', '/practice');
  expect(container.firstElementChild!.firstElementChild).toBe(back);
  expect(screen.queryByRole('button', { name: 'End session' })).toBeNull();
});

it('draws nothing until the reply has landed', () => {
  expect(trainerShapes(rep, trainer({ landing: true }))).toBeUndefined();
  expect(trainerShapes(rep, trainer({ ourTurn: false }))).toBeUndefined();
  expect(trainerShapes(rep, trainer({ landing: true, lineDone: true }))).toBeUndefined();
  expect(trainerShapes(rep, trainer({}))?.arrows).toEqual([{ from: 'd7', to: 'd6', tone: 'good' }]);
  expect(trainerShapes(rep, trainer({ phase: 'recall' }))).toBeUndefined();
});
