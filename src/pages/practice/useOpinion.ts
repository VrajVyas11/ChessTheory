import { useEffect, useState } from 'react';
import { analyseOnce } from '@/analysis';
import { formatScore, moveNumber, play, START_FEN } from '@/domain/chess';
import type { RepNode, Repertoire } from '@/domain/types';
import { sideName } from '@/store';
import type { Miss } from './useTrainer';

export interface Opinion {
  /** One sentence on why the move is not the one, or null while Stockfish is still looking. */
  why: string | null;
  /** The opponent's best answer to the wrong move, as an arrow for the board. */
  reply: string | null;
  /** What the move costs, in centipawns. */
  loss?: number;
}

/** A quick look. It is deep enough to tell a slip from a blunder, and the learner is waiting for it. */
const DEPTH = 14;
const WARM_UP_MS = 1200;
/** In half pawns: a quick look doesn't know it any better, and would give another number every time. */
const pawns = (cp: number): string => {
  const halves = Math.max(1, Math.round(cp / 50));
  return halves >= 12 ? 'more than 6 pawns' : halves === 1 ? 'half a pawn' : halves === 2 ? 'a pawn' : `${halves / 2} pawns`;
};

/** Why a move was wrong. Moves the repertoire doesn't know get a live look, so "wrong" is never just an assertion. */
export function useOpinion(rep: Repertoire, miss: Miss | null, expected: RepNode | undefined): Opinion | null {
  const [engine, setEngine] = useState<{ miss: Miss; opinion: Opinion } | null>(null);
  const them = sideName(rep.color === 'white' ? 'black' : 'white');
  const kind = miss?.verdict.kind;

  // Stockfish takes a while to start. It does so while the learner thinks, not after the first wrong move.
  useEffect(() => {
    const t = setTimeout(() => { analyseOnce(START_FEN, { depth: 1, multipv: 1 }).catch(() => undefined); }, WARM_UP_MS);
    return () => clearTimeout(t);
  }, []);
  const asks = kind === 'off-book' || kind === 'alternative';

  useEffect(() => {
    if (!miss || !asks) return;
    const stop = new AbortController();
    const say = (opinion: Opinion) => { if (!stop.signal.aborted) setEngine({ miss, opinion }); };
    analyseOnce(miss.fen, { depth: DEPTH, multipv: 1, signal: stop.signal }).then(([best]) => {
      if (!best) return say({ why: 'Your repertoire plays something else here.', reply: null });
      const side = rep.color === 'white' ? 1 : -1;
      const loss = expected?.cp === undefined ? null : side * (expected.cp - best.cp);
      const reply = best.pv[0];
      if (miss.verdict.kind === 'alternative') return say({ why: "It's a sound move, but your repertoire plays something else here. It doesn't count against you.", reply: null });
      if (loss !== null && loss < 40) return say({ why: `Stockfish says it's playable (${formatScore(best.cp)}), but it isn't the move you're learning.`, reply: null });
      say({
        why: loss === null
          ? `Stockfish gives ${formatScore(best.cp)}${reply ? ` after ${numbered(miss, reply)}` : ''}.`
          : reply ? `${them} answers ${numbered(miss, reply)} and it costs you about ${pawns(loss)}.` : `It costs you about ${pawns(loss)}.`,
        reply: reply ? play(miss.fen, reply)?.uci ?? null : null, loss: loss ?? undefined,
      });
    }).catch(() => say({ why: 'Your repertoire plays something else here.', reply: null }));
    return () => stop.abort();
  }, [miss, asks, expected, rep.color, them]);

  if (!miss) return null;
  const v = miss.verdict;
  // The right move isn't named here: in the memory step the learner still has to find it.
  if (v.kind === 'other-line') return { why: "That move is in your repertoire too, in another line. It doesn't count against you.", reply: null };
  if (v.kind === 'mistake') {
    const reply = v.mistake.line[0];
    // This one was looked at for long, when the opening was made.
    const cost = `costs you about ${(v.mistake.loss / 100).toFixed(1)} pawns`;
    return {
      why: reply ? `${them} answers ${numbered(miss, reply)} and it ${cost}.` : `It ${cost}.`,
      reply: reply ? play(miss.fen, reply)?.uci ?? null : null,
    };
  }
  return engine?.miss === miss ? engine.opinion : { why: null, reply: null };
}

/** "5.Bd3" for the reply to a wrong move, numbered from the position itself. */
function numbered(miss: Miss, san: string): string {
  const [, turn, , , , move] = miss.fen.split(' ');
  return `${moveNumber(Number(move) * 2 - (turn === 'b' ? 0 : 1))}${san}`;
}
