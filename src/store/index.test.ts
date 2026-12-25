import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_PROGRESS, usePuzzles } from '@/puzzles';
import { execFileSync } from 'node:child_process';
import { addLine, createRepertoire } from '@/domain/tree';
vi.mock('@/content', async () => {
  const { createRepertoire } = await import('@/domain/tree');
  const shipped = ['bundled', 'italian', 'offline'];
  return {
    BUNDLED_ID: 'bundled', isShipped: (id: string) => shipped.includes(id),
    loadShipped: async (id: string) => {
      if (id === 'offline') throw new Error('Failed to fetch');
      return { ...createRepertoire({ id, name: id, color: id === 'italian' ? 'white' : 'black' }), source: 'bundled' };
    },
  };
});
import Dexie from 'dexie';
import { DEMO } from '@/games/demo';
import { reloadGames, useGames } from '@/games/store';
import { db } from './db';
import { dayKey, streak, useStore } from './index';

const rep = () => addLine(createRepertoire({ id: 'user', name: 'User', color: 'white' }), 'root', ['e4', 'e5']).rep;
const settle = () => db.transaction('r', db.tables, async () => undefined);
beforeEach(async () => {
  await settle();
  await Promise.all(db.tables.map((t) => t.clear()));
  useStore.setState({ ready: false, saveError: null, repertoires: {}, cards: {}, saved: [], days: {}, undoStack: {}, activeId: 'bundled' });
  await useStore.getState().hydrate();
});
afterEach(() => vi.restoreAllMocks());
describe('persistent store', () => {
  it('hydrates saved data, active repertoire, settings and progress', async () => {
    const r = rep();
    useStore.getState().putRepertoire(r);
    useStore.getState().setActive(r.id);
    useStore.getState().updateSettings({ sound: false });
    useStore.getState().grade(r, 'root', 'good');
    await settle();
    await useStore.getState().hydrate();
    expect(useStore.getState().ready).toBe(true);
    expect(useStore.getState().activeId).toBe(r.id);
    expect(useStore.getState().settings.sound).toBe(false);
    expect(Object.keys(useStore.getState().cards)).toHaveLength(1);
  });
  it('edits and undoes, deletes progress and prevents undo resurrection', async () => {
    const r = rep();
    const state = useStore.getState();
    state.putRepertoire(r);
    state.edit(addLine(r, 'root', ['d4']).rep);
    state.undo(r.id);
    expect(useStore.getState().repertoires[r.id]).toBe(r);
    state.edit(addLine(r, 'root', ['c4']).rep);
    state.grade(r, 'root', 'good');
    state.toggleSaved(r.id, 'root', 'Saved');
    state.setActive(r.id);
    await state.deleteRepertoire(r.id);
    await settle();
    state.undo(r.id);
    expect(useStore.getState().repertoires[r.id]).toBeUndefined();
    expect(useStore.getState().saved).toEqual([]);
    expect(useStore.getState().cards).toEqual({});
    expect(useStore.getState().activeId).toBe('bundled');
    expect(await db.repertoires.get(r.id)).toBeUndefined();
  });
  it('adds shipped openings, keeps them for the next visit and removes them with their progress', async () => {
    const state = useStore.getState();
    await state.addOpening('italian');
    await state.addOpening('italian');
    expect(useStore.getState()).toMatchObject({ activeId: 'italian', settings: { openings: ['bundled', 'italian'] } });
    state.grade(useStore.getState().repertoires.italian!, 'root', 'good');
    await settle();
    await useStore.getState().hydrate();
    expect(Object.keys(useStore.getState().repertoires)).toEqual(['bundled', 'italian']);
    expect(useStore.getState().activeId).toBe('italian');
    // Shipped moves are not stored, only which openings are used.
    expect(await db.repertoires.count()).toBe(0);
    await useStore.getState().deleteRepertoire('italian');
    await settle();
    await useStore.getState().hydrate();
    expect(useStore.getState()).toMatchObject({ activeId: 'bundled', cards: {}, settings: { openings: ['bundled'] } });
  });
  it('lets the first opening go once there is another, but never the last repertoire', async () => {
    const state = useStore.getState();
    await state.deleteRepertoire('bundled');
    expect(Object.keys(useStore.getState().repertoires)).toEqual(['bundled']);
    await state.addOpening('italian');
    await state.deleteRepertoire('bundled');
    await settle();
    await useStore.getState().hydrate();
    expect(Object.keys(useStore.getState().repertoires)).toEqual(['italian']);
  });
  it('starts without an opening that does not load, and keeps it for the next visit', async () => {
    await expect(useStore.getState().addOpening('offline')).rejects.toThrow('Failed to fetch');
    expect(useStore.getState().settings.openings).toEqual(['bundled']);
    useStore.getState().updateSettings({ openings: ['bundled', 'offline', 'unknown'] });
    await settle();
    await useStore.getState().hydrate();
    expect(Object.keys(useStore.getState().repertoires)).toEqual(['bundled']);
    expect(useStore.getState().settings.openings).toEqual(['bundled', 'offline']);
  });
  it('keeps the added openings in a backup, also the ones the user has changed', async () => {
    const state = useStore.getState();
    await state.addOpening('italian');
    state.edit(addLine(useStore.getState().repertoires.italian!, 'root', ['e4']).rep);
    const json = await state.exportBackup();
    await state.restoreShipped('italian');
    expect(Object.keys(useStore.getState().repertoires.italian!.nodes)).toHaveLength(1);
    await state.deleteRepertoire('italian');
    await settle();
    await state.importBackup(json);
    expect(Object.keys(useStore.getState().repertoires.italian!.nodes)).toHaveLength(2);
    expect(useStore.getState().activeId).toBe('italian');
  });
  it('keeps a new name of a shipped opening in a backup', async () => {
    const state = useStore.getState();
    state.edit({ ...useStore.getState().repertoires.bundled!, name: 'Mine' });
    const json = await state.exportBackup();
    await state.restoreShipped('bundled');
    await settle();
    await state.importBackup(json);
    expect(useStore.getState().repertoires.bundled!.name).toBe('Mine');
  });
  it('round trips backups with JSON scheduler dates', async () => {
    const state = useStore.getState();
    const r = rep();
    state.putRepertoire(r);
    state.grade(r, 'root', 'good');
    state.toggleSaved(r.id, 'root', 'Start');
    state.setActive(r.id);
    await settle();
    const backup = await state.exportBackup();
    await state.deleteRepertoire(r.id);
    await settle();
    await state.importBackup(backup);
    expect(useStore.getState().repertoires[r.id]).toEqual(r);
    expect(useStore.getState().saved).toHaveLength(1);
    expect(useStore.getState().activeId).toBe(r.id);
    expect(() => useStore.getState().grade(r, 'root', 'good')).not.toThrow();
  });
  it.each(['invalid json', 'null', 'cycle', 'missing child', 'bad card', 'bad day', 'invalid FEN'])('rejects damaged backup (%s) without changing memory or disk', async (damage) => {
    const state = useStore.getState();
    state.putRepertoire(rep());
    await settle();
    const before = await state.exportBackup();
    const data = JSON.parse(before);
    if (damage === 'cycle') data.repertoires[0].nodes.root.children.push('root');
    if (damage === 'missing child') data.repertoires[0].nodes.root.children.push('missing');
    if (damage === 'bad card') data.cards.push({ key: 'bad', fsrs: {} });
    if (damage === 'bad day') data.days.push({ day: 'today' });
    if (damage === 'invalid FEN') data.repertoires[0].nodes.root.fen = 'broken w - - 0 1';
    const json = damage === 'invalid json' ? '{' : damage === 'null' ? 'null' : JSON.stringify(data);
    await expect(state.importBackup(json)).rejects.toThrow();
    expect(JSON.parse(await state.exportBackup()).repertoires).toEqual(JSON.parse(before).repertoires);
    expect(await db.repertoires.get('user')).toEqual(JSON.parse(before).repertoires[0]);
  });
  it('reports failed browser saves', async () => {
    vi.spyOn(db.repertoires, 'put').mockRejectedValue(new Error('Disk full'));
    useStore.getState().putRepertoire(rep());
    await Promise.resolve();
    expect(useStore.getState().saveError).toBe('Disk full');
  });
  it('rolls back a failed backup write before updating memory', async () => {
    const r = rep();
    useStore.getState().putRepertoire(r);
    await settle();
    const before = await useStore.getState().exportBackup();
    vi.spyOn(db.cards, 'bulkPut').mockRejectedValue(new Error('Disk full'));
    await expect(useStore.getState().importBackup(before)).rejects.toThrow('Disk full');
    expect(useStore.getState().repertoires[r.id]).toBe(r);
    expect(await db.repertoires.get(r.id)).toEqual(r);
  });
});

