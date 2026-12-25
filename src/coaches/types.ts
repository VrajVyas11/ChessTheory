export type CoachId = 'clara' | 'edmund' | 'rhea' | 'otis' | 'athena' | 'odin' | 'gilgamesh' | 'anubis';

/** Everything a coach has words for. */
export type Event =
  /** The learner has the first move of the line, or answers the opponent's last one. */
  | 'first' | 'ask'
  /** Which piece to move, what to say with a move that is shown, and the common mistake there. */
  | 'hint' | 'show' | 'trap'
  | 'right' | 'wrong'
  /** All moves of a line were shown. */
  | 'seen'
  /** A line played from memory: without help, with only one move, with hints, with mistakes, and the missed moves again. */
  | 'clean' | 'one' | 'helped' | 'missed' | 'again'
  /** Game review: a move that cost something, any other move, and finding the better move. */
  | 'slip' | 'strong' | 'retry';

/**
 * Sentences with {places} for what the app knows. `fact` ones are used when there is a {fact} to tell.
 * What counts as a fact differs per coach: an attack, a number, or something to check.
 */
export interface Wording { plain: readonly string[]; fact?: readonly string[] }

export interface Coach {
  id: CoachId;
  name: string;
  /** What this coach looks at first. The words are the coach's own, the facts behind them come from here. */
  eye: 'idea' | 'check' | 'attack' | 'share' | 'plan' | 'price' | 'score';
  /** From an old myth: which one. The others are made up. */
  myth?: string;
  /** The voice their lines are recorded with, see tools/voices. */
  voice?: string;
  /** How this coach teaches, in one line. */
  how: string;
  says: Record<Event, Wording>;
}

export type Facts = Record<string, string | number | null | undefined>;
