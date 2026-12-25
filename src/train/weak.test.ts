import { beforeEach, describe, expect, it } from 'vitest';
import { addLine, createRepertoire, linesOf } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import { freshReply, keepReply, repliesOf } from './replies';
import { nodeCardKey, review, type Cards, type Grade } from './srs';
import { WEAK_SPOTS, weakRuns } from './weak';

const HOUR = 3_600_000, NOW = 1_800_000_000_000;
const LINES = ['e4 d6 d4 Nf6 Nc3 g6', 'e4 d6 Nf3 Nf6 Nc3 g6', 'd4 Nf6 c4 g6 Nc3 Bg7', 'c4 Nf6 Nc3 g6 g3 Bg7', 'Nf3 Nf6 g3 g6 Bg2 Bg7', 'f4 d5 Nf3 Nf6'];
const rep: Repertoire = LINES.reduce((r, l) => addLine(r, r.rootId, l.split(' ')).rep, createRepertoire({ id: 'w', name: '', color: 'black' }));
const at = (moves: string): string => Object.values(rep.nodes).find((n) => {
  const path: string[] = [];
  for (let x = n; x.parentId; x = rep.nodes[x.parentId]!) path.unshift(x.san);
  return path.join(' ') === moves;
})!.id;
const card = (moves: string, grade: Grade, ago: number, r = rep): Cards => {
  const key = nodeCardKey(r, r.nodes[at(moves)]!);
  return { [key]: review(undefined, key, r.id, grade, NOW - ago) };
};
/** Marks a position as one where a share of players goes wrong. */
const trap = (r: Repertoire, moves: string, share: number, loss = 150): Repertoire =>
  ({ ...r, nodes: { ...r.nodes, [at(moves)]: { ...r.nodes[at(moves)]!, mistakes: [{ san: 'a6', games: 100, share, loss, line: [] }] } } });
const ask = (cards: Cards, r = rep, limit = 12) => weakRuns(r, linesOf(r), linesOf(r), cards, limit, NOW);
const asked = (cards: Cards, r = rep) => ask(cards, r).flatMap((x) => [...x.graded]);