describe('games in backups', () => {
  const accounts = [{ site: 'chesscom' as const, username: 'Hikaru', lastSync: 5, games: DEMO.games.length }];
  const store = async () => {
    await db.accounts.bulkPut(accounts);
    await db.games.bulkPut(DEMO.games);
    await db.gameReviews.bulkPut(Object.values(DEMO.reviews));
    await reloadGames();
  };
  const held = () => { const { accounts: a, games, reviews } = useGames.getState(); return { a, games, reviews }; };
  beforeEach(store);
  it('are exported and come back', async () => {
    const before = held();
    expect(before.games).toHaveLength(DEMO.games.length);
    const backup = await useStore.getState().exportBackup();
    await useGames.getState().removeAccount('chesscom', 'hikaru');
    expect(held().games).toHaveLength(0);
    await useStore.getState().importBackup(backup);
    expect(held()).toEqual(before);
    expect(await db.gameReviews.count()).toBe(Object.keys(DEMO.reviews).length);
  });
  it('replace the games of this browser instead of mixing with them', async () => {
    const data = JSON.parse(await useStore.getState().exportBackup());
    await useStore.getState().importBackup(JSON.stringify({ ...data, games: data.games.slice(0, 1), gameReviews: [] }));
    expect(held()).toMatchObject({ games: [{ id: data.games[0].id }], reviews: {} });
  });
  it('may be missing in an older backup, which leaves the stored games alone', async () => {
    const { accounts: _a, games: _g, gameReviews: _r, ...old } = JSON.parse(await useStore.getState().exportBackup());
    await useStore.getState().importBackup(JSON.stringify(old));
    expect(held().games).toHaveLength(DEMO.games.length);
    expect(held().a).toEqual(accounts);
  });
  it.each(['games', 'gameReviews', 'accounts'])('are checked before anything is replaced (%s)', async (part) => {
    const data = JSON.parse(await useStore.getState().exportBackup());
    data[part][0] = { id: 'broken' };
    await expect(useStore.getState().importBackup(JSON.stringify(data))).rejects.toThrow('not a Chess Theory backup');
    expect(held().games).toHaveLength(DEMO.games.length);
  });
  it('get their tables when a database of the first version is opened', async () => {
    db.close();
    await Dexie.delete('chess-theory');
    const old = new Dexie('chess-theory');
    old.version(1).stores({ repertoires: 'id', cards: 'key, repId, due', saved: 'id, repId', days: 'day', kv: 'key' });
    await old.table('kv').put({ key: 'activeId', value: 'mine' });
    old.close();
    await db.open();
    expect(await db.kv.get('activeId')).toEqual({ key: 'activeId', value: 'mine' });
    await store();
    expect(await db.games.count()).toBe(DEMO.games.length);
  });
});

