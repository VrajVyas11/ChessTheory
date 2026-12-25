import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { courseChapters } from '@/domain/tree';
import { LEVELS, type Level, type Line, type Repertoire } from '@/domain/types';
import { getLines, useActive, useLevel, useStore } from '@/store';
import { lessonRuns, lineRun, missedRuns, nodeCardKey, punishRuns, reviewRuns, weakRuns, type Cards, type Run } from '@/train';
import { lineNames } from '@/shared';
import { afterSession } from './afterSession';
import { nothingToDo } from './nothing';
import { NothingToDo } from './NothingToDo';
import { backFrom } from './section';
import { TrainerView } from './TrainerView';

const TITLES: Record<string, string> = {
  learn: 'New lines', review: 'Review', weak: 'Weak spots', punish: 'Punish mistakes', test: 'Chapter test', line: 'One line',
};

/** Marks the sessions with moves that nobody has taught yet, so that they aren't praised as remembered. */
export const markFresh = (rep: Repertoire, cards: Cards, runs: Run[]): Run[] =>
  runs.map((r) => (r.guided ? r : { ...r, fresh: [...r.graded].some((d) => !cards[nodeCardKey(rep, rep.nodes[d]!)]) }));

export function planRuns(mode: string, rep: Repertoire, lines: Line[], all: Line[], cards: Cards, lineId: string | null, sizes: { fresh: number; review: number }, onlyMissed = false): Run[] {
  switch (mode) {
    case 'learn': {
      // Started from a line: that one first, then the ones after it.
      const at = lines.findIndex((l) => l.id === lineId);
      if (at < 0 || !lines[at]!.decisions.length) return lessonRuns(rep, lines, cards, sizes.fresh);
      const first = lineRun(rep, lines[at]!, true, cards);
      return [first, ...lessonRuns(rep, [...lines.slice(at + 1), ...lines.slice(0, at)], cards, sizes.fresh - 1, first.graded)];
    }
    case 'review': return reviewRuns(rep, all, cards, sizes.review);
    case 'weak': return onlyMissed ? missedRuns(rep, all, cards, sizes.review) : weakRuns(rep, lines, all, cards, sizes.review);
    case 'punish': return punishRuns(rep, lines, sizes.review, Math.random, cards);
    case 'test': return lines.filter((l) => l.decisions.length > 0).slice(0, 40).map((l) => lineRun(rep, l, false, cards));
    case 'line': {
      // The line as it stands at this level comes first: at a higher level it may go on for longer.
      const line = [lines, all].map((list) => list.find((l) => l.id === lineId)).find(Boolean)
        ?? [lines, all].map((list) => list.find((l) => l.nodeIds.includes(lineId ?? ''))).find(Boolean);
      return line?.decisions.length ? [lineRun(rep, line, true, cards)] : [];
    }
    default: return [];
  }
}

/** Reads the mode from the address and freezes the plan, so grading doesn't reshuffle a running session. */
export default function Train() {
  const [params] = useSearchParams();
  const [round, setRound] = useState(0);
  const rep = useActive();
  return <Session key={`${rep.id}?${params}#${round}`} rep={rep} params={params} again={() => setRound((n) => n + 1)} />;
}

function Session({ rep: current, params, again }: { rep: Repertoire; params: URLSearchParams; again: () => void }) {
  const [rep] = useState(current);
  const chosen = useLevel(rep);
  // A link can ask for one session at another level without changing the learner's own.
  const level: Level = LEVELS.find((l) => String(l.level) === params.get('level'))?.level ?? chosen;
  const navigate = useNavigate();
  const mode = params.get('mode') ?? 'review';
  const chapterId = params.get('chapter');
  const opening = params.get('opening');
  // One branch of the tree: every line that goes through this move.
  const branch = params.get('node');

  const scoped = useMemo(() => {
    const inside = (list: Line[]) => list.filter((l) => {
      if (branch && !l.nodeIds.includes(branch)) return false;
      const id = l.chapterId ?? 'all';
      if (chapterId) return id === chapterId;
      return !opening || courseChapters(rep).find((c) => c.id === id)?.opening === opening;
    });
    // Reviews look at every level: a move learned at a higher level still needs reviewing.
    return { lines: inside(getLines(rep, level)), all: inside(getLines(rep, 4)), linesAt: (l: Level) => inside(getLines(rep, l)) };
  }, [rep, level, chapterId, opening, branch]);
  const names = useMemo(() => new Map([...lineNames(rep, getLines(rep, 4)), ...lineNames(rep, getLines(rep, level))]), [rep, level]);
  const [runs] = useState(() => {
    const { cards, settings } = useStore.getState();
    const plan = markFresh(rep, cards, planRuns(mode, rep, scoped.lines, scoped.all, cards, params.get('line'), { fresh: settings.newPerSession, review: settings.reviewsPerSession }, params.get('only') === 'missed'));
    return settings.fromMoveOne ? plan.map((r) => ({ ...r, whole: true })) : plan;
  });

  const back = backFrom(params);
  // Kept for the next session, so that it starts from the same place.
  const from = params.get('from');
  const scope = (chapterId ? `&chapter=${chapterId}` : opening ? `&opening=${opening}` : '') + (branch ? `&node=${branch}` : '') + (from === 'practice' || from === 'repertoire' ? `&from=${from}` : '');
  if (!runs.length) return <NothingToDo rep={rep} back={back} about={nothingToDo(rep, useStore.getState().cards, { mode, level, scope, linesAt: scoped.linesAt, names })} />;
  return (
    <TrainerView rep={rep} runs={runs} info={{
      title: TITLES[mode] ?? 'Practice', names, back,
      after: () => afterSession(rep, getLines(rep, level), useStore.getState().cards, names, { mode, chapterId, scope, limit: useStore.getState().settings.reviewsPerSession, ...scoped }),
      start: (to) => { navigate(to); again(); },
    }} />
  );
}
