import { describe, expect, it } from 'vitest';
import { addLine, addMove, annotate, createRepertoire, linesOf, positionIndex } from '@/domain/tree';
import { START_FEN, destinations } from '@/domain/chess';
import type { Cards } from './srs';
import { cardKey, isDue, learnedShare, lineStrength, nodeCardKey, progressOf, review, strength } from './srs';
import { decisionsUnder, lessonRuns, lineRun, pickReply, punishRuns, reviewRuns, missedRuns } from './runs';
import { judge } from './judge';

const base = () => createRepertoire({ id: 'test', name: 'Test', color: 'black' });
const fixture = () => addLine(base(), 'root', ['e4', 'd6', 'd4', 'Nf6']).rep;
describe('spaced repetition', () => {
  it.each(['again', 'hard', 'good', 'easy'] as const)('schedules %s and revives JSON dates', (grade) => {
    const key = cardKey('test', START_FEN);
    const first = review(undefined, key, 'test', grade, 100000);
    expect(first.reps).toBe(1);
    expect(first.wrong).toBe(grade === 'again' ? 1 : 0);
    expect(first.right).toBe(grade === 'again' ? 0 : 1);
    const second = review(JSON.parse(JSON.stringify(first)), key, 'test', 'good', first.due);
    expect(second.reps).toBe(2);
    expect(second.due).toBeGreaterThan(first.due);
    expect(isDue(first, first.due)).toBe(true);
    expect(isDue(undefined)).toBe(false);
  });
  it('counts a transposed decision once and categorises strength', () => {
    let rep = addLine(base(), 'root', ['Nf3', 'Nf6', 'g3', 'g6', 'Bg2', 'Bg7']).rep;
    rep = addLine(rep, 'root', ['g3', 'g6', 'Nf3', 'Nf6', 'Bg2', 'Bg7']).rep;
    const lines = linesOf(rep);
    const twins = lines.map((l) => l.decisions[2]!);
    expect(nodeCardKey(rep, rep.nodes[twins[0]!]!)).toBe(nodeCardKey(rep, rep.nodes[twins[1]!]!));
    const key = nodeCardKey(rep, rep.nodes[twins[0]!]!);
    const card = { ...review(undefined, key, rep.id, 'good', 0), stability: 35 };
    const p = progressOf(rep, twins, { [key]: card }, card.due);
    expect(p).toEqual({ total: 1, new: 0, learning: 0, known: 0, mastered: 1, due: 1 });
    expect(learnedShare(p)).toBe(1);
    expect(strength(undefined)).toBe('new');
    expect(strength({ ...card, stability: 5 })).toBe('known');
    expect(lineStrength(rep, lines[0]!, { [key]: card })).toBe('new');
  });
});

