import { useEffect, useState } from 'react';
import { playSound } from '@/board';
import type { RepNode, Repertoire } from '@/domain/types';
import type { Trainer } from './useTrainer';

/** Three moves of each side. */
const PLIES = 6;
const FIRST_MS = 750;
const STEP_MS = 650;

export interface Replay {
  /** The control has its place in every step of a review, also while there is nothing to show yet. */
  shown: boolean;
  ready: boolean;
  /** The position on the board while the moves are shown. Null otherwise. */
  now: { node: RepNode; at: number } | null;
  toggle: () => void;
}

/** Shows how the position in question came about, then goes back to the question. It only looks back, so it is no help and isn't graded. */
export function useReplay(rep: Repertoire, t: Trainer, busy: boolean): Replay {
  const shown = t.phase === 'recall' && !!t.run && !t.run.guided;
  const ready = shown && t.ourTurn && !t.landing && !t.miss && !t.lineDone && !busy && t.at > 0;
  // Asking for a hint goes back to the question, where the hint is.
  const step = `${t.queue.indexOf(t.run!)}:${t.at}:${t.hint}`;
  /** How many of the moves are still to be shown, and the question that this belongs to. */
  const [back, setBack] = useState<{ step: string; left: number } | null>(null);
  const left = ready && back?.step === step ? back.left : 0;
  const ids = t.run?.line.nodeIds;
  // Or it would go on by itself once the same question is asked again.
  useEffect(() => { if (!ready) setBack(null); }, [ready]);

  useEffect(() => {
    if (!left) return;
    const timer = setTimeout(() => {
      playSound(rep.nodes[ids?.[t.at - left] ?? '']?.san.includes('x') ? 'capture' : 'move');
      setBack({ step, left: left - 1 });
    }, left === Math.min(PLIES, t.at) ? FIRST_MS : STEP_MS);
    return () => clearTimeout(timer);
  }, [left, step, rep, ids, t.at]);

  const at = t.at - left;
  return {
    shown, ready,
    now: left ? { node: rep.nodes[ids?.[at - 1] ?? rep.rootId]!, at } : null,
    toggle: () => { if (ready) setBack(left ? null : { step, left: Math.min(PLIES, t.at) }); },
  };
}
