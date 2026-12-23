import type { Color } from '@/domain/types';
import { addLine, createRepertoire } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import { readMoves } from './sites/moves';
import type { Game, GameReview, MoveReview } from './types';

/** Helpers for tests only. */

let next = 0;
export function makeGame(moves: string, over: Partial<Game> = {}): Game {
  const read = readMoves(moves.split(' ').filter((t) => !/^\d+\.+$/.test(t)));
  if (!read) throw new Error(`Illegal test game: ${moves}`);
  const id = `lichess:test${++next}`;
  return {
    id, site: 'lichess', url: `https://lichess.org/${id}`, playedAt: 1_700_000_000_000 + next * 1000, rated: true, color: 'white',
    me: { name: 'Me', rating: 1500 }, opponent: { name: 'Opponent', rating: 1500 }, result: 'loss', ending: 'resignation', speed: 'blitz',
    clock: null, opening: null, ...read, clocks: read.ucis.map(() => null), ...over,
  };
}

/** A review in which the user's moves are fine except the ones given. */
export function makeReview(game: Game, slips: Record<number, Partial<MoveReview>> = {}, over: Partial<GameReview> = {}): GameReview {
  const moves = game.ucis.flatMap((_, i): MoveReview[] => {
    const ply = i + 1;
    if ((ply % 2 === 1) !== (game.color === 'white')) return [];
    const slip = slips[ply];
    return [{
      ply, before: 0, after: 0, best: { uci: 'a1a2', san: 'Ra2', line: ['Ra2'] }, reply: null, loss: 0, judgement: 'good',
      phase: ply <= 20 ? 'opening' : 'middlegame', causes: [], why: '', ...(slip ? { loss: 20, judgement: 'blunder', causes: ['other'], why: 'It was bad.' } : {}), ...slip,
    }];
  });
  return { gameId: game.id, depth: 12, accuracy: 80, evals: Array<number>(game.ucis.length + 1).fill(0), moves, reviewedAt: 0, ...over };
}

export function makeRepertoire(color: Color, lines: string[], id = `rep-${color}`): Repertoire {
  return lines.reduce((rep, line) => addLine(rep, 'root', line.split(' ')).rep, createRepertoire({ id, name: id, color, now: 0 }));
}
export const times = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));
export const reviewMap = (list: GameReview[]): Record<string, GameReview> => Object.fromEntries(list.map((r) => [r.gameId, r]));
