import { moveNumber, turnOf } from '@/domain/chess';
import { parsePlacement } from '@/board/position';
import { explainMove } from '@/domain/explain';
import type { RepNode, Repertoire, Shapes } from '@/domain/types';

export interface Note { title: string; text: string | null; points: string[]; shapes: Shapes; authored: boolean }

const NONE: Shapes = { arrows: [], marks: [] };

/**
 * The shapes to draw in a position. An arrow reads as "this move comes next", so only the side to play gets arrows.
 * What the other side attacks or threatens is marked on its target square instead. Hand-drawn shapes stay as they are.
 */
export function shapesFor(fen: string, shapes: Shapes): Shapes {
  const placed = parsePlacement(fen);
  const mover = turnOf(fen) === 'white' ? 'w' : 'b';
  const marks = [...shapes.marks];
  const arrows = shapes.arrows.filter((a) => {
    const piece = placed.get(a.from);
    if (a.tone === 'user' || piece?.[0] === mover) return true;
    const target = placed.get(a.to);
    if (piece && (a.tone === 'threat' || target?.[0] === mover) && !marks.some((m) => m.square === a.to)) marks.push({ square: a.to, tone: a.tone });
    return false;
  });
  return arrows.length === shapes.arrows.length ? shapes : { arrows, marks };
}

// Tree edits replace nodes. Keep the costly chess calculation across previews and replays.
const notes = new WeakMap<RepNode, { before: string; note: Note }>();

/** The hand-written note for a move, or facts read off the position when there is none. */
export function noteFor(rep: Repertoire, node: RepNode): Note {
  const parent = node.parentId === null ? undefined : rep.nodes[node.parentId];
  if (!parent) return { title: 'Starting position', text: node.comment ?? null, points: [], shapes: shapesFor(node.fen, node.shapes ?? NONE), authored: !!node.comment };
  const cached = notes.get(node);
  if (cached?.before === parent.fen) return cached.note;
  const auto = node.comment && node.shapes ? null : explainMove(parent.fen, node.uci);
  const note = {
    title: moveLabel(node),
    text: node.comment ?? auto?.headline ?? null,
    points: node.comment ? [] : auto?.points ?? [],
    shapes: shapesFor(node.fen, node.shapes ?? auto?.shapes ?? NONE),
    authored: !!node.comment,
  };
  notes.set(node, { before: parent.fen, note });
  return note;
}

const GLYPH: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' };
export const glyphs = (node: RepNode): string => (node.nags ?? []).map((n) => GLYPH[n] ?? '').join('');
export const moveLabel = (node: RepNode): string => `${moveNumber(node.ply)}${node.san}${glyphs(node)}`;

export const squaresOf = (uci: string) => (uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null);
export const mergeShapes = (...list: (Shapes | undefined | null)[]): Shapes => ({
  arrows: list.flatMap((s) => s?.arrows ?? []), marks: list.flatMap((s) => s?.marks ?? []),
});
