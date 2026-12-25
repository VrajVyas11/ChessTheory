import { beforeAll, describe, expect, it } from 'vitest';
import { CATALOGUE } from '@/content';
import { playLine } from '@/domain/chess';
import { dailyPuzzle, dailyRun, loadOpeningPuzzles, loadPuzzles, matching, NEW_PROGRESS, nextPuzzle, openingPuzzleCount, openingTheme, rate, readProgress, rushPuzzle, THEMES, type Puzzle, type PuzzleProgress } from '.';

let all: Puzzle[];
beforeAll(async () => { all = await loadPuzzles(); });
const like = (part: Partial<PuzzleProgress>): PuzzleProgress => ({ ...NEW_PROGRESS, ...part });

describe('the puzzle set', () => {
  it('has 1000 different puzzles, all legal, with at least two moves to find', () => {
    expect(new Set(all.map((p) => p.id)).size).toBe(1000);
    for (const p of all) {
      expect(playLine(p.fen, p.moves), p.id).toHaveLength(p.moves.length);
      expect(p.moves.length % 2, p.id).toBe(0);
      expect(p.moves.length, p.id).toBeGreaterThanOrEqual(4);
    }
  }, 30_000);
  it('explains every idea it uses', () => {
    for (const id of new Set(all.flatMap((p) => p.themes))) expect(THEMES[id], id).toBeDefined();
  });
  it('covers beginners to strong players and the repertoire\'s openings', () => {
    expect(matching(all, { theme: '', difficulty: 'easy' }, {}).length).toBeGreaterThan(200);
    expect(matching(all, { theme: '', difficulty: 'hard' }, {}).length).toBeGreaterThan(200);
    expect(matching(all, { theme: 'ours', difficulty: 'match' }, {}).length).toBeGreaterThan(150);
  });
});

describe('choosing the next one', () => {
  const any = { theme: '', difficulty: 'match' as const };
  it('stays near the rating and does not repeat a puzzle while there are new ones', () => {
    const first = nextPuzzle(all, any, like({ rating: 1500 }))!;
    expect(Math.abs(first.rating - 1500)).toBeLessThan(60);
    const done = Object.fromEntries(all.slice(1).map((p) => [p.id, 'solved' as const]));
    expect(nextPuzzle(all, any, like({ done }))).toBe(all[0]);
  });
  it('brings back missed ones, and only those when asked', () => {
    const done = { [all[3]!.id]: 'failed', [all[4]!.id]: 'solved' } as const;
    expect(nextPuzzle(all, { ...any, theme: 'missed' }, like({ done }))).toBe(all[3]);
    expect(nextPuzzle(all, { ...any, theme: 'missed' }, NEW_PROGRESS)).toBeNull();
  });
  it('gets harder during a Rush', () => {
    expect(rushPuzzle(all, 0, new Set())!.rating).toBeLessThan(900);
    expect(rushPuzzle(all, 20, new Set())!.rating).toBeGreaterThan(1700);
  });
});

describe('rating', () => {
  it('goes up when solved and down when missed, once per puzzle', () => {
    const p = all.find((x) => Math.abs(x.rating - 1200) < 40)!;
    const up = rate(NEW_PROGRESS, p, true);
    expect(up).toMatchObject({ tries: 1, streak: 1, done: { [p.id]: 'solved' } });
    expect(up.rating).toBeGreaterThan(1200);
    const down = rate(NEW_PROGRESS, p, false);
    expect(down.rating).toBeLessThan(1200);
    expect(rate(down, p, true)).toEqual({ ...down, done: { [p.id]: 'solved' } });
    expect(rate(up, p, false)).toEqual(up);
  });
  it('refuses damaged progress', () => {
    expect(readProgress({ rating: 'x' })).toBeNull();
    expect(readProgress({ done: { a: 'maybe' } })).toBeNull();
    expect(readProgress({ rating: 1300 })?.rating).toBe(1300);
  });
});

describe('the puzzles by opening', () => {
  let more: Puzzle[];
  beforeAll(async () => { more = await loadOpeningPuzzles(); });
  it('are legal, explained, new and all different', () => {
    const known = new Set(all.map((p) => p.id));
    expect(new Set(more.map((p) => p.id)).size).toBe(more.length);
    for (const p of more) {
      expect(known.has(p.id), p.id).toBe(false);
      expect(playLine(p.fen, p.moves), p.id).toHaveLength(p.moves.length);
      expect(p.moves.length % 2, p.id).toBe(0);
      expect(p.themes.every((id) => THEMES[id]), p.id).toBe(true);
    }
  }, 60_000);
  it('are played from the learner\'s side, and as many as the page says', () => {
    for (const o of CATALOGUE) {
      const mine = matching(more, { theme: openingTheme(o.id), difficulty: 'match' }, {});
      expect(mine.length, o.id).toBe(openingPuzzleCount(o.id));
      expect(mine.every((p) => p.color === o.color), o.id).toBe(true);
    }
    expect(openingPuzzleCount('my-own')).toBe(0);
    expect(openingPuzzleCount('toString')).toBe(0);
  });
});

describe('the daily puzzle', () => {
  it('is the same for everybody, of a fair rating, and new for a year', () => {
    const days = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10));
    const set = days.map((d) => dailyPuzzle(all, d));
    expect(set[0]).toBe(dailyPuzzle([...all].reverse(), days[0]!));
    expect(new Set(set.map((p) => p.id)).size).toBe(365);
    expect(set.every((p) => p.rating >= 1200 && p.rating <= 1700)).toBe(true);
  });
  it('counts the days solved in a row', () => {
    const daily = { '2026-02-27': 'solved', '2026-02-28': 'solved', '2026-03-01': 'solved' } as const;
    expect(dailyRun(daily, '2026-03-01')).toBe(3);
    expect(dailyRun(daily, '2026-03-02')).toBe(3);   // today is still open
    expect(dailyRun(daily, '2026-03-03')).toBe(0);
    expect(dailyRun({ ...daily, '2026-03-02': 'failed' }, '2026-03-02')).toBe(0);
  });
  it('refuses damaged days', () => {
    expect(readProgress({ daily: { '2026-03-01': 'maybe' } })).toBeNull();
    expect(readProgress({ rating: 1300 })?.daily).toEqual({});
  });
});
