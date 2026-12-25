import { useEffect } from 'react';
import { create } from 'zustand';
import { db } from '@/store/db';
import { rateGame, type Finished } from './elo';
import type { RatedGame, Rating, Ratings } from './types';

export const RATINGS_KEY = 'ratings';

/** A repertoire with several openings has a rating for each of them, and one for games with all of them. */
export const ratingKey = (repId: string, opening?: string | null): string => `${repId}|${opening ?? ''}`;

const isRating = (n: unknown): boolean => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 4000;
const isGame = (g: Partial<RatedGame> | null): boolean =>
  !!g && typeof g === 'object' && Number.isFinite(g.at) && ['win', 'draw', 'loss'].includes(g.result!) && ['short', 'full'].includes(g.length!)
  && [g.opponent, g.before, g.after].every(isRating);

/** Null when these aren't ratings at all, so a damaged backup can be turned down. */
export function readRatings(value: unknown): Ratings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const sound = Object.values(value as Record<string, Partial<Rating> | null>).every((r) =>
    !!r && typeof r === 'object' && isRating(r.rating) && Number.isInteger(r.played) && r.played! >= 0 && Array.isArray(r.games) && r.games.every(isGame));
  return sound ? (value as Ratings) : null;
}

interface RatingState {
  ready: boolean;
  ratings: Ratings;
  hydrate: () => Promise<void>;
  /** Counts a finished game and returns how the rating moved. */
  finish: (key: string, game: Finished) => RatedGame;
}

export const useRatings = create<RatingState>()((set, get) => ({
  ready: false, ratings: {},
  async hydrate() {
    const stored = await db.kv.get(RATINGS_KEY).catch(() => undefined);
    set({ ready: true, ratings: readRatings(stored?.value) ?? {} });
  },
  finish(key, game) {
    /** Shows the change at once, and makes it to what is stored, so that two tabs add up instead of overwriting each other. */
    const change = (all: Ratings): Ratings => ({ ...all, [key]: rateGame(all[key], game) });
    set({ ratings: change(get().ratings) });
    const saved = db.transaction('rw', db.kv, async () => {
      await db.kv.put({ key: RATINGS_KEY, value: change(readRatings((await db.kv.get(RATINGS_KEY))?.value) ?? {}) });
    });
    // Without storage the games still work; the app's own notice says that nothing is being saved.
    saved.catch(() => undefined);
    return get().ratings[key]!.games.at(-1)!;
  },
}));

/** The rating in a repertoire, or in one opening of it. Null until the first rated game is finished. */
export function useRating(repId: string, opening?: string | null): Rating | null {
  const ready = useRatings((s) => s.ready);
  useEffect(() => { if (!ready) void useRatings.getState().hydrate(); }, [ready]);
  return useRatings((s) => s.ratings[ratingKey(repId, opening)] ?? null);
}
