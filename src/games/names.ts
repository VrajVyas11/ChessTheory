import type { Cause, MoveClass, Phase } from './types';

export const CAUSE_NAME: Record<Cause, string> = {
  'hung-piece': 'Left a piece hanging',
  'missed-capture': 'Missed a free capture',
  'missed-mate': 'Missed a checkmate',
  'allowed-mate': 'Allowed a checkmate',
  fork: 'Walked into a fork',
  pin: 'Walked into a pin',
  'back-rank': 'Weak back rank',
  'missed-threat': 'Overlooked a threat',
  'king-safety': 'Weakened the king',
  'pawn-push': 'Careless pawn move',
  'bad-trade': 'Bad trade',
  passive: 'Too passive',
  'time-pressure': 'Short of time',
  rushed: 'Moved too fast',
  other: 'Other',
};

export const CLASS_NAME: Record<MoveClass, string> = {
  brilliant: 'Brilliant', great: 'Great', best: 'Best', excellent: 'Excellent', good: 'Good', book: 'Book', forced: 'Forced',
  inaccuracy: 'Inaccuracy', mistake: 'Mistake', miss: 'Miss', blunder: 'Blunder',
};
/** From best to worst, the order of every table. */
export const CLASSES = Object.keys(CLASS_NAME) as MoveClass[];
/** The signs players write after a move, and their numbers in a PGN file. */
export const CLASS_SIGN: Partial<Record<MoveClass, { sign: string; nag: number }>> = {
  brilliant: { sign: '!!', nag: 3 }, great: { sign: '!', nag: 1 }, inaccuracy: { sign: '?!', nag: 6 }, mistake: { sign: '?', nag: 2 }, blunder: { sign: '??', nag: 4 },
};

export const PHASE_NAME: Record<Phase, string> = { opening: 'opening', middlegame: 'middlegame', endgame: 'endgame' };
export const PIECE_NAME: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const PIECES_NAME: Record<string, string> = { p: 'pawns', n: 'knights', b: 'bishops', r: 'rooks', q: 'queen', k: 'king' };
