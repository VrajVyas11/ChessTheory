import { chapterOf } from '@/domain/tree';
import type { Line, Repertoire } from '@/domain/types';
import { dayKey, getLines } from '@/store';
import { lessonRuns, nodeCardKey, planMissed, planReview, progressOf, type Cards, type Run } from '@/train';

export const count = (n: number, noun: string) => n + ' ' + noun + (n === 1 ? '' : 's');
export function dateKey(offset: number) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return dayKey(d.getTime());
}

export function session(rep: Repertoire, lines: Line[], cards: Cards, fresh: number, review: number) {
  const all = getLines(rep, 4);
  const positions = new Map<string, string>();
  for (const line of all) for (const id of line.decisions) positions.set(nodeCardKey(rep, rep.nodes[id]!), id);
  const own = Object.values(cards).filter(c => c.repId === rep.id && positions.has(c.key));
  const today = dayKey();
  const studied = own.filter(c => dayKey(c.lastReview) === today);
  const tomorrow = dateKey(1);
  const due = own.filter(c => dayKey(c.due) === tomorrow).sort((a, b) => a.due - b.due);
  const lessons = lessonRuns(rep, lines, cards, fresh);
  const { runs: reviews, due: waiting, behind } = planReview(rep, all, cards, review);
  const { runs: misses, missed } = planMissed(rep, all, cards, review);
  const weak = misses.flatMap(r => [...r.graded]).map(id => cards[nodeCardKey(rep, rep.nodes[id]!)]!)
    .sort((a,b) => b.wrong - a.wrong);
  const progress = progressOf(rep, lines.flatMap(l => l.decisions), cards);
  const learned = progress.total - progress.new;
  const size = (runs: Run[]) => runs.reduce((n,r) => n + r.graded.size, 0);
  const moves = (runs: Run[]) => count(size(runs), 'move');
  const first = lessons[0];
  const chapter = first && chapterOf(rep, first.line.id);
  const steps = [
    { title: 'Review', run: reviews[0], detail: behind ? `${size(reviews)} of ${waiting} due moves` : reviews.length ? moves(reviews) : 'Nothing due',
      about: behind && reviews.length ? `${waiting} moves are due. ${size(reviews) === 1 ? 'This one matters' : `These ${size(reviews)} matter`} most. The rest stay due for later.` : undefined,
      done: !reviews.length && studied.some(c => c.reps > 1), url: '/train?mode=review', action: 'Review now' },
    { title: first ? chapter?.name ?? 'Learn a new line' : 'Learn', run: first,
      detail: first ? count(lessons.length, 'line') + ' · ' + moves(lessons) : 'All lines learned',
      done: !first || studied.some(c => c.reps === 1), url: '/train?mode=learn', action: learned ? 'Learn the next line' : 'Learn your first line' },
    { title: 'Fix missed moves', run: misses[0], detail: !misses.length ? 'No missed moves' : size(misses) < missed ? `${size(misses)} of ${missed} missed moves` : moves(misses),
      done: !!weak.length && weak.every(c => c.reps > 1 && dayKey(c.lastReview) === today), url: '/train?mode=weak&only=missed', action: 'Practise missed moves' },
    { title: 'Practice game', run: undefined, detail: '1 game as ' + (rep.color === 'black' ? 'Black' : 'White'),
      done: false, url: '/spar', action: 'Play a practice game' },
  ].map((s, i) => {
    const playable = !!s.run || s.url === '/spar';
    const node = rep.nodes[(i === 1 && chapter?.nodeId) || s.run?.line.nodeIds[s.run.startAt - 1] || rep.rootId]!;
    return { about: undefined, ...s, playable, node };
  });
  const now = steps.find(s => s.playable && !s.done)!;
  return { steps, now, progress, learned, weak, due, positions, next: first?.line };
}
