import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playSound } from '@/board';
import { play, playLine, type Played } from '@/domain/chess';
import type { Shapes } from '@/domain/types';
import type { Puzzle } from '@/puzzles';
import { squaresOf } from '@/shared';

const START_MS = 550, REPLY_MS = 380, WRONG_MS = 900;
const NONE: Shapes = { arrows: [], marks: [] };
const sound = (p: Played) => playSound(p.san.includes('+') || p.san.includes('#') ? 'check' : p.san.includes('x') ? 'capture' : 'move');

interface Attempt { turn: string; at: number; phase: Solver['phase']; tried: Played | null; hints: number; shown: boolean; missed: boolean }
const begin = (turn: string): Attempt => ({ turn, at: 0, phase: 'reply', tried: null, hints: 0, shown: false, missed: false });

export interface Solver {
  /** 'reply' is the opponent's turn, 'over' means the solution is on the board. */
  phase: 'reply' | 'play' | 'wrong' | 'over';
  /** Solved with no miss and no help. */
  clean: boolean;
  shown: boolean;
  hints: number;
  /** Moves of the puzzle on the board, the opponent's first one included. */
  at: number;
  line: Played[];
  board: { fen: string; lastMove: { from: string; to: string } | null; shapes: Shapes; feedback: { square: string; tone: 'good' | 'bad' } | null };
  onMove: (uci: string) => void;
  hint: () => void;
  show: () => void;
  look: (at: number) => void;
}

/**
 * Plays one puzzle with the user. A new `turn` starts over, with the same board, so the keyboard focus stays on it.
 * `onFirst` hears once whether the puzzle was solved without a miss or help.
 * `strict` ends the puzzle at the first miss.
 */
export function useSolver(puzzle: Puzzle, onFirst: (solved: boolean) => void, strict = false, turn = puzzle.id): Solver {
  const line = useMemo(() => playLine(puzzle.fen, puzzle.moves), [puzzle]);
  const [state, setState] = useState<Attempt>(() => begin(turn));
  // What belongs to the last puzzle must not be read even once: its solution may be longer than this one.
  const mine = state.turn === turn ? state : begin(turn);
  if (mine !== state) setState(mine);
  const { at, phase, tried, hints, shown, missed } = mine;
  const change = useCallback((part: Partial<Attempt>) => setState((now) => ({ ...now, ...part })), []);
  const reported = useRef('');
  const report = (solved: boolean) => {
    if (reported.current === turn) return;
    reported.current = turn;
    onFirst(solved);
  };
  const miss = () => { change({ missed: true }); report(false); };

  // The opponent's moves, and taking a wrong move back.
  useEffect(() => {
    if (phase === 'reply') {
      const t = setTimeout(() => { sound(line[at]!); change({ at: at + 1, phase: 'play' }); }, at ? REPLY_MS : START_MS);
      return () => clearTimeout(t);
    }
    if (phase === 'wrong' && !strict) {
      const t = setTimeout(() => change({ tried: null, phase: 'play' }), WRONG_MS);
      return () => clearTimeout(t);
    }
  }, [phase, at, line, strict, turn, change]);

  const fen = at ? line[at - 1]!.fen : puzzle.fen;
  const onMove = (uci: string) => {
    const played = phase === 'play' ? play(fen, uci) : null;
    if (!played) return;
    const right = uci === puzzle.moves[at];
    // Any mate ends the game, even when the solution shows a different one.
    if (!right && !played.san.endsWith('#')) {
      playSound('bad');
      change({ hints: 0, tried: played, phase: 'wrong' });
      return miss();
    }
    const last = !right || at + 1 === line.length;
    if (last) playSound('good'); else sound(played);
    change({ hints: 0, tried: right ? null : played, at: at + 1, phase: last ? 'over' : 'reply' });
    if (last) report(true);
  };
  const show = () => { miss(); change({ tried: null, shown: true, at: line.length, phase: 'over' }); };
  const hint = () => { if (phase === 'play') { miss(); change({ hints: Math.min(2, hints + 1) }); } };
  const look = useCallback((to: number) => change({ tried: null, at: Math.max(0, Math.min(line.length, to)) }), [line, change]);

  const now = tried ?? line[at - 1];
  const next = squaresOf(puzzle.moves[at] ?? '');
  const ours = at % 2 === 0;
  return {
    phase, clean: !missed, shown, hints, at, line, onMove, hint, show, look,
    board: {
      fen: tried?.fen ?? fen,
      lastMove: now ? squaresOf(now.uci) : null,
      shapes: phase !== 'play' || !hints || !next ? NONE
        : hints === 1 ? { arrows: [], marks: [{ square: next.from, tone: 'good' }] } : { arrows: [{ ...next, tone: 'good' }], marks: [] },
      feedback: phase === 'wrong' ? { square: tried!.uci.slice(2, 4), tone: 'bad' }
        : now && at && (tried || ours) ? { square: now.uci.slice(2, 4), tone: 'good' } : null,
    },
  };
}
