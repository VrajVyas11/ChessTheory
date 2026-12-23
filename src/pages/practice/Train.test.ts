import { describe, expect, it, vi } from 'vitest';
import { addLine, createRepertoire, linesOf } from '@/domain/tree';
vi.mock('./TrainerView', () => ({ TrainerView: () => null }));
vi.mock('@/content', () => ({ BUNDLED_ID: 'bundled', isShipped: () => false, loadShipped: vi.fn() }));
import { planRuns } from './Train';

describe('session planning', () => {
  it('excludes lines with no decisions for the repertoire side', () => {
    const rep = addLine(createRepertoire({ id: 'test', name: '', color: 'black' }), 'root', ['e4']).rep;
    const lines = linesOf(rep);
    const sizes = { fresh: 3, review: 12 };
    expect(planRuns('test', rep, lines, lines, {}, null, sizes)).toEqual([]);
    expect(planRuns('line', rep, lines, lines, {}, lines[0]!.id, sizes)).toEqual([]);
  });
  it('uses higher-level lines for reviews while lessons stay at the selected level', () => {
    const rep = addLine(createRepertoire({ id: 'test', name: '', color: 'white' }), 'root', ['e4', 'e5', 'Nf3']).rep;
    const all = linesOf(rep);
    const sizes = { fresh: 3, review: 12 };
    expect(planRuns('learn', rep, [], all, {}, null, sizes)).toEqual([]);
    expect(planRuns('test', rep, all, all, {}, null, sizes)).toHaveLength(1);
    expect(planRuns('line', rep, [], all, {}, all[0]!.id, sizes)).toHaveLength(1);
  });
  it('trains a line as it stands at the chosen level, not the longer one it is part of higher up', () => {
    const made = addLine(createRepertoire({ id: 'levels', name: '', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6']).rep;
    const rep = { ...made, nodes: Object.fromEntries(Object.values(made.nodes).map((n) => [n.id, { ...n, level: n.ply > 4 ? 4 as const : 1 as const }])) };
    const [short, long] = [linesOf(rep, 1), linesOf(rep, 4)];
    const plan = (id: string) => planRuns('line', rep, short, long, {}, id, { fresh: 3, review: 12 })[0]?.line.sans;
    expect(plan(short[0]!.id)).toEqual(['e4', 'd6', 'd4', 'Nf6']);
    // A line that only exists higher up is still trained whole.
    expect(plan(long[0]!.id)).toEqual(['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6']);
  });
});
