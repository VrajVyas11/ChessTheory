import { describe, expect, it } from 'vitest';
import { play } from '@/domain/chess';
import { DEMO } from '../demo';
import { buildReport, NO_FILTER } from '../report';
import { readMoves } from '../sites/moves';
import { makeGame, makeRepertoire, makeReview, reviewMap, times } from '../testkit';
import type { Game, GameReview, MoveReview, Pattern } from '../types';

const find = (id: string, games: Game[], reviews: GameReview[] = [], reps = [] as ReturnType<typeof makeRepertoire>[], activeId?: string): Pattern | undefined =>
  buildReport(games, reviewMap(reviews), reps, NO_FILTER, { activeId }).patterns.find((p) => p.id.startsWith(id));

const black = (moves: string, over: Partial<Game> = {}) => makeGame(moves, { color: 'black', ...over });
const LOOPS = [['Rb1', 'Rb8', 'Ra1', 'Ra8'], ['Rb1', 'Kh8', 'Ra1', 'Kg8'], ['Rg1', 'Rg8', 'Rh1', 'Rh8'], ['Rb1', 'Rg8', 'Ra1', 'Rh8']];
/** Makes a game longer by moving rooks or a king back and forth, whichever the position allows. */
const pad = (moves: string, plies: number) => {
  const start = moves.split(' ');
  const long = LOOPS.map((loop) => [...start, ...times(plies - start.length, (i) => loop[i % 4]!)]).find((list) => readMoves(list));
  return long?.join(' ') ?? moves;
};
const SETUP = 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O';
const rep = makeRepertoire('black', ['e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O']);

describe('leaving the repertoire', () => {
  const left = (n: number, result: Game['result'] = 'loss') => times(n, () => black('e4 d6 d4 Nf6 Nc3 Nbd7 Nf3 e5', { result }));
  const stayed = times(4, () => black('e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7', { result: 'win' }));
  it('names the position, the move and the expected one', () => {
    const p = find('left:', [...left(3), ...stayed], [], [rep])!;
    expect(p).toMatchObject({ kind: 'weakness', area: 'opening', title: 'You leave your repertoire on move 3, after 3.Nc3', count: 3, total: 7 });
    expect(p.detail).toBe('This position came up in 7 games. In 3 of them you played Nbd7 instead of g6. Those games ended in 3 losses.');
    expect(p.examples[0]).toMatchObject({ ply: 6, played: { san: 'Nbd7' }, better: { from: 'g7', to: 'g6', san: 'g6' } });
    const node = p.action!.to.match(/^\/train\?mode=line&line=(.+)$/)![1]!;
    expect(rep.nodes[node]!.san).toBe('g6');
  });
  it('is quiet about two cases', () => expect(find('left:', [...left(2), ...stayed], [], [rep])).toBeUndefined());
  it('only links to the repertoire that is open', () => {
    expect(find('left:', left(3), [], [rep], 'another')!.action!.to).toMatch(/^\/games\/lichess%3Atest\d+\?ply=6$/);
  });
  it('suggests adding the move when the engine likes it', () => {
    const games = left(3);
    const p = find('left:', games, games.map((g) => makeReview(g, { 6: { loss: 1, judgement: 'good', causes: [], why: '' } })), [rep])!;
    expect(p.advice).toContain('The engine has nothing against Nbd7.');
    expect(p.action!.to).toMatch(/^\/explore\?node=\w+&try=b8d7$/);
  });
  it('treats another first move as a choice of opening', () => {
    const games = [...times(3, () => black('e4 e5 Nf3 Nc6')), ...stayed];
    expect(find('left:', games, [], [rep])!.title).toBe('You often don\'t play your repertoire against 1.e4');
    expect(find('left:', [...games, ...stayed], [], [rep])).toBeUndefined();
  });
  it('finds moves the repertoire has no answer to', () => {
    const gaps = (n: number) => times(n, () => black('e4 d6 d4 Nf6 Nc3 g6 h4 Bg7'));
    const p = find('gap:', [...gaps(3), ...stayed], [], [rep])!;
    expect(p).toMatchObject({ title: 'Your repertoire has no answer to 4.h4', count: 3, total: 7 });
    expect(p.action!.to).toMatch(/^\/explore\?node=\w+&try=h2h4$/);
    expect(p.examples[0]).toMatchObject({ ply: 8, played: { san: 'Bg7' } });
    expect(find('gap:', [...gaps(2), ...stayed], [], [rep])).toBeUndefined();
  });
});

