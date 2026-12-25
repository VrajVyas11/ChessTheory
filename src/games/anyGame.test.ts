import { afterEach, describe, expect, it, vi } from 'vitest';
import { findGames, readPgnGames } from './anyGame';
import { lichessId } from './sites/lichess';
import { annotatedPgn } from './share';
import { makeGame, makeReview } from './testkit';

const ONE = `[Event "Rated game"]
[Site "https://lichess.org/abcdefgh"]
[Date "2026.03.04"]
[White "Anna"]
[Black "Boris"]
[Result "0-1"]
[WhiteElo "1500"]
[TimeControl "300+3"]

1. e4 { [%clk 0:05:00] } 1... e5 { [%clk 0:04:58] } 2. Nf3 (2. f4 exf4 { [%clk 0:01:00] }) 2... Nc6 { [%clk 0:04:50.5] } 3. Bb5 a6 0-1
`;
const TWO = `${ONE}
[Event "Second"]
[White "?"]
[Black "Carl"]
[Result "1/2-1/2"]

1. d4 d5 2. c4 e6 1/2-1/2
`;
afterEach(() => vi.unstubAllGlobals());

it('says that a text is no game at all', () => {
  for (const text of ['hello', 'hello there, what is this?']) expect(readPgnGames(text)).toEqual({ games: [], problems: [expect.stringMatching(/^No game was found in this text\./)] });
});

