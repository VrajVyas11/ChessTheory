import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/store/db';
import type { Game } from './types';
import chesscom from './fixtures/chesscom.json';
import { makeGame, makeReview, times } from './testkit';

const site = vi.hoisted(() => ({ games: [] as Game[], asked: [] as unknown[], fail: null as Error | null }));
const engine = vi.hoisted(() => ({ gate: null as Promise<void> | null, reviewed: [] as string[], closed: 0, lookup: null as Promise<void> | null, opening: null as Game['opening'], looks: [] as { fast?: boolean; scan: number; main: number }[] }));
vi.mock('./sites/lichess', () => ({
  findLichess: async (name: string) => (name.trim().toLowerCase() === 'me' ? 'Me' : name.trim()),
  async *fetchLichess(_name: string, _ask: unknown, range: { max: number; since?: number; until?: number }) {
    site.asked.push(range);
    if (site.fail) throw site.fail;
    yield site.games.filter((g) => g.playedAt >= (range.since ?? 0) && g.playedAt <= (range.until ?? Infinity)).sort((a, b) => b.playedAt - a.playedAt).slice(0, range.max);
  },
}));
vi.mock('./evaluator', () => ({ createPool: () => ({ evaluate: vi.fn(), close: () => { engine.closed++; } }) }));
vi.mock('./review', () => ({
  newProgress: () => ({ scan: new Map(), main: new Map(), check: new Map() }),
  reviewGame: async (game: Game, _evaluate: unknown, { signal, onStep, fast, progress }: { signal: AbortSignal; onStep: (s: unknown) => void; fast?: boolean; progress: { scan: Map<number, unknown>; main: Map<number, unknown> } }) => {
    engine.looks.push({ fast, scan: progress.scan.size, main: progress.main.size });
    progress.scan.set(0, []);
    progress.main.set(0, []);
    onStep({ stage: 'scan', at: 1, evals: [0, 10], classes: ['book'], done: 25, total: 100 });
    await engine.gate;
    signal.throwIfAborted();
    engine.reviewed.push(game.id);
    return makeReview(game);
  },
}));
vi.mock('./theory', () => ({ openingOf: async () => { await engine.lookup; return { plies: 0, opening: engine.opening }; }, ownPositions: () => new Set() }));
const { reloadGames, useGames } = await import('./store');
const S = () => useGames.getState();
const DAY = 24 * 3600 * 1000;
const played = (n: number, from = 0) => times(n, (i) => makeGame('e4 e5 Nf3 Nc6', { playedAt: 1_700_000_000_000 + (from + i) * 10 * DAY }));

beforeEach(async () => {
  S().stop();
  await Promise.all([db.games.clear(), db.gameReviews.clear(), db.accounts.clear()]);
  Object.assign(site, { games: [], asked: [], fail: null });
  Object.assign(engine, { gate: null, reviewed: [], closed: 0, lookup: null, opening: null, looks: [] });
  await reloadGames();
});

