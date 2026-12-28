import { create } from 'zustand';
import { BUNDLED_ID, isShipped, loadShipped } from '@/content';
import { basedOn, changesOf, withChanges, type Changes } from '@/domain/own';
import { positionIndex, linesOf, removeNode } from '@/domain/tree';
import type { Color, Level, Line, Repertoire } from '@/domain/types';
import { hasGames, readGames, type GamesBackup } from '@/games/backup';
import { reloadGames, rereadGames, useGames } from '@/games/store';
import { PUZZLES_KEY, readProgress, usePuzzles } from '@/puzzles/store';
import type { PuzzleProgress } from '@/puzzles/types';
import { ENDGAMES_KEY, readEndgames, useEndgames, type EndgameProgress } from '@/endgames/store';
import { MODEL_KEY, readModelResults, useModelGames, type ModelResults } from '@/modelgames/store';
import { RATINGS_KEY, readRatings, useRatings } from '@/ratings/store';
import type { Ratings } from '@/ratings/types';
import { DEFAULT_THEME, readThemes, themeOf, type ThemeChoice } from '@/theme';
import { nodeCardKey, review, type Cards, type Grade, type StudyCard } from '@/train';
import { db, type DayLog, type SavedLine } from './db';
import { isLevel, soundCard, soundDay, soundRepertoire, soundSaved } from './sound';
import { listen, tell } from './tabs';

export type { DayLog, SavedLine } from './db';

/** The themes are the ready-made ones by id, and `themes` are the user's own. */
export interface Settings extends ThemeChoice {
  sound: boolean;
  /** Ids of the shipped openings in the library. */
  openings: string[];
  /** Per repertoire. Missing means Beginner for shipped content, everything for your own. */
  levels: Record<string, Level>;
  newPerSession: number;
  reviewsPerSession: number;
  /** Every session begins its lines at move 1. When off, all but lessons begin just before the move they ask for. */
  fromMoveOne: boolean;
  /** How long the engine looks at a position. 0 is without end. */
  engineSeconds: number;
  /** Fast reviews look less deep, which helps with many games. */
  reviewDepth: 'fast' | 'deep';
  coordinates: boolean;
  board: 'teal' | 'green' | 'wood';
  /** Id of the coach who explains things, see src/coaches. */
  coach: string;
  /** The coach talks, with recorded lines. */
  speak: boolean;
}

export const DEFAULTS: Settings = {
  sound: true, openings: [BUNDLED_ID], levels: {}, newPerSession: 3, reviewsPerSession: 12, fromMoveOne: true, engineSeconds: 30, reviewDepth: 'deep', coordinates: true, board: 'teal', coach: 'clara', speak: false,
  theme: DEFAULT_THEME, lastTheme: DEFAULT_THEME, themes: [],
};

/** Fills in what is missing and drops what this version no longer knows, such as the blue board or a deleted theme, and what is damaged. */
export function readSettings(stored: unknown): Settings {
  const settings = { ...DEFAULTS, ...(stored && typeof stored === 'object' ? stored : {}) as Partial<Settings> };
  const themes = readThemes(settings.themes);
  const flag = (key: 'sound' | 'coordinates' | 'speak' | 'fromMoveOne') => (typeof settings[key] === 'boolean' ? settings[key] : DEFAULTS[key]);
  const whole = (key: 'newPerSession' | 'reviewsPerSession', least: number, most: number) =>
    (Number.isFinite(settings[key]) ? Math.min(most, Math.max(least, Math.round(settings[key]))) : DEFAULTS[key]);
  const { levels } = settings;
  return {
    ...settings, openings: Array.isArray(settings.openings) ? [...new Set(settings.openings.filter(isShipped))] : DEFAULTS.openings,
    levels: levels && typeof levels === 'object' ? Object.fromEntries(Object.entries(levels).filter(([, level]) => isLevel(level))) : {},
    sound: flag('sound'), coordinates: flag('coordinates'), speak: flag('speak'), fromMoveOne: flag('fromMoveOne'),
    newPerSession: whole('newPerSession', 1, 10), reviewsPerSession: whole('reviewsPerSession', 5, 40),
    engineSeconds: Number.isFinite(settings.engineSeconds) && settings.engineSeconds >= 0 ? settings.engineSeconds : DEFAULTS.engineSeconds,
    reviewDepth: settings.reviewDepth === 'fast' ? 'fast' : 'deep',
    coach: typeof settings.coach === 'string' ? settings.coach : DEFAULTS.coach,
    themes, theme: themeOf(settings.theme, themes).id, lastTheme: themeOf(settings.lastTheme, themes).id,
    board: ['teal', 'green', 'wood'].includes(settings.board) ? settings.board : DEFAULTS.board,
  };
}

