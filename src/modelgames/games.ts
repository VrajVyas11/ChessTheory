import type { Color } from '@/domain/types';
import packed from './index.json';
import type { ModelGame, ModelGameEntry } from './types';

type Packed = [id: string, white: string, black: string, year: number, fen: string, last: string, variation: string];
const index = packed as unknown as Record<string, Packed[] | undefined>;

/** The games of an opening as a list shows them. Built by tools/games/build.mjs. */
export const modelGamesOf = (opening: string): ModelGameEntry[] =>
  (index[opening] ?? []).map(([id, white, black, year, board, last, variation]) => ({ id, white, black, year, fen: `${board} w - - 0 1`, last, variation }));

/** The side an opening is for always wins its model games. */
export const resultOf = (color: Color): string => (color === 'white' ? '1–0' : '0–1');

const files = import.meta.glob<{ default: unknown }>('./data/*.json');
/** All games of an opening with their moves. */
export async function loadModelGames(opening: string): Promise<ModelGame[]> {
  const load = files[`./data/${opening}.json`];
  if (!load) return [];
  const { games } = (await load()).default as { games: (Omit<ModelGame, 'moves'> & { moves: string })[] };
  return games.map((g) => ({ ...g, moves: g.moves.split(' ') }));
}