describe('accounts and games', () => {
  it('imports the newest games, keeps them, and shows them again after a restart', async () => {
    site.games = played(5);
    await S().addAccount('lichess', ' ME ', 3);
    expect(S().accounts).toMatchObject([{ site: 'lichess', username: 'Me', games: 3 }]);
    expect(S().accounts[0]!.lastSync).toBeGreaterThan(0);
    expect(S().games.map((g) => g.id)).toEqual(site.games.slice(2).reverse().map((g) => g.id));
    expect(S().sync).toBeNull();
    await reloadGames();
    expect(S().ready).toBe(true);
    expect(S().games).toHaveLength(3);
  });
  it('only asks for new games later, and for older ones when more are wanted', async () => {
    site.games = played(5);
    await S().addAccount('lichess', 'me', 3);
    const newest = S().games[0]!.playedAt;
    site.games.push(...played(2, 5));
    site.asked = [];
    await S().syncAll();
    expect(site.asked).toEqual([{ max: 1000, since: newest - 3 * DAY }]);
    expect(S().games).toHaveLength(5);
    await S().addAccount('lichess', 'Me', 7);
    expect(S().accounts).toHaveLength(1);
    expect(S().games).toHaveLength(7);
    expect(S().accounts[0]!.games).toBe(7);
  });
  it('looks for new games by itself, but not again right away', async () => {
    site.games = played(3);
    await S().addAccount('lichess', 'me');
    site.games.push(...played(1, 3));
    site.asked = [];
    await S().freshen();
    expect(site.asked).toEqual([]); // imported a moment ago
    useGames.setState((s) => ({ accounts: s.accounts.map((a) => ({ ...a, lastSync: Date.now() - DAY })) }));
    await S().freshen();
    expect(S().games).toHaveLength(4);
    site.asked = [];
    useGames.setState((s) => ({ accounts: s.accounts.map((a) => ({ ...a, lastSync: Date.now() - DAY })) }));
    await S().freshen();
    expect(site.asked).toEqual([]);
  });
  describe('on Chess.com', () => {
    const START = Date.UTC(2026, 10, 1) / 1000;
    const raw = (n: number) => ({ ...chesscom.games.find((g) => g.rules === 'chess')!, url: `https://www.chess.com/game/live/${n}`, end_time: START + n * 6 * 3600 });
    let list: ReturnType<typeof raw>[] = [];
    let limit = Infinity;
    const name = raw(0).white.username;
    beforeEach(() => {
      [list, limit] = [times(200, raw), Infinity]; // 50 days: November and December
      vi.stubGlobal('fetch', async (url: string) => {
        if (limit-- <= 0) throw new TypeError('Failed to fetch');
        const month = /games\/2026\/(\d+)$/.exec(url)?.[1];
        if (month) return Response.json({ games: list.filter((g) => new Date(g.end_time * 1000).getUTCMonth() + 1 === Number(month)) });
        return Response.json(url.endsWith('/archives') ? { archives: ['11', '12'].map((m) => `https://api.chess.com/pub/player/${name.toLowerCase()}/games/2026/${m}`) } : { username: name });
      });
      return () => { vi.unstubAllGlobals(); vi.useRealTimers(); };
    });
    const ids = () => S().games.map((g) => Number(g.id.split(':')[1]));
    it('gets the latest games, then only what is new, across months', async () => {
      await S().addAccount('chesscom', name, 100);
      expect(ids()).toEqual(times(100, (i) => 199 - i));
      list = times(203, raw);
      await S().syncAll();
      expect(ids()).toEqual(times(103, (i) => 202 - i));
      await S().addAccount('chesscom', name, 150);
      expect(ids()).toEqual(times(150, (i) => 202 - i));
    });
    it('gets a game that was published late', async () => {
      list = times(200, raw).filter((_, n) => n !== 197);
      await S().addAccount('chesscom', name, 50);
      list = times(201, raw);
      await S().syncAll();
      expect(ids().slice(0, 5)).toEqual([200, 199, 198, 197, 196]);
    });
    it('fills the gap a broken sync left', async () => {
      list = times(60, raw);
      vi.useFakeTimers({ toFake: ['Date'], now: (list.at(-1)!.end_time + 60) * 1000 });
      await S().addAccount('chesscom', name, 20);
      list = times(200, raw);
      vi.setSystemTime((list.at(-1)!.end_time + 60) * 1000);
      limit = 2; // the list of months and December, but not November
      await S().syncAll();
      expect(S().error).toContain('can\'t be reached');
      expect(ids().length).toBeLessThan(160);
      limit = Infinity;
      await S().syncAll();
      expect(ids()).toEqual(times(160, (i) => 199 - i));
    });
  });
  it('says when an account is empty, and keeps it for later', async () => {
    await S().addAccount('lichess', 'me');
    expect(S().error).toContain('Me has no games of standard chess on Lichess yet');
    expect(S().accounts).toHaveLength(1);
  });
  it('reports a failed import and can try again', async () => {
    site.fail = new Error('Lichess can\'t be reached.');
    await S().addAccount('lichess', 'me');
    expect(S()).toMatchObject({ error: 'Lichess can\'t be reached.', sync: null });
    Object.assign(site, { fail: null, games: played(2) });
    await S().syncAll();
    expect(S()).toMatchObject({ error: null });
    expect(S().games).toHaveLength(2);
  });
  it('removes an account with its games and reviews', async () => {
    site.games = played(2);
    await S().addAccount('lichess', 'me');
    await S().analyse();
    await S().removeAccount('lichess', 'me');
    expect(S()).toMatchObject({ accounts: [], games: [], reviews: {} });
    expect(await db.games.count() + await db.gameReviews.count() + await db.accounts.count()).toBe(0);
  });
});