describe('openings', () => {
  const played = (name: string, results: string) => [...results].map((r) => makeGame('e4 e5 Nf3 Nc6', { opening: { eco: 'C50', name }, result: r === 'w' ? 'win' : r === 'l' ? 'loss' : 'draw' }));
  it('that score far below the ratings, or far above', () => {
    expect(find('opening:', played('Italian Game', 'lllllllw'))).toMatchObject({ kind: 'weakness', title: 'The Italian Game costs you points as White', count: 7, total: 8 });
    expect(find('opening:', played('Italian Game', 'wwwwwwwl'))).toMatchObject({ kind: 'strength', title: 'You do well in the Italian Game as White' });
  });
  it('but not from a few games or a gap that may be chance', () => {
    expect(find('opening:', played('Italian Game', 'lllll'))).toBeUndefined();
    expect(find('opening:', played('Italian Game', 'llllwwwd'))).toBeUndefined();
  });
  it('and the repertoire itself', () => {
    const inBook = times(6, () => black('e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7', { result: 'win' }));
    const out = times(6, () => black('e4 d6 d4 e5 dxe5 dxe5'));
    expect(find('stays-in-book', [...inBook, ...out], [], [rep])).toMatchObject({ kind: 'strength', count: 6, total: 12 });
    expect(find('stays-in-book', [...inBook.slice(1), ...out], [], [rep])).toBeUndefined();
  });
});

describe('plans', () => {
  const quiet = () => black(pad(`${SETUP} a6 h3 h6`, 32));
  const active = (move: string) => black(pad(`${SETUP} ${move} h3 h6`, 32), { result: 'win' });
  it('the break with ...c5 or ...e5 that never comes', () => {
    const p = find('no-break', [...times(3, quiet), active('c5'), active('e5'), active('c5')])!;
    expect(p).toMatchObject({ title: 'You wait too long with ...c5 or ...e5', area: 'plans', count: 3, total: 6 });
    expect(p.detail).toBe('In 3 of 6 games with the Pirc or King\'s Indian setup you had played neither pawn move by move 15. You scored 0% in them and 100% in the others.');
    expect(find('no-break', [...times(2, quiet), active('c5')])).toBeUndefined();
    // Waiting is no weakness when it works better.
    expect(find('no-break', [...times(3, () => black(quiet().sans.join(' '), { result: 'win' })), ...times(3, () => black(active('c5').sans.join(' ')))])).toBeUndefined();
  });
  const developed = 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3 d6 Nc3 Nf6';
  const late = () => makeGame(pad(developed, 34));
  const safe = (result: Game['result'] = 'win') => makeGame(pad(`${developed} O-O O-O`, 34), { result });
  it('castling late', () => {
    expect(find('late-castling', [...times(4, late), ...times(4, () => safe())])).toMatchObject({ count: 4, total: 8 });
    expect(find('late-castling', [...times(3, late), ...times(4, () => safe())])).toBeUndefined();
    expect(find('late-castling', [...times(4, late), ...times(4, () => safe('loss'))])).toBeUndefined();
  });
  it('castling early, as a strength', () => {
    expect(find('quick-castling', [...times(8, () => safe()), ...times(3, late)])).toMatchObject({ kind: 'strength', count: 8, total: 11 });
    expect(find('quick-castling', times(7, () => safe()))).toBeUndefined();
  });
  it('moving the same piece twice, unless it was attacked', () => {
    const twice = () => makeGame(pad('e4 e5 Nf3 Nc6 Nc3 Nf6 Nb1 d6 d3 Be7', 32));
    const chased = () => makeGame(pad('e4 Nc6 d4 d5 Nc3 dxe4 d5 Ne5 Nxe4 Nf6 Nc3 e6', 32));
    expect(find('same-piece', [...times(4, twice), ...times(4, () => safe())])).toMatchObject({ count: 4, total: 8, examples: [{ ply: 7 }, {}, {}, {}] });
    expect(find('same-piece', [...times(3, twice), ...times(4, () => safe())])).toBeUndefined();
    expect(find('same-piece', [...times(4, chased), ...times(4, () => safe())])).toBeUndefined();
  });
  it('the queen out early', () => {
    const queen = () => makeGame(pad('e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6 Nc3 Bg7', 32));
    expect(find('early-queen', [...times(4, queen), ...times(4, () => safe())])).toMatchObject({ count: 4, examples: [{ ply: 3, played: { san: 'Qh5' } }, {}, {}, {}] });
    expect(find('early-queen', [...times(3, queen), ...times(4, () => safe())])).toBeUndefined();
  });
  it('giving up the fianchetto bishop', () => {
    const gives = () => black(pad('d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 Ng4 h3 Bxd4 hxg4 Bxc3+ bxc3 h6', 32));
    const keeps = () => black(pad(`${SETUP} c5 h3 h6`, 32), { result: 'win' });
    expect(find('fianchetto', [...times(4, gives), ...times(4, keeps)])).toMatchObject({ count: 4, total: 8 });
    expect(find('fianchetto', [...times(3, gives), ...times(4, keeps)])).toBeUndefined();
  });
});