describe('weak spots', () => {
  it('has nothing to ask before anything went wrong', () => expect(ask({})).toEqual([]));

  it('asks missed moves first, then ones that needed a hint, then the rest, and says why', () => {
    const r = trap(rep, 'd4 Nf6 c4', 0.2);
    const cards = { ...card('Nf3 Nf6 g3', 'good', 48 * HOUR), ...card('c4 Nf6 Nc3', 'hard', 48 * HOUR), ...card('e4 d6 d4', 'again', 48 * HOUR) };
    const runs = ask(cards, r);
    expect(runs.map((x) => [...x.graded][0])).toEqual(['e4 d6 d4', 'c4 Nf6 Nc3', 'd4 Nf6 c4', 'Nf3 Nf6 g3'].map(at));
    expect(runs.map((x) => [...x.why!.values()][0])).toEqual([
      'You got this move wrong before.', 'You needed help with this move last time.', "You haven't learned this move yet. 20% of club players go wrong here.", "You don't know this move well yet.",
    ]);
  });

  it('gives a found move a rest until the next day', () => {
    const key = nodeCardKey(rep, rep.nodes[at('e4 d6 d4')]!);
    const found = (ago: number) => ({ [key]: review(card('e4 d6 d4', 'again', 72 * HOUR)[key], key, rep.id, 'good', NOW - ago) });
    expect(asked(found(2 * HOUR))).toEqual([]);
    expect(asked(found(26 * HOUR))).toEqual([at('e4 d6 d4')]);
  });

  it('puts a move missed minutes ago last, and leaves it out when there is enough else', () => {
    const cards = { ...card('e4 d6 d4', 'again', HOUR / 6), ...card('c4 Nf6 Nc3', 'good', 48 * HOUR) };
    expect(asked(cards)).toEqual([at('c4 Nf6 Nc3'), at('e4 d6 d4')]);
    const many = LINES.flatMap((l) => l.split(' ').map((_, i, a) => a.slice(0, i + 1).join(' ')).filter((p) => p.split(' ').length % 2)).slice(1);
    const old = many.slice(0, WEAK_SPOTS).reduce<Cards>((c, m) => ({ ...c, ...card(m, 'again', 48 * HOUR) }), {});
    const last = many[WEAK_SPOTS]!;
    expect(asked({ ...old, ...card(last, 'again', HOUR / 6) })).not.toContain(at(last));
  });

  it('asks a place where others go wrong once a week, and only when the slip is common and costly', () => {
    const r = trap(trap(trap(rep, 'd4 Nf6 c4', 0.2), 'c4 Nf6 Nc3', 0.02), 'Nf3 Nf6 g3', 0.3, 20);
    expect(asked({}, r)).toEqual([at('d4 Nf6 c4')]);
    expect(asked(card('d4 Nf6 c4', 'good', 48 * HOUR), r)).toEqual([at('d4 Nf6 c4')]);
    expect(ask(card('d4 Nf6 c4', 'good', 48 * HOUR), r)[0]!.why!.values().next().value).toMatch(/know this move/);
  });

  it('never asks for more than ten at a time, however many went wrong', () => {
    const many = LINES.flatMap((l) => l.split(' ').map((_, i, a) => a.slice(0, i + 1).join(' ')).filter((p) => p.split(' ').length % 2));
    expect(many.length).toBeGreaterThan(WEAK_SPOTS);
    const cards = many.reduce<Cards>((c, m) => ({ ...c, ...card(m, 'again', 48 * HOUR) }), {});
    expect(asked(cards)).toHaveLength(WEAK_SPOTS);
    expect(ask(cards, rep, 5).flatMap((x) => [...x.graded])).toHaveLength(5);
  });

  it('asks the first moves of the game last, and not a whole line while there is something else', () => {
    const long = addLine(rep, rep.rootId, 'e4 d6 d4 Nf6 Nc3 g6 Be2 Bg7 h4 c5 dxc5 Qa5'.split(' ')).rep;
    const learned = (r: Repertoire, line: string) => {
      const sans = line.split(' ');
      return sans.map((_, i) => sans.slice(0, i + 1).join(' ')).filter((p) => p.split(' ').length % 2)
        .reduce<Cards>((c, m) => {
          const node = Object.values(r.nodes).find((n) => { const path: string[] = []; for (let x = n; x.parentId; x = r.nodes[x.parentId]!) path.unshift(x.san); return path.join(' ') === m; })!;
          const key = nodeCardKey(r, node);
          return { ...c, [key]: review(undefined, key, r.id, 'good', NOW - 48 * HOUR) };
        }, {});
    };
    const cards = { ...learned(long, 'e4 d6 d4 Nf6 Nc3 g6 Be2 Bg7 h4 c5 dxc5 Qa5'), ...learned(long, 'c4 Nf6 Nc3 g6 g3 Bg7') };
    const few = weakRuns(long, linesOf(long), linesOf(long), cards, 5, NOW).flatMap((x) => [...x.graded]).map((id) => long.nodes[id]!);
    expect(few).toHaveLength(5);
    expect(few.filter((n) => n.ply < 4)).toEqual([]);
  });

  it('stops after the last answer that is asked for', () => {
    const [run] = ask(card('e4 d6 d4', 'again', 48 * HOUR));
    expect(run!.line.sans).toEqual(['e4', 'd6', 'd4', 'Nf6']);
    expect(run!.line.decisions).toEqual([at('e4'), at('e4 d6 d4')]);
    expect(run!.startAt).toBe(3);
  });

  it("works for White's first move and keeps to the limit", () => {
    const white: Repertoire = { ...rep, id: 'v', color: 'white' };
    const key = nodeCardKey(white, white.nodes[white.rootId]!);
    const [run] = ask({ [key]: review(undefined, key, 'v', 'again', NOW - 48 * HOUR) }, white);
    expect(run!.line.sans).toHaveLength(1);
    expect(run!.line.decisions).toEqual([white.rootId]);
    const cards = { ...card('e4 d6 d4', 'again', 48 * HOUR), ...card('c4 Nf6 Nc3', 'again', 48 * HOUR) };
    expect(ask(cards, rep, 1)).toHaveLength(1);
  });
});

describe("the opponent's replies in practice games", () => {
  beforeEach(() => localStorage.clear());
  const shares: Record<string, number> = { e4: 0.6, d4: 0.3, c4: 0.1 };
  const r: Repertoire = { ...rep, nodes: Object.fromEntries(Object.values(rep.nodes).map((n) => [n.id, { ...n, share: n.ply === 1 ? shares[n.san] ?? 0 : n.share }])) };
  const allowed = (n: { san: string }) => n.san in shares;

  it('come up as often as people play them, without long repeats', () => {
    const before: string[] = [];
    const sans: string[] = [];
    for (let i = 0; i < 100; i++) {
      const n = freshReply(r, r.rootId, allowed, before, () => ((i * 37) % 100) / 100)!;
      before.push(n.id);
      sans.push(n.san);
    }
    for (const [san, share] of Object.entries(shares)) expect(Math.abs(sans.filter((x) => x === san).length - share * 100)).toBeLessThanOrEqual(6);
    expect(sans.join(' ')).not.toMatch(/(e4 ?){6}/);
    expect(freshReply(r, r.rootId, () => false, [])).toBeNull();
  });

  it('are remembered for each repertoire, also when the storage holds nonsense', () => {
    keepReply('a', '1');
    keepReply('a', '2');
    keepReply('b', '3');
    expect([repliesOf('a'), repliesOf('b'), repliesOf('c')]).toEqual([['1', '2'], ['3'], []]);
    localStorage.setItem('chess-theory:replies', '[');
    expect(repliesOf('a')).toEqual([]);
    for (let i = 0; i < 450; i++) keepReply('a', String(i));
    expect(repliesOf('a')).toHaveLength(400);
  });
});
