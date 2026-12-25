import type { Color } from '@/domain/types';
import { shortOfTime, tooFast } from './clock';
import { bookKey, fenBefore, stepsOf } from './replay';
import { isMistake } from './judge';
import { CAUSE_NAME, PHASE_NAME, PIECE_NAME } from './names';
import type { Cause, Game, GameReview, MoveReview, Phase } from './types';

/** One position in "My mistakes": the user finds the move they missed in their own game. */
export interface MistakeTask {
  gameId: string;
  ply: number;
  /** The position before the mistake. */
  fen: string;
  color: Color;
  played: { uci: string; san: string };
  better: { uci: string; san: string; line: string[] };
  /** UCI of every move that is about as good as the best one. */
  accepts: string[];
  why: string;
}

/** Narrows the mistakes down to one kind. */
export interface Drill {
  cause?: Cause;
  phase?: Phase;
  /** With `hung-piece`: the piece that was taken, as in `Step`. */
  piece?: string;
  /** Right after the opponent captured something. */
  after?: 'capture';
  /** One position, as in `bookKey`, and the wrong move made there in UCI. */
  position?: string;
  played?: string;
}

export const drillAddress = (drill: Drill): string => `/games/practice?${new URLSearchParams({ ...drill })}`;
/** Reads a drill back from an address and leaves out what makes no sense. */
export function readDrill(params: URLSearchParams): Drill {
  const known = <T extends string>(key: string, names: Record<string, unknown>): T | undefined => {
    const value = params.get(key);
    return value !== null && Object.hasOwn(names, value) ? value as T : undefined;
  };
  return {
    cause: known<Cause>('cause', CAUSE_NAME), phase: known<Phase>('phase', PHASE_NAME), piece: known('piece', PIECE_NAME),
    after: params.get('after') === 'capture' ? 'capture' : undefined, position: params.get('position') ?? undefined, played: params.get('played') ?? undefined,
  };
}

/** The type of the user's piece that the reply takes. */
export function pieceTaken(game: Game, m: MoveReview): string | null {
  const at = m.reply?.uci.slice(2, 4);
  const last = stepsOf(game).slice(0, m.ply).findLast((s) => s.to === at);
  if (last) return last.color === game.color ? last.piece : null;
  const row = game.color === 'white' ? '1' : '8';
  return at?.[1] === row ? 'rnbqkbnr'['abcdefgh'.indexOf(at[0]!)]! : null;
}
export const afterCapture = (game: Game, ply: number): boolean => !!stepsOf(game)[ply - 2]?.captured;

function fits(game: Game, m: MoveReview, { cause, phase, piece, after, position, played }: Drill): boolean {
  const caused = !cause || (cause === 'time-pressure' ? shortOfTime(game, m.ply) : cause === 'rushed' ? tooFast(game, m.ply) : m.causes.includes(cause));
  return caused && (!phase || m.phase === phase) && (!piece || pieceTaken(game, m) === piece) && (!after || afterCapture(game, m.ply))
    && (!played || game.ucis[m.ply - 1] === played) && (!position || bookKey(fenBefore(game, m.ply)) === position);
}

/** Fresh mistakes are worth more: after this many days one counts half. */
const HALF_LIFE_DAYS = 60;
const DAY = 24 * 3600 * 1000;

/** Most useful first: big and recent mistakes, each position once. A single game keeps the order of its moves. */
export function mistakeTasks(
  games: Game[], reviews: Record<string, GameReview>, options: Drill & { gameId?: string; ply?: number; limit?: number } = {},
): MistakeTask[] {
  const { gameId, ply, limit, ...drill } = options;
  const newest = Math.max(0, ...games.map((g) => g.playedAt));
  const worth = (g: Game, m: MoveReview) => m.loss * 0.5 ** ((newest - g.playedAt) / DAY / HALF_LIFE_DAYS);
  const found = games.filter((g) => !g.foreign && (!gameId || g.id === gameId)).flatMap((game) =>
    (reviews[game.id]?.moves ?? []).filter((m) => isMistake(m.judgement) && (ply === undefined || m.ply === ply) && fits(game, m, drill)).map((m) => ({ game, m, worth: worth(game, m) })));
  if (!gameId) found.sort((a, b) => b.worth - a.worth);
  const seen = new Set<string>();
  const tasks: MistakeTask[] = [];
  for (const { game, m } of found) {
    if (tasks.length === limit) break;
    const fen = fenBefore(game, m.ply);
    if (seen.has(bookKey(fen))) continue;
    seen.add(bookKey(fen));
    tasks.push({
      gameId: game.id, ply: m.ply, fen, color: game.color, played: { uci: game.ucis[m.ply - 1]!, san: game.sans[m.ply - 1]! },
      better: m.best, accepts: [...new Set([m.best.uci, ...(m.accepts ?? [])])], why: m.why,
    });
  }
  return tasks;
}
