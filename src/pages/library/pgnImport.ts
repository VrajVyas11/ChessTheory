import { Chess } from 'chess.js';
import { moveNumber, play, positionKey, START_FEN } from '@/domain/chess';
import { addLine, createRepertoire, mergeRepertoire } from '@/domain/tree';
import type { Color, Repertoire, Square } from '@/domain/types';
import { gamesToRepertoire, guessColor, parsePgn, type PgnGame, type PgnProblem } from '@/pgn';

export interface ImportProgress {
  done: number;
  total: number;
  label: string;
}

export interface ImportPreview {
  games: PgnGame[];
  problems: PgnProblem[];
  fileNames: string[];
  moveCount: number;
  guessedColor: Color;
  defaultName: string;
  startFen: string;
  skippedGames: number;
  /** Number of games that failed to parse any legal moves. */
  emptyGames: number;
}

export interface MergeSummary {
  rep: Repertoire;
  added: number;
  colorDiffers: boolean;
  startDiffers: boolean;
}

export interface OpeningMovesResult {
  rep: Repertoire;
  fen: string;
  lastMove: { from: Square; to: Square } | null;
  moveCount: number;
  error: string | null;
}

export const countMoves = (rep: Repertoire): number => Math.max(0, Object.keys(rep.nodes).length - 1);

export function countMovesInGames(games: PgnGame[]): number {
  let total = 0;
  for (const game of games) {
    const stack = [...game.root];
    while (stack.length) {
      const m = stack.pop()!;
      total++;
      for (const c of m.children) stack.push(c);
    }
  }
  return total;
}

const USELESS_EVENT = /^(\?|unknown|casual game|rated .* game|unnamed)$/i;

