import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { play, positionKey } from '@/domain/chess';
import { isOurTurn } from '@/domain/tree';
import type { RepNode, Repertoire } from '@/domain/types';
import { getIndex, useStore } from '@/store';
import { judge, type Grade, type Run, type Verdict } from '@/train';
import { playSound } from '@/board';

/** guide: moves are shown and explained first. recall: the learner finds them alone. */
export type Phase = 'guide' | 'recall';
export interface Miss { verdict: Exclude<Verdict, { kind: 'right' }>; uci: string; fen: string }

interface State {
  queue: Run[];
  run: number;
  phase: Phase;
  /** How many moves of the line are on the board. */
  at: number;
  miss: Miss | null;
  hint: 0 | 1 | 2;
  /** Decisions answered wrong or with help in this pass through the line. */
  wrong: string[];
  helped: string[];
  /** The same from an earlier, unfinished pass. It still counts when the move is graded, so going back can't wipe out a mistake. */
  owed: Record<string, 'again' | 'hard'>;
  /** Decisions of this pass that already have their grade. */
  answered: string[];
  score: { right: number; wrong: number; missed: string[] };
  /** Lines played from memory to the end, by id. */
  completed: string[];
  finished: boolean;
}

type Action =
  | { type: 'advance' }
  | { type: 'miss'; miss: Miss; decision: string }
  | { type: 'retry' }
  | { type: 'hint'; decision: string }
  /** Help that shows nothing in the lesson itself, such as looking at the engine. */
  | { type: 'helped'; decision: string }
  | { type: 'answered'; decision: string; clean: boolean }
  | { type: 'end-run' }
  /** Starts this step of the current line over, whichever step is open now. */
  | { type: 'go'; phase: Phase }
  | { type: 'finish' };

/** The line is played from move 1. */
export const fromMoveOne = (run: Run): boolean => run.guided || !!run.whole;
/** Any other pass begins one move before the learner's first, so the opponent's move is seen being played. */
const entry = (run: Run | undefined): number => (!run || fromMoveOne(run) ? 0 : Math.max(0, run.startAt - 1));
/** The learner's first question in this run: how many moves are on the board then. */
export const firstAsked = (run: Run): number => (fromMoveOne(run) ? run.line.nodeIds.indexOf(run.line.decisions[0] ?? '') + 1 : run.startAt);
const enter = (run: Run | undefined, phase: Phase = run?.guided ? 'guide' : 'recall') => ({ at: entry(run), phase, miss: null, hint: 0 as const, wrong: [], helped: [] });

/** A good move, only not the one of this line. It doesn't count as wrong. */
export const forgiven = ({ verdict: { kind } }: Miss): boolean => kind === 'other-line' || kind === 'alternative';

/** The moves that went wrong get another pass at the end. This is that pass, and there is no third. */
export const isRepeat = (run: Run): boolean => run.graded.size === 0;

export function initTrainer(runs: Run[]): State {
  return { queue: runs, run: 0, ...enter(runs[0]), owed: {}, answered: [], score: { right: 0, wrong: 0, missed: [] }, completed: [], finished: runs.length === 0 };
}

/** The decision on the board, if it is the learner's turn. */
const asked = (s: State, run: Run): string | undefined => run.line.decisions.find((d) => run.line.nodeIds.indexOf(d) + 1 === s.at);

/** What leaving this pass early means for moves that have no grade yet. */
function owedAfter(s: State, run: Run, phase: Phase): State['owed'] {
  if (s.phase === 'guide') return s.owed;
  const owed = { ...s.owed };
  // Looking the moves up in the middle of a line is help for the move being asked.
  const now = phase === 'guide' ? asked(s, run) : undefined;
  for (const d of now ? [...s.helped, now] : s.helped) owed[d] ??= 'hard';
  for (const d of s.wrong) owed[d] = 'again';
  for (const d of s.answered) delete owed[d];
  return owed;
}

