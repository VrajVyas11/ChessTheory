import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addLine, createRepertoire, linesOf } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import type { EngineLine } from '@/analysis';
import { lineNames } from '@/shared';
import { lineRun } from '@/train';
import { Coach } from './Coach';
import { useOpinion } from './useOpinion';
import { initTrainer, nextUp, reduceTrainer, type Trainer } from './useTrainer';

const { analyse } = vi.hoisted(() => ({ analyse: vi.fn() }));
vi.mock('@/analysis', () => ({ analyseOnce: analyse }));
vi.mock('@/content', () => ({ BUNDLED_ID: 'bundled', isShipped: () => false, loadShipped: vi.fn() }));
beforeEach(() => { analyse.mockReset(); });

function Panel({ rep, t }: { rep: Repertoire; t: Trainer }) {
  return <MemoryRouter><Coach rep={rep} t={t} names={lineNames(rep, linesOf(rep))} opinion={useOpinion(rep, t.miss, t.expected)} /></MemoryRouter>;
}

describe('a wrong move', () => {
  const r = addLine(createRepertoire({ id: 'coach', name: '', color: 'white' }), 'root', ['e4']);
  const t = {
    phase: 'recall', expected: r.rep.nodes[r.id], node: r.rep.nodes.root,
    miss: { verdict: { kind: 'off-book', san: 'd4', uci: 'd2d4' }, uci: 'd2d4', fen: 'old' },
    retry: vi.fn(), giveHint: vi.fn(),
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

  it('offers the results after the last line', () => {
    const last = at(4, false, 'recall');
    render(<Panel rep={rep} t={{ ...last, next: { kind: 'end' } } as Trainer} />);
    expect(screen.getByRole('button', { name: 'See your results' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Finish for today' })).toBeNull();
    expect(reduceTrainer(reduceTrainer(initTrainer([run]), { type: 'end-run' }), { type: 'end-run' }).finished).toBe(true);
  });
});
