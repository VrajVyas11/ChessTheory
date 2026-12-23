import { describe, expect, it } from 'vitest';
import { saveChapter } from '@/domain/tree';
import { DEMO } from './demo';
import { openingFamily } from './openings';
import { buildReport, filterGames, NO_FILTER } from './report';
import { makeGame, makeRepertoire, makeReview, reviewMap, times } from './testkit';

describe('filters', () => {
  it('combine', () => {
    const now = 1_800_000_000_000;
    const [a, b, c] = [makeGame('e4 e5 Nf3 Nc6', { playedAt: now }), makeGame('e4 e5 Nf3 Nc6', { playedAt: now - 9 * 864e5, color: 'black' }), makeGame('e4 e5 Nf3 Nc6', { playedAt: now, site: 'chesscom', speed: 'rapid' })];
    const games = [a!, b!, c!];
    expect(filterGames(games, NO_FILTER, now)).toEqual(games);
    expect(filterGames(games, { ...NO_FILTER, days: 7 }, now)).toEqual([a, c]);
    expect(filterGames(games, { ...NO_FILTER, color: 'black' }, now)).toEqual([b]);
    expect(filterGames(games, { ...NO_FILTER, site: 'chesscom', speed: 'rapid' }, now)).toEqual([c]);
  });
});

describe('the report', () => {
  it('adds up results, phases, causes and the trend', () => {
    const win = makeGame('e4 e5 Nf3 Nc6 Bb5 a6', { result: 'win', playedAt: 2 });
    const loss = makeGame('d4 d5 c4 e6 Nc3 Nf6', { color: 'black', playedAt: 1 });
    const reviews = reviewMap([makeReview(win, {}, { accuracy: 90 }), makeReview(loss, { 2: { causes: ['fork', 'rushed'], loss: 30 } }, { accuracy: 70 })]);
    const r = buildReport([win, loss], reviews, [], NO_FILTER);
    expect(r).toMatchObject({ games: 2, reviewed: 2, overall: { games: 2, wins: 1, losses: 1, draws: 0, accuracy: 80 }, byColor: { white: { wins: 1 }, black: { losses: 1 } } });
    expect(r.byPhase.opening).toEqual({ moves: 6, loss: 5, blunders: 1 });
    expect(r.causes).toEqual([{ cause: 'fork', count: 1 }, { cause: 'rushed', count: 1 }]);
    expect(r.trend.map((t) => t.accuracy)).toEqual([70, 90]);
    expect(r.mistakes).toMatchObject([{ gameId: loss.id, ply: 2 }]);
    expect(r.patterns).toEqual([]);
  });
  it('is empty without games', () => {
    expect(buildReport([], {}, [], NO_FILTER)).toMatchObject({ games: 0, overall: { accuracy: null }, openings: [], patterns: [] });
  });
  it('groups openings by the repertoire first, else by the name of the site', () => {
    let rep = { ...makeRepertoire('black', ['e4 d6 d4 Nf6 Nc3 g6']), openings: [{ id: 'pirc', name: 'Pirc Defence', tagline: '', about: '' }] };
    rep = { ...rep, ...saveChapter(rep, { id: 'main', opening: 'pirc', name: 'Main', nodeId: rep.nodes.root!.children[0]!, summary: '', plans: [] }) };
    const pirc = makeGame('e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7', { color: 'black', opening: { eco: 'B07', name: 'Whatever' } });
    const others = ['Sicilian Defense: Najdorf Variation', 'Sicilian Defense Kan Variation'].map((name) => makeGame('e4 c5 Nf3 d6', { color: 'black', opening: { eco: 'B90', name } }));
    const { openings } = buildReport([pirc, ...others], {}, [rep], NO_FILTER);
    expect(openings.map((o) => [o.name, o.games, o.chapterId])).toEqual([['Sicilian Defence', 2, null], ['Pirc Defence', 1, 'main']]);
    expect(openingFamily('Caro-Kann Defense Advance Short Variation')).toBe('Caro-Kann Defence');
    expect(openingFamily('King\'s Indian Attack, with e6')).toBe('King\'s Indian Attack');
  });
  it('stays quick with a thousand reviewed games', () => {
    const rep = makeRepertoire('black', ['e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6']);
    const games = times(1000, (i) => ({ ...DEMO.games[i % DEMO.games.length]!, id: `lichess:${i}` }));
    const reviews = Object.fromEntries(games.map((g, i) => [g.id, { ...DEMO.reviews[DEMO.games[i % DEMO.games.length]!.id]!, gameId: g.id }]));
    const start = performance.now();
    expect(buildReport(games, reviews, [rep], NO_FILTER).games).toBe(1000);
    expect(performance.now() - start).toBeLessThan(2500);
  });
});