export type Next =
  | { kind: 'recall' }
  | { kind: 'line'; run: Run }
  /** Back to a line that had a wrong move. */
  | { kind: 'missed'; run: Run }
  | { kind: 'end' };

/** What the main button does when the current pass is over. */
export function nextUp(s: State): Next {
  if (s.phase === 'guide') return { kind: 'recall' };
  const after = reduceTrainer(s, { type: 'end-run' });
  const run = after.queue[after.run];
  if (after.finished || !run) return { kind: 'end' };
  return { kind: isRepeat(run) ? 'missed' : 'line', run };
}

export function reduceTrainer(s: State, a: Action): State {
  const run = s.queue[s.run];
  if (!run || s.finished) return s;
  switch (a.type) {
    case 'advance':
      if (s.at >= run.line.nodeIds.length) return s;
      return {
        ...s, at: s.at + 1, miss: null, hint: 0,
        completed: s.phase === 'recall' && s.at + 1 === run.line.nodeIds.length && !s.completed.includes(run.line.id) ? [...s.completed, run.line.id] : s.completed,
      };
    case 'miss':
      return { ...s, miss: a.miss, wrong: s.phase === 'recall' && !forgiven(a.miss) && !s.wrong.includes(a.decision) ? [...s.wrong, a.decision] : s.wrong };
    case 'retry':
      return { ...s, miss: null };
    case 'hint':
      return { ...s, hint: Math.min(2, s.hint + 1) as 0 | 1 | 2, helped: s.helped.includes(a.decision) ? s.helped : [...s.helped, a.decision] };
    case 'helped':
      return s.helped.includes(a.decision) ? s : { ...s, helped: [...s.helped, a.decision] };
    case 'answered':
      return {
        ...s,
        answered: [...s.answered, a.decision],
        score: {
          right: s.score.right + (a.clean ? 1 : 0), wrong: s.score.wrong + (a.clean ? 0 : 1),
          missed: a.clean || s.score.missed.includes(a.decision) ? s.score.missed : [...s.score.missed, a.decision],
        },
      };
    case 'end-run': {
      if (s.phase === 'guide') return { ...s, ...enter(run, 'recall') };
      // Ask missed moves once more before the session ends.
      const again = isRepeat(run) ? [] : s.wrong;
      const queue = again.length ? [...s.queue, { ...run, guided: false, graded: new Set<string>(), startAt: Math.max(0, Math.min(...again.map((d) => run.line.nodeIds.indexOf(d) + 1))) }] : s.queue;
      if (s.run + 1 >= queue.length) return { ...s, queue, finished: true };
      return { ...s, queue, run: s.run + 1, ...enter(queue[s.run + 1]), owed: {}, answered: [] };
    }
    case 'go':
      return { ...s, ...enter(run, a.phase), owed: owedAfter(s, run, a.phase) };
    case 'finish':
      return { ...s, miss: null, finished: true };
  }
}

const REPLY_MS = { guide: 480, recall: 270 };
/** The first reply of a pass waits for the board to settle on the new position. */
const FIRST_REPLY_MS = 750;
/** The opponent's piece lands before the learner's next move is shown. */
const LAND_MS = 550;

