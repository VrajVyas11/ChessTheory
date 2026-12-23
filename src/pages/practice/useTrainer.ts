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
  /** Decisions of this run that already have their grade. */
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
  | { type: 'answered'; decision: string; clean: boolean }
  | { type: 'end-run' }
  /** Starts this step of the current line over, whichever step is open now. */
  | { type: 'go'; phase: Phase }
  | { type: 'finish' };

/** A pass begins one move before the learner's first, so the opponent's move is seen being played. */
const enter = (run: Run | undefined, phase: Phase = run?.guided ? 'guide' : 'recall') => ({ at: Math.max(0, (run?.startAt ?? 0) - 1), phase, miss: null, hint: 0 as const, wrong: [], helped: [] });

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
  return { kind: run.graded.size ? 'line' : 'missed', run };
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
      return { ...s, miss: a.miss, wrong: s.phase === 'recall' && a.miss.verdict.kind !== 'other-line' && !s.wrong.includes(a.decision) ? [...s.wrong, a.decision] : s.wrong };
    case 'retry':
      return { ...s, miss: null };
    case 'hint':
      return { ...s, hint: Math.min(2, s.hint + 1) as 0 | 1 | 2, helped: s.helped.includes(a.decision) ? s.helped : [...s.helped, a.decision] };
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
      const again = s.wrong.filter((d) => run.graded.has(d));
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
  const ourTurn = isOurTurn(rep, node);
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
    }, s.at < (run?.startAt ?? 0) ? FIRST_REPLY_MS : REPLY_MS[s.phase]);
    return () => clearTimeout(t);
  }, [expected, ourTurn, s.miss, s.finished, s.phase, s.at, run?.startAt, pass]);

  const onMove = useCallback((uci: string) => {
    if (!expected || !ourTurn || s.miss || !run || accepted.current === step) return;
    const verdict = judge(rep, node, expected, uci, index);
    if (!verdict) return;
    if (verdict.kind === 'right') {
      accepted.current = step;
      const decisionKey = positionKey(node.fen);
      if (s.phase === 'recall' && run.graded.has(node.id) && !gradedNow.current.has(decisionKey)) {
        gradedNow.current.add(decisionKey);
        const result: Grade = s.wrong.includes(node.id) ? 'again' : s.owed[node.id] ?? (s.helped.includes(node.id) ? 'hard' : 'good');
        grade(rep, node.id, result);
        dispatch({ type: 'answered', decision: node.id, clean: result === 'good' });
      }
      dispatch({ type: 'advance' });
      playSound(expected.san.includes('x') ? 'capture' : 'move');
      return;
    }
    playSound('bad');
    dispatch({ type: 'miss', decision: node.id, miss: { verdict, uci, fen: play(node.fen, uci)!.fen } });
  }, [rep, node, expected, ourTurn, s.miss, s.phase, s.wrong, s.helped, s.owed, run, index, grade, step]);

  return {
    ...s, run, node, expected, ourTurn, landing, lineDone, onMove, next: useMemo(() => nextUp(s), [s]),
    retry: useCallback(() => dispatch({ type: 'retry' }), []),
    giveHint: useCallback(() => dispatch({ type: 'hint', decision: node.id }), [node.id]),
    endRun: useCallback(() => { playSound('done'); dispatch({ type: 'end-run' }); }, []),
    go: useCallback((phase: Phase) => { setPass((n) => n + 1); dispatch({ type: 'go', phase }); }, []),
    finish: useCallback(() => dispatch({ type: 'finish' }), []),
  };
}
export type Trainer = ReturnType<typeof useTrainer>;