const LONG = pad('e4 e5 Nf3 Nc6 Bc4 Bc5 d3 d6 Nc3 Nf6 h3 h6', 60);
const slip = (causes: MoveReview['causes'], over: Partial<MoveReview> = {}): Partial<MoveReview> => ({ causes, ...over });
/** One reviewed game per entry. */
const reviewedGames = (list: Record<number, Partial<MoveReview>>[], over: Partial<Game> = {}, review: Partial<GameReview> = {}) => {
  const games = list.map(() => makeGame(LONG, over));
  return [games, games.map((g, i) => makeReview(g, list[i], review))] as const;
};

describe('mistakes', () => {
  it.each(['hung-piece', 'missed-capture', 'missed-mate', 'allowed-mate', 'back-rank', 'fork', 'pin', 'missed-threat', 'king-safety', 'pawn-push', 'bad-trade', 'passive'] as const)('the same reason again and again: %s', (cause) => {
    const p = find(`cause:${cause}`, ...reviewedGames(times(4, () => ({ 25: slip([cause]) }))))!;
    expect(p).toMatchObject({ kind: 'weakness', count: 4, total: 4, action: { to: '/games/practice' } });
    expect(p.detail).toMatch(/^In 4 of your 4 mistakes .+ It happened in 4 games and cost 20% of your winning chances each time on average\.$/);
    expect(find(`cause:${cause}`, ...reviewedGames(times(3, () => ({ 25: slip([cause]) }))))).toBeUndefined();
    // Four times in one bad game is one bad game.
    expect(find(`cause:${cause}`, ...reviewedGames([{ 21: slip([cause]), 23: slip([cause]), 25: slip([cause]), 27: slip([cause]) }]))).toBeUndefined();
  });
  it('never calls "other" a pattern', () => expect(find('cause:', ...reviewedGames(times(9, () => ({ 25: slip(['other']) }))))).toBeUndefined());
  it('one phase that costs the most, or the least', () => {
    const games = reviewedGames(times(5, () => ({ 25: slip(['other']), 31: slip(['other']) })));
    expect(find('phase:middlegame', ...games)).toMatchObject({ kind: 'weakness', count: 10, total: 10 });
    expect(find('phase:opening', ...games)).toMatchObject({ kind: 'strength', count: 0 });
    expect(find('phase:', ...reviewedGames(times(3, () => ({ 25: slip(['other']) }))))).toBeUndefined();
  });
  it('which piece gets taken', () => {
    // The knight stands on f3.
    const hung = slip(['hung-piece'], { reply: { uci: 'c6f3', san: 'Nxf3', line: ['Nxf3'] } });
    expect(find('hung:', ...reviewedGames(times(5, () => ({ 25: hung }))))).toMatchObject({ title: 'It is mostly your knights that get taken', count: 5, total: 5 });
    expect(find('hung:', ...reviewedGames(times(4, () => ({ 25: hung }))))).toBeUndefined();
  });
  it('slips after captures', () => {
    // White moves right after a capture on moves 4, 5 and 6.
    const trades = pad('e4 e5 d4 exd4 Qxd4 Nc6 Qd1 Nf6 Nc3 Bb4 Nf3 Bxc3+ bxc3 Nxe4 Bd3 d5 O-O O-O', 60);
    const make = (n: number, slips: number) => { const games = times(n, () => makeGame(trades)); return [games, games.map((g, i) => makeReview(g, i < slips ? { 13: slip(['other']) } : {}))] as const; };
    expect(find('after-captures', ...make(10, 5))).toMatchObject({ count: 5, total: 30 });
    expect(find('after-captures', ...make(10, 4))).toBeUndefined();
  });
});

