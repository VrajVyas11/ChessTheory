import { addLine, createRepertoire, pathTo } from '@/domain/tree';
import { START_FEN } from '@/domain/chess';
import type { Color, Repertoire } from '@/domain/types';
import { gamesToRepertoire, parsePgn, writePgn } from '@/pgn';

/** What is on the analysis board: the moves tried from one position, and which of them is shown. */
export interface Work { tree: Repertoire; at: string; orientation: Color }

const KEY = 'chess-theory:analysis';
const META = { id: 'board', name: 'Analysis', color: 'white' as const };
/** Longer ones are not kept, because this is saved after every move. */
const MOST = 200_000;

export const freshWork = (fen = START_FEN, orientation: Color = 'white'): Work => ({ tree: createRepertoire({ ...META, startFen: fen }), at: 'root', orientation });

/** A pasted game with its variations, shown from the start. Null when there are no moves in the text. */
export function readGame(text: string): Work | null {
  const game = parsePgn(text).games.find((g) => g.root.length);
  return game ? { tree: { ...gamesToRepertoire([game], META), chapters: [] }, at: 'root', orientation: 'white' } : null;
}

export const pgnOf = (tree: Repertoire): string => writePgn(tree, { event: 'Analysis' }).replace(/^\[White .*\]$/m, '[White "?"]');

/** The board as it was left, so that a reload or another page doesn't lose it. */
export function loadWork(): Work {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { pgn: string; path: string[]; orientation: Color; fen: string } | null;
    if (!kept) return freshWork();
    const work = readGame(kept.pgn) ?? freshWork(kept.fen);
    return { tree: work.tree, at: addLine(work.tree, 'root', kept.path).id, orientation: kept.orientation === 'black' ? 'black' : 'white' };
  } catch {
    return freshWork();
  }
}

export function keepWork({ tree, at, orientation }: Work): void {
  const kept = JSON.stringify({ pgn: pgnOf(tree), fen: tree.nodes[tree.rootId]!.fen, path: pathTo(tree, at).map((n) => n.uci), orientation });
  if (kept.length > MOST) return;
  try { localStorage.setItem(KEY, kept); } catch { /* Only for this visit then. */ }
}