interface State {
  ready: boolean;
  /** The app couldn't start: not even the first opening could be loaded. */
  failed: boolean;
  /** Names of repertoires in this browser that can't be read any more. */
  damaged: string[];
  /** Set when saving to this browser fails, so the user can export before losing work. */
  saveError: string | null;
  repertoires: Record<string, Repertoire>;
  activeId: string;
  cards: Cards;
  saved: SavedLine[];
  days: Record<string, DayLog>;
  settings: Settings;
  undoStack: Record<string, Repertoire[]>;

  hydrate: () => Promise<void>;
  setActive: (id: string) => void;
  putRepertoire: (rep: Repertoire) => void;
  /** Replaces a repertoire after an edit and remembers the old one for undo. */
  edit: (rep: Repertoire) => void;
  undo: (repId: string) => void;
  /** The last one stays, because every page works on a repertoire. */
  deleteRepertoire: (id: string) => Promise<void>;
  /** Puts a shipped opening in the library, if it isn't there yet, and works on it. */
  addOpening: (id: string) => Promise<void>;
  /** Drops the user's changes to a shipped opening. */
  restoreShipped: (id: string) => Promise<void>;
  deleteMove: (repId: string, nodeId: string) => void;
  grade: (rep: Repertoire, nodeId: string, grade: Grade) => void;
  resetProgress: (repId: string) => Promise<void>;
  toggleSaved: (repId: string, nodeId: string, name: string) => void;
  renameSaved: (id: string, name: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setLevel: (repId: string, level: Level) => void;
  exportBackup: () => Promise<string>;
  importBackup: (json: string) => Promise<void>;
}

const UNDO_LIMIT = 60;
export const dayKey = (t = Date.now()): string => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

let takeOverHere: (games: boolean) => Promise<void>;
/** Shows what a sync has written, in this tab and the others. */
export async function takeOver(games: boolean): Promise<void> {
  tell({ kind: 'synced', games });
  await takeOverHere(games);
}

export const useStore = create<State>()((set, get) => {
  /** Saves in the background; the UI never waits for the disk, but failures are reported. */
  let writes = 0;
  const save = (work: Promise<unknown>, then?: () => void) => {
    writes++;
    work.then(
      () => { if (get().saveError) set({ saveError: null }); then?.(); },
      (e: unknown) => set({ saveError: e instanceof Error ? e.message : 'Saving failed' }),
    );
  };
  const keep = (key: string, value: unknown) => save(db.kv.put({ key, value }));
  const changed = () => tell({ kind: 'work' });
  const putRep = (rep: Repertoire) => {
    set((s) => ({ repertoires: { ...s.repertoires, [rep.id]: rep } }));
    save(db.repertoires.put(rep), changed);
  };
  /** Shows the change at once, and makes it to what is stored, so that two tabs add up instead of overwriting each other. */
  const change = (make: (s: Settings) => Settings) => {
    set({ settings: make(get().settings) });
    save(db.transaction('rw', db.kv, async () => {
      const value = make(readSettings((await db.kv.get('settings'))?.value));
      await db.kv.put({ key: 'settings', value });
    }), () => tell({ kind: 'settings' }));
  };
  const useOpening = (id: string) => {
    if (!get().settings.openings.includes(id)) change((s) => ({ ...s, openings: [...new Set([...s.openings, id])] }));
  };

  /** What this browser holds. A damaged record is left out, so that it can't stop the rest. */
  async function read() {
    const [reps, cards, saved, days, kv] = await Promise.all([db.repertoires.toArray(), db.cards.toArray(), db.saved.toArray(), db.days.toArray(), db.kv.toArray()]);
    const held = get().repertoires;
    const sound = reps.filter((r) => soundRepertoire(r, false));
    return {
      // One that hasn't changed stays the same object, and with it everything worked out from it.
      reps: sound.map((r) => (held[r.id] && JSON.stringify(held[r.id]) === JSON.stringify(r) ? held[r.id]! : r)),
      damaged: reps.filter((r) => !sound.includes(r)).map((r) => (typeof r?.name === 'string' && r.name ? r.name : 'A repertoire')),
      cards: Object.fromEntries(cards.filter(soundCard).map((c) => [c.key, c])),
      saved: saved.filter(soundSaved),
      days: Object.fromEntries(days.filter(soundDay).map((d) => [d.day, d])),
      stored: Object.fromEntries(kv.map((r) => [r.key, r.value])) as Record<string, unknown>,
    };
  }
  type Read = Awaited<ReturnType<typeof read>>;
  const NOTHING: Read = { reps: [], damaged: [], cards: {}, saved: [], days: {}, stored: {} };

  /** The same with the shipped openings. Rejects when not one repertoire can be shown. */
  async function complete({ reps, damaged, cards, saved, days, stored }: Read) {
    const settings = readSettings(stored.settings);
    const shipped = await loadOpenings(settings.openings.filter((id) => !reps.some((r) => r.id === id)));
    if (!shipped.length && !reps.length) shipped.push(await loadShipped(BUNDLED_ID));
    return { repertoires: Object.fromEntries([...shipped, ...reps].map((r) => [r.id, r])), damaged, cards, saved, days, settings };
  }

  /** Takes over what another tab has changed. The repertoire this tab is working on stays the active one. */
  async function refresh() {
    let before: number;
    let next: Awaited<ReturnType<typeof complete>>;
    do {
      before = writes;
      next = await complete(await read());
    } while (before !== writes);
    set((s) => ({
      ...next,
      activeId: next.repertoires[s.activeId] ? s.activeId : Object.keys(next.repertoires)[0]!,
      // Undoing would bring back a version from before the other tab's change.
      undoStack: Object.fromEntries(Object.entries(s.undoStack).filter(([id]) => next.repertoires[id] === s.repertoires[id])),
    }));
  }
  /** The same for everything that has a store of its own. */
  async function refreshAll(games: boolean) {
    await Promise.all([refresh(), usePuzzles.getState().hydrate(), useRatings.getState().hydrate(), useModelGames.getState().hydrate(), useEndgames.getState().hydrate(), games && rereadGames()]);
  }
  takeOverHere = refreshAll;
  listen((news) => {
    if (!get().ready) return;
    if (news.kind === 'graded') set((s) => ({ cards: { ...s.cards, [news.card.key]: news.card }, days: { ...s.days, [news.day.day]: news.day } }));
    else if (news.kind === 'restored') location.reload();
    else if (news.kind === 'synced') refreshAll(news.games).catch(() => undefined);
    else refresh().catch(() => undefined);
  });
  // A page the browser had put to sleep hasn't heard what happened since.
  if (typeof window !== 'undefined') window.addEventListener('pageshow', (e) => { if (e.persisted && get().ready) refresh().catch(() => undefined); });

  return {
    ready: false, failed: false, damaged: [], saveError: null, repertoires: {}, activeId: BUNDLED_ID, cards: {}, saved: [], days: {}, settings: DEFAULTS, undoStack: {},

    async hydrate() {
      let held = NOTHING;
      let saveError: string | null = null;
      try {
        [held] = await Promise.all([
          read(),
          // A backup can be made at any moment, so the games and puzzles are in memory from the start.
          useGames.getState().hydrate(), usePuzzles.getState().hydrate(), useRatings.getState().hydrate(), useModelGames.getState().hydrate(), useEndgames.getState().hydrate(),
        ]);
      } catch (e) {
        saveError = e instanceof Error ? e.message : 'This browser is not allowing storage';
      }
      try {
        const next = await complete(held);
        const { activeId } = held.stored;
        set({
          ...next, ready: true, failed: false, saveError,
          activeId: typeof activeId === 'string' && next.repertoires[activeId] ? activeId : Object.keys(next.repertoires)[0]!,
        });
      } catch {
        set({ failed: true });
      }
    },

    setActive(id) {
      if (!get().repertoires[id]) return;
      set({ activeId: id });
      keep('activeId', id);
    },
    putRepertoire: putRep,
    edit(next) {
      const before = get().repertoires[next.id];
      if (before === next) return;
      // Also a new name counts: only edited openings go into a backup.
      const rep = next.source === 'bundled' && !next.edited ? { ...next, edited: true } : next;
      if (before) {
        set((s) => ({ undoStack: { ...s.undoStack, [rep.id]: [...(s.undoStack[rep.id] ?? []), before].slice(-UNDO_LIMIT) } }));
      }
      putRep(rep);
    },
    undo(repId) {
      const stack = get().undoStack[repId] ?? [];
      const last = stack[stack.length - 1];
      if (!last) return;
      set((s) => ({ undoStack: { ...s.undoStack, [repId]: stack.slice(0, -1) } }));
      putRep(last);
    },
    async deleteRepertoire(id) {
      const { [id]: _gone, ...repertoires } = get().repertoires;
      const left = Object.keys(repertoires);
      if (!left.length) return;
      set((s) => ({
        repertoires, saved: s.saved.filter((l) => l.repId !== id),
        cards: Object.fromEntries(Object.entries(s.cards).filter(([, c]) => c.repId !== id)),
        undoStack: Object.fromEntries(Object.entries(s.undoStack).filter(([key]) => key !== id)),
        activeId: s.activeId === id ? left[0]! : s.activeId,
      }));
      keep('activeId', get().activeId);
      const { openings } = get().settings;
      if (openings.includes(id)) change((s) => ({ ...s, openings: s.openings.filter((o) => o !== id) }));
      save(db.transaction('rw', db.repertoires, db.cards, db.saved, async () => {
        await db.repertoires.delete(id);
        await db.cards.where('repId').equals(id).delete();
        await db.saved.where('repId').equals(id).delete();
      }), changed);
    },
    async addOpening(id) {
      if (!get().repertoires[id]) {
        const rep = await loadShipped(id);
        set((s) => ({ repertoires: { ...s.repertoires, [id]: rep } }));
      }
      useOpening(id);
      get().setActive(id);
    },
    async restoreShipped(id) {
      const before = get().repertoires[id];
      const fresh = await loadShipped(id);
      set((s) => ({
        repertoires: { ...s.repertoires, [id]: fresh },
        undoStack: { ...s.undoStack, [id]: before ? [...(s.undoStack[id] ?? []), before].slice(-UNDO_LIMIT) : [] },
      }));
      useOpening(id);
      save(db.repertoires.delete(id), changed);
    },
    deleteMove(repId, nodeId) {
      const rep = get().repertoires[repId];
      if (rep) get().edit(removeNode(rep, nodeId));
    },

    grade(rep, nodeId, grade) {
      const node = rep.nodes[nodeId];
      if (!node) return;
      const key = nodeCardKey(rep, node);
      const now = Date.now();
      const day = dayKey(now);
      const add = (held: StudyCard | undefined, d: DayLog = { day, reviews: 0, right: 0, learned: 0 }) => ({
        card: review(held, key, rep.id, grade, now),
        day: { day, reviews: d.reviews + 1, right: d.right + (grade === 'again' ? 0 : 1), learned: d.learned + (held ? 0 : 1) },
      });
      const show = (next: ReturnType<typeof add>) => set((s) => ({ cards: { ...s.cards, [key]: next.card }, days: { ...s.days, [day]: next.day } }));
      const mine = add(get().cards[key], get().days[day]);
      show(mine);
      // Added to what is stored, which another tab may have changed.
      let stored = mine;
      save(db.transaction('rw', db.cards, db.days, async () => {
        const [card, log] = await Promise.all([db.cards.get(key), db.days.get(day)]);
        stored = add(soundCard(card) ? card : undefined, soundDay(log) ? log : undefined);
        await Promise.all([db.cards.put(stored.card), db.days.put(stored.day)]);
      }), () => {
        if (stored.card.right + stored.card.wrong !== mine.card.right + mine.card.wrong && get().cards[key] === mine.card) set((s) => ({ cards: { ...s.cards, [key]: stored.card } }));
        if (stored.day.reviews !== mine.day.reviews && get().days[day] === mine.day) set((s) => ({ days: { ...s.days, [day]: stored.day } }));
        tell({ kind: 'graded', card: stored.card, day: stored.day });
      });
    },
    async resetProgress(repId) {
      set((s) => ({ cards: Object.fromEntries(Object.entries(s.cards).filter(([, c]) => c.repId !== repId)) }));
      save(db.cards.where('repId').equals(repId).delete(), changed);
    },

    toggleSaved(repId, nodeId, name) {
      const id = `${repId}|${nodeId}`;
      if (get().saved.some((l) => l.id === id)) {
        set((s) => ({ saved: s.saved.filter((l) => l.id !== id) }));
        save(db.saved.delete(id), changed);
      } else {
        const line: SavedLine = { id, repId, nodeId, name, createdAt: Date.now() };
        set((s) => ({ saved: [...s.saved, line] }));
        save(db.saved.put(line), changed);
      }
    },
    renameSaved(id, name) {
      const line = get().saved.find((l) => l.id === id);
      if (!line) return;
      const next = { ...line, name };
      set((s) => ({ saved: s.saved.map((l) => (l.id === id ? next : l)) }));
      save(db.saved.put(next), changed);
    },

    updateSettings(patch) {
      change((s) => ({ ...s, ...patch }));
    },
    setLevel(repId, level) {
      change((s) => ({ ...s, levels: { ...s.levels, [repId]: level } }));
    },

    async exportBackup() {
      const { repertoires, cards, saved, days, settings, activeId } = get();
      const { accounts, games, reviews } = useGames.getState();
      const own = await Promise.all(Object.values(repertoires).filter((r) => r.source === 'user' || r.edited).map(async (r) => {
        const base = basedOn(r);
        return base ? changesOf(r, await shipped(base)) : r;
      }));
      return JSON.stringify({ app: 'chess-theory', version: 1, exportedAt: new Date().toISOString(), repertoires: own, cards: Object.values(cards), saved, days: Object.values(days), settings, activeId, accounts, games, gameReviews: Object.values(reviews), puzzles: usePuzzles.getState().progress, ratings: useRatings.getState().ratings, modelGames: useModelGames.getState().best, endgames: useEndgames.getState().progress });
    },
    async importBackup(json) {
      const data = await readBackup(json);
      await db.transaction('rw', db.tables, async () => {
        await Promise.all([db.repertoires.clear(), db.cards.clear(), db.saved.clear(), db.days.clear()]);
        await db.repertoires.bulkPut(data.repertoires);
        await db.cards.bulkPut(data.cards);
        await db.saved.bulkPut(data.saved);
        await db.days.bulkPut(data.days);
        await db.kv.bulkPut([{ key: 'settings', value: data.settings }, { key: 'activeId', value: data.activeId }]);
        if (data.puzzles) await db.kv.put({ key: PUZZLES_KEY, value: data.puzzles });
        if (data.ratings) await db.kv.put({ key: RATINGS_KEY, value: data.ratings });
        if (data.modelGames) await db.kv.put({ key: MODEL_KEY, value: data.modelGames });
        if (data.endgames) await db.kv.put({ key: ENDGAMES_KEY, value: data.endgames });
        if (!data.own) return;
        await Promise.all([db.accounts.clear(), db.games.clear(), db.gameReviews.clear()]);
        await db.accounts.bulkPut(data.own.accounts);
        await db.games.bulkPut(data.own.games);
        await db.gameReviews.bulkPut(data.own.gameReviews);
      });
      set({ undoStack: {} });
      tell({ kind: 'restored' });
      await reloadGames();
      await get().hydrate();
    },
  };
});

/** Leaves out an opening that doesn't load, for example offline. It stays in the settings and is back on the next visit. */
async function loadOpenings(ids: string[]): Promise<Repertoire[]> {
  const all = await Promise.allSettled(ids.map(loadShipped));
  return all.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
}

const shipped = (id: string) => loadShipped(id).catch(() => { throw new Error('An opening in this backup could not be loaded. Check your connection and try again.'); });

interface Backup {
  repertoires: Repertoire[]; cards: Cards[string][]; saved: SavedLine[]; days: DayLog[]; settings: Settings; activeId: string;
  /** Null in backups from before games could be imported. The games in this browser stay then. */
  own: GamesBackup | null;
  /** Null in older backups. The puzzle progress in this browser stays then. */
  puzzles: PuzzleProgress | null;
  /** The same for these. */
  ratings: Ratings | null;
  modelGames: ModelResults | null;
  endgames: EndgameProgress | null;
}

/** Checks the file before anything is replaced, so a wrong file can't wipe existing data. */
async function readBackup(json: string): Promise<Backup> {
  let d: Partial<Backup> & Partial<GamesBackup> & { app?: string };
  try {
    d = JSON.parse(json);
  } catch {
    throw new Error('This file is not a Chess Theory backup.');
  }
  const damaged = () => { throw new Error('This file is not a Chess Theory backup, or it is damaged.'); };
  if (Array.isArray(d?.repertoires)) d.repertoires = await Promise.all(d.repertoires.map(async (r) => {
    if (!r?.base || !isShipped(r.base) || !r.nodes) return r;
    const base = await shipped(r.base);
    try { return withChanges(r as unknown as Changes, base); } catch { return damaged(); }
  }));
  const lists = [d?.repertoires, d?.cards, d?.saved, d?.days];
  // The app was called Fianchetto until December 2026.
  const sound = (d?.app === 'chess-theory' || d?.app === 'fianchetto') && lists.every(Array.isArray)
    && d.repertoires!.every((r) => soundRepertoire(r)) && d.cards!.every(soundCard) && d.saved!.every(soundSaved) && d.days!.every(soundDay)
    && (!hasGames(d) || readGames(d) !== null)
    && (!d.puzzles || readProgress(d.puzzles) !== null)
    && (!d.ratings || readRatings(d.ratings) !== null)
    && (!d.modelGames || readModelResults(d.modelGames) !== null)
    && (!d.endgames || readEndgames(d.endgames) !== null);
  if (!sound) damaged();
  return { ...(d as Backup), settings: readSettings(d.settings), activeId: d.activeId ?? BUNDLED_ID, own: readGames(d), puzzles: readProgress(d.puzzles), ratings: readRatings(d.ratings), modelGames: readModelResults(d.modelGames), endgames: readEndgames(d.endgames) };
}

// ---- Derived data, cached per repertoire object (repertoires are immutable) ----

const lineCache = new WeakMap<Repertoire, Map<Level, Line[]>>();
export function getLines(rep: Repertoire, level: Level): Line[] {
  let byLevel = lineCache.get(rep);
  if (!byLevel) lineCache.set(rep, (byLevel = new Map()));
  let lines = byLevel.get(level);
  if (!lines) byLevel.set(level, (lines = linesOf(rep, level)));
  return lines;
}

const indexCache = new WeakMap<Repertoire, Map<string, string>>();
export function getIndex(rep: Repertoire): Map<string, string> {
  let index = indexCache.get(rep);
  if (!index) indexCache.set(rep, (index = positionIndex(rep)));
  return index;
}

export const useActive = (): Repertoire => useStore((s) => s.repertoires[s.activeId]!);
/** Someone who hasn't chosen an opening or learned a move yet. */
export const isNewcomer = (s: State): boolean => Object.keys(s.repertoires).length === 1 && !!s.repertoires[BUNDLED_ID] && !Object.keys(s.cards).length;
export const useLevel = (rep: Repertoire): Level =>
  useStore((s) => s.settings.levels[rep.id] ?? (rep.source === 'bundled' ? 1 : 4));

/** Days in a row with study, counting today only if it has begun. */
export function streak(days: Record<string, DayLog>, now = Date.now()): number {
  let n = 0;
  const date = new Date(now);
  date.setHours(12, 0, 0, 0);
  if (!days[dayKey(now)]?.reviews) date.setDate(date.getDate() - 1);
  while (days[dayKey(date.getTime())]?.reviews) {
    n++;
    date.setDate(date.getDate() - 1);
  }
  return n;
}

export const newId = (): string => crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
export const sideName = (c: Color): string => (c === 'white' ? 'White' : 'Black');