describe('reviewing in the background', () => {
  beforeEach(async () => {
    site.games = played(4);
    await S().addAccount('lichess', 'me');
  });
  it('takes the newest unreviewed games and saves each review', async () => {
    await S().analyse(undefined, 2);
    expect(engine.reviewed).toEqual(S().games.slice(0, 2).map((g) => g.id));
    expect(await db.gameReviews.count()).toBe(2);
    await S().analyse(undefined, 1);
    expect(engine.reviewed[2]).toBe(S().games[2]!.id);
    expect(S().analysis).toEqual({ running: false, done: 0, total: 0, gameId: null });
    expect(engine.closed).toBe(2);
  });
  it('shows how far the running review is, and forgets it afterwards', async () => {
    let open = () => {};
    engine.gate = new Promise((r) => { open = r; });
    const [a, b] = S().games.map((g) => g.id);
    const running = S().analyse([a!, b!]);
    await vi.waitFor(() => expect(S().live).toMatchObject({ gameId: a, stage: 'scan', at: 1, plies: 4, share: 0.25 }));
    expect(S().waiting).toEqual([a, b]);
    open();
    await running;
    expect(S()).toMatchObject({ live: null, waiting: [] });
    expect(localStorage.getItem('chess-theory:review')).toBeNull();
  });
  it('carries on with the waiting games after a reload, but not after Stop', async () => {
    const ids = S().games.map((g) => g.id).slice(0, 2);
    // reloadGames forgets a running review first, as a restore should. The page left this behind before it closed.
    const again = reloadGames();
    localStorage.setItem('chess-theory:review', JSON.stringify({ waiting: ids, total: 5 }));
    await again;
    await vi.waitFor(() => expect(S().analysis).toMatchObject({ total: 5 }));
    await vi.waitFor(() => expect(Object.keys(S().reviews).sort()).toEqual([...ids].sort()));
    let open = () => {};
    engine.gate = new Promise((r) => { open = r; });
    const running = S().analyse([S().games[2]!.id]);
    await vi.waitFor(() => expect(localStorage.getItem('chess-theory:review')).not.toBeNull());
    S().stop();
    expect(localStorage.getItem('chess-theory:review')).toBeNull();
    open();
    await running;
    expect(localStorage.getItem('chess-theory:review')).toBeNull();
  });
  it('adds to a running review without doing a game twice', async () => {
    let open = () => {};
    engine.gate = new Promise((r) => { open = r; });
    const [a, b] = S().games.map((g) => g.id);
    const running = S().analyse([a!]);
    await vi.waitFor(() => expect(S().analysis).toEqual({ running: true, done: 0, total: 1, gameId: a }));
    await S().analyse([a!, b!]);
    expect(S().analysis.total).toBe(2);
    open();
    await running;
    expect(engine.reviewed).toEqual([a, b]);
  });
  it('stops at once and can start again', async () => {
    let open = () => {};
    engine.gate = new Promise((r) => { open = r; });
    const running = S().analyse();
    await vi.waitFor(() => expect(S().analysis.gameId).not.toBeNull());
    S().stop();
    expect(S().analysis.running).toBe(false);
    open();
    await running;
    expect(S()).toMatchObject({ reviews: {}, error: null });
    await S().analyse(undefined, 1);
    expect(Object.keys(S().reviews)).toHaveLength(1);
  });
  it('starts the longer looks over when a stopped fast review becomes a thorough one', async () => {
    const { useStore } = await import('@/store');
    const depth = (reviewDepth: 'fast' | 'deep') => useStore.setState((s) => ({ settings: { ...s.settings, reviewDepth } }));
    const id = S().games[0]!.id;
    const stopped = async () => {
      let open = () => {};
      engine.gate = new Promise((r) => { open = r; });
      const running = S().analyse([id]);
      const before = engine.looks.length;
      await vi.waitFor(() => expect(engine.looks.length).toBeGreaterThan(before));
      S().stop();
      open();
      await running;
    };
    depth('fast');
    await stopped();
    await stopped();
    depth('deep');
    await S().analyse([id]);
    expect(engine.looks).toEqual([{ fast: true, scan: 0, main: 0 }, { fast: true, scan: 1, main: 1 }, { fast: false, scan: 1, main: 0 }]);
    // A game that has its review can be reviewed once more, from the beginning.
    await S().analyse([id]);
    expect(engine.looks.at(-1)).toEqual({ fast: false, scan: 0, main: 0 });
  });
});