export function useTrainer(rep: Repertoire, runs: Run[]) {
  // An active session uses the tree it was planned against, even if another screen edits it.
  const [snapshot] = useReducer((r: Repertoire) => r, rep);
  rep = snapshot;
  const [s, dispatch] = useReducer(reduceTrainer, runs, initTrainer);
  const grade = useStore((st) => st.grade);
  const index = useMemo(() => getIndex(rep), [rep]);
  const run = s.queue[s.run];
  const ids = run?.line.nodeIds ?? [];
  const node: RepNode = rep.nodes[ids[s.at - 1] ?? rep.rootId]!;
  const expected = ids[s.at] ? rep.nodes[ids[s.at]!] : undefined;
  // On the way from one weak spot to the next the learner's moves are played, too.
  const played = (n: RepNode | undefined) => s.phase === 'recall' && !!run?.why && !!n && isOurTurn(rep, n) && !run.why.has(n.id);
  const byItself = !!expected && played(node);
  const passing = byItself || (!!run && s.at > firstAsked(run) && played(rep.nodes[node.parentId ?? '']));
  const ourTurn = isOurTurn(rep, node) && !byItself;
  const lineDone = !!run && s.at >= ids.length;
  const gradedNow = useRef(new Set<string>());

  const accepted = useRef<string | null>(null);
  // Counts restarts, so that starting a step over on its first move is a new step too.
  const [pass, setPass] = useState(0);
  const step = `${s.run}:${s.phase}:${s.at}:${pass}`;
  useEffect(() => { accepted.current = null; }, [step]);

  const [landed, setLanded] = useState(step);
  useEffect(() => {
    const t = setTimeout(() => setLanded(step), LAND_MS);
    return () => clearTimeout(t);
  }, [step]);
  const landing = ourTurn && s.at > 0 && landed !== step;

  // The opponent answers by itself.
  useEffect(() => {
    if (s.finished || !expected || ourTurn || s.miss) return;
    const t = setTimeout(() => {
      dispatch({ type: 'advance' });
      playSound(expected.san.includes('x') ? 'capture' : 'move');
    }, s.at === entry(run) ? FIRST_REPLY_MS : byItself && s.at >= (run?.startAt ?? 0) ? REPLY_MS.guide : REPLY_MS[s.phase]);
    return () => clearTimeout(t);
  }, [expected, ourTurn, s.miss, s.finished, s.phase, s.at, run, byItself, pass]);

  const onMove = useCallback((uci: string) => {
    if (!expected || !ourTurn || s.miss || !run || accepted.current === step) return;
    const verdict = judge(rep, node, expected, uci, index);
    if (!verdict) return;
    const decisionKey = positionKey(node.fen);
    const count = (result: Grade) => {
      if (s.phase !== 'recall' || gradedNow.current.has(decisionKey)) return;
      gradedNow.current.add(decisionKey);
      grade(rep, node.id, result);
      dispatch({ type: 'answered', decision: node.id, clean: result === 'good' });
    };
    if (verdict.kind === 'right') {
      accepted.current = step;
      const result: Grade = s.owed[node.id] ?? (s.helped.includes(node.id) ? 'hard' : 'good');
      // A move on the way that is found counts for nothing, so that easy moves don't inflate the numbers. Help with it does count.
      if (run.graded.has(node.id) || (result !== 'good' && !isRepeat(run))) count(result);
      dispatch({ type: 'advance' });
      playSound(expected.san.includes('x') ? 'capture' : 'move');
      return;
    }
    playSound('bad');
    const miss = { verdict, uci, fen: play(node.fen, uci)!.fen };
    dispatch({ type: 'miss', decision: node.id, miss });
    // Counted at once: whoever leaves now has still missed it.
    if (!forgiven(miss)) count('again');
  }, [rep, node, expected, ourTurn, s.miss, s.phase, s.helped, s.owed, run, index, grade, step]);

  return {
    ...s, run, node, expected, ourTurn, landing, lineDone, /** The move just made, or the next one, is played without asking. */ passing, onMove, next: useMemo(() => nextUp(s), [s]),
    retry: useCallback(() => dispatch({ type: 'retry' }), []),
    giveHint: useCallback(() => dispatch({ type: 'hint', decision: node.id }), [node.id]),
    markHelped: useCallback((decision: string) => dispatch({ type: 'helped', decision }), []),
    endRun: useCallback(() => { playSound('done'); dispatch({ type: 'end-run' }); }, []),
    go: useCallback((phase: Phase) => { setPass((n) => n + 1); dispatch({ type: 'go', phase }); }, []),
    finish: useCallback(() => dispatch({ type: 'finish' }), []),
  };
}
export type Trainer = ReturnType<typeof useTrainer>;
