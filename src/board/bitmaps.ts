import type { PieceCode } from './pieces';

const FILES = import.meta.glob<string>('./bitmaps/*.webp', { eager: true, import: 'default', query: '?no-inline' });

/**
 * The pieces of `PIECE_SRC` drawn once at 128px, for small boards. The browser redraws a vector image, with its shadow
 * filter, each time it comes on screen; with 32 pieces in every picture of a list that made scrolling stall.
 * After changing the artwork in pieces.tsx, run `node scripts/piece-bitmaps.mjs` while the dev server is up.
 */
export const PIECE_BITMAP = Object.fromEntries(
  Object.entries(FILES).map(([path, url]) => [path.slice(-7, -5), url]),
) as Record<PieceCode, string>;
