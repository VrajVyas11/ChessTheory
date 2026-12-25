import { Chess, type Move, type Color as ChessColor, type PieceSymbol, type Square } from 'chess.js';
import { play } from './chess';
import type { Shapes } from './types';

export interface Explanation { headline: string; points: string[]; shapes: Shapes }
const names: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const value: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const other = (c: ChessColor): ChessColor => c === 'w' ? 'b' : 'w';
const square = (f: number, r: number): Square => `${'abcdefgh'[f]}${r + 1}` as Square;
const coords = (s: string): [number, number] => [s.charCodeAt(0) - 97, Number(s[1]) - 1];
function forSide(fen: string, side: ChessColor): Chess {
  const fields = fen.split(' ');
  if (fields[1] !== side) { fields[1] = side; fields[3] = '-'; }
  return new Chess(fields.join(' '));
}
function captures(fen: string, side: ChessColor): Move[] {
  const board = forSide(fen, side);
  // A hypothetical turn cannot start by capturing a king.
  if (board.board().flat().some(p => p?.type === 'k' && p.color !== side && board.isAttacked(p.square, side))) return [];
  return board.moves({ verbose: true }).filter(m => m.captured);
}
/** Small, legal static exchange search. Each player can stop exchanging on the square. */
function exchange(fen: string, target: Square, depth = 0, budget = { left: 100 }): number {
  if (depth >= 6 || --budget.left <= 0) return 0;
  const board = new Chess(fen);
  let best = 0;
  const options = board.moves({ verbose: true }).filter(m => m.to === target && m.captured).sort((a, b) => value[a.piece] - value[b.piece]);
  for (const m of options) {
    if (budget.left <= 0) break;
    board.move(m);
    const gain = value[m.captured!] + (m.promotion ? value[m.promotion] - 1 : 0) - exchange(board.fen(), target, depth + 1, budget);
    board.undo(); best = Math.max(best, gain);
  }
  return best;
}
function captureGain(fen: string, move: Move): number {
  const board = forSide(fen, move.color);
  board.move({ from: move.from, to: move.to, promotion: move.promotion });
  return value[move.captured!] + (move.promotion ? value[move.promotion] - 1 : 0) - exchange(board.fen(), move.to);
}
/** Is this a legal defender, including the restriction on pinned pieces? */
function defends(fen: string, from: Square, to: Square, side: ChessColor): boolean {
  const b = forSide(fen, side), target = b.get(to);
  if (!target || target.type === 'k') return false;
  b.remove(to); b.put({ type: 'p', color: other(side) }, to);
  return b.moves({ square: from, verbose: true }).some(m => m.to === to);
}