describe('time', () => {
  const onClock = (list: Record<number, Partial<MoveReview>>[], seconds: (ply: number) => number, over: Partial<Game> = {}) => {
    const games = list.map(() => makeGame(LONG, { clock: { start: 300, increment: 0 }, clocks: times(60, (i) => seconds(i + 1)), ...over }));
    return [games, games.map((g, i) => makeReview(g, list[i]))] as const;
  };
  const steady = (ply: number) => (ply < 45 ? 300 - ply * 6 : 20 - (ply - 45));
  it('mistakes when time is short', () => {
    expect(find('time-trouble', ...onClock(times(5, () => ({ 53: slip(['other']) })), steady))).toMatchObject({ area: 'time', count: 5 });
    expect(find('time-trouble', ...onClock(times(4, () => ({ 53: slip(['other']) })), steady))).toBeUndefined();
  });
  it('losses on time', () => {
    const lost = (n: number) => times(n, () => makeGame(LONG, { ending: 'time', clock: { start: 300, increment: 0 } }));
    expect(find('loses-on-time', lost(3))).toMatchObject({ count: 3, total: 3 });
    expect(find('loses-on-time', lost(2))).toBeUndefined();
  });
  it('moves played too fast, except in bullet', () => {
    // Every other move takes one second.
    const hasty = (ply: number) => 300 - Math.ceil(ply / 4) * 8 - (Math.ceil(ply / 2) % 2 ? 0 : 1);
    const slips = times(5, () => ({ 23: slip(['rushed']), 27: slip(['rushed']) }));
    expect(find('rushed', ...onClock(slips, hasty))).toMatchObject({ title: 'You move too fast when you have time', count: 10 });
    expect(find('rushed', ...onClock(slips.slice(0, 2), hasty))).toBeUndefined();
    expect(find('rushed', ...onClock(slips, hasty, { speed: 'bullet' }))).toBeUndefined();
  });
});

