import { beforeEach, describe, expect, it } from 'vitest';
import { BUNDLED_ID, loadShipped } from '@/content';
import { addLine, createRepertoire } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import type { Game } from '@/games/types';
import { useStore } from '@/store';
import { db } from '@/store/db';
import { review } from '@/train';
import { begin, exchange, parcels, type Item, type Remote } from './exchange';
import { canon, print } from './canon';

/** The rules of supabase/migrations, in memory. */
function server(): Remote & { rows: Map<string, { data: unknown; rev: number }>; before?: () => Promise<void> } {
  let rev = 0;
  const rows = new Map<string, { data: unknown; rev: number }>();
  // The database sorts names in its own way.
  const shuffled = (v: unknown): unknown => (Array.isArray(v) ? v.map(shuffled) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, shuffled(x)])) : v);
  const self = {
    rows, before: undefined as (() => Promise<void>) | undefined,
    pull: async (since: number) => ({ rev, items: [...rows].filter(([, r]) => r.rev > since).map(([key, r]): Item => [key, shuffled(JSON.parse(JSON.stringify(r.data)))]) }),
    push: async (seen: number, items: Item[]) => {
      const hook = self.before; self.before = undefined; await hook?.();
      if (seen !== rev) return { ok: false, rev };
      rev++;
      for (const [key, data] of items) rows.set(key, { data: JSON.parse(JSON.stringify(data)), rev });
      return { ok: true, rev };
    },
  };
  return self;
}

type Dump = Record<string, unknown[]>;
const dump = async (): Promise<Dump> => Object.fromEntries(await Promise.all(db.tables.map(async (t) => [t.name, await t.toArray()] as const)));
const load = (d: Dump = {}) => db.transaction('rw', db.tables, async () => { for (const t of db.tables) { await t.clear(); await t.bulkPut(d[t.name] ?? []); } });

/** Two devices that take turns with the one database a test has. */
function devices(names: string[], remote: Remote) {
  const held: Record<string, Dump> = Object.fromEntries(names.map((n) => [n, {}]));
  const on = async (name: string, work: () => Promise<unknown>) => { await load(held[name]); await work(); held[name] = await dump(); };
  return { on, login: (n: string) => on(n, async () => { await begin('me'); await exchange(remote); }), sync: (n: string) => on(n, () => exchange(remote)), held };
}

const NOW = Date.UTC(2026, 11, 28);
const card = (id: string, at = NOW, grade: 'good' | 'again' = 'good') => review(undefined, `${BUNDLED_ID}|${id}`, BUNDLED_ID, grade, at);
const day = (reviews: number) => ({ day: '2026-12-28', reviews, right: reviews, learned: 0 });
const kv = async (key: string) => (await db.kv.get(key))?.value as never;
const own = (name = 'Mine'): Repertoire => addLine(createRepertoire({ id: 'own', name, color: 'white' }), 'root', ['e4', 'e5']).rep;

let remote: ReturnType<typeof server>;
beforeEach(async () => { remote = server(); await load(); await useStore.getState().hydrate(); });