describe('local calendar streaks', () => {
  const logs = (...days: string[]) => Object.fromEntries(days.map((day) => [day, { day, reviews: 1, right: 1, learned: 1 }]));
  it('keeps yesterday alive just after midnight, includes today after studying', () => {
    const now = new Date(2026, 11, 22, 0, 1).getTime();
    expect(dayKey(now)).toBe('2026-12-22');
    expect(streak(logs('2026-12-21', '2026-12-20'), now)).toBe(2);
    expect(streak(logs('2026-12-22', '2026-12-21'), now)).toBe(2);
    expect(streak(logs('2026-12-20'), now)).toBe(0);
  });
  it('uses calendar subtraction at both daylight saving boundaries', () => {
    // Use a separate process so timezone changes work on Windows and threaded runners.
    const script = `const dayKey = ${dayKey.toString()}; const streak = ${streak.toString()};
      const logs = (...days) => Object.fromEntries(days.map(day => [day, { reviews: 1 }]));
      console.log(JSON.stringify([
        new Date(2026, 2, 9).getTimezoneOffset(), new Date(2026, 2, 7).getTimezoneOffset(),
        streak(logs('2026-03-09','2026-03-08','2026-03-07'), new Date(2026,2,9,0,30).getTime()),
        streak(logs('2026-11-02','2026-11-01','2026-10-31'), new Date(2026,10,2,23,30).getTime())]));`;
    const result = execFileSync(process.execPath, ['-e', script], { env: { ...process.env, TZ: 'America/New_York' }, encoding: 'utf8' });
    expect(JSON.parse(result)).toEqual([240, 300, 3, 3]);
  });
});

describe('puzzle progress in backups', () => {
  const mine = { ...NEW_PROGRESS, rating: 1340, tries: 2, done: { abc: 'solved' as const, def: 'failed' as const } };
  it('comes back, and stays when an older backup has none', async () => {
    usePuzzles.setState({ progress: mine });
    const backup = await useStore.getState().exportBackup();
    usePuzzles.setState({ progress: NEW_PROGRESS });
    await useStore.getState().importBackup(backup);
    expect(usePuzzles.getState().progress).toEqual(mine);
    const { puzzles: _puzzles, ...older } = JSON.parse(backup);
    await useStore.getState().importBackup(JSON.stringify(older));
    expect(usePuzzles.getState().progress).toEqual(mine);
    await expect(useStore.getState().importBackup(JSON.stringify({ ...older, puzzles: { done: { abc: 'maybe' } } }))).rejects.toThrow();
  });
});

