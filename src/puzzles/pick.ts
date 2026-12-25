import type { Difficulty, Puzzle, PuzzleFilter, PuzzleProgress } from './types';

const RANGES: Record<Exclude<Difficulty, 'match'>, [number, number]> = { easy: [0, 1300], medium: [1300, 1800], hard: [1800, 9999] };

/** The theme that stands for one shipped opening. */
export const openingTheme = (id: string): string => `opening:${id}`;

/** `theme` is an idea's id, an opening from `openingTheme`, 'ours' for the repertoire's openings, 'missed' for puzzles that went wrong, or empty for all. */
export function matching(puzzles: readonly Puzzle[], { theme, difficulty }: PuzzleFilter, done: PuzzleProgress['done']): Puzzle[] {
  const [low, high] = difficulty === 'match' ? [0, 9999] : RANGES[difficulty];
  const about = (p: Puzzle) => !theme || (theme === 'ours' ? p.ours : theme === 'missed' ? done[p.id] === 'failed' : p.themes.includes(theme) || !!p.openings?.some((id) => openingTheme(id) === theme));
  return puzzles.filter((p) => p.rating >= low && p.rating < high && about(p));
}

/** A random puzzle: new ones first, then failed ones, then solved ones. With 'match' it is close to the learner's rating. */
export function nextPuzzle(puzzles: readonly Puzzle[], filter: PuzzleFilter, progress: PuzzleProgress, last?: string, random = Math.random): Puzzle | null {
  const all = matching(puzzles, filter, progress.done);
  const others = all.length > 1 ? all.filter((p) => p.id !== last) : all;
  const pool = [others.filter((p) => !progress.done[p.id]), others.filter((p) => progress.done[p.id] === 'failed'), others].find((l) => l.length);
  if (!pool) return null;
  if (filter.difficulty !== 'match') return pool[Math.floor(random() * pool.length)]!;
  const near = [...pool].sort((a, b) => Math.abs(a.rating - progress.rating) - Math.abs(b.rating - progress.rating)).slice(0, 25);
  return near[Math.floor(random() * near.length)]!;
}

/** Rush: starts easy and gets harder with every puzzle solved. */
export function rushPuzzle(puzzles: readonly Puzzle[], solved: number, used: ReadonlySet<string>, random = Math.random): Puzzle | null {
  const target = 750 + solved * 55;
  const near = puzzles.filter((p) => !used.has(p.id)).sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target)).slice(0, 12);
  return near[Math.floor(random() * near.length)] ?? null;
}

/** Elo, with bigger steps for the first twenty puzzles. A puzzle counts once: later tries can only clear a miss. */
export function rate(progress: PuzzleProgress, puzzle: Puzzle, solved: boolean): PuzzleProgress {
  if (progress.done[puzzle.id]) return solved ? { ...progress, done: { ...progress.done, [puzzle.id]: 'solved' } } : progress;
  const expected = 1 / (1 + 10 ** ((puzzle.rating - progress.rating) / 400));
  const step = progress.tries < 20 ? 48 : 24;
  const streak = solved ? progress.streak + 1 : 0;
  return {
    ...progress, tries: progress.tries + 1, streak, bestStreak: Math.max(progress.bestStreak, streak),
    rating: Math.max(400, Math.round(progress.rating + step * (Number(solved) - expected))),
    done: { ...progress.done, [puzzle.id]: solved ? 'solved' : 'failed' },
  };
}
