import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { db } from '@/store/db';
import { bringOldData } from './oldData';

it('brings along what was kept under the old name, once', async () => {
  // The renamed app was already open once.
  await db.days.put({ day: '2026-12-23', reviews: 9, right: 9, learned: 0 });
  const old = new Dexie('fianchetto');
  old.version(2).stores({ kv: 'key', days: 'day', accounts: '[site+username]' });
  await old.table('kv').put({ key: 'activeId', value: 'mine' });
  await old.table('days').bulkPut([{ day: '2026-12-22', reviews: 3, right: 2, learned: 1 }, { day: '2026-12-23', reviews: 1, right: 1, learned: 0 }]);
  await old.table('accounts').put({ site: 'lichess', username: 'someone' });
  old.close();
  localStorage.setItem('fianchetto:board', '"green"');
  localStorage.setItem('fianchetto:full-engine', '1');

  expect(await bringOldData()).toBe(true);
  expect(await db.kv.get('activeId')).toEqual({ key: 'activeId', value: 'mine' });
  expect(await db.accounts.count()).toBe(1);
  expect((await db.days.toArray()).map((d) => [d.day, d.reviews])).toEqual([['2026-12-22', 3], ['2026-12-23', 9]]);
  expect(localStorage.getItem('chess-theory:board')).toBe('"green"');
  expect(localStorage.getItem('chess-theory:full-engine')).toBeNull();
  expect(await Dexie.exists('fianchetto')).toBe(true);
  expect(await bringOldData()).toBe(false);
});
