import { CLASS_NAME } from './names';
import type { Account, Game, GameReview, MoveReview } from './types';

/** The part of a backup file that holds the user's games. */
export interface GamesBackup { accounts: Account[]; games: Game[]; gameReviews: GameReview[] }

/** False for backups made before games could be imported. */
export const hasGames = (d: Partial<GamesBackup>): boolean => d.accounts !== undefined || d.games !== undefined || d.gameReviews !== undefined;

const SITES = ['chesscom', 'lichess'];
const isName = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const isMove = (x: unknown): boolean => typeof x === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(x);

export const soundAccount = (a: Account): boolean => !!a && SITES.includes(a.site) && isName(a.username);
export const soundGame = (g: Game): boolean => !!g && isName(g.id) && [...SITES, 'pgn'].includes(g.site) && Number.isFinite(g.playedAt)
  && ['white', 'black'].includes(g.color) && ['win', 'loss', 'draw'].includes(g.result) && isName(g.me?.name) && isName(g.opponent?.name)
  && Array.isArray(g.ucis) && g.ucis.every(isMove) && [g.sans, g.clocks].every((l) => Array.isArray(l) && l.length === g.ucis.length);
export const soundReview = (r: GameReview): boolean => !!r && isName(r.gameId) && Number.isFinite(r.accuracy) && Array.isArray(r.evals) && r.evals.every(Number.isFinite)
  && [r.moves, r.theirs ?? []].every((moves) => Array.isArray(moves) && moves.every(soundMove)) && (r.mates === undefined || Array.isArray(r.mates));
const soundMove = (m: MoveReview): boolean => !!m && Number.isInteger(m.ply) && Number.isFinite(m.loss) && isMove(m.best?.uci) && Array.isArray(m.causes)
  && (m.cls === undefined || m.cls in CLASS_NAME);

/** Null when there are no games in the file or they are damaged. */
export function readGames(d: Partial<GamesBackup>): GamesBackup | null {
  const { accounts, games, gameReviews } = d;
  if (!Array.isArray(accounts) || !Array.isArray(games) || !Array.isArray(gameReviews)) return null;
  return accounts.every(soundAccount) && games.every(soundGame) && gameReviews.every(soundReview) ? { accounts, games, gameReviews } : null;
}
