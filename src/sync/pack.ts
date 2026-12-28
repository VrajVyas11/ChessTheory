import { isShipped, loadShipped } from '@/content';
import { basedOn, changesOf, withChanges, type Changes } from '@/domain/own';
import type { Repertoire } from '@/domain/types';
import { soundAccount, soundGame } from '@/games/backup';
import type { Account, Game, Site } from '@/games/types';
import { ENDGAMES_KEY, readEndgames } from '@/endgames/store';
import { MODEL_KEY, readModelResults } from '@/modelgames/store';
import { PUZZLES_KEY, readProgress } from '@/puzzles/store';
import { RATINGS_KEY, readRatings } from '@/ratings/store';
import { DEFAULTS, readSettings, type DayLog, type SavedLine, type Settings } from '@/store';
import { db } from '@/store/db';
import { soundCard, soundDay, soundRepertoire, soundSaved } from '@/store/sound';
import type { Grade, StudyCard } from '@/train';
import { canon } from './canon';
import { kindOf, type PackedRepertoire } from './merge';

/** Everything that is synced, by key. Values are plain JSON. */
export type Snapshot = Map<string, unknown>;
/** The shipped openings that changed or copied ones are based on. Only the changes leave this browser. */
export type Bases = Map<string, Repertoire>;

/** These depend on how strong the device is. */
const OF_THIS_DEVICE = new Set(['engineSeconds', 'reviewDepth']);

const CARD = ['due', 'stability', 'difficulty', 'scheduled_days', 'learning_steps', 'reps', 'lapses', 'state', 'last_review'] as const;
/** A trained position, without what its key says already. There are thousands, so it is kept small. */
export interface PackedCard { f: (number | null)[]; t: number; r: number; w: number; g?: Grade }
export type PackedDay = [reviews: number, right: number, learned: number];

const packCard = ({ fsrs, lastReview, right, wrong, last }: StudyCard): PackedCard => ({
  f: CARD.map((name) => {
    const value = (fsrs as unknown as Record<string, unknown>)[name];
    if (value === undefined || value === null) return null;
    return name === 'due' || name === 'last_review' ? new Date(value as Date).getTime() : Number(value);
  }),
  t: lastReview, r: right, w: wrong, ...(last && { g: last }),
});

function openCard(key: string, packed: PackedCard): StudyCard | null {
  if (!Array.isArray(packed?.f) || packed.f.length !== CARD.length) return null;
  const f = Object.fromEntries(CARD.map((name, i) => [name, packed.f[i] ?? undefined])) as Record<(typeof CARD)[number], number | undefined>;
  if (f.due === undefined) return null;
  const card = {
    key, repId: key.slice(0, key.indexOf('|')), due: f.due, stability: f.stability, difficulty: f.difficulty, reps: f.reps, lapses: f.lapses, lastReview: packed.t,
    fsrs: { ...f, due: new Date(f.due), last_review: f.last_review === undefined ? undefined : new Date(f.last_review) },
    right: packed.r, wrong: packed.w, ...(packed.g && { last: packed.g }),
  } as StudyCard;
  return soundCard(card) ? card : null;
}

const packRepertoire = (rep: Repertoire, bases: Bases): PackedRepertoire | null => {
  const id = basedOn(rep);
  if (!id) return rep;
  const base = bases.get(id);
  return base ? changesOf(rep, base) : null;
};
function openRepertoire(packed: PackedRepertoire, bases: Bases): Repertoire | null {
  try {
    const base = 'dropped' in packed ? bases.get((packed as Changes).base) : null;
    if (base === undefined) return null;
    const rep = base ? withChanges(packed as Changes, base) : packed as Repertoire;
    return soundRepertoire(rep) ? rep : null;
  } catch { return null; }
}
const isOwn = (rep: Repertoire) => rep.source === 'user' || !!rep.edited;

/** Loads what changed openings are based on, before a transaction, which can't wait for the network. */
export async function loadBases(incoming: [string, unknown][]): Promise<Bases> {
  const ids = new Set<string>();
  for (const rep of await db.repertoires.toArray()) if (rep && isOwn(rep)) ids.add(basedOn(rep) ?? '');
  for (const [key, data] of incoming) if (kindOf(key) === 'rep') ids.add((data as Changes | null)?.base ?? '');
  const known = [...ids].filter(isShipped);
  return new Map(await Promise.all(known.map(async (id): Promise<[string, Repertoire]> => [id, await loadShipped(id)])));
}

