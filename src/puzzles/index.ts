import { turnOf } from '@/domain/chess';
import type { Puzzle } from './types';

export * from './types';
export * from './themes';
export * from './pick';
export * from './store';

type Packed = [id: string, fen: string, moves: string, rating: number, themes: number[], game: string, ours: 0 | 1];

let loaded: Promise<Puzzle[]> | undefined;
/** The puzzles come in a file of their own, so only this page waits for them. */
export function loadPuzzles(): Promise<Puzzle[]> {
  loaded ??= import('./puzzles.json').then(({ default: data }) => (data.puzzles as unknown as Packed[]).map(([id, fen, moves, rating, themes, game, ours]) => ({
    id, fen, moves: moves.split(' '), rating, themes: themes.map((t) => data.themes[t]!), game: `https://lichess.org/${game}`,
    color: turnOf(fen) === 'white' ? 'black' as const : 'white' as const, ours: !!ours,
  })), (e: unknown) => { loaded = undefined; throw e; });
  return loaded;
}
