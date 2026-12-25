import { useMemo, useState } from 'react';
import { useEngine, type EngineState } from '@/analysis';
import { playSound } from '@/board';
import { play, playLine, type Played } from '@/domain/chess';
import type { Shapes } from '@/domain/types';
import { squaresOf } from '@/shared';
import { useStore } from '@/store';
import { isRepeat, type Trainer } from './useTrainer';

/** How many of the engine's best moves are listed. */
export const LINES = 3;

export interface TryOut {
  /** The position these moves start from: the lesson's own, which waits underneath. */
  start: Trainer['node'];
  moves: Played[];
  /** How many of them are on the board. */
  at: number;
  fen: string;
  last: string;
  engine: EngineState;
  shapes: Shapes;
  play: (uci: string) => void;
  /** Plays several moves of an engine line at once. */
  follow: (ucis: string[]) => void;
  go: (at: number) => void;
  point: (uci: string | null) => void;
  close: () => void;
}

/** Moves the learner is asked for next that would no longer count as found without help. */
export function costsHint(t: Trainer): string | null {
  if (t.phase !== 'recall' || t.lineDone || !t.run || t.passing || isRepeat(t.run)) return null;
  const d = t.ourTurn ? t.node.id : t.expected?.id;
  const settled = !d || t.answered.includes(d) || t.wrong.includes(d) || t.helped.includes(d) || !!t.owed[d];
  return settled ? null : d;
}

const soundOf = (san: string) => (/[+#]/.test(san) ? 'check' : san.includes('x') ? 'capture' : 'move');

/** A free board on top of the lesson. The lesson keeps its place and nothing tried here is graded. */
export function useTryOut(t: Trainer): { open: (first?: string) => void; now: TryOut | null } {
  const [tries, setTries] = useState<{ moves: Played[]; at: number } | null>(null);
  const [point, setPoint] = useState<string | null>(null);
  const seconds = useStore((st) => st.settings.engineSeconds);
  // Opened while the opponent is replying, it waits for the piece to land.
  const on = !!tries && !t.finished && !t.landing && (t.ourTurn || t.lineDone);
  const step = tries?.moves[tries.at - 1];
  const fen = on && step ? step.fen : t.node.fen;
  const engine = useEngine(fen, { enabled: on, seconds, multipv: LINES });

  const open = (first?: string) => {
    const cost = costsHint(t);
    if (cost) t.markHelped(cost);
    const made = first ? play(t.node.fen, first) : null;
    if (t.miss) t.retry();
    setPoint(null);
    setTries({ moves: made ? [made] : [], at: made ? 1 : 0 });
  };
  const add = (made: Played[]) => {
    if (!made.length) return;
    playSound(soundOf(made.at(-1)!.san));
    setPoint(null);
    setTries((x) => { const kept = x ? x.moves.slice(0, x.at) : []; return { moves: [...kept, ...made], at: kept.length + made.length }; });
  };
  const best = point ?? engine.lines[0]?.uci[0];
  const shapes = useMemo<Shapes>(() => ({ arrows: best ? [{ ...squaresOf(best)!, tone: 'plan' }] : [], marks: [] }), [best]);
  if (!on || !tries) return { open, now: null };
  return {
    open,
    now: {
      start: t.node, moves: tries.moves, at: tries.at, fen, last: step?.uci ?? t.node.uci, engine, shapes,
      play: (uci) => { const made = play(fen, uci); if (made) add([made]); },
      follow: (ucis) => add(playLine(fen, ucis)),
      go: (at) => { setPoint(null); setTries({ ...tries, at: Math.max(0, Math.min(tries.moves.length, at)) }); },
      point: setPoint,
      close: () => { setPoint(null); setTries(null); },
    },
  };
}
