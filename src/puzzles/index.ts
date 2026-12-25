import { turnOf } from '@/domain/chess';
import counts from './openingCounts.json';
import type { Puzzle } from './types';

export * from './types';
export * from './themes';
export * from './pick';
export * from './daily';
export * from './store';

type Packed = [id: string, fen: string, moves: string, rating: number, themes: number[], game: string, of: 0 | 1 | number[]];

const unpack = (data: { themes: string[]; puzzles: unknown }, openings?: string[]): Puzzle[] =>
  (data.puzzles as Packed[]).map(([id, fen, moves, rating, themes, game, of]) => ({
    id, fen, moves: moves.split(' '), rating, themes: themes.map((t) => data.themes[t]!), game: `https://lichess.org/${game}`,
    color: turnOf(fen) === 'white' ? 'black' as const : 'white' as const, ours: of === 1,
    ...(openings && Array.isArray(of) && { openings: of.map((i) => openings[i]!) }),
  }));

let loaded: Promise<Puzzle[]> | undefined;
/** The puzzles come in a file of their own, so only this page waits for them. */
export function loadPuzzles(): Promise<Puzzle[]> {
  loaded ??= import('./puzzles.json').then(({ default: data }) => unpack(data), (e: unknown) => { loaded = undefined; throw e; });
  return loaded;
}

let opening: Promise<Puzzle[]> | undefined;
/** Puzzles by opening, on top of the 1,000 and in another file, for whoever asks for them. */
export function loadOpeningPuzzles(): Promise<Puzzle[]> {
  opening ??= import('./openings.json').then(({ default: data }) => unpack(data, data.openings), (e: unknown) => { opening = undefined; throw e; });
  return opening;
}

/** How many puzzles a shipped opening has, without loading them. */
export const openingPuzzleCount = (id: string): number => (Object.hasOwn(counts, id) ? (counts as Record<string, number>)[id]! : 0);