describe('two tabs', () => {
  /** What another tab writes: this one keeps what it has in memory. */
  const elsewhere = async (change: (s: Record<string, unknown>) => Record<string, unknown>) => {
    const stored = (await db.kv.get('settings'))?.value as Record<string, unknown> | undefined;
    await db.kv.put({ key: 'settings', value: change(stored ?? {}) });
  };
  it('add up in the settings and the openings instead of overwriting each other', async () => {
    useStore.getState().setLevel('bundled', 2);
    await settle();
    await elsewhere((s) => ({ ...s, openings: ['bundled', 'italian'], board: 'wood', levels: { ...(s.levels as object), italian: 3 } }));
    useStore.getState().updateSettings({ sound: false });
    useStore.getState().setLevel('bundled', 4);
    await settle();
    expect((await db.kv.get('settings'))!.value).toMatchObject({ openings: ['bundled', 'italian'], board: 'wood', sound: false, levels: { bundled: 4, italian: 3 } });
  });
  it('add up in the moves studied', async () => {
    const r = rep();
    const { grade } = useStore.getState();
    grade(r, 'root', 'good');
    await settle();
    const [card] = await db.cards.toArray();
    const [day] = await db.days.toArray();
    await db.cards.put({ ...card!, wrong: 2, reps: 3 });
    await db.days.put({ ...day!, reviews: 40, right: 30 });
    grade(r, 'root', 'again');
    await vi.waitFor(async () => expect(await db.days.get(dayKey())).toMatchObject({ reviews: 41, right: 30 }));
    expect(await db.cards.get(card!.key)).toMatchObject({ right: 1, wrong: 3 });
    await vi.waitFor(() => expect(useStore.getState().days[dayKey()]).toMatchObject({ reviews: 41 }));
    expect(useStore.getState().cards[card!.key]).toMatchObject({ wrong: 3 });
  });
  it('tell each other what changed, and keep their own place', async () => {
    const other = new BroadcastChannel('chess-theory:work');
    try {
      const r = rep();
      await db.repertoires.put(r);
      await elsewhere((s) => ({ ...s, openings: ['bundled', 'italian'] }));
      other.postMessage({ kind: 'work' });
      await vi.waitFor(() => expect(Object.keys(useStore.getState().repertoires).sort()).toEqual(['bundled', 'italian', 'user']));
      expect(useStore.getState().activeId).toBe('bundled');
      other.postMessage({ kind: 'graded', card: { key: 'k', repId: 'user' }, day: { day: dayKey(), reviews: 7, right: 7, learned: 0 } });
      await vi.waitFor(() => expect(useStore.getState().days[dayKey()]?.reviews).toBe(7));
      expect(useStore.getState().cards.k).toBeDefined();
    } finally { other.close(); }
  });
});

describe('a damaged or missing start', () => {
  it('leaves out damaged records and says which repertoire it was', async () => {
    const r = rep();
    useStore.getState().grade(r, 'root', 'good');
    await settle();
    await db.repertoires.bulkPut([r, { ...r, id: 'broken', name: 'Old one', nodes: {} }]);
    await db.cards.put({ key: 'bad', repId: 'user' } as never);
    await db.days.put({ day: 'x' } as never);
    await db.games.put({ id: 'g' } as never);
    await db.kv.put({ key: 'settings', value: { levels: { bundled: 9, user: 2, x: null }, newPerSession: 'many', reviewsPerSession: 500, sound: 'yes', coach: 5, engineSeconds: null, openings: 'all', board: 'pink' } });
    useStore.setState({ ready: false });
    await useStore.getState().hydrate();
    const s = useStore.getState();
    expect(s).toMatchObject({ ready: true, damaged: ['Old one'], saveError: null });
    expect(Object.keys(s.repertoires).sort()).toEqual(['bundled', 'user']);
    expect(Object.keys(s.cards)).toHaveLength(1);
    expect(Object.keys(s.days)).toEqual([dayKey()]);
    expect(s.settings).toMatchObject({ levels: { user: 2 }, newPerSession: 3, reviewsPerSession: 40, sound: true, coach: 'clara', engineSeconds: 30, openings: ['bundled'], board: 'teal' });
  });
  it('says so when not even the first opening can be loaded', async () => {
    const content = await import('@/content');
    const load = vi.spyOn(content, 'loadShipped').mockRejectedValue(new Error('Failed to fetch'));
    useStore.setState({ ready: false, failed: false });
    await expect(useStore.getState().hydrate()).resolves.toBeUndefined();
    expect(useStore.getState()).toMatchObject({ ready: false, failed: true });
    load.mockRestore();
    await useStore.getState().hydrate();
    expect(useStore.getState()).toMatchObject({ ready: true, failed: false });
  });
});