describe('results', () => {
  const evals = [...Array<number>(30).fill(0), ...Array<number>(31).fill(700)];
  it('winning positions that slip away, or get won', () => {
    const [lost, reviews] = reviewedGames(times(3, () => ({ 41: slip(['other']) })), {}, { evals });
    expect(find('winning-not-won', lost, reviews)).toMatchObject({ count: 3, total: 3, examples: [{ ply: 41 }, {}, {}] });
    expect(find('winning-not-won', ...reviewedGames([{}, {}], {}, { evals }))).toBeUndefined();
    expect(find('converts', ...reviewedGames(times(6, () => ({})), { result: 'win' }, { evals }))).toMatchObject({ kind: 'strength', count: 6 });
    expect(find('converts', ...reviewedGames(times(5, () => ({})), { result: 'win' }, { evals }))).toBeUndefined();
  });
  it('lost positions saved', () => {
    const bad = evals.map((cp) => -cp);
    expect(find('defends', ...reviewedGames(times(3, () => ({})), { result: 'draw' }, { evals: bad }))!.detail)
      .toBe('You were close to lost in 3 games and still got something from 3 of them: 3 draws.');
    expect(find('defends', ...reviewedGames([{}, {}], { result: 'draw' }, { evals: bad }))).toBeUndefined();
  });
  it('against stronger and weaker opponents', () => {
    const against = (n: number, rating: number, result: Game['result']) => times(n, () => makeGame('e4 e5 Nf3 Nc6', { opponent: { name: 'Opponent', rating }, result }));
    expect(find('against-', against(8, 1700, 'win'))).toMatchObject({ id: 'against-stronger', kind: 'strength' });
    expect(find('against-', against(8, 1300, 'loss'))).toMatchObject({ id: 'against-weaker', kind: 'weakness' });
    expect(find('against-', against(7, 1700, 'win'))).toBeUndefined();
    expect(find('against-', against(8, 1550, 'win'))).toBeUndefined();
  });
  it('one colour that does better', () => {
    const play = (n: number, color: Game['color'], result: Game['result']) => times(n, () => makeGame('e4 e5 Nf3 Nc6', { color, result }));
    expect(find('color', [...play(10, 'black', 'win'), ...play(5, 'white', 'win'), ...play(5, 'white', 'loss')])!.title).toBe('You are strong with Black');
    expect(find('color', [...play(9, 'black', 'win'), ...play(10, 'white', 'loss')])).toBeUndefined();
  });
});

describe('every pattern', () => {
  const games = times(3, (i) => DEMO.games.map((g) => ({ ...g, id: `${g.id}-${i}` }))).flat();
  const reviews = Object.fromEntries(games.map((g) => [g.id, { ...DEMO.reviews[g.id.slice(0, -2)]!, gameId: g.id }]));
  const { patterns } = buildReport(games, reviews, [rep], NO_FILTER);
  it('has honest counts, real examples and plain words', () => {
    expect(patterns.length).toBeGreaterThan(2);
    for (const p of patterns) {
      expect(p.count).toBeLessThanOrEqual(p.total);
      if (p.kind === 'weakness') expect(p.count).toBeGreaterThanOrEqual(3);
      expect(`${p.title} ${p.detail} ${p.advice}`).not.toMatch(/undefined|NaN|null|—| {2}| [.,]|\b(?:ply|node|SRS)\b/);
      if (p.action) expect(p.action.to).toMatch(/^\/(train\?mode=(line&line=\w+|learn)|learn\/[\w-]+|explore\?node=\w+(&try=\w+)?|games\/practice|games\/[\w%-]+\?ply=\d+)$/);
      for (const x of p.examples) {
        expect(play(x.fen, x.played.san)?.uci.slice(0, 4)).toBe(x.played.from + x.played.to);
        if (x.better) expect(play(x.fen, x.better.san)?.uci.slice(0, 4)).toBe(x.better.from + x.better.to);
      }
    }
  });
  it('comes costliest first, weaknesses before strengths, and never too many', () => {
    const kinds = patterns.map((p) => p.kind);
    expect(kinds).toEqual([...kinds].sort().reverse());
    expect(kinds.filter((k) => k === 'weakness').length).toBeLessThanOrEqual(10);
    expect(new Set(patterns.map((p) => p.id)).size).toBe(patterns.length);
  });
});
