import { courseChapters, isOurTurn } from '@/domain/tree';
import type { Line, Repertoire } from '@/domain/types';
import { moveLabel, shortChapter } from '@/shared';
import { sideName } from '@/store';
import { sharedMoves, type Run } from '@/train';

/** From two full moves on, the learner recognises the beginning. */
const WORTH_SAYING = 4;

const chapterName = (rep: Repertoire, line: Line): string | null => {
  const name = line.chapterId && courseChapters(rep).find((c) => c.id === line.chapterId)?.name;
  return name ? shortChapter(name) : null;
};

/**
 * How a line follows on from the one before it, or null when there is nothing worth saying.
 * It names the opponent's new move, but never the learner's: finding that is the exercise.
 */
export function relationTo(rep: Repertoire, queue: Run[], run: Run): string | null {
  const last = queue[queue.indexOf(run) - 1]?.line;
  const { line } = run;
  // A second pass over missed moves is not a new line.
  if (!last || last.id === line.id || !run.graded.size) return null;
  const chapter = last.chapterId === line.chapterId ? null : chapterName(rep, line);
  const said = chapter ? [`${run.guided ? 'New chapter' : 'From another chapter'}: ${chapter}.`] : [];
  const n = sharedMoves(last, line);
  const before = rep.nodes[last.nodeIds[n] ?? ''];
  const now = rep.nodes[line.nodeIds[n] ?? ''];
  const common = rep.nodes[line.nodeIds[n - 1] ?? ''];
  if (n >= WORTH_SAYING && before && now && common) {
    said.push(isOurTurn(rep, common)
      ? `Same as the last line up to ${moveLabel(common)}. This time you answer it differently.`
      : `Same as the last line until ${moveLabel(before)}. This time ${sideName(rep.color === 'white' ? 'black' : 'white')} plays ${moveLabel(now)}.`);
  }
  return said.join(' ') || null;
}
