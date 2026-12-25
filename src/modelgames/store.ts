import { create } from 'zustand';
import { db } from '@/store/db';
import type { ModelResult } from './types';

export const MODEL_KEY = 'modelGames';

/** The best result per game, under the opening's id and the game's. */
export type ModelResults = Record<string, ModelResult>;
export const gameKey = (opening: string, game: string): string => `${opening}/${game}`;

/** Null when it isn't a list of results at all, so a damaged backup can be turned down. */
export function readModelResults(value: unknown): ModelResults | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const whole = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
  const sound = Object.values(value).every((r) => !!r && typeof r === 'object' && whole(r.found) && whole(r.good) && whole(r.of) && r.found + r.good <= r.of);
  return sound ? value as ModelResults : null;
}

export const better = (a: ModelResult, b: ModelResult | undefined): boolean => !b || a.found > b.found || (a.found === b.found && a.good > b.good);

interface ModelState {
  ready: boolean;
  best: ModelResults;
  hydrate: () => Promise<void>;
  /** Keeps the result when it is the best one so far. */
  finish: (key: string, result: ModelResult) => void;
}

export const useModelGames = create<ModelState>()((set, get) => ({
  ready: false, best: {},
  async hydrate() {
    const stored = await db.kv.get(MODEL_KEY).catch(() => undefined);
    set({ ready: true, best: readModelResults(stored?.value) ?? {} });
  },
  finish(key, result) {
    const add = (best: ModelResults): ModelResults => (better(result, best[key]) ? { ...best, [key]: result } : best);
    set({ best: add(get().best) });
    // Another tab may have saved something in the meantime, so the change is made to what is stored.
    db.transaction('rw', db.kv, async () => {
      const best = add(readModelResults((await db.kv.get(MODEL_KEY))?.value) ?? {});
      await db.kv.put({ key: MODEL_KEY, value: best });
    }).catch(() => undefined); // Without storage the games still work; the app's own notice says that nothing is being saved.
  },
}));
