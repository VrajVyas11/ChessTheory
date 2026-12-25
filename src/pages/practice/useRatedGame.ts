import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playSound } from '@/board';
import { gameEnding, play, turnOf, type Played } from '@/domain/chess';
import { chapterOf, continuations } from '@/domain/tree';
import type { RepNode, Repertoire } from '@/domain/types';
import { ratingKey, useRatings, type Length, type Opponent, type RatedGame, type Result } from '@/ratings';
import { getIndex, useLevel, useStore } from '@/store';
import { judgePosition, opponentReply, type Source } from './opponentReply';
import { bookMoves, followBook, openingFilter } from './sparBook';

/** A short game is judged after this move. */
export const SHORT_MOVES = 20;
/** A pawn and a half counts as clearly better. */
export const CLEARLY = 150;
const PAUSE_MS = 500;

export type Ending = Exclude<ReturnType<typeof gameEnding>, null> | 'resigned' | 'judged';
export interface Outcome { ending: Ending; result: Result; /** For a judged game: Stockfish's score from the learner's side. */ score?: number; change: RatedGame }

interface Setup { rep: Repertoire; opening: string | null; trunk: RepNode[]; foe: Opponent; length: Length; /** The rating of the first game. */ start: number }

/** One rated game. It counts once it has ended; a game that is left before that never happened, apart from the study cards. */
export function useRatedGame({ rep, opening, trunk, foe, length, start }: Setup) {
  const level = useLevel(rep);
  const grade = useStore((st) => st.grade);
  const index = useMemo(() => getIndex(rep), [rep]);
  const allowed = useMemo(() => openingFilter(rep, opening), [rep, opening]);
  const root = rep.nodes[rep.rootId]!;
  const [moves, setMoves] = useState<Played[]>(() => trunk.map((n) => play(rep.nodes[n.parentId!]!.fen, n.uci)!));
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [source, setSource] = useState<Source>('people');
  /** Stockfish didn't answer. Counts the tries, so that another one starts the effect again. */
  const [stuck, setStuck] = useState(false);
  const [tries, setTries] = useState(0);
  const finished = useRef(false);
  const acceptedFen = useRef<string | null>(null);

  const fen = moves.at(-1)?.fen ?? root.fen;
  const ourTurn = turnOf(fen) === rep.color;
  const trail = useMemo(() => followBook(rep, index, level, moves, trunk.length), [rep, index, level, moves, trunk]);
  const judging = !outcome && length === 'short' && moves.length >= SHORT_MOVES * 2;

  const finish = useCallback((ending: Ending, result: Result, score?: number) => {
    if (finished.current) return;
    finished.current = true;
    const change = useRatings.getState().finish(ratingKey(rep.id, opening), { at: Date.now(), result, length, opponent: foe.rating, start });
    playSound('done');
    setOutcome({ ending, result, score, change });
  }, [rep.id, opening, length, foe, start]);

  const push = (p: Played) => {
    playSound(p.san.includes('+') || p.san.includes('#') ? 'check' : p.san.includes('x') ? 'capture' : 'move');
    setMoves((m) => [...m, p]);
  };

  useEffect(() => {
    if (outcome || stuck) return;
    const over = gameEnding([root.fen, ...moves.map((m) => m.fen)]);
    if (over) return finish(over, over !== 'checkmate' ? 'draw' : ourTurn ? 'loss' : 'win');
    if (ourTurn && !judging) return;

    const stop = new AbortController();
    let pause: ReturnType<typeof setTimeout>;
    const work = async () => {
      if (judging) {
        const score = await judgePosition(fen, rep.color === 'white', stop.signal);
        return () => finish('judged', score >= CLEARLY ? 'win' : score <= -CLEARLY ? 'loss' : 'draw', score);
      }
      const here = trail.node;
      const wanted = (here ? bookMoves(rep, here, index, level) : []).filter(allowed);
      // The first free move, and every one until the chosen opening is on the board, stays in the repertoire.
      const steer = wanted.length > 0 && (moves.length - trunk.length < 2 || (!!opening && chapterOf(rep, here!.id)?.opening !== opening));
      const [reply] = await Promise.all([
        opponentReply({ rep, fen, book: wanted, steer, foe, source, signal: stop.signal }),
        new Promise((done) => { pause = setTimeout(done, PAUSE_MS); }),
      ]);
      return () => { setSource(reply.source); push(reply.move); };
    };
    work().then((done) => { if (!stop.signal.aborted) done(); }, () => { if (!stop.signal.aborted) setStuck(true); });
    return () => { stop.abort(); clearTimeout(pause); };
  }, [moves, outcome, stuck, tries]); // eslint-disable-line

  const onMove = (uci: string) => {
    if (!ourTurn || outcome || judging || acceptedFen.current === fen) return;
    const p = play(fen, uci);
    if (!p) return;
    acceptedFen.current = fen;
    const { node } = trail;
    if (node && bookMoves(rep, node, index, level).length) {
      grade(rep, node.id, continuations(rep, node, index).some((n) => n.uci === p.uci) ? 'good' : 'again');
    }
    push(p);
  };

  return {
    fen, moves, ourTurn, trail, outcome, source, stuck, judging, onMove,
    resign: () => finish('resigned', 'loss'),
    retry: () => { setStuck(false); setTries((n) => n + 1); },
  };
}
export type RatedGameState = ReturnType<typeof useRatedGame>;
