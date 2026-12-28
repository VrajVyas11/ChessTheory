import type { Changes } from '@/domain/own';
import type { Repertoire } from '@/domain/types';
import { takeOver } from '@/store';
import { db, type Synced } from '@/store/db';
import { print } from './canon';
import { kindOf, KEEPS_BASE, merge, type PackedRepertoire } from './merge';
import { loadBases, snapshot, tidy, write, type Bases, type Snapshot } from './pack';

export type Item = [key: string, data: unknown];
/** The account on the server. */
export interface Remote {
  /** Everything that changed after `since`, and the number of the latest change. */
  pull: (since: number) => Promise<{ rev: number; items: Item[] }>;
  /** Refused when another device was faster than `seen`. */
  push: (seen: number, items: Item[]) => Promise<{ ok: boolean; rev: number }>;
}

/** One row of the table "synced": whose progress this is and how far it was read. The others hold what both sides agreed on. */
const STATE = ':state';
const MOST_ITEMS = 500, MOST_BYTES = 400_000, TRIES = 6;

export async function readState(): Promise<{ user: string; rev: number } | null> {
  const row = await db.synced.get(STATE);
  return row?.user ? { user: row.user, rev: row.rev ?? 0 } : null;
}
/** Starts over with an account: nothing is agreed yet, so the first sync brings both sides together. */
export async function begin(user: string): Promise<void> {
  await db.transaction('rw', db.synced, async () => {
    await db.synced.clear();
    await db.synced.put({ key: STATE, user, rev: 0 });
  });
}
export const forget = (): Promise<void> => db.synced.clear();

const agreed = (key: string, value: unknown): Synced => ({ key, print: print(value), ...(KEEPS_BASE.has(kindOf(key)) && { value }) });
async function agree(changes: Snapshot): Promise<void> {
  const gone = [...changes].filter(([, v]) => v === undefined).map(([key]) => key);
  await db.synced.bulkDelete(gone);
  await db.synced.bulkPut([...changes].filter(([, v]) => v !== undefined).map(([key, value]) => agreed(key, value)));
}

/** A repertoire that was changed on two devices at once: the later one stays, the other is kept next to it. */
function spareCopy(spare: PackedRepertoire): [string, PackedRepertoire] {
  const id = `${spare.id}-${print(spare)}`;
  const base = (spare as Changes).base ?? (spare.source === 'bundled' ? spare.id : undefined);
  const copy = { ...spare, id, name: `${spare.name} (other device)`, source: 'user', ...(base && { base }) } as Repertoire & Partial<Changes>;
  delete copy.edited;
  delete copy.contentVersion;
  return [`rep:${id}`, copy as PackedRepertoire];
}

/** Puts what came from the account into this browser, and finds what the account doesn't have yet. */
async function take(rev: number, incoming: Item[], bases: Bases): Promise<{ out: Item[]; changed: Set<string> }> {
  const { held, unread } = await snapshot(bases);
  const before = new Map((await db.synced.toArray()).filter((r) => r.key !== STATE).map((r) => [r.key, r]));
  const same = (key: string, value: unknown) => { const old = before.get(key); return old ? value !== undefined && old.print === print(value) : value === undefined; };

  const changes: Snapshot = new Map(), common: Snapshot = new Map();
  for (const [key, data] of incoming) {
    const theirs = tidy(key, data, bases);
    // From a newer version of the app, or damaged. It stays in the account as it is.
    if (theirs === undefined && data !== null) continue;
    if (unread.has(key)) unread.delete(key);
    const mine = held.get(key);
    const merged = merge(key, mine, theirs, { known: before.has(key), same: same(key, mine), base: before.get(key)?.value });
    common.set(key, theirs);
    const changedHere = merged.value === undefined ? mine !== undefined : mine === undefined || print(merged.value) !== print(mine);
    if (changedHere) changes.set(key, merged.value);
    if (merged.spare) changes.set(...spareCopy(merged.spare));
  }
  if (changes.size) await write(changes, bases);
  if (common.size) await agree(common);
  const state = (await db.synced.get(STATE))!;
  if (state.rev !== rev) await db.synced.put({ ...state, rev });

  for (const [key, value] of changes) { if (value === undefined) held.delete(key); else held.set(key, value); }
  const now = (key: string) => (common.has(key) ? (common.get(key) === undefined ? undefined : print(common.get(key))) : before.get(key)?.print);
  const out: Item[] = [...held].filter(([key, value]) => now(key) !== print(value));
  for (const key of new Set([...before.keys(), ...common.keys()])) if (now(key) !== undefined && !held.has(key) && !unread.has(key)) out.push([key, null]);
  return { out, changed: new Set([...changes.keys()].map(kindOf)) };
}

/** Small enough for one request each. */
export function parcels(items: Item[]): Item[][] {
  const all: Item[][] = [];
  let bytes = Infinity;
  for (const item of items) {
    const size = JSON.stringify(item).length;
    if (bytes + size > MOST_BYTES || all.at(-1)!.length >= MOST_ITEMS) { all.push([]); bytes = 0; }
    all.at(-1)!.push(item);
    bytes += size;
  }
  return all;
}

/** One full sync: reads, merges, sends. Safe to stop at any point; the next one carries on. */
export async function exchange(remote: Remote): Promise<void> {
  again: for (let turn = 0; turn < TRIES; turn++) {
    const state = await readState();
    if (!state) return;
    const { rev, items } = await remote.pull(state.rev);
    // The account was emptied since, so nothing is agreed any more.
    if (rev < state.rev) { await begin(state.user); continue; }
    const bases = await loadBases(items);
    const { out, changed } = await db.transaction('rw', db.tables, () => take(rev, items, bases));
    if (changed.size) await takeOver(changed.has('account') || changed.has('game'));
    let seen = rev;
    for (const parcel of parcels(out)) {
      const answer = await remote.push(seen, parcel);
      if (!answer.ok) continue again;
      seen = answer.rev;
      await db.transaction('rw', db.synced, async () => {
        const now = await db.synced.get(STATE);
        // Logged out in the meantime.
        if (now?.user !== state.user) return;
        await agree(new Map(parcel.map(([key, data]) => [key, data === null ? undefined : data])));
        await db.synced.put({ ...now, rev: seen });
      });
    }
    return;
  }
  throw new Error('Other devices are syncing right now. This one tries again in a moment.');
}
