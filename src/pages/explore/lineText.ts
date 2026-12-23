import { formatLine, START_FEN } from '@/domain/chess';
import { basedOn } from '@/domain/own';
import { linePgn } from '@/pgn';
import type { Explorer } from './useExplorer';

/** The moves on the board as PGN, scratch moves included. */
export function lineText({ rep, node, scratch, scratchMove }: Pick<Explorer, 'rep' | 'node' | 'scratch' | 'scratchMove'>): string {
  const start = rep.nodes[rep.rootId]!.fen;
  const header = start === START_FEN ? '' : `[SetUp "1"]\n[FEN "${start}"]\n\n`;
  const extra = scratchMove && scratch
    ? formatLine(scratch.moves.slice(0, scratch.at).map((m) => m.san), scratch.moves[0]!.ply).replace('…', '...')
    : '';
  return header + [linePgn(rep, node.id, !!basedOn(rep)), extra].filter(Boolean).join(' ');
}