describe('run planning', () => {
  it('starts at the first fresh decision, including White at the root', () => {
    const rep = fixture();
    const lines = linesOf(rep);
    const ds = lines[0]!.decisions;
    const key = nodeCardKey(rep, rep.nodes[ds[0]!]!);
    const cards = { [key]: review(undefined, key, rep.id, 'good', 0) };
    const run = lessonRuns(rep, lines, cards, 10)[0]!;
    expect(run.startAt).toBe(3);
    expect([...run.graded]).toEqual([ds[1]]);
    expect(run.guided).toBe(true);
    const white = { ...rep, color: 'white' as const };
    expect(lessonRuns(white, linesOf(white), {}, 1)[0]!.startAt).toBe(0);
    expect(lessonRuns(rep, lines, {}, 0)).toEqual([]);
    expect(lessonRuns(base(), [], {}, 2)).toEqual([]);
  });
  it('covers due and weak positions once across shared lines and respects limits', () => {
    const rep = addLine(fixture(), 'root', ['e4', 'd6', 'Nc3', 'Nf6']).rep;
    const lines = linesOf(rep);
    const cards: Cards = {};
    for (const d of decisionsUnder(rep, 'root', 4)) {
      const key = nodeCardKey(rep, rep.nodes[d]!);
      cards[key] = review(undefined, key, rep.id, 'again', 0);
    }
    for (const runs of [reviewRuns(rep, lines, cards, 20, 1e12), missedRuns(rep, lines, cards, 20)]) {
      const graded = runs.flatMap((r) => [...r.graded].map((d) => nodeCardKey(rep, rep.nodes[d]!)));
      expect(new Set(graded).size).toBe(graded.length);
      expect(graded).toHaveLength(Object.keys(cards).length);
      expect(runs.every((r) => r.startAt < r.line.nodeIds.length && r.graded.size)).toBe(true);
    }
    expect(reviewRuns(rep, lines, cards, 1, 1e12)).toHaveLength(1);
    expect(reviewRuns(rep, lines, {}, 10)).toEqual([]);
  });
  it('creates full line tests and starts punishment after the marked mistake', () => {
    let rep = fixture();
    const line = linesOf(rep)[0]!;
    rep = annotate(rep, line.nodeIds[2]!, { nags: [2] });
    expect(lineRun(rep, line, false, {}).graded.size).toBe(2);
    const punish = punishRuns(rep, [line], 1, () => 0)[0]!;
    expect(punish.startAt).toBe(3);
    expect([...punish.graded]).toEqual([line.nodeIds[2]]);
    expect(punishRuns(base(), [], 1)).toEqual([]);
  });
  it('picks weighted replies, honours filters and handles empty positions', () => {
    const a = addMove(base(), 'root', 'e4', { share: 0.9 })!;
    const b = addMove(a.rep, 'root', 'd4', { share: 0.1 })!;
    expect(pickReply(b.rep, 'root', () => true, () => 0.89)?.san).toBe('e4');
    expect(pickReply(b.rep, 'root', () => true, () => 0.91)?.san).toBe('d4');
    expect(pickReply(b.rep, 'root', (n) => n.san === 'd4', () => 0)?.san).toBe('d4');
    expect(pickReply(b.rep, 'root', () => false)).toBeNull();
  });
  it('plans 700 lines and counts progress in under 50ms after warmup', () => {
    let rep = fixture();
    const queue = ['root'];
    let count = Object.keys(rep.nodes).length;
    while (count < 2000) {
      const parent = queue.shift()!;
      for (const [from, tos] of destinations(rep.nodes[parent]!.fen)) {
        for (const to of tos.slice(0, 2)) {
          const added = addMove(rep, parent, from + to);
          if (!added) continue;
          rep = added.rep;
          queue.push(added.id);
          if (added.added) count++;
          if (count >= 2000) break;
        }
        if (count >= 2000) break;
      }
    }
    const lines = linesOf(rep).slice(0, 700);
    expect(lines).toHaveLength(700);
    const cards: Cards = {};
    for (const id of new Set(lines.flatMap((l) => l.decisions))) {
      const key = nodeCardKey(rep, rep.nodes[id]!);
      cards[key] = review(undefined, key, rep.id, 'again', 0);
    }
    reviewRuns(rep, lines, cards, 12, 1e12);
    const start = performance.now();
    reviewRuns(rep, lines, cards, 12, 1e12);
    progressOf(rep, lines.flatMap((l) => l.decisions), cards);
    expect(performance.now() - start).toBeLessThan(50);
  }, 30_000); // Building the 2,000-node tree is slow on a busy machine; the limit under test is the 50ms.
});

describe('move judgement', () => {
  it('distinguishes right, other line, alternative, known mistake, off book and illegal moves', () => {
    let rep = addLine(fixture(), 'root', ['e4', 'e5']).rep;
    const at = rep.nodes[linesOf(rep)[0]!.nodeIds[0]!]!;
    rep = { ...rep, nodes: { ...rep.nodes, [at.id]: { ...at, alts: ['c5'], mistakes: [{ san: 'f6', games: 10, share: 0.1, loss: 200, line: ['Nxe5'] }] } } };
    const index = positionIndex(rep);
    const expected = rep.nodes[at.children[0]!]!;
    const check = (move: string) => judge(rep, rep.nodes[at.id]!, expected, move, index)?.kind;
    expect(check('d7d6')).toBe('right');
    expect(check('e7e5')).toBe('other-line');
    expect(check('c7c5')).toBe('alternative');
    expect(check('f7f6')).toBe('mistake');
    expect(check('a7a6')).toBe('off-book');
    expect(check('e7e4')).toBeUndefined();
    expect(judge(rep, at, undefined, 'e7e5', index)?.kind).toBe('right');
  });
  it('accepts an expected move from the canonical transposed position', () => {
    const a = addLine(base(), 'root', ['Nf3', 'Nf6', 'g3', 'g6', 'Bg2', 'Bg7']);
    const b = addLine(a.rep, 'root', ['g3', 'g6', 'Nf3', 'Nf6', 'Bg2']);
    expect(judge(b.rep, b.rep.nodes[b.id]!, b.rep.nodes[a.id], 'f8g7', positionIndex(b.rep))?.kind).toBe('right');
  });
});
