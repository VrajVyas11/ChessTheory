import { chapterOf } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import { bookKey, openingKeys } from './replay';
import type { BookCheck, Game } from './types';

interface Book {
  /** Where each position is studied. */
  home: Map<string, string>;
  /** UCI to SAN of every repertoire move in a position, wherever the position comes up. */
  moves: Map<string, Map<string, string>>;
  deepest: number;
  chapters: Map<string, string | null>;
}

const books = new WeakMap<Repertoire, Book>();
function bookOf(rep: Repertoire): Book {
  const held = books.get(rep);
  if (held) return held;
  const book: Book = { home: new Map(), moves: new Map(), deepest: 0, chapters: new Map() };
  const queue = [rep.rootId];
  for (const id of queue) {
    const node = rep.nodes[id];
    if (!node) continue;
    const k = bookKey(node.fen);
    const known = rep.nodes[book.home.get(k) ?? ''];
    if (!known || (!known.children.length && node.children.length)) book.home.set(k, id);
    book.deepest = Math.max(book.deepest, node.ply);
    const moves = book.moves.get(k) ?? new Map<string, string>();
    for (const c of node.children) if (rep.nodes[c]) moves.set(rep.nodes[c].uci, rep.nodes[c].san);
    book.moves.set(k, moves);
    queue.push(...node.children);
  }
  books.set(rep, book);
  return book;
}

function chapterIdOf(rep: Repertoire, book: Book, nodeId: string): string | null {
  if (!book.chapters.has(nodeId)) book.chapters.set(nodeId, chapterOf(rep, nodeId)?.id ?? null);
  return book.chapters.get(nodeId)!;
}

/** Compares a game with the repertoire of its colour that follows it longest. Works by position, so other move orders count. */
export function checkBook(game: Game, repertoires: readonly Repertoire[]): BookCheck | null {
  const reps = repertoires.filter((r) => r.color === game.color && r.nodes[r.rootId]?.children.length);
  if (!reps.length) return null;
  const keys = openingKeys(game.ucis, Math.max(...reps.map((r) => bookOf(r).deepest)));
  let best: { rep: Repertoire; plies: number } | null = null;
  for (const rep of reps) {
    const plies = keys.findLastIndex((k) => bookOf(rep).home.has(k));
    if (plies >= 0 && (!best || plies > best.plies)) best = { rep, plies };
  }
  if (!best) return null;
  const { rep, plies } = best;
  const book = bookOf(rep);
  const nodeId = book.home.get(keys[plies]!)!;
  const expected = [...book.moves.get(keys[plies]!)!.values()];
  const mover = plies % 2 ? 'black' : 'white';
  const left = plies < game.ucis.length && expected.length
    ? { by: mover === game.color ? 'you' as const : 'opponent' as const, ply: plies + 1, played: game.sans[plies]!, expected }
    : null;
  return { repId: rep.id, plies, nodeId, chapterId: chapterIdOf(rep, book, nodeId), left };
}
