import { LEVELS, type Level, type Line, type Repertoire } from '@/domain/types';
import type { LineName } from '@/shared';
import { dueLabel, lessonRuns, nodeCardKey, progressOf, punishRuns, type Cards } from '@/train';
import type { AfterSession } from './afterSession';

export interface Nothing {
  title: string;
  why: string;
  next: AfterSession;
  photo: 'review' | 'empty';
  /** The position to show beside the button, when the end of `next.line` would give the answer away. */
  picture?: string;
}

interface Place {
  mode: string;
  level: Level;
  scope: string;
  /** Lines of a level inside the opening or chapter the page is for. */
  linesAt: (level: Level) => Line[];
  names: Map<string, LineName>;
}

const levelName = (level: Level) => LEVELS.find((l) => l.level === level)!.name;

/** What a practice page says when it has nothing to play: why that is, when it changes, and the best thing to do meanwhile. */
export function nothingToDo(rep: Repertoire, cards: Cards, { mode, level, scope, linesAt, names }: Place, now = Date.now()): Nothing {
  const lines = linesAt(level);
  const everything = linesAt(4);
  const higher = LEVELS.map((l) => l.level).filter((l) => l > level);
  const fresh = lessonRuns(rep, lines, cards, 1)[0]?.line;
  const learn: AfterSession = !everything.some((l) => l.decisions.length)
    ? { label: 'Add moves in Explore', to: '/explore' }
    : fresh ? { label: `Learn a new line: ${names.get(fresh.id)?.full ?? ''}`, to: `/train?mode=learn${scope}`, line: fresh }
    : { label: 'Play a practice game', to: `/spar?level=${level}` };

  if (mode === 'review') {
    const dates = everything.flatMap((l) => l.decisions).flatMap((d) => cards[nodeCardKey(rep, rep.nodes[d]!)]?.due ?? []);
    return {
      title: 'Review', photo: 'review', next: learn,
      why: dates.length
        ? `You are up to date. The next moves come back ${dueLabel(Math.min(...dates), now)}.`
        : 'Nothing to review yet. The moves you learn come back here just before you would forget them.',
    };
  }
  if (mode === 'weak') {
    const due = progressOf(rep, everything.flatMap((l) => l.decisions), cards, now).due;
    return {
      title: 'Weak spots', photo: 'empty',
      why: 'You have no weak spots right now. A move you get wrong comes here, and a move you find rests until tomorrow.',
      next: due ? { label: `Review ${due} ${due === 1 ? 'move' : 'moves'}`, to: `/train?mode=review${scope}` } : learn,
    };
  }
  if (mode === 'punish') {
    const at = higher.find((l) => punishRuns(rep, linesAt(l), 1).length);
    if (!at) return { title: 'Punish mistakes', photo: 'empty', next: learn, why: 'No mistakes by the opponent are marked in these lines yet. You can mark one in Explore.' };
    const run = punishRuns(rep, linesAt(at), 1, () => 0)[0]!;
    return {
      title: 'Punish mistakes', photo: 'empty',
      why: `The ${levelName(level)} lines have no mistakes to punish. They start at ${levelName(at)}.`,
      next: { label: `Punish mistakes at ${levelName(at)}`, to: `/train?mode=punish${scope}&level=${at}` },
      picture: run.line.nodeIds[run.startAt - 1],
    };
  }
  if (mode === 'learn') {
    const at = higher.find((l) => lessonRuns(rep, linesAt(l), cards, 1).length);
    const line = at && lessonRuns(rep, linesAt(at), cards, 1)[0]!.line;
    if (!lines.length && !at) return { title: 'New lines', photo: 'empty', next: learn, why: 'There are no lines to learn here yet.' };
    return {
      title: 'New lines', photo: 'empty',
      why: at ? `You have learned every ${levelName(level)} line. ${levelName(at)} has more.` : 'You have learned every line. Reviews keep them in your memory.',
      next: at ? { label: `Learn a line at ${levelName(at)}`, to: `/train?mode=learn${scope}&level=${at}`, line } : learn,
    };
  }
  return {
    title: mode === 'test' ? 'Chapter test' : 'Line not found', photo: 'empty',
    why: mode === 'test' ? 'This chapter has no moves for you to find at this level.' : 'This line is no longer in your repertoire, or it has no move for you to find.',
    next: { label: 'Choose another line', to: '/lines' },
  };
}
