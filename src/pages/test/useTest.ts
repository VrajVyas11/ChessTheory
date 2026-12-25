import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { playSound } from '@/board';
import { play, positionKey } from '@/domain/chess';
import { isOurTurn } from '@/domain/tree';
import type { RepNode, Repertoire } from '@/domain/types';
import { getIndex, useStore } from '@/store';
import { judge, nodeCardKey, type Verdict } from '@/train';
import type { Kind, Round } from './pick';
import type { Group } from './pool';

/** What is asked, fixed when the test starts. */
export interface Plan { kind: Kind; rounds: Round[]; /** False when missed moves are asked again: their grade is already in, and the answer was on the board a minute ago. */ graded: boolean }

export type Miss = { verdict: Exclude<Verdict, { kind: 'right' }>; uci: string; fen: string };

/** One position that was asked, however often it came by. It is right if it never went wrong. */
export interface Answer { key: string; rep: Repertoire; nodeId: string; expected: string; group: Group; round: number; right: boolean; /** The wrong move; missing after "I don't know". */ played?: string }

export interface State {
  plan: Plan;
  round: number;
  /** How many moves of the line are on the board. */
  at: number;
  /** asking: also while the opponent moves. other: the move belongs to another line, so it's still open. wrong: the right move is shown. */
  stage: 'asking' | 'other' | 'wrong' | 'over';
  miss: Miss | null;
  answers: Answer[];
  /** Wrong answers in the question on the board. */
  slips: number;
  /** For each question that is over: true when nothing in it went wrong. */
  marks: boolean[];
  finished: boolean;
}

export type Action =
  | { type: 'reply' }
  | { type: 'right' }
  | { type: 'wrong'; miss: Miss | null }
  | { type: 'other'; miss: Miss }
  | { type: 'retry' }
  | { type: 'next' }
  | { type: 'end' };

export const startTest = (plan: Plan): State => ({
  plan, round: 0, at: plan.rounds[0]?.from ?? 0, stage: 'asking', miss: null, answers: [], slips: 0, marks: [], finished: !plan.rounds.length,
});

/** The position on the board, and the move of the line that comes next. */
export function boardOf(s: State): { round: Round; node: RepNode; expected: RepNode | undefined; ourTurn: boolean } {
  const round = s.plan.rounds[s.round]!;
  const { rep, line } = round;
  const node = rep.nodes[line.nodeIds[s.at - 1] ?? rep.rootId]!;
  const next = line.nodeIds[s.at];
  return { round, node, expected: s.at < round.to && next ? rep.nodes[next] : undefined, ourTurn: isOurTurn(rep, node) };
}

function noted(s: State, right: boolean, played?: string): Answer[] {
  const { round, node, expected } = boardOf(s);
  const key = nodeCardKey(round.rep, node);
  const held = s.answers.find((a) => a.key === key);
  const answer: Answer = { key, rep: round.rep, nodeId: node.id, expected: expected!.id, group: round.group, round: s.round, right, played };
  if (!held) return [...s.answers, answer];
  return right || !held.right ? s.answers : s.answers.map((a) => (a === held ? answer : a));
}

export function reduceTest(s: State, a: Action): State {
  if (s.finished) return s;
  const { round, expected, ourTurn } = boardOf(s);
  const forward = (from: State): State => {
    const at = from.at + 1;
    const over = at >= round.to;
    return { ...from, at, miss: null, stage: over ? 'over' : 'asking', marks: over ? [...from.marks, !from.slips] : from.marks };
  };
  switch (a.type) {
    case 'reply': return s.stage === 'asking' && expected && !ourTurn ? forward(s) : s;
    case 'right': return s.stage === 'asking' && expected && ourTurn ? forward({ ...s, answers: noted(s, true) }) : s;
    case 'wrong': {
      if (!expected || !ourTurn || s.stage === 'wrong' || s.stage === 'over') return s;
      return {
        ...s, stage: 'wrong', miss: a.miss, slips: s.slips + 1, answers: noted(s, false, a.miss?.verdict.san),
        // A single position is over with its answer.
        marks: s.plan.kind === 'positions' ? [...s.marks, false] : s.marks,
      };
    }
    case 'other': return s.stage === 'asking' && ourTurn ? { ...s, stage: 'other', miss: a.miss } : s;
    case 'retry': return s.stage === 'other' ? { ...s, stage: 'asking', miss: null } : s;
    case 'next': {
      if (s.stage === 'wrong' && s.plan.kind === 'lines') return forward(s);
      if (s.stage !== 'wrong' && s.stage !== 'over') return s;
      const next = s.plan.rounds[s.round + 1];
      return next ? { ...s, round: s.round + 1, at: next.from, stage: 'asking', slips: 0, miss: null } : { ...s, finished: true, miss: null };
    }
    case 'end': return { ...s, finished: true, miss: null };
  }
}