/** A value from the account the way this browser would have written it, or undefined when it can't be used. */
export function tidy(key: string, data: unknown, bases: Bases): unknown {
  if (data === null || data === undefined) return undefined;
  const kind = kindOf(key), id = key.slice(kind.length + 1);
  // Written and read again, so that nothing shared or odd gets in.
  const v = JSON.parse(canon(data)) as never;
  switch (kind) {
    case 'card': { const card = openCard(id, v); return card ? packCard(card) : undefined; }
    case 'day': return Array.isArray(v) && soundDay(openDay(id, v)) ? v : undefined;
    case 'saved': return soundSaved(v) && (v as { id: string }).id === id ? v : undefined;
    case 'rep': { const rep = openRepertoire(v, bases); return rep?.id === id ? packRepertoire(rep, bases) ?? undefined : undefined; }
    case 'pref': {
      if (!(id in DEFAULTS) || OF_THIS_DEVICE.has(id)) return undefined;
      return v;
    }
    case 'puzzles': return readProgress(v) ?? undefined;
    case 'rating': return readRatings({ [id]: v })?.[id];
    case 'model': return readModelResults({ [id]: v })?.[id];
    case 'endgame': return v === true ? true : undefined;
    case 'account': return soundAccount(v) ? { site: (v as Account).site, username: (v as Account).username } : undefined;
    case 'game': return soundGame(v) && (v as Game).id === id ? v : undefined;
    default: return undefined;
  }
}
const openDay = (day: string, [reviews, right, learned]: PackedDay): DayLog => ({ day, reviews, right, learned });
const accountKey = (site: Site, username: string) => `account:${site}/${username.toLowerCase()}`;

/** What this browser holds. Works inside a transaction. A damaged record is listed in `unread`, so that it doesn't look deleted. */
export async function snapshot(bases: Bases): Promise<{ held: Snapshot; unread: Set<string> }> {
  const [reps, cards, saved, days, kv, accounts, games] = await Promise.all([
    db.repertoires.toArray(), db.cards.toArray(), db.saved.toArray(), db.days.toArray(), db.kv.toArray(), db.accounts.toArray(), db.games.where('id').startsWith('pgn:').toArray(),
  ]);
  const held: Snapshot = new Map(), unread = new Set<string>();
  const put = (key: string, value: unknown) => { if (value === null || value === undefined) unread.add(key); else held.set(key, JSON.parse(canon(value))); };
  for (const c of cards) put(`card:${c.key}`, soundCard(c) ? packCard(c) : null);
  for (const d of days) put(`day:${d.day}`, soundDay(d) ? [d.reviews, d.right, d.learned] : null);
  for (const l of saved) put(`saved:${l.id}`, soundSaved(l) ? l : null);
  for (const r of reps) if (r && isOwn(r)) put(`rep:${r.id}`, soundRepertoire(r, false) ? packRepertoire(r, bases) : null);
  for (const a of accounts) if (soundAccount(a)) put(accountKey(a.site, a.username), { site: a.site, username: a.username });
  for (const g of games) put(`game:${g.id}`, soundGame(g) ? g : null);
  const stored = Object.fromEntries(kv.map((r) => [r.key, r.value])) as Record<string, unknown>;
  const settings = readSettings(stored.settings);
  for (const [name, value] of Object.entries(settings)) {
    if (name in DEFAULTS && !OF_THIS_DEVICE.has(name) && canon(value) !== canon(DEFAULTS[name as keyof Settings])) put(`pref:${name}`, value);
  }
  if (stored[PUZZLES_KEY]) put('puzzles:all', readProgress(stored[PUZZLES_KEY]));
  for (const [id, r] of Object.entries(readRatings(stored[RATINGS_KEY] ?? {}) ?? {})) put(`rating:${id}`, r);
  for (const [id, r] of Object.entries(readModelResults(stored[MODEL_KEY] ?? {}) ?? {})) put(`model:${id}`, r);
  for (const id of readEndgames(stored[ENDGAMES_KEY] ?? { solved: [] })?.solved ?? []) put(`endgame:${id}`, true);
  return { held, unread };
}