describe('games by any players', () => {
  it('reads one game from either side', () => {
    const { games, problems } = readPgnGames(ONE);
    expect(problems).toEqual([]);
    expect(games).toMatchObject([{ white: 'Anna', black: 'Boris', result: '0-1', moves: 3 }]);
    const white = games[0]!.from('white');
    expect(white).toMatchObject({
      site: 'pgn', foreign: true, color: 'white', me: { name: 'Anna', rating: 1500 }, opponent: { name: 'Boris', rating: null }, result: 'loss', speed: 'blitz',
      clock: { start: 300, increment: 3 }, sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'], url: 'https://lichess.org/abcdefgh',
    });
    // Clock times in a side line are not the game's.
    expect(white.clocks).toEqual([300, 298, null, 290.5, null, null]);
    expect(games[0]!.from('black')).toMatchObject({ id: white.id, me: { name: 'Boris' }, result: 'win' });
  });
  it('reads several games and names missing players by their side', () => {
    const { games } = readPgnGames(TWO);
    expect(games.map((g) => [g.white, g.black])).toEqual([['Anna', 'Boris'], ['White', 'Carl']]);
    expect(games[0]!.from('white').id).not.toBe(games[1]!.from('white').id);
    expect(games[1]!.from('black')).toMatchObject({ result: 'draw', ending: 'a draw' });
  });
  it('says what is wrong with a text it can\'t use', () => {
    expect(readPgnGames('hello').problems[0]).toMatch(/no|not/i);
    expect(readPgnGames('[FEN "8/8/8/8/8/4k3/4p3/4K3 w - - 0 1"]\n\n1. Kf1 *').problems.join(' ')).toMatch(/set-up position/);
    expect(readPgnGames('1. e4 e5 *').problems).toEqual(['This game is too short to review.']);
  });
  it('explains that a single Chess.com link can\'t be opened, without asking any site', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(findGames('https://www.chess.com/game/live/123456', {})).rejects.toThrow(/Copy the PGN/);
    await expect(findGames('https://example.org/x', {})).rejects.toThrow(/Only links to games on lichess.org/);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('finds the game in a Lichess link and fetches just that one', async () => {
    expect(['https://lichess.org/abcdEF12', 'https://lichess.org/abcdEF12/black#20', 'lichess.org/abcdEF12wxyz', 'https://lichess.org/abcdEF12?x=1'].map(lichessId)).toEqual(Array(4).fill('abcdEF12'));
    expect(lichessId('https://lichess.org/@/someone')).toBeNull();
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify({
      id: 'abcdEF12', rated: true, variant: 'standard', speed: 'blitz', createdAt: 5, status: 'mate', winner: 'black',
      players: { white: { user: { name: 'Anna' }, rating: 1500 }, black: { aiLevel: 3 } }, moves: 'f3 e5 g4 Qh4#',
    })));
    vi.stubGlobal('fetch', fetch);
    const { games } = await findGames(' https://lichess.org/abcdEF12/black ', {});
    expect(fetch.mock.calls[0]![0]).toMatch(/^https:\/\/lichess\.org\/game\/export\/abcdEF12\?/);
    expect(games[0]).toMatchObject({ white: 'Anna', black: 'Stockfish level 3', result: '0-1' });
    expect(games[0]!.from('black')).toMatchObject({ color: 'black', result: 'win', foreign: true, me: { name: 'Stockfish level 3' } });
  });
  it('writes a PGN with the classes that reads back as the same game', () => {
    const game = readPgnGames(ONE).games[0]!.from('white');
    const pgn = annotatedPgn(game, makeReview(game, { 5: { cls: 'blunder', why: 'It was bad.' } }));
    expect(pgn).toContain('$4 { Blunder, 0.0. It was bad. }');
    const back = readPgnGames(pgn);
    expect(back.problems).toEqual([]);
    expect(back.games[0]!.from('white')).toMatchObject({ sans: game.sans, me: game.me, result: 'loss', clocks: [300, 298, null, 290, null, null] });
  });
  it('keeps every clock time in its own export, however long the lines get', () => {
    const game = makeGame('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6 c3 a6 a4 Ba7 h3 h6 Re1 O-O Nbd2 Re8 b4 Be6 Bxe6 Rxe6 Nf1 d5 Qc2 Qd7 Ng3 Rd8');
    game.clocks = game.ucis.map((_, i) => 600 - i);
    const pgn = annotatedPgn(game);
    // Other programs only read a clock time that is on one line.
    expect(pgn.match(/\[%clk [\d:]+\]/g)).toHaveLength(30);
    expect(readPgnGames(pgn).games[0]!.from('white').clocks).toEqual(game.clocks);
  });
  it('counts castling written with zeros when it reads the clocks', () => {
    const pgn = '1. e4 {[%clk 0:10:00]} e5 {[%clk 0:09:59]} 2. Nf3 {[%clk 0:09:58]} Nc6 {[%clk 0:09:57]} 3. Bc4 {[%clk 0:09:56]} Bc5 {[%clk 0:09:55]} 4. 0-0 {[%clk 0:09:54]} Nf6 {[%clk 0:09:53]} *';
    expect(readPgnGames(pgn).games[0]!.from('white').clocks).toEqual([600, 599, 598, 597, 596, 595, 594, 593]);
  });
  it('reads the date at noon when there is no time, so it is the same day nearly everywhere', () => {
    const at = (tags: string) => new Date(readPgnGames(`${tags}\n\n1. e4 e5 2. Nf3 Nc6 *`).games[0]!.from('white').playedAt).toISOString();
    expect(at('[Date "2024.05.10"]')).toBe('2024-05-10T12:00:00.000Z');
    expect(at('[UTCDate "2024.05.10"]\n[UTCTime "00:15:00"]')).toBe('2024-05-10T00:15:00.000Z');
  });
  it('takes how the game ended from the reason, not from a player\'s name', () => {
    const ending = (said: string) => readPgnGames(`[Result "1-0"]\n[Termination "${said}"]\n\n1. e4 e5 2. Nf3 Nc6 1-0`).games[0]!.from('white').ending;
    expect(['TimeLord won by resignation', 'Resigner won on time', 'Time forfeit', 'Anna won - game abandoned', 'Normal'].map(ending))
      .toEqual(['resignation', 'time', 'time', 'leaving the game', 'resignation']);
  });
});
