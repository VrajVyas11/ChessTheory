import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import chesscom from '../fixtures/chesscom.json';
import type { Game } from '../types';
import { fetchChesscom, findChesscom, openingName, parseChesscom, type ChesscomGame } from './chesscom';
import { cleanUsername, inTurn } from './http';
import { fetchLichess, findLichess, parseLichess, type LichessGame } from './lichess';

const raw = chesscom.games as ChesscomGame[];
const ndjson = readFileSync('src/games/fixtures/lichess.ndjson', 'utf8');
const lichess = ndjson.trim().split('\n').map((l) => JSON.parse(l) as LichessGame);
const all = async (source: AsyncGenerator<Game[]>) => { const out: Game[] = []; for await (const batch of source) out.push(...batch); return out; };

let fetched: string[] = [];
function answer(routes: Record<string, () => Response>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    fetched.push(url);
    const hit = Object.keys(routes).filter((k) => url.includes(k)).sort((a, b) => b.length - a.length)[0];
    if (!hit) throw new TypeError('Failed to fetch');
    return routes[hit]!();
  }));
}
const json = (body: unknown, init?: ResponseInit) => () => new Response(JSON.stringify(body), init);
beforeEach(() => { fetched = []; });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('reading Chess.com games', () => {
  it('reads moves, clocks, players and results', () => {
    const [win, lost, draw, increment, variant] = raw.map((g) => parseChesscom(g, 'HIKARU'));
    expect(win).toMatchObject({ site: 'chesscom', result: 'win', ending: 'checkmate', speed: 'rapid', clock: { start: 600, increment: 0 }, me: { name: 'Hikaru' }, opponent: { name: 'Opponent' } });
    expect(win!.ucis).toHaveLength(win!.sans.length);
    expect(win!.clocks).toHaveLength(win!.ucis.length);
    expect(win!.sans.at(-1)).toMatch(/#$/);
    expect(win!.clocks.every((c) => c !== null && c > 0 && c <= 600)).toBe(true);
    expect(win!.id).toBe(`chesscom:${raw[0]!.url.split('/').pop()}`);
    expect(win!.playedAt).toBe(raw[0]!.end_time * 1000);
    expect(lost).toMatchObject({ color: 'black', result: 'loss', ending: 'time' });
    expect(draw!.result).toBe('draw');
    expect(increment!.clock!.increment).toBe(1);
    expect(variant).toBeNull();
  });
  it('leaves out short games, other starting positions and strangers\' games', () => {
    const short = { ...raw[0]!, pgn: '[Result "1-0"]\n\n1. e4 {[%clk 0:10:00]} 1... e5 {[%clk 0:10:00]} 2. Nf3 {[%clk 0:09:59]} 1-0' };
    expect(parseChesscom(short, 'hikaru')).toBeNull();
    expect(parseChesscom({ ...raw[0]!, initial_setup: 'rnbqkbnr/pppp1ppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' }, 'hikaru')).toBeNull();
    expect(parseChesscom(raw[0]!, 'somebody')).toBeNull();
  });
  it('has no clock in daily games', () => {
    expect(parseChesscom({ ...raw[0]!, time_class: 'daily', time_control: '1/259200' }, 'hikaru')).toMatchObject({ speed: 'daily', clock: null });
  });
  it.each([
    ['Modern-Defense-with-1-e4...3.Nf3-c6-4.c3-d5', 'Modern Defense'],
    ['Modern-Defense-with-1-e4-2.d4-Bg7-3.Nf3', 'Modern Defense'],
    ['Modern-Defense-with-1-d4', 'Modern Defense'],
    ['Caro-Kann-Defense-Advance-Short-Variation-with-4-Nf3...5.Be2-Ne7', 'Caro-Kann Defense Advance Short Variation'],
    ['Pirc-Defense...4.c3-Bg7-5.Nf3-O-O', 'Pirc Defense'],
    ['Trompowsky-Attack-Classical-Defense-3.Nd2-h6-4.Bh4-c5-5.e3', 'Trompowsky Attack Classical Defense'],
    ['Kings-Indian-Defense-Bayonet-Attack', 'King\'s Indian Defense Bayonet Attack'],
    ['Nimzo-Indian-Defense-Classical-Variation...5.a3', 'Nimzo-Indian Defense Classical Variation'],
    ['Undefined', 'Unnamed opening'],
  ])('names the opening at %s', (path, name) => {
    expect(openingName(`https://www.chess.com/openings/${path}`)).toBe(name);
  });
});

describe('reading Lichess games', () => {
  it('reads moves, clocks in seconds, players and results', () => {
    const [resigned, time, draw, mate] = lichess.map((g) => parseLichess(g, 'drnykterstein')!);
    expect(resigned).toMatchObject({ site: 'lichess', ending: 'resignation', speed: 'blitz', me: { name: 'DrNykterstein' }, opponent: { name: 'Opponent' } });
    expect(resigned!.clocks).toHaveLength(resigned!.ucis.length);
    expect(resigned!.clocks[0]).toBeCloseTo(180, 0);
    expect(time!.ending).toBe('time');
    expect(draw).toMatchObject({ result: 'draw' });
    expect(mate!.sans.at(-1)).toMatch(/#$/);
  });
  it('leaves out variants, aborted games and games with under two moves each', () => {
    const g = lichess[0]!;
    expect(parseLichess({ ...g, variant: 'chess960' }, 'drnykterstein')).toBeNull();
    expect(parseLichess({ ...g, status: 'aborted' }, 'drnykterstein')).toBeNull();
    expect(parseLichess({ ...g, moves: 'e4 e5 Nf3' }, 'drnykterstein')).toBeNull();
  });
  it('reads the stream wherever it is cut, and never takes more than asked', async () => {
    const bytes = new TextEncoder().encode(ndjson);
    const stream = () => new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 777) c.enqueue(bytes.slice(i, i + 777)); c.close(); } }));
    answer({ '/games/user/': stream });
    expect((await all(fetchLichess('DrNykterstein', {}, { max: 10 }))).map((g) => g.id)).toEqual(lichess.map((g) => `lichess:${g.id}`));
    expect(await all(fetchLichess('DrNykterstein', {}, { max: 2, since: 5 }))).toHaveLength(2);
    expect(fetched[1]).toContain('since=5');
    expect(fetched[1]).toContain('max=2');
  });
});

