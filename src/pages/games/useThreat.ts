import { useEffect, useState } from 'react';
import { analyseOnce } from '@/analysis';
import { isValidFen } from '@/domain/chess';
import { Chess } from 'chess.js';

export interface Threat { san: string; uci: string; cp: number; mate: number | null }

/** The position as if the side to move passed. Null when it can't: in check, or the game is over. */
export function passed(fen: string): string | null {
  const chess = new Chess(fen);
  if (chess.isCheck() || !chess.moves().length) return null;
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  const other = parts.join(' ');
  return isValidFen(other) && new Chess(other).moves().length ? other : null;
}

/** What the side that just moved would play if it could move again. */
export function useThreat(fen: string, on: boolean): { threat: Threat | null; state: 'off' | 'thinking' | 'none' | 'found' } {
  const [found, setFound] = useState<{ fen: string; threat: Threat | null } | null>(null);
  useEffect(() => {
    if (!on) return;
    const other = passed(fen);
    if (!other) { setFound({ fen, threat: null }); return; }
    const control = new AbortController();
    analyseOnce(other, { depth: 17, multipv: 1, signal: control.signal })
      .then(([line]) => setFound({ fen, threat: line?.pv[0] ? { san: line.pv[0], uci: line.uci[0]!, cp: line.cp, mate: line.mate } : null }))
      .catch(() => { if (!control.signal.aborted) setFound({ fen, threat: null }); });
    return () => control.abort();
  }, [fen, on]);
  if (!on) return { threat: null, state: 'off' };
  if (found?.fen !== fen) return { threat: null, state: 'thinking' };
  return { threat: found.threat, state: found.threat ? 'found' : 'none' };
}
