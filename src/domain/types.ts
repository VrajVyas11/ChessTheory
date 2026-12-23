/** Shared vocabulary of the app. Domain code is plain TypeScript with no React in it. */

export type Color = 'white' | 'black';

/** "e4" style. Kept as a string alias; `isSquare` in chess.ts validates untrusted input. */
export type Square = string;

/**
 * What an arrow or a marked square means:
 * plan = an idea to remember, good = the right move, bad = a wrong move,
 * threat = what the opponent wants, user = drawn by hand.
 */
export type Tone = 'plan' | 'good' | 'bad' | 'threat' | 'user';
export interface Arrow { from: Square; to: Square; tone: Tone }
export interface Mark { square: Square; tone: Tone }
export interface Shapes { arrows: Arrow[]; marks: Mark[] }

/** 1 Beginner, 2 Club, 3 Intermediate, 4 Advanced. A level includes everything below it. */
export type Level = 1 | 2 | 3 | 4;
export const LEVELS: { level: Level; name: string; blurb: string }[] = [
  { level: 1, name: 'Beginner', blurb: 'One clear answer to each system.' },
  { level: 2, name: 'Club', blurb: 'The moves 1200–2000 players really play.' },
  { level: 3, name: 'Intermediate', blurb: 'Main lines and the common sidelines.' },
  { level: 4, name: 'Advanced', blurb: 'Everything, to full depth.' },
];

/** A tempting wrong move at a position, with the engine's refutation. */
export interface Mistake { san: string; games: number; share: number; loss: number; line: string[] }

export interface RepNode {
  id: string;
  parentId: string | null;
  /** Move that leads here. Empty strings on the root. */
  san: string;
  uci: string;
  /** Position after the move. */
  fen: string;
  ply: number;
  /** Main continuation first. */
  children: string[];
  level: Level;
  comment?: string;
  shapes?: Shapes;
  /** Numeric annotation glyphs, e.g. 1 = "!", 2 = "?". */
  nags?: number[];
  /** How often club players reach this position, and how often this move is chosen there. */
  games?: number;
  share?: number;
  /** Stockfish score in centipawns from White's side, and its best line. */
  cp?: number;
  pv?: string[];
  /** On positions where the repertoire side is to move. */
  mistakes?: Mistake[];
  alts?: string[];
  /** Same position already covered at this node: study continues there. */
  transposesTo?: string;
  /** Added by the user rather than shipped with the app. */
  custom?: boolean;
}

export interface Chapter {
  id: string;
  /** Groups chapters, e.g. "pirc" or "kid". */
  opening: string;
  name: string;
  /** The chapter covers this node's subtree, minus any deeper chapter inside it. */
  nodeId: string;
  summary: string;
  plans: string[];
  shapes?: Shapes;
}

export interface OpeningInfo { id: string; name: string; tagline: string; about: string }

export interface Repertoire {
  id: string;
  name: string;
  color: Color;
  source: 'bundled' | 'user';
  /** The shipped opening that a copy was made from. */
  base?: string;
  description: string;
  rootId: string;
  nodes: Record<string, RepNode>;
  chapters: Chapter[];
  openings: OpeningInfo[];
  /** Version of the shipped content this came from. */
  contentVersion?: number;
  /** True once the user has changed a bundled repertoire. */
  edited?: boolean;
  createdAt: number;
  updatedAt: number;
}

/** One playable path from the root to a leaf. */
export interface Line {
  /** Id of the last node. */
  id: string;
  nodeIds: string[];
  sans: string[];
  level: Level;
  chapterId: string | null;
  /** Positions in this line where the repertoire side must find a move. */
  decisions: string[];
}
