/** A master game, won by the side its opening is for. */
export interface ModelGame {
  /** The id in the Lichess masters database. */
  id: string;
  white: string; black: string; whiteElo?: number; blackElo?: number;
  event?: string; year: number; result: '1-0' | '0-1';
  /** Moves on the board when the guessing begins. The winner is to move. */
  start: number;
  /** All moves in SAN. */
  moves: string[];
}

/** What a list shows of a game, without its moves. */
export interface ModelGameEntry {
  id: string; white: string; black: string; year: number;
  /** The position where the guessing begins, and the move that led there. */
  fen: string; last: string;
  /** The chapter of the opening it belongs to, or nothing. */
  variation: string;
}

/** How a finished game went. `found` are the moves of the game, `good` others that were as strong. */
export interface ModelResult { found: number; good: number; of: number }
