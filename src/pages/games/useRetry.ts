import { useEffect, useState } from 'react';
import { analyseOnce } from '@/analysis';
import { playSound } from '@/board';
import { play, turnOf, type Played } from '@/domain/chess';
import { chanceFor, type MoveReview } from '@/games';

/** Chances a move may cost and still count as found, when it is not one the review already accepts. */
const AS_GOOD = 3;
const DEPTH = 20;

export interface Retry {
  review: MoveReview;
  fen: string;
  tried: Played | null;
  state: 'ask' | 'checking' | 'wrong' | 'right';
  /** The answer was asked for. */
  shown: boolean;
  misses: number;
}

/** Playing a position from the game again until a good move is found. Never shows the answer by itself. */
export function useRetry() {
  const [retry, setRetry] = useState<Retry | null>(null);
  const begin = (review: MoveReview, fen: string) => setRetry({ review, fen, tried: null, state: 'ask', shown: false, misses: 0 });
  const settle = (good: boolean) => {
    playSound(good ? 'good' : 'bad');
    setRetry((r) => r && { ...r, state: good ? 'right' : 'wrong', misses: r.misses + (good ? 0 : 1) });
  };

  const attempt = (uci: string, played: string) => {
    if (!retry || retry.state !== 'ask') return;
    const tried = play(retry.fen, uci);
    if (!tried) return;
    const known = [retry.review.best.uci, ...(retry.review.accepts ?? [])].includes(uci) ? true : uci === played ? false : null;
    setRetry({ ...retry, tried, state: 'checking' });
    if (known !== null) settle(known);
  };

  // Any other move is measured by the engine, so a good idea the review didn't list still counts.
  const { fen, tried, state, review } = retry ?? {};
  useEffect(() => {
    if (state !== 'checking' || !fen || !tried || !review) return;
    const control = new AbortController();
    const color = turnOf(fen);
    // A missed mate is only made up for by a mate.
    const mateOnly = review.cls === 'miss' && Math.abs(review.before) >= 9000;
    analyseOnce(tried.fen, { depth: DEPTH, multipv: 1, signal: control.signal })
      .then(([line]) => { if (!control.signal.aborted) settle(!!line && (!mateOnly || (!!line.mate && line.mate > 0 === (color === 'white')) || tried.san.endsWith('#')) && chanceFor(color, review.before) - chanceFor(color, line.mate ? Math.sign(line.mate) * 10000 : line.cp) <= AS_GOOD); })
      .catch(() => { if (!control.signal.aborted) settle(false); });
    return () => control.abort();
  }, [state, fen, tried, review]);

  return {
    retry, begin, attempt,
    again: () => setRetry((r) => r && { ...r, tried: null, state: 'ask' }),
    show: () => setRetry((r) => r && { ...r, tried: null, state: 'ask', shown: true }),
    end: () => setRetry(null),
  };
}
