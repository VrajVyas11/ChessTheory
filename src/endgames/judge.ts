import type { EngineLine } from '@/analysis';
import { gameEnding } from '@/domain/chess';
import type { Endgame } from './lessons';

export interface Verdict { solved: boolean; title: string; text: string }

/** In centipawns for the learner. Between them nothing is said, because a won endgame can look small to the engine.
    Checked against tablebase results with the app's own engine. */
export const NO_WIN = 60, LOSING = -400, WINNING = 500, LEVEL = -150;
/** After this many moves of the learner a level position counts as held. */
export const HOLD = 15;

const opponent = (e: Endgame) => (e.color === 'white' ? 'Black' : 'White');

/** The game is over by the rules. `fens` are its positions in order. */
export function judgeEnding(e: Endgame, fens: readonly string[]): Verdict | null {
  const how = gameEnding(fens);
  if (!how) return null;
  if (how === 'checkmate') {
    const mated = fens.at(-1)!.split(' ')[1] === e.color[0];
    return mated ? { solved: false, title: 'Checkmate', text: `${opponent(e)} won this one. Take the last move back or start again.` }
      : { solved: true, title: 'Checkmate', text: 'You won the endgame.' };
  }
  const title = how === 'stalemate' ? 'Stalemate' : `Draw by ${how}`;
  return e.goal === 'draw' ? { solved: true, title, text: 'You held the draw.' }
    : { solved: false, title, text: 'This position could be won, and it ended in a draw. Take the last move back or start again.' };
}

/** What the engine's score says after the learner's move. `line` is its best line there, `played` how many moves the learner has made. */
export function judgeScore(e: Endgame, fen: string, line: Pick<EngineLine, 'cp'>, san: string, played: number): Verdict | null {
  const score = e.color === 'white' ? line.cp : -line.cp;
  if (e.goal === 'draw') {
    if (score <= LOSING) return { solved: false, title: 'The draw is gone', text: `After ${san}, ${opponent(e)} is winning. Take the move back and look for another one.` };
    return played >= HOLD && score >= LEVEL ? { solved: true, title: 'You held the draw', text: `${HOLD} moves played, and Stockfish still finds no way through.` } : null;
  }
  if (score < NO_WIN) return { solved: false, title: 'The win is gone', text: `After ${san}, Stockfish no longer sees a win. Take the move back and look for another one.` };
  if (e.group === 'Checkmates') return null;
  // The learner has a queen, and nothing on the board can stop her any more.
  const pieces = fen.split(' ')[0]!;
  const [queen, theirs] = e.color === 'white' ? [/Q/, /[qrbnp]/] : [/q/, /[QRBNP]/];
  const fresh = !queen.test(e.fen.split(' ')[0]!) || !theirs.test(pieces);
  return queen.test(pieces) && fresh && score >= WINNING ? { solved: true, title: 'You won the endgame', text: 'You have a queen that can’t be stopped. The rest is mate with the queen.' } : null;
}
