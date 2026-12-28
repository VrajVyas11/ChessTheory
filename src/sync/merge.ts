import type { Changes } from '@/domain/own';
import type { Repertoire } from '@/domain/types';
import { better } from '@/modelgames/store';
import type { ModelResult } from '@/modelgames/types';
import type { Outcome, PuzzleProgress } from '@/puzzles/types';
import type { RatedGame, Rating } from '@/ratings/types';
import { canon } from './canon';
import type { PackedCard, PackedDay } from './pack';

/** What a key stands for, such as "card" in "card:pirc|rnbq…". */
export const kindOf = (key: string): string => key.slice(0, key.indexOf(':'));

/** Kinds that add up, or that are lists. For these the last common version is kept whole, to see what each side did since. */
export const KEEPS_BASE = new Set(['day', 'puzzles', 'rating', 'pref']);

/** What both sides did since `base`. Without one, nothing tells what is new, so it is the larger. */
const both = (mine: number, theirs: number, base: number | undefined): number =>
  (base === undefined ? Math.max(mine, theirs) : Math.max(mine, theirs, mine + theirs - base));
const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const GAMES_KEPT = 50;

function days(mine: PackedDay, theirs: PackedDay, base?: PackedDay): PackedDay {
  return mine.map((n, i) => both(n, theirs[i]!, base?.[i])) as PackedDay;
}

function outcomes(mine: Record<string, Outcome>, theirs: Record<string, Outcome>): Record<string, Outcome> {
  const all = { ...mine };
  for (const [id, outcome] of Object.entries(theirs)) if (all[id] !== 'solved') all[id] = outcome;
  return all;
}

function puzzles(mine: PuzzleProgress, theirs: PuzzleProgress, base?: PuzzleProgress): PuzzleProgress {
  const further = mine.tries >= theirs.tries ? mine : theirs;
  return {
    rating: base ? Math.max(400, mine.rating + theirs.rating - base.rating) : further.rating,
    tries: both(mine.tries, theirs.tries, base?.tries),
    streak: further.streak,
    bestStreak: Math.max(mine.bestStreak, theirs.bestStreak),
    bestRush: Math.max(mine.bestRush, theirs.bestRush),
    done: outcomes(mine.done, theirs.done),
    daily: { ...mine.daily, ...theirs.daily },
  };
}

function ratings(mine: Rating, theirs: Rating, base?: Rating): Rating {
  const games = [...new Map([...theirs.games, ...mine.games].map((g): [string, RatedGame] => [`${g.at}|${g.result}|${g.opponent}`, g])).values()].sort((a, b) => a.at - b.at);
  const last = (r: Rating) => r.games.at(-1)?.at ?? 0;
  return {
    rating: base ? between(mine.rating + theirs.rating - base.rating, 400, 3000) : (last(mine) >= last(theirs) ? mine : theirs).rating,
    played: Math.max(both(mine.played, theirs.played, base?.played), games.length),
    games: games.slice(-GAMES_KEPT),
  };
}

/** Everything on either side, without what one of them took away. */
function lists<T>(mine: T[], theirs: T[], base: T[] | undefined, id: (x: T) => string): T[] {
  const [m, t, b] = [mine, theirs, base ?? []].map((l) => new Set(l.map(id))) as [Set<string>, Set<string>, Set<string>];
  const gone = (x: T) => b.has(id(x)) && !(m.has(id(x)) && t.has(id(x)));
  return [...mine, ...theirs.filter((x) => !m.has(id(x)))].filter((x) => !gone(x));
}

function prefs(name: string, mine: unknown, theirs: unknown, base: unknown): unknown {
  if (name === 'openings') return lists(mine as string[], theirs as string[], base as string[] | undefined, (x) => x);
  if (name === 'themes') return lists(mine as { id: string }[], theirs as { id: string }[], base as { id: string }[] | undefined, (x) => x.id);
  if (name === 'levels') {
    const old = (base ?? {}) as Record<string, unknown>;
    const changed = Object.entries(mine as Record<string, unknown>).filter(([id, level]) => old[id] !== level && (base !== undefined || !(id in (theirs as object))));
    return { ...(theirs as object), ...Object.fromEntries(changed) };
  }
  // Changed on both sides: here is where the player is now. On the first sync the account's choice counts.
  return base === undefined ? theirs : mine;
}

export type PackedRepertoire = Repertoire | Changes;
/** `spare` is the version that lost, to be kept as a copy. Only repertoires have one: their moves can't be mixed safely. */
export interface Merged { value: unknown; spare?: PackedRepertoire }

/**
 * Brings the account's version of one thing together with this browser's. `undefined` means it isn't there. `base` is the
 * version both had after the last sync, `known` whether there was one. Its value is only there for KEEPS_BASE.
 */
export function merge(key: string, mine: unknown, theirs: unknown, { known, same, base }: { known: boolean; same: boolean; base?: unknown }): Merged {
  if (canon(mine) === canon(theirs) && (mine === undefined) === (theirs === undefined)) return { value: mine };
  // Nothing happened here since the last sync, or this browser never had it.
  if (known ? same : mine === undefined) return { value: theirs };
  // Deleted on one side, changed on the other: work is never thrown away.
  if (mine === undefined) return { value: theirs };
  if (theirs === undefined) return { value: mine };
  switch (kindOf(key)) {
    case 'card': return { value: (mine as PackedCard).t >= (theirs as PackedCard).t ? mine : theirs };
    case 'day': return { value: days(mine as PackedDay, theirs as PackedDay, base as PackedDay | undefined) };
    case 'puzzles': return { value: puzzles(mine as PuzzleProgress, theirs as PuzzleProgress, base as PuzzleProgress | undefined) };
    case 'rating': return { value: ratings(mine as Rating, theirs as Rating, base as Rating | undefined) };
    case 'model': return { value: better(mine as ModelResult, theirs as ModelResult) ? mine : theirs };
    case 'pref': return { value: prefs(key.slice(5), mine, theirs, base) };
    case 'rep': {
      const [a, b] = [mine as PackedRepertoire, theirs as PackedRepertoire];
      return a.updatedAt >= b.updatedAt ? { value: a, spare: b } : { value: b, spare: a };
    }
    default: return { value: mine };
  }
}