describe('talking to the sites', () => {
  it('cleans up names and explains impossible ones', () => {
    expect(cleanUsername('chesscom', '  Hikaru ')).toBe('Hikaru');
    expect(cleanUsername('lichess', 'https://lichess.org/@/DrNykterstein')).toBe('DrNykterstein');
    expect(cleanUsername('chesscom', 'https://www.chess.com/member/hikaru/')).toBe('hikaru');
    expect(() => cleanUsername('chesscom', '  ')).toThrow('Type your Chess.com user name.');
    expect(() => cleanUsername('lichess', 'two words')).toThrow('"two words" can\'t be a Lichess user name');
  });
  it('finds the player and keeps the spelling of the site', async () => {
    answer({ 'pub/player/hikaru': json({ username: 'hikaru', url: 'https://www.chess.com/member/Hikaru' }), 'api/user/DRNYKTERSTEIN': json({ username: 'DrNykterstein' }) });
    expect(await findChesscom(' HIKARU ', {})).toBe('Hikaru');
    expect(await findLichess('DRNYKTERSTEIN', {})).toBe('DrNykterstein');
    expect(fetched).toEqual(['https://api.chess.com/pub/player/hikaru', 'https://lichess.org/api/user/DRNYKTERSTEIN']);
  });
  it('names the player that does not exist, and a closed account', async () => {
    answer({ 'pub/player': json({}, { status: 404 }), 'api/user/nobody99': json({}, { status: 404 }), 'api/user/gone': json({ username: 'gone', disabled: true }) });
    await expect(findChesscom('nobody99', {})).rejects.toThrow('There is no player called "nobody99" on Chess.com. Check the spelling.');
    await expect(findLichess('nobody99', {})).rejects.toThrow('There is no player called "nobody99" on Lichess.');
    await expect(findLichess('gone', {})).rejects.toThrow('is closed');
  });
  it('says so when the site can\'t be reached or has trouble', async () => {
    answer({ 'api/user': json({}, { status: 503 }) });
    await expect(findChesscom('hikaru', {})).rejects.toThrow('Chess.com can\'t be reached. Check your connection and try again.');
    await expect(findLichess('someone', {})).rejects.toThrow('(error 503)');
  });
  it('waits when asked to slow down, says so, and carries on', async () => {
    vi.useFakeTimers();
    let calls = 0;
    answer({ 'api/user': () => (calls++ ? json({ username: 'Someone' })() : new Response('', { status: 429, headers: { 'Retry-After': '30' } })) });
    const onWait = vi.fn();
    const found = findLichess('someone', { onWait });
    await vi.advanceTimersByTimeAsync(29_000);
    expect(calls).toBe(1);
    expect(onWait.mock.calls).toEqual([[30]]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await found).toBe('Someone');
    expect(onWait.mock.calls).toEqual([[30], [0]]);
  });
  it('stops waiting when the import is stopped', async () => {
    answer({ 'api/user': () => new Response('', { status: 429 }) });
    const stop = new AbortController();
    const found = findLichess('someone', { signal: stop.signal, onWait: () => queueMicrotask(() => stop.abort()) });
    await expect(found).rejects.toThrow();
    expect(fetched).toHaveLength(1);
  });
  it('sends one request at a time to each site', async () => {
    const log: string[] = [];
    const job = (name: string) => async () => { log.push(`${name} starts`); await new Promise((r) => setTimeout(r, 5)); log.push(`${name} ends`); };
    await Promise.all([inTurn('chesscom', job('a')), inTurn('chesscom', job('b'))]);
    expect(log).toEqual(['a starts', 'a ends', 'b starts', 'b ends']);
  });
  it('reads months from the newest back until there are enough', async () => {
    const month = (m: string) => `https://api.chess.com/pub/player/hikaru/games/2026/${m}`;
    answer({ '/archives': json({ archives: [month('09'), month('10'), month('11')] }), '/2026/': json({ games: raw }) });
    let months = 0;
    const games = await all(fetchChesscom('Hikaru', {}, () => months++ < 2));
    expect(fetched.slice(1)).toEqual([month('11'), month('10')]);
    expect(games).toHaveLength(8);
  });
});