/**
 * `judge` knows the position only where it is asked. The same position may stand elsewhere with another answer,
 * in this repertoire or in another one for the same colour, and that answer isn't wrong either.
 */
export function playedElsewhere(reps: Repertoire[], color: Repertoire['color'], fen: string, uci: string): RepNode | null {
  const key = positionKey(fen);
  for (const rep of reps) {
    if (rep.color !== color) continue;
    for (const n of Object.values(rep.nodes)) {
      if (n.uci === uci && n.parentId && positionKey(rep.nodes[n.parentId]?.fen ?? '') === key) return n;
    }
  }
  return null;
}

/** The first move waits for the board to settle on the new position. */
const FIRST_MS = 650;
const REPLY_MS = 380;

export function useTest(plan: Plan) {
  const [s, dispatch] = useReducer(reduceTest, plan, startTest);
  const grade = useStore((st) => st.grade);
  const { round, node, expected, ourTurn } = boardOf(s);
  const { rep } = round;
  const reps = useMemo(() => [...new Set(plan.rounds.map((r) => r.rep))], [plan]);
  const graded = useRef(new Set<string>());

  // The opponent answers by itself.
  useEffect(() => {
    if (s.finished || s.stage !== 'asking' || !expected || ourTurn) return;
    const t = setTimeout(() => {
      dispatch({ type: 'reply' });
      playSound(expected.san.includes('x') ? 'capture' : 'move');
    }, s.at === round.from ? FIRST_MS : REPLY_MS);
    return () => clearTimeout(t);
  }, [s.finished, s.stage, s.at, s.round, expected, ourTurn, round.from]);

  /** Each position changes the schedule once a test, with its first answer. */
  const record = useCallback((right: boolean) => {
    const key = nodeCardKey(rep, node);
    if (!plan.graded || graded.current.has(key)) return;
    graded.current.add(key);
    grade(rep, node.id, right ? 'good' : 'again');
  }, [plan, rep, node, grade]);

  const open = !s.finished && s.stage === 'asking' && !!expected && ourTurn;
  const step = `${s.round}:${s.at}:${s.stage}`;
  // Two moves can arrive before the next drawing.
  const taken = useRef('');

  const onMove = useCallback((uci: string) => {
    if (!open || taken.current === step) return;
    let verdict = judge(rep, node, expected, uci, getIndex(rep));
    if (!verdict) return;
    if (verdict.kind === 'right') {
      taken.current = step;
      record(true);
      dispatch({ type: 'right' });
      playSound(s.plan.kind === 'positions' ? 'good' : expected!.san.includes('x') ? 'capture' : 'move');
      return;
    }
    if (verdict.kind !== 'other-line') {
      const elsewhere = playedElsewhere(reps, rep.color, node.fen, verdict.uci);
      if (elsewhere) verdict = { kind: 'other-line', node: elsewhere, san: verdict.san };
    }
    const miss: Miss = { verdict, uci, fen: play(node.fen, uci)!.fen };
    if (verdict.kind === 'other-line') {
      playSound('move');
      return dispatch({ type: 'other', miss });
    }
    taken.current = step;
    record(false);
    playSound('bad');
    dispatch({ type: 'wrong', miss });
  }, [open, step, rep, reps, node, expected, record, s.plan.kind]);

  const giveUp = useCallback(() => {
    if (!open || taken.current === step) return;
    taken.current = step;
    record(false);
    dispatch({ type: 'wrong', miss: null });
  }, [open, step, record]);

  return {
    ...s, current: round, node, expected, ourTurn, open, onMove, giveUp,
    retry: useCallback(() => dispatch({ type: 'retry' }), []),
    next: useCallback(() => dispatch({ type: 'next' }), []),
    end: useCallback(() => dispatch({ type: 'end' }), []),
  };
}
export type TestRun = ReturnType<typeof useTest>;

export interface GroupScore { rep: Repertoire; group: Group; right: number; total: number }

/** Right answers by chapter, the weakest first. */
export function scoreByGroup(answers: Answer[]): GroupScore[] {
  const groups = new Map<string, GroupScore>();
  for (const a of answers) {
    const id = `${a.rep.id}|${a.group.id}`;
    const g = groups.get(id) ?? groups.set(id, { rep: a.rep, group: a.group, right: 0, total: 0 }).get(id)!;
    g.total++;
    if (a.right) g.right++;
  }
  return [...groups.values()].sort((a, b) => (b.total - b.right) - (a.total - a.right) || a.right / a.total - b.right / b.total);
}

/** The missed positions as single questions. */
export const missedRounds = (s: State): Round[] => s.answers.filter((a) => !a.right).map((a) => {
  const { rep, line } = s.plan.rounds[a.round]!;
  const at = line.nodeIds.indexOf(a.nodeId) + 1;
  return { rep, line, from: Math.max(0, at - 1), to: at + 1, group: a.group };
});
