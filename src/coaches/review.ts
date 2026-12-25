import { formatScore } from '@/domain/chess';
import type { Color } from '@/domain/types';
import type { Cause, Game, MoveClass, MoveReview } from '@/games';
import { attackOf, pawns, planOf, unlessAnswer } from './facts';
import { phrase, seedOf } from './phrase';
import type { Coach } from './types';

/** What to look at before moves that went wrong in this way. */
const CHECKS: Record<Cause, readonly string[]> = {
  'hung-piece': ['Before you move, count the attackers and defenders of what you leave behind.', 'Before you move, ask which of your pieces is left without cover.'],
  'missed-capture': ['Look at every capture first.', 'Start with the captures, even the odd ones.'],
  'missed-mate': ['Look at every check first, and follow each one to the end.'],
  'allowed-mate': ['Before you move, look at every check your opponent would have.'],
  fork: ['Before you move, look for a square from which one enemy piece hits two of yours.', 'Before you move, look at every knight jump and check your opponent has.'],
  pin: ['Check which of your pieces stand in front of your king or queen.'],
  'back-rank': ['Check that your king has a way off the back rank.'],
  'missed-threat': ['Ask what the last move threatens before you look for your own.', 'Look at the last move first. What does it want?'],
  'king-safety': ['Before you loosen your king, check which lines open towards it.'],
  'pawn-push': ['A pawn can’t go back. Check which squares it stops guarding.'],
  'bad-trade': ['Before you trade, count what each side ends up with.'],
  passive: ['Before you retreat, check whether anything is really attacked.'],
  'time-pressure': ['With little time left, look at the checks and captures at least.'],
  rushed: ['You had time here. Spend it on the best reply.'],
  other: [],
};
const SLIPS: readonly MoveClass[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];
/** From here on a score stands for mate, and a difference in pawns says nothing. */
const MATE = 9000;

const moverOf = (m: MoveReview): Color => (m.ply % 2 ? 'white' : 'black');
/** In someone else's game, or about the opponent's move, there is nobody to give advice to. */
const isOwn = (game: Game, m: MoveReview) => !game.foreign && moverOf(m) === game.color;
const seedFor = (game: Game, m: MoveReview) => seedOf(game.id ?? '') + m.ply;
const pick = (list: readonly string[], seed: number): string | null => list[seed % list.length] ?? null;

function costOf(m: MoveReview): string | null {
  if (Math.abs(m.before) >= MATE || Math.abs(m.after) >= MATE) return null;
  const cost = (moverOf(m) === 'white' ? 1 : -1) * (m.before - m.after);
  // Many pawns more or less in a game that is over anyway are no price to talk about.
  return cost >= 50 && cost <= 900 ? pawns(cost) : null;
}

export interface ReviewedMove { game: Game; m: MoveReview; cls: MoveClass; /** The positions of the game, for the coach who looks at the board. */ fens: () => string[] }

/** The app's explanation of a move in a game, as this coach puts it. The better move is only named after `reveal`. */
export function frameReview(coach: Coach, { game, m, cls, fens }: ReviewedMove, text: string, reveal: boolean): string {
  if (coach.eye === 'idea') return text;
  const slip = SLIPS.includes(cls);
  const seed = seedFor(game, m);
  const say = (fact: string | null) => phrase(coach, slip ? 'slip' : 'strong', seed, { text, fact });
  if (reveal) return coach.eye === 'attack' ? withAttack(text, attackOf(fens()[m.ply - 1]!, m.best.uci)) : text;
  switch (coach.eye) {
    case 'check':
      if (slip) return isOwn(game, m) ? say(pick(CHECKS[m.causes[0] ?? 'other'], seed)) : text;
      return cls === 'great' && m.second ? say(`Work out why ${m.second.san} falls short.`) : text;
    case 'plan':
      if (slip) return isOwn(game, m) ? say(null) : text;
      return !['best', 'excellent', 'good', 'book'].includes(cls) || !isOwn(game, m) || text === 'Checkmate.' ? text : say(unlessAnswer(planOf(fens()[m.ply]!, game.color, seed), m.best.uci === game.ucis[m.ply - 1] ? undefined : m.best));
    case 'score': {
      if (!slip) return text;
      const told = costOf(m) && !/score goes from/.test(text) ? `From ${formatScore(m.before)} to ${formatScore(m.after)}.` : null;
      return say(told);
    }
    case 'attack': {
      if (cls === 'book' || cls === 'forced') return text;
      const reply = slip ? m.reply : null;
      const attack = slip ? reply && attackOf(fens()[m.ply]!, reply.uci) : attackOf(fens()[m.ply - 1]!, game.ucis[m.ply - 1]!);
      const told = unlessAnswer(attack, m.best.uci === game.ucis[m.ply - 1] ? undefined : m.best);
      const full = withAttack(text, told && reply && !text.includes(reply.san) ? `The answer is ${reply.san}. ${told}` : told);
      return slip && isOwn(game, m) ? phrase(coach, 'slip', seed, { text: full }) : full;
    }
    default: {
      if (slip) return costOf(m) || isOwn(game, m) ? say(costOf(m)) : text;
      const lead = coach.eye === 'share' && cls === 'great' && m.second ? costOf({ ...m, before: m.after, after: m.second.cp }) : null;
      return say(lead && `That is about ${lead} better than the next move.`);
    }
  }
}

/** In a game only real attacks are worth a sentence, not every line that a move clears. */
const withAttack = (text: string, attack: string | null): string => (!attack || !/attack|pins|lines up|no legal escape/.test(attack) || /attack|pins|goes for|\bmates?\b|checkmate/i.test(text) ? text : `${text} ${attack}`);

/** The task while the better move has to be found. */
export function frameRetry(coach: Coach, game: Game, m: MoveReview, text: string): string {
  const seed = seedFor(game, m);
  const fact = coach.eye === 'check' && isOwn(game, m) ? pick(CHECKS[m.causes[0] ?? 'other'], seed) : coach.eye === 'share' || coach.eye === 'score' ? costOf(m) : null;
  return phrase(coach, 'retry', seed, { text, fact });
}
