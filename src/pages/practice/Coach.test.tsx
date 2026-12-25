import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLine, createRepertoire, linesOf } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import type { EngineLine } from '@/analysis';
import { lineNames } from '@/shared';
import { useStore } from '@/store';
import { lineRun } from '@/train';
import { Coach } from './Coach';
import { useOpinion } from './useOpinion';
import { initTrainer, nextUp, reduceTrainer, type Trainer } from './useTrainer';

const { analyse } = vi.hoisted(() => ({ analyse: vi.fn() }));
vi.mock('@/analysis', () => ({ analyseOnce: analyse, useEngine: vi.fn(), EvalBar: () => null }));
vi.mock('@/content', () => ({ BUNDLED_ID: 'bundled', isShipped: () => false, loadShipped: vi.fn() }));
beforeEach(() => { analyse.mockReset().mockReturnValue(new Promise(() => {})); onTry.mockClear(); });

const onTry = vi.fn();
function Panel({ rep, t }: { rep: Repertoire; t: Trainer }) {
  return <MemoryRouter><Coach rep={rep} t={t} names={lineNames(rep, linesOf(rep))} opinion={useOpinion(rep, t.miss, t.expected)} onTry={onTry} /></MemoryRouter>;
}

describe('a wrong move', () => {
  const r = addLine(createRepertoire({ id: 'coach', name: '', color: 'white' }), 'root', ['e4']);
  const t = {
    phase: 'recall', expected: r.rep.nodes[r.id], node: r.rep.nodes.root,
    miss: { verdict: { kind: 'off-book', san: 'd4', uci: 'd2d4' }, uci: 'd2d4', fen: 'old' },
    retry: vi.fn(), giveHint: vi.fn(), run: { graded: new Set(['root']) }, answered: [], wrong: ['root'], helped: [], owed: {}, ourTurn: true,
  } as unknown as Trainer;

  it('ignores an old engine opinion even when the engine ignores cancellation', async () => {
    const pending: ((lines: EngineLine[]) => void)[] = [];
    analyse.mockImplementation(() => new Promise<EngineLine[]>((resolve) => pending.push(resolve)));
    const view = render(<Panel rep={r.rep} t={t} />);
    view.rerender(<Panel rep={r.rep} t={{ ...t, miss: { ...t.miss!, fen: 'new' } } as Trainer} />);
    await act(async () => { pending[0]!([{ cp: 110, pv: [] } as unknown as EngineLine]); });
    expect(screen.getByText(/Checking with Stockfish/)).toBeInTheDocument();
    await act(async () => { pending[1]!([{ cp: 250, pv: [] } as unknown as EngineLine]); });
    expect(screen.getByText(/Stockfish gives \+2.5/)).toBeInTheDocument();
  });

  it('says why without naming the move the learner still has to find', async () => {
    const known = { ...r.rep.nodes[r.id]!, cp: 40 };
    const fen = 'rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1';
    analyse.mockResolvedValue([{ cp: -110, pv: ['e5'] }]);
    render(<Panel rep={r.rep} t={{ ...t, expected: known, miss: { verdict: { kind: 'off-book', san: 'f3', uci: 'f2f3' }, uci: 'f2f3', fen } } as Trainer} />);
    const alert = screen.getByRole('alert');
    expect(await screen.findByText('Black answers 1…e5 and it costs you about 1.5 pawns.')).toBeInTheDocument();
    expect(alert).not.toHaveTextContent('e4');
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus();
  });

  it('opens the free board with the wrong move on it, inside the lesson', () => {
    const view = render(<Panel rep={r.rep} t={t} />);
    fireEvent.click(screen.getByRole('button', { name: 'See why' }));
    expect(onTry).toHaveBeenCalledWith('d2d4');
    expect(screen.queryByRole('link')).toBeNull();
    // A move from another line is no mistake, so looking at the engine now is help.
    view.rerender(<Panel rep={r.rep} t={{ ...t, wrong: [], miss: { ...t.miss!, verdict: { kind: 'other-line', san: 'd4', uci: 'd2d4' } } } as unknown as Trainer} />);
    expect(screen.getByRole('button', { name: /^Try it out/ })).toHaveTextContent('counts as a hint');
  });
});

