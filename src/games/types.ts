import type { Color, Square } from '@/domain/types';

/** The user's own games, what the engine thinks of them, and the patterns found in them. */

export type Site = 'chesscom' | 'lichess';
/** Where a game came from: an account on a site, or a PGN someone pasted. */
export type GameSource = Site | 'pgn';
export const SITE_NAME: Record<GameSource, string> = { chesscom: 'Chess.com', lichess: 'Lichess', pgn: 'PGN' };
export interface Account {
  site: Site; username: string; lastSync: number | null; games: number;
  /** Every game from the oldest one here up to this time has been fetched. Missing until a sync got through to its end. */
  completeTo?: number;
}

export type Speed = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'daily';
export interface Game {
  /** `${site}:${id on the site}` */
  id: string;
  site: GameSource;
  /** Empty when the game is on no site. */
  url: string;
  playedAt: number;
  rated: boolean;
  /** Someone else's game, added to look at. It stays out of accounts, insights and practice. */
  foreign?: boolean;
  /** The user's colour, or the side to look from in someone else's game. */
  color: Color;
  me: { name: string; rating: number | null };
  opponent: { name: string; rating: number | null };
  result: 'win' | 'loss' | 'draw';
  /** In words: "checkmate", "resignation", "time", "stalemate", "agreement"... */
  ending: string;
  speed: Speed;
  /** Seconds at the start and per move. Null for daily games. */
  clock: { start: number; increment: number } | null;
  opening: { eco: string; name: string } | null;
  ucis: string[];
  sans: string[];
  /** Seconds left after each move, when the site gives them. */
  clocks: (number | null)[];
}

/** How a game compares with the user's own repertoire for that colour. Needs no engine. */
export interface BookCheck {
  repId: string;
  /** Moves by either side that were still in the repertoire. */
  plies: number;
  /** The last repertoire position reached. */
  nodeId: string;
  chapterId: string | null;
  /** Who left the repertoire first. Null when the game followed it to the end of a line. */
  left: { by: 'you' | 'opponent'; ply: number; played: string; expected: string[] } | null;
}

export type Judgement = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
/** What the badge on a move says. `judgement` is the coarser grade that patterns and practice work with. */
export type MoveClass = 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book' | 'forced' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder';
export type Phase = 'opening' | 'middlegame' | 'endgame';
/** Why a move was bad, read from the position and the engine's reply. */
export type Cause =
  | 'hung-piece' | 'missed-capture' | 'missed-mate' | 'allowed-mate' | 'fork' | 'pin' | 'back-rank'
  | 'missed-threat' | 'king-safety' | 'pawn-push' | 'bad-trade' | 'passive' | 'time-pressure' | 'rushed' | 'other';

export interface MoveReview {
  /** Counts from 1 and names the move played. */
  ply: number;
  /** Centipawns from White's side before and after the move. Mate counts as ±10000. */
  before: number;
  after: number;
  best: { uci: string; san: string; line: string[] };
  /** UCI of every move that is about as good as the best one. Only on mistakes and blunders. */
  accepts?: string[];
  /** The opponent's best answer to the move played. */
  reply: { uci: string; san: string; line: string[] } | null;
  /** Winning chances lost, 0 to 100. */
  loss: number;
  judgement: Judgement;
  /** Missing in reviews made before version 2. */
  cls?: MoveClass;
  /** The engine's second choice, kept where it matters: after great moves. */
  second?: { san: string; cp: number };
  /** What a brilliant move gives up: "a knight". */
  gave?: string;
  phase: Phase;
  causes: Cause[];
  /** One plain sentence: what went wrong and what was better. Empty for good moves. */
  why: string;
}
export const REVIEW_VERSION = 2;
/** `moves` covers the user's moves only; `evals` covers the whole game for the graph: index 0 is the start, evals[ply] follows move `ply`. */
export interface GameReview {
  gameId: string;
  /** Missing in the first version, which had fewer classes and nothing on the opponent's moves. */
  version?: number;
  depth: number;
  /** Made with the fast setting, which looks a quarter as long. */
  fast?: boolean;
  accuracy: number;
  evals: number[];
  moves: MoveReview[];
  reviewedAt: number;
  /** Since version 2: moves to mate for each entry of `evals`, positive when White mates. */
  mates?: (number | null)[];
  /** Since version 2: the other side's moves and accuracy. Their `why` names the sides instead of saying "you". */
  theirs?: MoveReview[];
  theirAccuracy?: number;
}

