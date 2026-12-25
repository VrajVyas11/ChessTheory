import { describe, expect, it } from 'vitest';
import { addMove, createRepertoire, linesOf } from '@/domain/tree';
import type { Color, Level, Repertoire } from '@/domain/types';
import { reach, readiness, readyLimit } from './ready';
import { planReview, reviewRuns } from './runs';
import { nodeCardKey, review, type Cards } from './srs';

/** Lines as "e4:0.6 c5 Nf3:0.5@2": the share of a move after a colon, its level after an @. */
function tree(color: Color, ...lines: string[]): Repertoire {
  let rep = createRepertoire({ id: 'r', name: 'R', color });
  for (const line of lines) {
    let at = rep.rootId;
    for (const word of line.split(' ')) {
      const [, san, share, level] = /^([^:@]+)(?::([\d.]+))?(?:@(\d))?$/.exec(word)!;
      const made = addMove(rep, at, san!, { ...(share ? { share: Number(share) } : {}), level: Number(level ?? 1) as Level })!;
      [rep, at] = [made.rep, made.id];
    }
  }
  return rep;
}
const at = (rep: Repertoire, sans: string) => sans.split(' ').filter(Boolean).reduce((id, san) => rep.nodes[id]!.children.find((c) => rep.nodes[c]!.san === san)!, rep.rootId);
const know = (rep: Repertoire, ...positions: string[]): Cards => Object.fromEntries(positions.map((p) => {
  const key = nodeCardKey(rep, rep.nodes[at(rep, p)]!);
  return [key, review(undefined, key, rep.id, 'good', 0)];
}));
const check = (rep: Repertoire, cards: Cards, level: Level = 1) => readiness(rep, level, linesOf(rep, level), cards)!;

