import Dexie from 'dexie';
import { db } from '@/store/db';

const DONE = 'chess-theory:old-data';

/**
 * Brings along what this browser kept while the app was still called Fianchetto. Nobody but its developers used it then, so
 * this runs in the dev server only and is not part of the site. The old data stays where it is. Can go once everyone has run it.
 */
export async function bringOldData(): Promise<boolean> {
  if (localStorage.getItem(DONE) || !(await Dexie.exists('fianchetto'))) return false;
  const old = await new Dexie('fianchetto').open();
  try {
    await db.transaction('rw', db.tables, async (change) => {
      for (const table of db.tables.filter((t) => old.tables.some((o) => o.name === t.name))) {
        const rows = await Dexie.waitFor(old.table(table.name).toArray());
        const keyOf = (row: unknown) => JSON.stringify(([] as string[]).concat(table.schema.primKey.keyPath!).map((k) => (row as Record<string, unknown>)[k]));
        // The renamed app may have been opened before. What was done in it since stays, except that its settings are only the defaults.
        const here = new Set(table.name === 'kv' ? [] : (await change.table(table.name).toArray()).map(keyOf));
        await change.table(table.name).bulkPut(rows.filter((row) => !here.has(keyOf(row))));
      }
    });
  } finally {
    old.close();
  }
  for (const key of Object.keys(localStorage)) {
    // The full engine is a download of its own, which Settings offers again.
    if (/^fianchetto[:.]/.test(key) && !key.includes('full-engine')) localStorage.setItem(key.replace('fianchetto', 'chess-theory'), localStorage.getItem(key)!);
  }
  localStorage.setItem(DONE, '1');
  return true;
}
