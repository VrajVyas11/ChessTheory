import { courseChapters } from '@/domain/tree';
import type { Line, Repertoire } from '@/domain/types';
import type { LineName } from '@/shared';
import { lessonRuns, progressOf, weakRuns, type Cards } from '@/train';

export interface AfterSession { label: string; to: string; /** Shown as a picture beside the button. */ line?: Line }

interface Session {
  mode: string;
  chapterId: string | null;
  /** The part of the address that keeps the session to one opening or chapter: "&chapter=pirc-150". */
  scope: string;
  /** Lines at the learner's level, and at every level, inside that part. */
  lines: Line[];
  all: Line[];
  /** Most moves in one session. */
  limit: number;
}

/** Another session of weak spots is offered while there are this many. */
const ENOUGH = 3;

/** The one thing to do after a session: more of the same while there is any, then the next step in the course. */
export function afterSession(rep: Repertoire, everything: Line[], cards: Cards, names: Map<string, LineName>, ses: Session): AfterSession {
  const nameOf = (l: Line) => names.get(l.id)?.full ?? '';
  const due = progressOf(rep, ses.all.flatMap((l) => l.decisions), cards).due;
  if (ses.mode === 'review' && due) return { label: `Review ${due} more ${due === 1 ? 'move' : 'moves'}`, to: `/train?mode=review${ses.scope}` };

  if (ses.mode === 'weak') {
    const more = weakRuns(rep, ses.lines, ses.all, cards, ses.limit).reduce((n, r) => n + r.graded.size, 0);
    if (more >= ENOUGH) return { label: `${more} more weak spots`, to: `/train?mode=weak${ses.scope}` };
  }

  const here = lessonRuns(rep, ses.lines, cards, 1)[0]?.line;
  if (here && (ses.mode === 'learn' || ses.chapterId)) return { label: `Next line: ${nameOf(here)}`, to: `/train?mode=learn${ses.scope}`, line: here };

  if (ses.chapterId) {
    const chapters = courseChapters(rep);
    const at = chapters.findIndex((c) => c.id === ses.chapterId);
    for (const c of [...chapters.slice(at + 1), ...chapters.slice(0, at)]) {
      const line = lessonRuns(rep, everything.filter((l) => (l.chapterId ?? 'all') === c.id), cards, 1)[0]?.line;
      if (line) return { label: `Next chapter: ${c.name}`, to: `/learn/${c.id}`, line };
    }
  }
  const anywhere = lessonRuns(rep, everything, cards, 1)[0]?.line;
  if (anywhere) return { label: `Learn a new line: ${nameOf(anywhere)}`, to: '/train?mode=learn', line: anywhere };
  return { label: 'Play a practice game', to: '/spar' };
}