describe('games of other people', () => {
  it('keeps them apart from the account and lets them go one by one', async () => {
    site.games = played(2);
    await S().addAccount('lichess', 'me');
    const theirs = makeGame('d4 d5 c4 e6', { me: { name: 'Me', rating: null } });
    await S().addGames([theirs, S().games[0]!]);
    expect(S().games).toHaveLength(3);
    expect(S().games.filter((g) => g.foreign).map((g) => g.id)).toEqual([theirs.id]);
    await S().analyse(undefined, 9);
    expect(S().reviews[theirs.id]).toBeUndefined();
    await S().analyse([theirs.id]);
    expect(S().reviews[theirs.id]).toBeDefined();
    await S().removeGame(S().games.find((g) => !g.foreign)!.id);
    expect(S().games).toHaveLength(3);
    await S().removeGame(theirs.id);
    expect(S().games).toHaveLength(2);
    expect(await db.games.count()).toBe(2);
  });
  it('makes a game the user\'s own once their account brings it in', async () => {
    site.games = played(2);
    await S().addGames([{ ...site.games[0]!, color: 'black' }]);
    await S().analyse([site.games[0]!.id]);
    await S().addAccount('lichess', 'me');
    expect(S().games).toHaveLength(2);
    expect(S().games.some((g) => g.foreign)).toBe(false);
    expect(S().reviews).toEqual({});
  });
  it('turns a game and its review around when it is added again for the other side', async () => {
    const game = makeGame('d4 d5 c4 e6', { result: 'win' });
    const review = makeReview(game);
    await S().addGames([game]);
    const both = { ...review, theirs: makeReview({ ...game, color: 'black' }).moves, theirAccuracy: 55 };
    await db.gameReviews.put(both);
    useGames.setState({ reviews: { [game.id]: both } });
    await S().addGames([{ ...game, color: 'black', me: game.opponent, opponent: game.me, result: 'loss' }]);
    expect(S().games).toMatchObject([{ id: game.id, color: 'black', result: 'loss', me: game.opponent }]);
    expect(S().reviews[game.id]).toMatchObject({ accuracy: 55, theirAccuracy: 80 });
    expect(S().reviews[game.id]!.moves.map((m) => m.ply)).toEqual([2, 4]);
    expect(await db.games.get(game.id)).toMatchObject({ color: 'black' });
    expect(await db.gameReviews.get(game.id)).toMatchObject({ accuracy: 55 });
  });
  it('drops only the removed games from a running review', async () => {
    const list = times(4, () => makeGame('d4 d5 c4 e6'));
    await S().addGames(list);
    let open = () => {};
    engine.gate = new Promise((r) => { open = r; });
    void S().analyse(list.map((g) => g.id));
    await vi.waitFor(() => expect(S().live).toMatchObject({ gameId: list[0]!.id }));
    await S().removeGame(list[2]!.id);
    expect(S()).toMatchObject({ waiting: [list[0]!.id, list[1]!.id, list[3]!.id], analysis: { running: true, total: 3 } });
    await S().removeGame(list[0]!.id);
    open();
    await vi.waitFor(() => expect(S().analysis.running).toBe(false));
    expect(engine.reviewed).toEqual([list[1]!.id, list[3]!.id]);
    expect(S()).toMatchObject({ error: null, waiting: [] });
    expect(await db.gameReviews.count()).toBe(2);
  });
  it('does not bring back a game that is removed while its opening is looked up', async () => {
    const game = makeGame('d4 d5 c4 e6');
    await S().addGames([game]);
    let found = () => {};
    engine.lookup = new Promise((r) => { found = r; });
    engine.opening = { eco: 'D30', name: 'Queen\'s Gambit Declined' };
    const running = S().analyse([game.id]);
    await vi.waitFor(() => expect(S().analysis.gameId).toBe(game.id));
    await S().removeGame(game.id);
    found();
    await running;
    expect(S().games).toEqual([]);
    expect(await db.games.count()).toBe(0);
  });
});
