import { create } from 'zustand';
import { db } from '@/store/db';
import { rate } from './pick';
import { NEW_PROGRESS, type Outcome, type Puzzle, type PuzzleProgress } from './types';

export const PUZZLES_KEY = 'puzzles';

interface PuzzleState {
  ready: boolean;
  progress: PuzzleProgress;
  hydrate: () => Promise<void>;
  /** Counts the first try at a puzzle and returns how the rating moved. */
  finish: (puzzle: Puzzle, solved: boolean) => number;
  /** Keeps the best score, and the misses for later. Rush leaves the rating alone. */
  finishRush: (solved: number, missed: readonly Puzzle[]) => void;
  /** Only the first try at a day's puzzle counts for that day. */
  finishDaily: (day: string, solved: boolean) => void;
}

const outcomes = (value: unknown): value is Record<string, Outcome> =>
  !!value && typeof value === 'object' && Object.values(value).every((o) => o === 'solved' || o === 'failed');

/** Null when it isn't progress at all, so a damaged backup can be turned down. */
export function readProgress(value: unknown): PuzzleProgress | null {
  if (!value || typeof value !== 'object') return null;
  const p = { ...NEW_PROGRESS, ...(value as Partial<PuzzleProgress>) };
  const numbers = [p.rating, p.tries, p.streak, p.bestStreak, p.bestRush];
  return numbers.every(Number.isFinite) && outcomes(p.done) && outcomes(p.daily) ? p : null;
}

export const usePuzzles = create<PuzzleState>()((set, get) => {
  /** Shows the change at once, and makes it to what is stored, so that two tabs add up instead of overwriting each other. */
  const update = (change: (p: PuzzleProgress) => PuzzleProgress) => {
    set({ progress: change(get().progress) });
    const saved = db.transaction('rw', db.kv, async () => {
      const progress = change(readProgress((await db.kv.get(PUZZLES_KEY))?.value) ?? NEW_PROGRESS);
      await db.kv.put({ key: PUZZLES_KEY, value: progress });
    });
    // Without storage the puzzles still work; the app's own notice says that nothing is being saved.
    saved.catch(() => undefined);
  };
  return {
    ready: false, progress: NEW_PROGRESS,
    async hydrate() {
      const stored = await db.kv.get(PUZZLES_KEY).catch(() => undefined);
      set({ ready: true, progress: readProgress(stored?.value) ?? NEW_PROGRESS });
    },
    finish(puzzle, solved) {
      const before = get().progress.rating;
      update((p) => rate(p, puzzle, solved));
      return get().progress.rating - before;
    },
    finishRush(solved, missed) {
      update((now) => {
        const fresh = missed.filter((p) => !now.done[p.id]).map((p) => [p.id, 'failed'] as const);
        return { ...now, bestRush: Math.max(solved, now.bestRush), done: { ...now.done, ...Object.fromEntries(fresh) } };
      });
    },
    finishDaily(day, solved) {
      update((now) => (now.daily[day] ? now : { ...now, daily: { ...now.daily, [day]: solved ? 'solved' : 'failed' } }));
    },
  };
});