function cleanFileName(name: string): string {
  return name.replace(/\.(pgn|txt)$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function defaultImportName(games: PgnGame[], fileNames: string[]): string {
  if (fileNames.length === 1 && fileNames[0]) {
    const cleaned = cleanFileName(fileNames[0]);
    if (cleaned) return cleaned;
  }
  for (const g of games) {
    const ev = g.headers.Event?.trim();
    if (ev && !USELESS_EVENT.test(ev)) return ev;
  }
  if (fileNames.length > 1) return `${cleanFileName(fileNames[0]!) || 'Imported'} and ${fileNames.length - 1} more`;
  return 'Imported repertoire';
}

const CHUNK_THRESHOLD = 60_000;

/**
 * Splits a large PGN string into chunks right before top-level `[Event ` headers
 * so comments and variations are never cut in half.
 */
function splitPgnChunks(text: string): { chunk: string; startLine: number }[] {
  if (text.length < CHUNK_THRESHOLD) return [{ chunk: text, startLine: 1 }];
  const norm = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const chunks: { chunk: string; startLine: number }[] = [];
  let braceDepth = 0;
  let lineComment = false;
  let parenDepth = 0;
  let inQuotes = false;
  let line = 1;
  let chunkStart = 0;
  let chunkLine = 1;
  let gamesInChunk = 0;

  for (let i = 0; i < norm.length; i++) {
    const c = norm[i]!;
    if (lineComment) {
      if (c === '\n') { lineComment = false; line++; }
      continue;
    }
    if (braceDepth > 0) {
      if (c === '\n') line++;
      else if (c === '}') braceDepth--;
      continue;
    }
    if (inQuotes) {
      if (c === '\\') { i++; continue; }
      if (c === '"') inQuotes = false;
      else if (c === '\n') line++;
      continue;
    }
    if (c === '{') { braceDepth++; continue; }
    if (c === ';') { lineComment = true; continue; }
    if (c === '"') { inQuotes = true; continue; }
    if (c === '(') { parenDepth++; continue; }
    if (c === ')') { if (parenDepth > 0) parenDepth--; continue; }
    if (c === '\n') {
      line++;
      if (parenDepth === 0 && norm.startsWith('[Event ', i + 1)) {
        gamesInChunk++;
        if (i + 1 - chunkStart >= CHUNK_THRESHOLD) {
          chunks.push({ chunk: norm.slice(chunkStart, i + 1), startLine: chunkLine });
          chunkStart = i + 1;
          chunkLine = line;
          gamesInChunk = 0;
        }
      }
    }
  }
  if (chunkStart < norm.length || gamesInChunk > 0) {
    chunks.push({ chunk: norm.slice(chunkStart), startLine: chunkLine });
  }
  return chunks.length ? chunks : [{ chunk: norm, startLine: 1 }];
}

const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export function buildImportPreview(games: PgnGame[], problems: PgnProblem[], fileNames: string[]): ImportPreview {
  const playable = games.filter(g => g.root.length > 0);
  const firstStartFen = playable[0]?.startFen ?? START_FEN;
  const firstKey = positionKey(firstStartFen);
  const matching = playable.filter(g => positionKey(g.startFen) === firstKey);
  const skippedGames = playable.length - matching.length;
  const emptyGames = games.length - playable.length;
  return {
    games: playable,
    problems,
    fileNames,
    moveCount: countMovesInGames(matching),
    guessedColor: guessColor(matching),
    defaultName: defaultImportName(matching, fileNames),
    startFen: firstStartFen,
    skippedGames,
    emptyGames,
  };
}

export async function parsePgnSources(
  sources: { name: string; text: string }[],
  onProgress?: (p: ImportProgress) => void,
): Promise<ImportPreview> {
  const allGames: PgnGame[] = [];
  const allProblems: PgnProblem[] = [];

  const work: { fileName: string; chunk: string; startLine: number }[] = [];
  for (const src of sources) {
    for (const part of splitPgnChunks(src.text)) {
      work.push({ fileName: src.name, chunk: part.chunk, startLine: part.startLine });
    }
  }

  for (let idx = 0; idx < work.length; idx++) {
    const item = work[idx]!;
    onProgress?.({ done: idx, total: work.length, label: item.fileName ? `Reading ${item.fileName}` : 'Reading PGN' });
    if (idx > 0 || work.length > 1) await yieldFrame();
    const { games, problems } = parsePgn(item.chunk);
    const gameOffset = allGames.length;
    const lineOffset = item.startLine - 1;
    allGames.push(...games);
    for (const p of problems) {
      allProblems.push({
        game: p.game + gameOffset,
        line: p.line + lineOffset,
        message: sources.length > 1 && item.fileName ? `${item.fileName}: ${p.message}` : p.message,
      });
    }
  }

  onProgress?.({ done: work.length, total: work.length, label: 'Ready' });
  return buildImportPreview(allGames, allProblems, sources.map((s) => s.name).filter(Boolean));
}

export function buildRepertoireFromPreview(preview: ImportPreview, meta: { id: string; name: string; color: Color }): Repertoire {
  return gamesToRepertoire(preview.games, meta);
}

export function computeMergeSummary(target: Repertoire, source: Repertoire): MergeSummary {
  const targetStart = positionKey(target.nodes[target.rootId]?.fen ?? START_FEN);
  const sourceStart = positionKey(source.nodes[source.rootId]?.fen ?? START_FEN);
  const startDiffers = targetStart !== sourceStart;
  const colorDiffers = target.color !== source.color;
  if (startDiffers) {
    return { rep: target, added: 0, colorDiffers, startDiffers };
  }
  const { rep, added } = mergeRepertoire(target, source);
  return { rep, added, colorDiffers, startDiffers };
}

/** Validates optional typed opening moves (SAN or UCI) and returns the live preview state. */
export function parseOpeningMoves(text: string): OpeningMovesResult {
  const base = createRepertoire({ id: 'preview', name: 'Preview', color: 'white' });
  const cleaned = text
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\n]*/g, ' ')
    .replace(/\d+\.(?:\.\.)?/g, ' ')
    .replace(/\.{2,}/g, ' ')
    .replace(/(1-0|0-1|1\/2-1\/2|½-½|\*)\s*$/g, ' ')
    .trim();

  if (!cleaned) {
    return { rep: base, fen: START_FEN, lastMove: null, moveCount: 0, error: null };
  }

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const validSans: string[] = [];
  let fen = START_FEN;
  let lastMove: { from: Square; to: Square } | null = null;
  let error: string | null = null;

  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i]!.replace(/[!?]+$/, '').replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O');
    if (!raw) continue;
    const made = play(fen, raw);
    if (!made) {
      const ply = validSans.length + 1;
      error = `“${tokens[i]!}” is not a legal move at ${moveNumber(ply)}. Check the spelling or fix the move before creating the repertoire.`;
      break;
    }
    validSans.push(made.san);
    fen = made.fen;
    lastMove = { from: made.uci.slice(0, 2), to: made.uci.slice(2, 4) };
  }

  const { rep } = addLine(base, base.rootId, validSans);
  return { rep, fen, lastMove, moveCount: validSans.length, error };
}

export function isValidFen(fen: string): boolean {
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

export function formatLastEdited(rep: Repertoire, now = Date.now()): string {
  if (rep.source === 'bundled' && !rep.edited && rep.updatedAt === 0) return 'Shipped';
  if (!rep.updatedAt) return 'Unknown';
  const diff = now - rep.updatedAt;
  if (diff >= 0 && diff < 60_000) return 'Just now';
  const d = new Date(rep.updatedAt);
  const today = new Date(now);
  if (d.toDateString() === today.toDateString()) return 'Today';
  const yesterday = new Date(now - 86_400_000);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

export function safeFilename(name: string, ext: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'repertoire';
  return `${slug}.${ext}`;
}

export function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
