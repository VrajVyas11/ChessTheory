import { create } from 'zustand';
import { db } from '@/store/db';

export const ENDGAMES_KEY = 'endgames';

/** The ids of the endgames that were played to their goal. */
export interface EndgameProgress { solved: string[] }
const NONE: EndgameProgress = { solved: [] };

/** Null when it isn't progress at all, so a damaged backup can be turned down. */
export function readEndgames(value: unknown): EndgameProgress | null {
  const solved = (value as Partial<EndgameProgress> | null | undefined)?.solved;
  return Array.isArray(solved) && solved.every((id) => typeof id === 'string') ? { solved: [...new Set(solved)] } : null;
}

interface EndgameState {
  progress: EndgameProgress;
  hydrate: () => Promise<void>;
  finish: (id: string) => void;
}

export const useEndgames = create<EndgameState>()((set, get) => ({
  progress: NONE,
  async hydrate() {
    const before = get().progress;
    const stored = readEndgames((await db.kv.get(ENDGAMES_KEY).catch(() => undefined))?.value) ?? NONE;
    // An endgame solved while this was loading may not be in what was read.
    const since = get().progress.solved.filter((id) => !before.solved.includes(id));
    set({ progress: { solved: [...new Set([...stored.solved, ...since])] } });
  },
  finish(id) {
    const add = (p: EndgameProgress): EndgameProgress => (p.solved.includes(id) ? p : { solved: [...p.solved, id] });
    set({ progress: add(get().progress) });
    // Added to what is stored, so that two tabs don't overwrite each other.
    db.transaction('rw', db.kv, async () => {
      const value = add(readEndgames((await db.kv.get(ENDGAMES_KEY))?.value) ?? NONE);
      await db.kv.put({ key: ENDGAMES_KEY, value });
    }).catch(() => undefined);
  },
}));