/** Conservative board facts, ordered by tactical urgency. No engine evaluation or move ranking. */
export function explainMove(fenBefore: string, input: string): Explanation | null {
  const played = play(fenBefore, input);
  if (!played) return null;
  try {
    const before = new Chess(fenBefore), after = new Chess(played.fen), m = played.move;
    const side = m.color, enemy = other(side), piece = names[m.promotion ?? m.piece];
    const label = `the ${piece} on ${m.to}`;
    const shapes: Shapes = { arrows: [], marks: [] };
    const facts: { title: string; text: string; arrows?: [string, string][] }[] = [];
    const add = (title: string, text: string, arrows?: [string, string][]) => facts.push({ title, text, arrows });
    if (after.isCheckmate()) add('Checkmate', `The king is in check and has no legal escape.`, [[m.from, m.to]]);
    else if (after.isCheck()) {
      const king = after.board().flat().find(p => p?.type === 'k' && p.color === enemy)!;
      const checking = after.attackers(king.square, side);
      add('Check', `${checking.length > 1 ? 'Two pieces attack' : 'The ' + names[after.get(checking[0]!)!.type] + ' on ' + checking[0] + ' attacks'} the king on ${king.square}.`, checking.map(s => [s, king.square]));
    }
    if (m.captured) {
      const net = value[m.captured] + (m.promotion ? value[m.promotion] - 1 : 0) - exchange(played.fen, m.to);
      const recapture = after.moves({ verbose: true }).some(reply => reply.to === m.to && reply.captured);
      add('A capture', `${label[0]!.toUpperCase() + label.slice(1)} captures ${m.captured === 'p' ? 'a pawn' : 'the ' + names[m.captured]}${m.flags.includes('e') ? ' en passant' : ''}. ${recapture ? 'It can be recaptured.' : 'There is no immediate legal recapture.'} ${net > 0 ? `Exchanges on ${m.to} leave a material gain of ${net} pawn${net === 1 ? '' : 's'}.` : net === 0 ? `Exchanges on ${m.to} balance the material.` : `Exchanges on ${m.to} can cost ${-net} pawn${net === -1 ? '' : 's'} of material.`}`, [[m.from, m.to]]);
    }
    if (m.promotion) add('A pawn promotes', `The pawn becomes a ${names[m.promotion]} on ${m.to}.`, [[m.from, m.to]]);
    const enemyCaptures = captures(played.fen, enemy);
    const unsafe = enemyCaptures.some(c => c.to === m.to && captureGain(played.fen, c) >= 0);
    const ownCaptures = after.isCheck() ? [] : captures(played.fen, side);
    const attacks = ownCaptures.filter(c => c.from === m.to && captureGain(played.fen, c) > 0);
    const targets = [...new Map(attacks.map(c => [c.to, c])).values()];
    if (!unsafe && targets.length >= 2) {
      add('A fork', `${label[0]!.toUpperCase() + label.slice(1)} attacks ${targets.slice(0, 2).map(c => `the ${names[c.captured!]} on ${c.to}`).join(' and ')}.`, targets.slice(0, 2).map(c => [m.to, c.to]));
    } else if (!unsafe && targets.length) {
      const c = targets.sort((a, b) => value[b.captured!] - value[a.captured!])[0]!;
      const defended = after.attackers(c.to, enemy).filter(s => s !== c.to).some(s => defends(played.fen, s, c.to, enemy));
      if (!defended || value[c.captured!] > value[m.promotion ?? m.piece]) add('An attack', `${label[0]!.toUpperCase() + label.slice(1)} attacks the ${names[c.captured!]} on ${c.to}${!defended ? ', which has no legal defender' : ', a more valuable piece'}.`, [[m.to, c.to]]);
    }
    // Sliding alignments, including attacks uncovered by the moving piece.
    const sliders = after.board().flat().filter(p => p?.color === side && /[brq]/.test(p.type));
    for (const slider of sliders) {
      if (!slider) continue;
      const [f, r] = coords(slider.square);
      for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        if (slider.type === 'b' && (!df || !dr) || slider.type === 'r' && df && dr) continue;
        const hit: { square: Square; type: PieceSymbol; color: ChessColor }[] = [];
        for (let x = f + df!, y = r + dr!; x >= 0 && x < 8 && y >= 0 && y < 8; x += df!, y += dr!) { const s = square(x, y), p = after.get(s); if (p) { hit.push({ ...p, square: s }); if (hit.length === 2) break; } }
        const a = hit[0], b = hit[1];
        if (!a || !b || a.color !== enemy || b.color !== enemy) continue;
        // Only describe alignments created by this move.
        const unchanged = slider.square !== m.to && before.get(a.square)?.type === a.type && ![m.from, m.to].some(s => { const [x, y] = coords(s); return (x - f) * dr! === (y - r) * df!; });
        if (unchanged) continue;
        if (b.type === 'k' && a.type !== 'k') add('A pin', `The ${names[slider.type]} on ${slider.square} pins the ${names[a.type]} on ${a.square} to the king on ${b.square}.`, [[slider.square, b.square]]);
        else if (a.type === 'k' || value[a.type] > value[b.type] && slider.square === m.to && !unsafe) add('A skewer', `The ${names[slider.type]} on ${slider.square} lines up the ${names[a.type]} on ${a.square} with the ${names[b.type]} on ${b.square} behind it.`, [[slider.square, b.square]]);
      }
    }
    const oldCaptures = captures(fenBefore, side);
    for (const c of ownCaptures) {
      if (c.from !== m.to && !oldCaptures.some(old => old.from === c.from && old.to === c.to) && captureGain(played.fen, c) > 0) { add('A discovered attack', `Moving away opens an attack by the ${names[c.piece]} on ${c.from} against the ${names[c.captured!]} on ${c.to}.`, [[c.from, c.to]]); break; }
    }
    const oldThreats = captures(fenBefore, enemy);
    for (const threat of oldThreats) {
      if (threat.to === m.from || after.get(threat.to)?.color !== side) continue;
      if (defends(played.fen, m.to, threat.to, side) && !defends(fenBefore, m.from, threat.to, side)) { add('Defending a piece', `${label[0]!.toUpperCase() + label.slice(1)} now defends the ${names[threat.captured!]} on ${threat.to}, which was under attack.`, [[m.to, threat.to]]); break; }
    }
    if (oldThreats.some(t => t.to === m.from && captureGain(fenBefore, t) > 0) && !unsafe) add('Leaving an attack', `The ${piece} leaves ${m.from}, where it was attacked, and reaches ${m.to}.`, [[m.from, m.to]]);
    if (m.isKingsideCastle() || m.isQueensideCastle()) add('Castling', `The king moves to ${m.to} and the rook joins it on ${m.isKingsideCastle() ? 'f' : 'd'}${m.to[1]}.`, [[m.from, m.to]]);
    if (m.piece === 'b' && ['b2', 'g2', 'b7', 'g7'].includes(m.to) && ['c1', 'f1', 'c8', 'f8'].includes(m.from)) {
      const diag = m.to === 'g2' || m.to === 'b7' ? 'a8–h1' : 'a1–h8';
      const [f, r] = coords(m.to), df = f === 6 ? -1 : 1, dr = side === 'w' ? 1 : -1;
      const next = square(f + df, r + dr);
      add('A fianchetto', `The bishop develops to ${m.to} on the ${diag} long diagonal.${after.get(next) ? ` The ${names[after.get(next)!.type]} on ${next} currently blocks its path.` : ''}`, [[m.from, m.to]]);
    } else if (/[nb]/.test(m.piece) && (side === 'w' ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8']).includes(m.from) && Number(fenBefore.split(' ')[5]) <= 12) add('Developing a piece', `The ${piece} leaves its starting square and develops to ${m.to}.`, [[m.from, m.to]]);
    if (m.piece === 'p') {
      const [f, r] = coords(m.to), direction = side === 'w' ? 1 : -1;
      const passed = !after.board().flat().some(p => p?.type === 'p' && p.color === enemy && Math.abs(coords(p.square)[0] - f) <= 1 && (coords(p.square)[1] - r) * direction > 0);
      if (passed) add('A passed pawn', `No enemy pawn remains ahead of the pawn on ${m.to} on its file or either neighbouring file.`, [[m.from, m.to]]);
      const central = ['d4', 'e4', 'd5', 'e5'].includes(m.to);
      const challenges = [-1, 1].map(df => square(f + df, r + direction)).filter(s => /^[a-h][1-8]$/.test(s)).filter(s => after.get(s)?.type === 'p' && after.get(s)?.color === enemy && /^[c-f][4-5]$/.test(s));
      if (challenges.length) add('Challenging the centre', `The pawn on ${m.to} challenges ${challenges.map(s => `the pawn on ${s}`).join(' and ')}.`, challenges.map(s => [m.to, s]));
      else if (central) add('Claiming the centre', `The pawn on ${m.to} occupies a central square.`, [[m.from, m.to]]);
      // A pawn storm requires nearby support and the enemy king on that wing.
      const king = after.board().flat().find(p => p?.type === 'k' && p.color === enemy);
      const advanced = side === 'w' ? r >= 3 : r <= 4;
      if (king && advanced && Math.abs(coords(king.square)[0] - f) <= 1 && (f <= 2 || f >= 5) && after.board().flat().some(p => p?.type === 'p' && p.color === side && p.square !== m.to && Math.abs(coords(p.square)[0] - f) === 1 && Math.abs(coords(p.square)[1] - r) <= 1)) add('Pawns on the king’s wing', `The pawn advances to ${m.to} beside a friendly pawn, on the wing occupied by the king on ${king.square}.`, [[m.from, m.to]]);
      const oldFile = coords(m.from)[0];
      const pawnsOnFile = (board: Chess, file: number) => board.board().flat().filter(p => p?.type === 'p' && coords(p.square)[0] === file).length;
      // No arrow along the file: with a piece on it, that would look like a move that jumps.
      if (oldFile !== f && pawnsOnFile(before, oldFile) && !pawnsOnFile(after, oldFile)) add('An open file', `The capture leaves the ${m.from[0]}-file without any pawns.`, [[m.from, m.to]]);
      if (oldFile !== f && !pawnsOnFile(before, f) && pawnsOnFile(after, f)) add('Closing an open file', `The pawn on ${m.to} now blocks the previously open ${m.to[0]}-file.`, [[m.from, m.to]]);
      const blocked = after.get(square(f, r + direction));
      if (blocked?.type === 'p' && blocked.color === enemy) add('Locking the pawns', `The pawns on ${m.to} and ${square(f, r + direction)} block one another's advance.`, [[m.to, square(f, r + direction)]]);
    }
    // New clear diagonals through the vacated square, excluding the mover itself.
    for (const slider of sliders) {
      if (!slider || slider.type === 'r' || slider.square === m.to) continue;
      const [f, r] = coords(slider.square), [x, y] = coords(m.from), df = Math.sign(x - f), dr = Math.sign(y - r);
      if (!df || Math.abs(x - f) !== Math.abs(y - r)) continue;
      let end = slider.square, crossed = false;
      for (let a = f + df, b = r + dr; a >= 0 && a < 8 && b >= 0 && b < 8; a += df, b += dr) { const s = square(a, b); if (after.get(s)) break; end = s; if (s === m.from) crossed = true; }
      if (crossed) { add('Opening a diagonal', `Leaving ${m.from} clears a diagonal for the ${names[slider.type]} on ${slider.square}.`, [[slider.square, end]]); break; }
    }
    if (!before.get(m.to)) for (const slider of sliders) {
      if (!slider || slider.type === 'r' || slider.square === m.to) continue;
      const [f, r] = coords(slider.square), [x, y] = coords(m.to), df = Math.sign(x - f), dr = Math.sign(y - r);
      if (!df || Math.abs(x - f) !== Math.abs(y - r)) continue;
      let clear = true;
      for (let a = f + df, b = r + dr; a !== x; a += df, b += dr) if (before.get(square(a, b))) { clear = false; break; }
      if (clear) { add('Blocking a diagonal', `The ${piece} on ${m.to} now blocks a diagonal of the ${names[slider.type]} on ${slider.square}.`, [[slider.square, m.to]]); break; }
    }
    if (!m.isKingsideCastle() && !m.isQueensideCastle() && /[kr]/.test(m.piece)) {
      const rights = (fen: string) => fen.split(' ')[2]!.replace(side === 'w' ? /[kq-]/g : /[KQ-]/g, '');
      if (rights(fenBefore).length > rights(played.fen).length) add('Castling rights change', m.piece === 'k' ? 'Moving the king gives up the remaining castling rights.' : `Moving the rook from ${m.from} gives up castling on that side.`, [[m.from, m.to]]);
    }
    // A FEN has no move history: never claim an exact move count for this piece.
    const startingMinors = before.board().flat().filter(p => p?.color === side && /[nb]/.test(p.type) && p.square[1] === (side === 'w' ? '1' : '8'));
    if (/[nbq]/.test(m.piece) && before.board().flat().filter(Boolean).length >= 24 && startingMinors.length && Number(fenBefore.split(' ')[5]) <= 8 && (side === 'w' ? !['b1', 'g1', 'c1', 'f1', 'd1'].includes(m.from) : !['b8', 'g8', 'c8', 'f8', 'd8'].includes(m.from))) add('Moving a developed piece', `The ${piece} moves from ${m.from} to ${m.to} while ${startingMinors.length === 1 ? 'a minor piece remains' : 'minor pieces remain'} on the back rank.`, [[m.from, m.to]]);
    if (!facts.length) return null;
    const selected = facts.slice(0, 4);
    for (const fact of selected) for (const [from, to] of fact.arrows ?? []) if (shapes.arrows.length < 4 && !shapes.arrows.some(a => a.from === from && a.to === to)) shapes.arrows.push({ from, to, tone: 'plan' });
    return { headline: selected[0]!.title, points: selected.map(f => f.text), shapes };
  } catch { return null; }
}
