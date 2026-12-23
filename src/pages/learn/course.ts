import { courseChapters, courseOpenings } from '@/domain/tree';
import type { Chapter, Line, OpeningInfo, Repertoire } from '@/domain/types';
import { chapterLines } from '@/shared';
import { lineStrength, type Cards, type Strength } from '@/train';

export interface ChapterProgress {
  chapter: Chapter;
  /** Place in the course, from 1. */
  number: number;
  lines: Line[];
  states: Map<string, Strength>;
  /** Lines with no new move left. */
  learned: number;
  /** The first line that still has something new. */
  next: Line | undefined;
}
export interface OpeningProgress { opening: OpeningInfo; chapters: ChapterProgress[]; lines: number; learned: number }

/** The course in study order: openings, their chapters, and how far the learner is in each. Chapters without lines at this level are left out. */
export function courseProgress(rep: Repertoire, lines: Line[], cards: Cards): { openings: OpeningProgress[]; here: ChapterProgress | undefined } {
  const byChapter = chapterLines(lines);
  const known = new Set(rep.openings.map((o) => o.id));
  let number = 0;
  const openings = courseOpenings(rep).map((opening) => {
    const chapters = courseChapters(rep)
      .filter((c) => (opening.id ? c.opening === opening.id : !known.has(c.opening)))
      .flatMap((chapter): ChapterProgress[] => {
        const own = byChapter.get(chapter.id);
        if (!own?.length) return [];
        const states = new Map(own.map((l) => [l.id, lineStrength(rep, l, cards)]));
        // A line without a move for the learner has nothing to learn.
        const fresh = own.filter((l) => l.decisions.length && states.get(l.id) === 'new');
        return [{ chapter, number: ++number, lines: own, states, learned: own.length - fresh.length, next: fresh[0] }];
      });
    const sum = (f: (c: ChapterProgress) => number) => chapters.reduce((t, c) => t + f(c), 0);
    return { opening, chapters, lines: sum((c) => c.lines.length), learned: sum((c) => c.learned) };
  }).filter((o) => o.chapters.length);
  return { openings, here: openings.flatMap((o) => o.chapters).find((c) => c.next) };
}