/** How far the running review is. The graph and classes are provisional until it is done. */
export interface LiveReview {
  gameId: string;
  /** A quick look at every move, a longer one, then the key moments. */
  stage: 'scan' | 'main' | 'check';
  /** The position last looked at, and the moves in the game. */
  at: number;
  plies: number;
  /** 0 to 1. */
  share: number;
  /** Null until the speed is known. */
  secondsLeft: number | null;
  /** The same for this game and all that wait after it. */
  secondsLeftAll: number | null;
  evals: (number | null)[];
  classes: (MoveClass | null)[];
}

export interface PatternExample { gameId: string; ply: number; fen: string; played: { from: Square; to: Square; san: string }; better: { from: Square; to: Square; san: string } | null }
/** Something that keeps happening, strongest first. */
export interface Pattern {
  id: string;
  kind: 'weakness' | 'strength';
  area: 'opening' | 'tactics' | 'plans' | 'time' | 'endgame';
  /** "You leave the Pirc on move 4" */
  title: string;
  /** What it costs and when it happens, with real counts. */
  detail: string;
  /** What to do about it, in one or two sentences. */
  advice: string;
  /** Seen `count` times out of `total` chances. */
  count: number;
  total: number;
  examples: PatternExample[];
  /** One thing to do now, inside the app. */
  action: { label: string; to: string } | null;
  /** How often, in short: "6 times in 14 games". */
  tally?: string;
  /** The address that practises exactly these mistakes. */
  drill?: string;
}

export interface Tally { games: number; wins: number; draws: number; losses: number; accuracy: number | null }
export interface GamesReport {
  /** Games in the report, and how many of them the engine has reviewed. */
  games: number;
  reviewed: number;
  overall: Tally;
  byColor: Record<Color, Tally>;
  openings: (Tally & { name: string; color: Color; chapterId: string | null; averageLoss: number | null })[];
  /** Average winning chances lost per move. */
  byPhase: Record<Phase, { moves: number; loss: number; blunders: number }>;
  causes: { cause: Cause; count: number }[];
  /** Oldest first, one point per reviewed game. */
  trend: { gameId: string; playedAt: number; accuracy: number; rating: number | null }[];
  patterns: Pattern[];
  /** The same wrong move in the same position in several games, costliest first. */
  repeats: Pattern[];
  /** Moves worth practising: the user's mistakes with a clearly better move. */
  mistakes: { gameId: string; ply: number; fen: string; review: MoveReview }[];
}
export interface GameFilter { site: GameSource | null; color: Color | null; speed: Speed | null; days: number | null; rated: boolean | null }

/** `useGames` from '@/games': the store of this feature. */
export interface GamesState {
  ready: boolean;
  accounts: Account[];
  /** Newest first. */
  games: Game[];
  reviews: Record<string, GameReview>;
  sync: { site: Site; username: string; found: number } | null;
  error: string | null;
  analysis: { running: boolean; done: number; total: number; gameId: string | null };
  /** Changes many times a second during a review, so it is kept apart. */
  live: LiveReview | null;
  /** Games waiting for their review, the running one first. */
  waiting: string[];
  hydrate: () => Promise<void>;
  /** Checks that the account exists, saves it and fetches its latest games. */
  addAccount: (site: Site, username: string, max?: number) => Promise<void>;
  removeAccount: (site: Site, username: string) => Promise<void>;
  syncAll: () => Promise<void>;
  /** Looks for new games by itself when the last look was a while ago. */
  freshen: () => Promise<void>;
  /** Reviews games one after the other in the background. Without ids: the newest unreviewed ones. */
  analyse: (ids?: string[], limit?: number) => Promise<void>;
  stop: () => void;
  /** Adds other people's games to look at. Games that are here already stay as they are. */
  addGames: (games: Game[]) => Promise<void>;
  /** Removes one of the games added that way. */
  removeGame: (id: string) => Promise<void>;
}
