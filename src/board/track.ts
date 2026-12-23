import type { Square } from '@/domain/types';
import { kindName, pieceName, type PieceCode } from './pieces';
import { diffPositions, parsePlacement, type Placement, type PositionDiff } from './position';

/** A piece that keeps its identity from one position to the next, so the DOM node can slide. */
export interface TrackedPiece { id: number; square: Square; code: PieceCode; moved: boolean; fresh: boolean }
/** A captured or vanished piece that is still fading out. `covered` means another piece is sliding onto it. */
export interface Ghost { id: number; square: Square; code: PieceCode; covered: boolean }

export interface Track {
  fen: string;
  placement: Placement;
  pieces: TrackedPiece[];
  ghosts: Ghost[];
  nextId: number;
  /** What changed, in words, for screen readers. */
  news: string;
}

export function startTrack(fen: string): Track {
  const placement = parsePlacement(fen);
  let id = 0;
  const pieces = [...placement].map(([square, code]) => ({ id: id++, square, code, moved: false, fresh: false }));
  return { fen, placement, pieces, ghosts: [], nextId: id, news: '' };
}

/** Moves on to a new position. `dropped` is the square where the user just let go of a piece: nothing fades there. */
export function advance(track: Track, fen: string, dropped: Square | null): Track {
  const placement = parsePlacement(fen);
  const diff = diffPositions(track.placement, placement);
  if (!diff.moves.length && !diff.removed.length && !diff.added.length) return { ...track, fen };

  const moveFrom = new Map(diff.moves.map((m) => [m.from, m]));
  const gone = new Set(diff.removed.map((r) => r.square));
  const targets = new Set(diff.moves.map((m) => m.to));
  let nextId = track.nextId;

  const pieces: TrackedPiece[] = [];
  const ghosts: Ghost[] = [];
  // Order is kept so that React never re-inserts a node, which would cut its slide short.
  for (const p of track.pieces) {
    const move = moveFrom.get(p.square);
    if (move) pieces.push({ ...p, square: move.to, code: move.piece, moved: true, fresh: false });
    else if (!gone.has(p.square)) pieces.push(p.moved || p.fresh ? { ...p, moved: false, fresh: false } : p);
    else if (p.square !== dropped) ghosts.push({ id: nextId++, square: p.square, code: p.code, covered: targets.has(p.square) });
  }
  for (const a of diff.added) pieces.push({ id: nextId++, square: a.square, code: a.piece, moved: false, fresh: true });
  // Whoever was to move goes first.
  const first = track.fen.split(' ')[1];
  const moves = [...diff.moves].sort((a, b) => Number(b.piece[0] === first) - Number(a.piece[0] === first));
  // After more than a move and its reply, the changes no longer tell which piece went where.
  const far = Math.abs(pliesOf(fen) - pliesOf(track.fen)) > 2;
  return { fen, placement, pieces, ghosts, nextId, news: describe({ ...diff, moves, jump: diff.jump || far }) };
}

/** Drops finished effects. */
export function settle(track: Track): Track {
  return {
    ...track,
    ghosts: [],
    pieces: track.pieces.map((p) => (p.moved || p.fresh ? { ...p, moved: false, fresh: false } : p)),
  };
}

/** Half-moves played before this position. Not a number when the FEN doesn't say. */
function pliesOf(fen: string): number {
  const parts = fen.split(' ');
  return Number(parts[5]) * 2 + (parts[1] === 'b' ? 1 : 0);
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function describe(diff: PositionDiff): string {
  if (diff.jump) return 'New position.';
  return diff.moves
    .filter((m) => !(m.piece[1] === 'R' && diff.moves.some((k) => isCastling(k) && k.piece[0] === m.piece[0])))
    .map((m) => {
      if (isCastling(m)) return `${m.piece[0] === 'w' ? 'White' : 'Black'} castles ${m.to[0] === 'g' ? 'kingside' : 'queenside'}.`;
      const taken = diff.removed.find((r) => r.square === m.to)
        ?? (m.piece[1] === 'P' && m.from[0] !== m.to[0] ? diff.removed.find((r) => r.piece[1] === 'P' && r.square[0] === m.to[0]) : undefined);
      const promotes = m.was?.[1] === 'P' ? `, promotes to ${kindName(m.piece)}` : '';
      return `${capital(pieceName(m.was ?? m.piece))} ${m.from} to ${m.to}${taken ? `, takes ${kindName(taken.piece)}` : ''}${promotes}.`;
    })
    .join(' ');
}

const isCastling = (m: { from: Square; to: Square; piece: PieceCode }) =>
  m.piece[1] === 'K' && /^e[18]$/.test(m.from) && /^[cg][18]$/.test(m.to);