describe('what the panel says between moves', () => {
  let rep = addLine(createRepertoire({ id: 'pirc', name: 'Pirc', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6']).rep;
  rep = addLine(rep, 'root', ['e4', 'd6', 'Nc3', 'g6']).rep;
  const lines = linesOf(rep);
  const run = lineRun(rep, lines[0]!, true, {});
  /** The panel for a state of the reducer, as the hook would hand it over. */
  const at = (n: number, landing: boolean, phase: 'guide' | 'recall' = 'guide') => {
    const s = { ...initTrainer([run, lineRun(rep, lines[1]!, true, {})]), at: n, phase };
    const ids = run.line.nodeIds;
    const node = rep.nodes[ids[n - 1] ?? 'root']!;
    return { ...s, run, node, expected: rep.nodes[ids[n] ?? ''], ourTurn: n % 2 === 1, landing, lineDone: n >= ids.length, next: nextUp(s), giveHint: vi.fn(), endRun: vi.fn(), go: vi.fn(), finish: vi.fn(), retry: vi.fn() } as unknown as Trainer;
  };
  const spoilers = /d6|Nf6/;

  it.each(['guide', 'recall'] as const)('never names the learner\'s next move before the opponent has moved and landed (%s)', (phase) => {
    const view = render(<Panel rep={rep} t={at(0, false, phase)} />);
    expect(view.container).not.toHaveTextContent(spoilers);
    expect(screen.getByRole('heading')).toHaveTextContent("Watch White's move");
    view.rerender(<Panel rep={rep} t={at(1, true, phase)} />);
    expect(view.container).not.toHaveTextContent(spoilers);
    view.rerender(<Panel rep={rep} t={at(2, false, phase)} />);
    expect(screen.getByRole('heading')).toHaveTextContent('White is replying');
    expect(view.container).not.toHaveTextContent('Nf6');
    view.rerender(<Panel rep={rep} t={at(3, true, phase)} />);
    expect(screen.getByRole('heading')).toHaveTextContent('White is replying');
    expect(view.container).not.toHaveTextContent('Nf6');
    view.rerender(<Panel rep={rep} t={at(3, false, phase)} />);
    expect(screen.getByRole('heading')).toHaveTextContent(phase === 'guide' ? 'Play 2…Nf6' : 'Your move');
  });

  it('names the next thing on the main button, which Enter presses', () => {
    const seen = at(4, false);
    const view = render(<Panel rep={rep} t={seen} />);
    expect(screen.getByRole('button', { name: 'Play it from memory' })).toHaveFocus();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(seen.endRun).toHaveBeenCalledTimes(1);

    const done = at(4, false, 'recall');
    view.rerender(<Panel rep={rep} t={done} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next line: Pirc: 2.Nc3' }));
    expect(done.endRun).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Repeat this line' }));
    expect(done.go).toHaveBeenCalledWith('guide');
    fireEvent.click(screen.getByRole('button', { name: 'Finish for today' }));
    expect(done.finish).toHaveBeenCalled();
  });

  it('says at the start of a line how it differs from the last one, and only there', () => {
    let two = addLine(createRepertoire({ id: 'two', name: 'Pirc', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'f4', 'Bg7']).rep;
    two = addLine(two, 'root', ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Nf3', 'Bg7']).rep;
    const [a, b] = linesOf(two);
    const first = lineRun(two, a!, true, {});
    const second = { ...lineRun(two, b!, true, {}), startAt: 7 };
    const on = (n: number, phase: 'guide' | 'recall') => ({
      ...at(1, false), queue: [first, second], run: second, at: n, phase, lineDone: false, landing: false,
      node: two.nodes[b!.nodeIds[n - 1]!], expected: two.nodes[b!.nodeIds[n]!], ourTurn: n % 2 === 1,
    }) as unknown as Trainer;
    const text = 'Same as the last line until 4.f4. This time White plays 4.Nf3.';
    const view = render(<Panel rep={two} t={on(6, 'guide')} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    view.rerender(<Panel rep={two} t={on(1, 'guide')} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    view.rerender(<Panel rep={two} t={{ ...on(7, 'guide'), run: { ...second, startAt: 5 } } as Trainer} />);
    expect(screen.queryByText(text)).toBeNull();
    const review = { ...second, guided: false };
    view.rerender(<Panel rep={two} t={{ ...on(7, 'recall'), queue: [first, review], run: review } as Trainer} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(view.container).not.toHaveTextContent('Bg7');
  });

  it('shows who is better and what to aim for once the line is over', () => {
    const end = rep.nodes[lines[0]!.id]!;
    const known: Repertoire = { ...rep, nodes: { ...rep.nodes, [end.id]: { ...end, cp: 30 } }, chapters: [{ id: 'c', opening: '', name: 'Classical', nodeId: lines[0]!.nodeIds[0]!, summary: '', plans: ['Castle early.', 'Play …e5.'] }] };
    const over = { ...at(4, false, 'recall'), run: { ...run, line: { ...run.line, chapterId: 'c' } } } as Trainer;
    render(<Panel rep={known} t={over} />);
    const box = within(screen.getByRole('region', { name: 'The final position' }));
    expect(box.getByRole('heading', { name: /The position is about level\s*\+0\.3/ })).toBeInTheDocument();
    expect(box.getByText('That is a good result for Black.')).toBeInTheDocument();
    expect(box.getAllByRole('listitem').map((x) => x.textContent)).toEqual(['Castle early.', 'Play …e5.']);
    expect(analyse).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^Next line/ })).toHaveFocus();
  });

  it('offers the results after the last line', () => {
    const last = at(4, false, 'recall');
    render(<Panel rep={rep} t={{ ...last, next: { kind: 'end' } } as Trainer} />);
    expect(screen.getByRole('button', { name: 'See your results' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Finish for today' })).toBeNull();
    expect(reduceTrainer(reduceTrainer(initTrainer([run]), { type: 'end-run' }), { type: 'end-run' }).finished).toBe(true);
  });
});

describe('another coach', () => {
  const { rep } = addLine(createRepertoire({ id: 'pirc', name: 'Pirc', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6']);
  const run = lineRun(rep, linesOf(rep)[0]!, true, {});
  const [, , d4, nf6] = run.line.nodeIds.map((id) => rep.nodes[id]!);
  const at = (over: object) => ({ ...initTrainer([run]), run, node: d4, expected: nf6, ourTurn: true, landing: false, lineDone: false, at: 3, giveHint: vi.fn(), ...over }) as unknown as Trainer;
  afterEach(() => act(() => useStore.getState().updateSettings({ coach: 'clara' })));

  it.each(['edmund', 'rhea', 'otis'])('asks without the answer and explains it in other words once it is shown (%s)', (coach) => {
    act(() => useStore.getState().updateSettings({ coach }));
    const view = render(<Panel rep={rep} t={at({ phase: 'recall' })} />);
    expect(screen.getByRole('heading')).toHaveTextContent('Your move');
    expect(view.container).toHaveTextContent('2.d4');
    expect(view.container).not.toHaveTextContent(/Nf6|f6/);
    view.rerender(<Panel rep={rep} t={at({ phase: 'recall', hint: 1 })} />);
    expect(view.container).toHaveTextContent('g8');
    expect(view.container).not.toHaveTextContent('f6');
    view.rerender(<Panel rep={rep} t={at({ phase: 'guide' })} />);
    expect(screen.getByRole('heading')).toHaveTextContent('Play 2…Nf6');
    expect(view.container).toHaveTextContent('f6');
  });
});

it('says why a weak spot is asked, only at that move', () => {
  const rep = addLine(createRepertoire({ id: 'why', name: '', color: 'white' }), 'root', ['e4', 'e5', 'Nf3']).rep;
  const line = linesOf(rep)[0]!;
  const run = { line, startAt: 0, graded: new Set([rep.rootId]), guided: false, why: new Map([[rep.rootId, 'You got this move wrong 2 times.']]) };
  const at = (n: number): Trainer => ({ ...initTrainer([run]), at: n, run, node: rep.nodes[line.nodeIds[n - 1] ?? rep.rootId], expected: rep.nodes[line.nodeIds[n]!], ourTurn: true, landing: false, lineDone: false, giveHint: vi.fn() } as unknown as Trainer);
  const view = render(<Panel rep={rep} t={at(0)} />);
  expect(screen.getByText('You got this move wrong 2 times.')).toBeInTheDocument();
  view.rerender(<Panel rep={rep} t={at(2)} />);
  expect(screen.queryByText('You got this move wrong 2 times.')).toBeNull();
});