describe('syncing two devices', () => {
  it('brings all kinds of progress to a new device, and it reads them as its own', async () => {
    const d = devices(['pc', 'phone'], remote);
    const game = { id: 'pgn:1', site: 'pgn', url: '', playedAt: NOW, rated: false, foreign: true, color: 'white', me: { name: 'A', rating: null }, opponent: { name: 'B', rating: null }, result: 'win', ending: '', speed: 'rapid', clock: null, opening: null, ucis: ['e2e4'], sans: ['e4'], clocks: [null] } as Game;
    await d.on('pc', async () => {
      await db.cards.put(card('a'));
      await db.days.put(day(4));
      await db.saved.put({ id: 'own|x', repId: 'own', nodeId: 'x', name: 'Line', createdAt: 1 });
      await db.repertoires.put(own());
      await db.games.put(game);
      await db.accounts.put({ site: 'chesscom', username: 'Vera', lastSync: 5, games: 3 });
      await db.kv.bulkPut([
        { key: 'settings', value: { theme: 'midnight', board: 'wood', engineSeconds: 5, openings: [BUNDLED_ID] } },
        { key: 'puzzles', value: { rating: 1300, tries: 5, streak: 1, bestStreak: 3, done: { p: 'solved' }, bestRush: 7, daily: {} } },
        { key: 'ratings', value: { 'pirc|': { rating: 1100, played: 1, games: [{ at: 1, result: 'win', length: 'full', opponent: 1000, before: 1000, after: 1100 }] } } },
        { key: 'modelGames', value: { 'pirc/x': { found: 3, good: 1, of: 9 } } },
        { key: 'endgames', value: { solved: ['lucena'] } },
      ]);
    });
    await d.login('pc');
    await d.login('phone');
    await d.on('phone', async () => {
      expect(await db.cards.toArray()).toEqual([card('a')]);
      expect(await db.days.toArray()).toEqual([day(4)]);
      expect(await db.saved.count()).toBe(1);
      expect(canon(await db.repertoires.get('own'))).toBe(canon((d.held.pc!.repertoires as Repertoire[])[0]));
      expect(await db.games.get('pgn:1')).toEqual(game);
      expect(await db.accounts.toArray()).toEqual([{ site: 'chesscom', username: 'Vera', lastSync: null, games: 0 }]);
      expect(await kv('settings')).toMatchObject({ theme: 'midnight', board: 'wood', engineSeconds: 30 });
      expect(await kv('puzzles')).toMatchObject({ rating: 1300, bestRush: 7 });
      expect(await kv('ratings')).toHaveProperty(['pirc|', 'rating'], 1100);
      expect(await kv('modelGames')).toEqual({ 'pirc/x': { found: 3, good: 1, of: 9 } });
      expect(await kv('endgames')).toEqual({ solved: ['lucena'] });
    });
    expect([...remote.rows.keys()].some((k) => /engineSeconds|reviewDepth/.test(k))).toBe(false);
  });

  it('has nothing more to send once both agree', async () => {
    const d = devices(['pc', 'phone'], remote);
    await d.on('pc', async () => { await db.cards.put(card('a')); await db.repertoires.put(own()); await db.kv.put({ key: 'settings', value: { theme: 'slate' } }); });
    await d.login('pc'); await d.login('phone'); await d.sync('pc'); await d.sync('phone');
    const { rev } = await remote.pull(0);
    await d.sync('pc'); await d.sync('phone'); await d.sync('pc');
    expect((await remote.pull(0)).rev).toBe(rev);
  });

  it('never overwrites progress at the first login', async () => {
    const d = devices(['pc', 'phone'], remote);
    await d.on('pc', async () => { await db.cards.bulkPut([card('a', NOW), card('b', NOW + 5)]); await db.days.put(day(9)); });
    await d.on('phone', async () => { await db.cards.bulkPut([card('a', NOW + 9, 'again'), card('b', NOW), card('c')]); await db.days.put(day(4)); });
    await d.login('pc'); await d.login('phone'); await d.sync('pc');
    for (const name of ['pc', 'phone']) await d.on(name, async () => {
      const cards = Object.fromEntries((await db.cards.toArray()).map((c) => [c.key.split('|')[1], c.lastReview]));
      expect(cards).toEqual({ a: NOW + 9, b: NOW + 5, c: NOW });
      expect((await db.days.toArray())[0]!.reviews).toBe(9);
    });
  });

  it('adds up what both did on the same day and in puzzles', async () => {
    const d = devices(['pc', 'phone'], remote);
    const puzzles = (tries: number, rating: number, done: object) => db.kv.put({ key: 'puzzles', value: { rating, tries, streak: 0, bestStreak: 0, done, bestRush: 0, daily: {} } });
    await d.on('pc', async () => { await db.days.put(day(10)); await puzzles(10, 1200, { x: 'failed' }); });
    await d.login('pc'); await d.login('phone');
    await d.on('pc', async () => { await db.days.put(day(13)); await puzzles(12, 1240, { x: 'solved', a: 'solved' }); });
    await d.on('phone', async () => { await db.days.put(day(12)); await puzzles(11, 1190, { x: 'failed', b: 'failed' }); });
    await d.sync('pc'); await d.sync('phone'); await d.sync('pc');
    for (const name of ['pc', 'phone']) await d.on(name, async () => {
      expect((await db.days.toArray())[0]!.reviews).toBe(15);
      expect(await kv('puzzles')).toMatchObject({ tries: 13, rating: 1230, done: { x: 'solved', a: 'solved', b: 'failed' } });
    });
  });

  it('carries deletions over, but keeps what was changed elsewhere in the meantime', async () => {
    const d = devices(['pc', 'phone'], remote);
    await d.on('pc', () => db.cards.bulkPut([card('a'), card('b')]));
    await d.login('pc'); await d.login('phone');
    await d.on('pc', () => db.cards.clear());
    await d.on('phone', () => db.cards.put(card('b', NOW + 100)));
    await d.sync('pc'); await d.sync('phone'); await d.sync('pc');
    for (const name of ['pc', 'phone']) await d.on(name, async () => expect((await db.cards.toArray()).map((c) => c.key)).toEqual([`${BUNDLED_ID}|b`]));
  });

  it('puts a setting back to its default everywhere, and joins openings chosen on both', async () => {
    const d = devices(['pc', 'phone'], remote);
    await d.on('pc', () => db.kv.put({ key: 'settings', value: { board: 'wood', sound: false } }));
    await d.login('pc'); await d.login('phone');
    await d.on('pc', () => db.kv.put({ key: 'settings', value: { board: 'teal', sound: false, openings: [BUNDLED_ID, 'italian'] } }));
    await d.on('phone', async () => db.kv.put({ key: 'settings', value: { ...(await kv('settings') as object), openings: [BUNDLED_ID, 'london'] } }));
    await d.sync('pc'); await d.sync('phone'); await d.sync('pc');
    for (const name of ['pc', 'phone']) await d.on(name, async () => {
      const settings = await kv('settings') as { board: string; sound: boolean; openings: string[] };
      expect([settings.board ?? 'teal', settings.sound]).toEqual(['teal', false]);
      expect([...settings.openings].sort()).toEqual([BUNDLED_ID, 'italian', 'london'].sort());
    });
  });

  it('keeps both versions of a repertoire that was changed on two devices', async () => {
    const d = devices(['pc', 'phone'], remote);
    await d.on('pc', () => db.repertoires.put(own()));
    await d.login('pc'); await d.login('phone');
    await d.on('pc', () => db.repertoires.put({ ...addLine(own(), 'root', ['d4']).rep, updatedAt: NOW + 1 }));
    await d.on('phone', () => db.repertoires.put({ ...addLine(own(), 'root', ['c4']).rep, updatedAt: NOW + 2 }));
    await d.sync('pc'); await d.sync('phone'); await d.sync('pc'); await d.sync('phone');
    for (const name of ['pc', 'phone']) await d.on(name, async () => {
      const reps = await db.repertoires.toArray();
      expect(reps.map((r) => [r.name, Object.values(r.nodes).filter((n) => n.ply === 1).map((n) => n.san).sort().join()].join(': ')).sort()).toEqual(['Mine (other device): d4,e4', 'Mine: c4,e4']);
    });
  });

  it('sends only the changes of a shipped opening, and puts them back on the other device', async () => {
    const d = devices(['pc', 'phone'], remote);
    const shipped = await loadShipped(BUNDLED_ID);
    const [first] = shipped.nodes[shipped.rootId]!.children;
    const edited: Repertoire = { ...shipped, edited: true, updatedAt: NOW, nodes: { ...shipped.nodes, [first!]: { ...shipped.nodes[first!]!, comment: 'My own note' } } };
    await d.on('pc', () => db.repertoires.put(edited));
    await d.login('pc'); await d.login('phone');
    const sent = JSON.stringify(remote.rows.get(`rep:${BUNDLED_ID}`)!.data);
    expect(sent).toContain('My own note');
    expect(sent.length).toBeLessThan(3000);
    await d.on('phone', async () => {
      const rep = (await db.repertoires.get(BUNDLED_ID))!;
      expect(rep.nodes[first!]!.comment).toBe('My own note');
      expect(Object.keys(rep.nodes).length).toBe(Object.keys(shipped.nodes).length);
    });
  });

  it('tries again when another device was faster', async () => {
    const d = devices(['pc'], remote);
    await d.login('pc');
    await d.on('pc', () => db.cards.put(card('a')));
    remote.before = async () => { const { rev } = await remote.pull(0); await remote.push(rev, [['endgame:lucena', true]]); };
    await d.sync('pc');
    expect([...remote.rows.keys()].sort()).toEqual([`card:${BUNDLED_ID}|a`, 'endgame:lucena']);
    await d.on('pc', async () => expect(await kv('endgames')).toEqual({ solved: ['lucena'] }));
  });

  it('leaves alone what it can’t read, on both sides', async () => {
    const d = devices(['pc', 'phone'], remote);
    await d.on('pc', () => db.cards.put(card('a')));
    await d.login('pc');
    await remote.push((await remote.pull(0)).rev, [['day:2026-01-01', 'nonsense'], ['card:x|y', { f: [1] }], ['game:pgn:9', { id: 'other' }], ['pref:board', 'purple']]);
    await d.login('phone');
    await d.on('phone', async () => { expect(await db.days.count()).toBe(0); expect(await db.cards.count()).toBe(1); expect(await db.games.count()).toBe(0); });
    expect(remote.rows.get('day:2026-01-01')!.data).toBe('nonsense');
    // A record that got damaged here must not be taken for deleted.
    await d.on('pc', () => db.cards.put({ ...card('a'), due: NaN }));
    await d.sync('pc');
    expect(remote.rows.get(`card:${BUNDLED_ID}|a`)!.data).not.toBeNull();
  });

  it('removes an account with its games, and starts over when the online copy is gone', async () => {
    const d = devices(['pc', 'phone'], remote);
    const g = { id: 'chesscom:1', site: 'chesscom', me: { name: 'vera' } } as Game;
    await d.on('pc', () => db.accounts.put({ site: 'chesscom', username: 'Vera', lastSync: 5, games: 1 }));
    await d.login('pc'); await d.login('phone');
    await d.on('phone', () => db.games.put(g));
    await d.on('pc', () => db.accounts.clear());
    await d.sync('pc'); await d.sync('phone');
    await d.on('phone', async () => expect([await db.accounts.count(), await db.games.count()]).toEqual([0, 0]));
    const empty = server();
    await d.on('phone', async () => { await db.cards.put(card('a')); await exchange(empty); });
    expect(empty.rows.has(`card:${BUNDLED_ID}|a`)).toBe(true);
  });
});

it('splits what is sent into small requests', () => {
  const items = Array.from({ length: 1200 }, (_, i): Item => [`card:${i}`, 'x'.repeat(100)]);
  const all = parcels(items);
  expect(all.length).toBe(3);
  expect(all.flat()).toEqual(items);
  expect(parcels([])).toEqual([]);
});
it('sees the same value whatever the order of its names', () => {
  expect(print({ a: 1, b: [{ c: 1, d: undefined }] })).toBe(print({ b: [{ c: 1 }], a: 1 }));
  expect(print({ a: 1 })).not.toBe(print({ a: 2 }));
});