/** Writes changes from the account into this browser. `undefined` deletes. Works inside a transaction: first everything is worked out, then each table is written once. */
export async function write(changes: Snapshot, bases: Bases): Promise<void> {
  const [accounts, rows] = [await db.accounts.toArray(), await db.kv.toArray()];
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, unknown>;
  const kv = new Map<string, unknown>();
  const cards: StudyCard[] = [], days: DayLog[] = [], saved: SavedLine[] = [], reps: Repertoire[] = [], games: Game[] = [], added: Account[] = [];
  const gone: Record<string, string[]> = { card: [], day: [], saved: [], rep: [], game: [], account: [] };
  const named: Record<'pref' | 'rating' | 'model' | 'endgame', Record<string, unknown>> = { pref: {}, rating: {}, model: {}, endgame: {} };

  for (const [key, value] of changes) {
    const kind = kindOf(key), id = key.slice(kind.length + 1);
    if (kind === 'puzzles') kv.set(PUZZLES_KEY, value);
    else if (kind in named) named[kind as keyof typeof named][id] = value;
    else if (value === undefined) gone[kind]?.push(id);
    else if (kind === 'card') { const card = openCard(id, value as PackedCard); if (card) cards.push(card); }
    else if (kind === 'day') days.push(openDay(id, value as PackedDay));
    else if (kind === 'saved') saved.push(value as SavedLine);
    else if (kind === 'rep') { const rep = openRepertoire(value as PackedRepertoire, bases); if (rep) reps.push(rep); }
    else if (kind === 'game') games.push(value as Game);
    else if (kind === 'account') {
      const { site, username } = value as Account;
      // The games come by themselves once a page with games opens.
      if (!accounts.some((a) => accountKey(a.site, a.username) === key)) added.push({ site, username, lastSync: null, games: 0 });
    }
  }
  const patch = (now: object, by: Record<string, unknown>) => Object.fromEntries(Object.entries({ ...now, ...by }).filter(([, v]) => v !== undefined));
  const some = (kind: keyof typeof named) => Object.keys(named[kind]).length > 0;
  if (some('pref')) kv.set('settings', { ...readSettings(stored.settings), ...Object.fromEntries(Object.entries(named.pref).map(([name, v]) => [name, v ?? DEFAULTS[name as keyof Settings]])) });
  if (some('rating')) kv.set(RATINGS_KEY, patch(readRatings(stored[RATINGS_KEY]) ?? {}, named.rating));
  if (some('model')) kv.set(MODEL_KEY, patch(readModelResults(stored[MODEL_KEY]) ?? {}, named.model));
  if (some('endgame')) kv.set(ENDGAMES_KEY, { solved: Object.keys(patch(Object.fromEntries((readEndgames(stored[ENDGAMES_KEY])?.solved ?? []).map((id) => [id, true])), named.endgame)) });

  // An account goes together with its games.
  const left = new Set(gone.account!.map((id) => `account:${id}`));
  const theirGames = left.size ? (await db.games.toArray()).filter((g) => !g.foreign && left.has(accountKey(g.site as Site, g.me?.name ?? ''))).map((g) => g.id) : [];
  const goneGames = [...gone.game!, ...theirGames];
  const goneAccounts = accounts.filter((a) => left.has(accountKey(a.site, a.username))).map((a): [string, string] => [a.site, a.username]);

  await db.cards.bulkDelete(gone.card!);
  await db.cards.bulkPut(cards);
  await db.days.bulkDelete(gone.day!);
  await db.days.bulkPut(days);
  await db.saved.bulkDelete(gone.saved!);
  await db.saved.bulkPut(saved);
  await db.repertoires.bulkDelete(gone.rep!);
  await db.repertoires.bulkPut(reps);
  await db.accounts.bulkDelete(goneAccounts);
  await db.accounts.bulkPut(added);
  await db.games.bulkDelete(goneGames);
  await db.gameReviews.bulkDelete(goneGames);
  await db.games.bulkPut(games);
  await db.kv.bulkDelete([...kv].filter(([, v]) => v === undefined).map(([key]) => key));
  await db.kv.bulkPut([...kv].filter(([, v]) => v !== undefined).map(([key, value]) => ({ key, value })));
}
