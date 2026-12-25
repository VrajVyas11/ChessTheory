import { describe, expect, it } from 'vitest';
import { timesPlayed } from './positions';
import { bookKey, fenBefore } from './replay';
import { buildReport, filterGames, NO_FILTER } from './report';
import { mistakeTasks, readDrill } from './tasks';
import { makeGame, makeReview, reviewMap, times } from './testkit';
import type { Cause, Game, GameReview, MoveReview, Pattern } from './types';

const ITALIAN = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 d3 h6 Nf3 e4 Qe2 Nxc4 dxc4 Bc5';
const slip = (causes: Cause[], best = 'd2d3', san = 'd3', over: Partial<MoveReview> = {}): Partial<MoveReview> => ({ causes, best: { uci: best, san, line: [san] }, ...over });
const report = (games: Game[], reviews: GameReview[]) => buildReport(games, reviewMap(reviews), [], NO_FILTER);
/** The positions behind a drill's address, as the practice page finds them. */
const drilled = (p: Pattern, games: Game[], reviews: GameReview[]) => mistakeTasks(games, reviewMap(reviews), readDrill(new URLSearchParams(p.drill!.split('?')[1])));

describe('one kind of mistake', () => {
  // The same reason in six games, in positions that differ, and other mistakes in between.
  const openings = ['e4 e5 Nf3 Nc6', 'd4 d5 c4 e6', 'c4 e5 Nc3 Nf6', 'Nf3 d5 g3 c5', 'b3 e5 Bb2 Nc6', 'f4 d5 Nf3 g6'];
  const games = openings.map((o) => makeGame(o));
  const reviews = games.map((g) => makeReview(g, { 1: slip(['other']), 3: slip(['fork'], 'a2a3', 'a3') }));
  it('is counted and leads to a drill with exactly those positions', () => {
    const fork = report(games, reviews).patterns.find((p) => p.id === 'cause:fork')!;
    expect(fork).toMatchObject({ tally: '6 times in 6 games', drill: '/games/practice?cause=fork' });
    const tasks = drilled(fork, games, reviews);
    expect(tasks.map((t) => t.gameId).sort()).toEqual(games.map((g) => g.id).sort());
    expect(tasks.every((t) => t.ply === 3)).toBe(true);
  });
  it('can be a phase, a piece or the move after a capture', () => {
    const game = makeGame(ITALIAN);
    const review = makeReview(game, {
      5: slip(['hung-piece'], 'f1b5', 'Bb5', { reply: { uci: 'c6c4', san: 'x', line: [] } }),
      9: slip(['other'], 'd2d3', 'd3'), 17: slip(['hung-piece'], 'b1c3', 'Nc3', { phase: 'middlegame', reply: { uci: 'c5h1', san: 'x', line: [] } }),
    });
    const plies = (query: string) => mistakeTasks([game], reviewMap([review]), readDrill(new URLSearchParams(query))).map((t) => t.ply).sort((a, b) => a - b);
    expect(plies('')).toEqual([5, 9, 17]);
    expect(plies('cause=hung-piece')).toEqual([5, 17]);
    expect(plies('cause=hung-piece&piece=b')).toEqual([5]);
    expect(plies('cause=hung-piece&piece=r')).toEqual([17]);
    expect(plies('phase=middlegame')).toEqual([17]);
    expect(plies('after=capture')).toEqual([17]);
    // What makes no sense is left out.
    expect(plies('cause=constructor&phase=x')).toEqual([5, 9, 17]);
  });
  it('reads the clock itself, also for reviews that noted no reason', () => {
    const game = makeGame(ITALIAN, { clock: { start: 300, increment: 0 }, clocks: times(18, (i) => (i < 8 ? 250 : 12)) });
    const reviewed = reviewMap([makeReview(game, { 5: slip(['other']), 13: slip(['other']) })]);
    expect(mistakeTasks([game], reviewed, { cause: 'time-pressure' }).map((t) => t.ply)).toEqual([13]);
  });
});

describe('the same wrong move again', () => {
  const again = (moves = ITALIAN, over: Partial<Game> = {}) => makeGame(moves, over);
  const played = (g: Game, loss = 18) => makeReview(g, { 7: slip(['other'], 'd2d3', 'd3', { loss }) });
  it('names the move, the games and the better move, and practises that position', () => {
    // Another order of moves reaches the same position. One game waits for its review, and in one the user played something else.
    const games = [again(), again(undefined, { result: 'win' }), again('e4 e5 Bc4 Nf6 Nf3 Nc6 Ng5 d5'), again(), again('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7')];
    const reviews = games.slice(0, 3).map((g) => played(g));
    const [first, ...rest] = report(games, reviews).repeats;
    expect(rest).toEqual([]);
    expect(first).toMatchObject({ title: 'You played 4.Ng5 here in 4 games', count: 4, total: 5, kind: 'weakness', action: { to: expect.stringMatching(/\?ply=7$/) } });
    expect(first!.detail).toBe('This position came up in 5 games. In 4 of them you played Ng5. Those games ended in 1 win and 3 losses.');
    expect(first!.advice).toBe('4.d3 is better. Ng5 costs about 18% of your winning chances.');
    expect(first!.examples).toHaveLength(1);
    const tasks = drilled(first!, games, reviews);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ played: { san: 'Ng5' }, better: { san: 'd3' } });
    expect(timesPlayed(games, tasks[0]!.fen, tasks[0]!.played.uci)).toBe(4);
  });
  it('needs two games, the same move and the same side', () => {
    const one = again();
    expect(report([one], [played(one)]).repeats).toEqual([]);
    const other = again('e4 e5 Nf3 Nc6 Bc4 Nf6 O-O Be7');
    expect(report([one, other], [played(one), played(other)]).repeats).toEqual([]);
    const theirs = again(ITALIAN, { color: 'black' });
    expect(report([one, theirs], [played(one)]).repeats).toEqual([]);
  });
  it('shows the costliest three first', () => {
    const lines = ['e4 e5 Nf3 Nc6 a3 Nf6 b3', 'd4 d5 c4 e6 a3 Nf6 b3', 'c4 e5 Nc3 Nf6 a3 Nc6 b3', 'f4 d5 Nf3 g6 a3 Bg7 b3'];
    const games = lines.flatMap((l) => [makeGame(l), makeGame(l)]);
    const reviews = games.map((g, i) => played(g, 15 + Math.floor(i / 2) * 5));
    expect(report(games, reviews).repeats.map((p) => p.advice)).toEqual([30, 25, 20].map((n) => `4.d3 is better. b3 costs about ${n}% of your winning chances.`));
  });
  it('gives a position its own address', () => {
    const g = again();
    const position = bookKey(fenBefore(g, 7));
    expect(readDrill(new URLSearchParams({ position, played: 'f3g5' }))).toMatchObject({ position, played: 'f3g5' });
  });
});

it('filters rated games', () => {
  const [rated, casual] = [makeGame('e4 e5 Nf3 Nc6'), makeGame('e4 e5 Nf3 Nc6', { rated: false })];
  expect(filterGames([rated!, casual!], NO_FILTER)).toHaveLength(2);
  expect(filterGames([rated!, casual!], { ...NO_FILTER, rated: true })).toEqual([rated]);
  expect(filterGames([rated!, casual!], { ...NO_FILTER, rated: false })).toEqual([casual]);
});
