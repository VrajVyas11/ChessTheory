import type { RatedGame, Result } from '@/ratings';
import r from './rated.module.css';

const SHOWN = 5;
const WORD: Record<Result, string> = { win: 'Won', draw: 'Draw', loss: 'Lost' };

/** The last results with the rating after each. One game is no history yet. */
export function RatingHistory({ games }: { games: readonly RatedGame[] }) {
  if (games.length < 2) return null;
  return (
    <ol className={r.history} aria-label="Last games">
      {games.slice(-SHOWN).map((g) => <li key={g.at} data-result={g.result}><span>{WORD[g.result]}</span>{g.after}</li>)}
    </ol>
  );
}