describe('readiness', () => {
  // After 1.e4 c5 White plays 2.Nf3 in 6 of 10 games and 2.Nc3 in 2 of 10. The other two are left out by the first choice.
  const sicilian = tree('black', 'e4:0.5 c5 Nf3:0.6 d6 d4:0.7 cxd4', 'e4:0.5 c5 Nf3:0.6 d6 Bc4:0.1 Nf6', 'e4:0.5 c5 Nc3:0.2 Nc6');

  it('starts where the opponent first has a choice, and counts missing replies after that', () => {
    expect(check(sicilian, {})).toMatchObject({ ready: 0, best: expect.closeTo(0.25 + 0.75 * 0.8) });
    const { ready } = check(sicilian, know(sicilian, 'e4', 'e4 c5 Nc3'));
    expect(ready).toBeCloseTo(0.25);
  });

  it('names the unknown answer that loses the most games, and a line that teaches it', () => {
    expect(check(sicilian, {}).gap).toMatchObject({ share: 1, node: { san: 'e4' } });
    const first = check(sicilian, know(sicilian, 'e4')).gap!;
    expect(first.node.san).toBe('Nf3');
    expect(first.share).toBeCloseTo(0.75);
    const later = check(sicilian, know(sicilian, 'e4', 'e4 c5 Nf3', 'e4 c5 Nc3')).gap!;
    expect(later.node.san).toBe('d4');
    expect(later.share).toBeCloseTo(0.525);
    expect(later.line.decisions).toContain(later.node.id);
  });

  it('has no gap and reaches the limit once everything is known', () => {
    const all = know(sicilian, 'e4', 'e4 c5 Nf3', 'e4 c5 Nc3', 'e4 c5 Nf3 d6 d4', 'e4 c5 Nf3 d6 Bc4');
    const r = check(sicilian, all);
    expect(r.gap).toBeNull();
    expect(r.ready).toBeCloseTo(r.best);
    expect(r.best).toBe(readyLimit(sicilian, 1));
  });

  it('starts at the same place on every level, so a higher level never lowers the limit', () => {
    const rep = tree('black', 'e4:0.5 c5 Nf3:0.6 d6', 'e4:0.5 c5 Nc3:0.2@2 Nc6@2');
    expect(readyLimit(rep, 1)).toBeCloseTo(0.75);
    expect(readyLimit(rep, 2)).toBeCloseTo(1);
  });

  it('asks for no more than five moves', () => {
    const rep = tree('white', 'e4 e5:0.6 Nf3 Nc6:1 Bb5 a6:1 Ba4 Nf6:1 O-O Be7:1 Re1', 'e4 c5:0.4 Nf3');
    const r = check(rep, know(rep, '', 'e4 e5', 'e4 c5', 'e4 e5 Nf3 Nc6', 'e4 e5 Nf3 Nc6 Bb5 a6', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6'));
    expect(r).toMatchObject({ ready: expect.closeTo(1), gap: null });
  });

  it('follows a transposition and adds up the ways into a position', () => {
    const rep = tree('white', 'd4 Nf6:0.6 c4 e6:1 Nc3 Bb4:0.5 e3', 'd4 e6:0.4 c4 Nf6:0.5');
    const r = check(rep, know(rep, '', 'd4 Nf6', 'd4 e6', 'd4 Nf6 c4 e6'));
    expect(r.gap!.node.san).toBe('Bb4');
    expect(r.gap!.share).toBeCloseTo((0.6 + 0.4 * 0.5) * 0.5);
  });

  it('gives no score where nobody counted how often moves are played', () => {
    expect(readiness(tree('white', 'e4 e5 Nf3'), 4, [], {})).toBeNull();
  });

  it('leaves out a move the learner added beside counted ones, because its share is unknown', () => {
    const rep = tree('black', 'e4:0.5 c5 Nf3:0.6 d6', 'e4:0.5 c5 Nc3:0.4 Nc6', 'd4 d5');
    expect(readyLimit(rep, 1)).toBeCloseTo(1);
  });
});

describe('catching up', () => {
  const rare = tree('black', 'a3:0.05 e5 b3:0.5 d5 c3:0.5 Nf6 d3:0.5 Bd6', 'e4:0.6 c5', 'd4:0.35 d5');
  const lines = linesOf(rare);
  const everything = (rep: Repertoire): Cards => Object.fromEntries(linesOf(rep).flatMap((l) => l.decisions).map((d) => {
    const key = nodeCardKey(rep, rep.nodes[d]!);
    return [key, review(undefined, key, rep.id, 'good', 0)];
  }));
  const names = (runs: { line: { sans: string[] } }[]) => runs.map((r) => r.line.sans[0]);

  it('asks for exactly as many moves as fit, and ends the last line there', () => {
    const { runs } = planReview(rare, lines, everything(rare), 3, 1e12);
    expect(runs.map((r) => r.graded.size)).toEqual([3]);
    for (const limit of [1, 2, 3, 4, 5, 6]) expect(planReview(rare, lines, everything(rare), limit, 1e12).runs.reduce((n, r) => n + r.graded.size, 0)).toBe(limit);
    const [cut] = planReview(rare, lines.filter((l) => l.sans[0] === 'a3'), everything(rare), 3, 1e12).runs;
    expect(cut!.line.sans).toEqual(['a3', 'e5', 'b3', 'd5', 'c3', 'Nf6']);
  });

  it('keeps to the fewest lines while the due moves about fit in a session', () => {
    const plan = planReview(rare, lines, everything(rare), 4, 1e12);
    expect(plan).toMatchObject({ due: 6, behind: false });
    expect(names(plan.runs)).toEqual(['a3']);
    expect(planReview(rare, lines, {}, 5)).toEqual({ runs: [], due: 0, behind: false });
  });

  it('takes what comes up most in real games first when there is far too much', () => {
    const rep = tree('black', 'a3:0.05 e5 b3:0.5 d5', 'a3:0.05 e5 c3:0.4 d5', 'h3:0.05 e5', 'g3:0.05 d5', 'd4:0.3 d5', 'e4:0.5 c5');
    const plan = planReview(rep, linesOf(rep), everything(rep), 2, 1e12);
    expect(plan).toMatchObject({ due: 7, behind: true });
    expect(names(plan.runs)).toEqual(['e4', 'd4']);
    expect(names(reviewRuns(rep, linesOf(rep), everything(rep), 2, 1e12))).toEqual(['e4', 'd4']);
    expect(names(planReview(rep, linesOf(rep), everything(rep), 20, 1e12).runs)).toHaveLength(6);
  });

  it('shares games out evenly without counts and copes with moves taken back and forth', () => {
    const rep = tree('white', 'e4 e5 Nf3', 'e4 c5 Nf3', 'Nf3 Nf6 Ng1 Ng8');
    expect(reach(rep).get(nodeCardKey(rep, rep.nodes[at(rep, 'e4 e5')]!)))
      .toBeCloseTo(reach(rep).get(nodeCardKey(rep, rep.nodes[at(rep, 'e4 c5')]!))!);
  });
});
