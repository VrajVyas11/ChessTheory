import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { explainMove } from './explain';
import { START_FEN } from './chess';
const position = (...sans: string[]) => { const c = new Chess(); sans.forEach(s => c.move(s)); return c.fen(); };
const words = (fen: string, move: string) => { const e = explainMove(fen, move); return `${e?.headline} ${e?.points.join(' ')}`; };
describe('factual move explanations', () => {
  it('returns null for invalid input and quiet moves without a useful fact', () => {
    expect(explainMove('bad', 'e4')).toBeNull(); expect(explainMove(START_FEN, 'e5')).toBeNull();
  });
  it('explains central pawns and development in real openings', () => {
    expect(words(START_FEN, 'e4')).toContain('central square');
    expect(words(position('e4', 'e5'), 'Nf3')).toContain('knight');
  });
  it('prioritises mate and check with the checking piece and square', () => {
    expect(explainMove(position('f3', 'e5', 'g4'), 'Qh4#')?.headline).toBe('Checkmate');
    expect(words(position('e4', 'e5', 'Bc4', 'Nc6'), 'Bxf7+')).toContain('bishop on f7');
  });
  it('describes castling and the rook destination', () => {
    expect(words(position('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'), 'O-O')).toContain('rook joins it on f1');
  });
  it('identifies a fianchetto without claiming the diagonal is clear', () => {
    const text = words(position('g3', 'd5'), 'Bg2'); expect(text).toContain('a8–h1');
    expect(words(position('g3', 'd5', 'Nf3', 'Nf6'), 'Bg2')).toContain('knight on f3 currently blocks');
  });
  it('uses legal exchanges to distinguish a free pawn, equal trade, and losing capture', () => {
    expect(words('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'exd5')).toContain('gain of 1 pawn');
    expect(words('4k3/8/2p5/3p4/4P3/8/8/4K3 w - - 0 1', 'exd5')).toContain('balance the material');
    expect(words('4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', 'Qxd5')).toContain('cost 8 pawns');
  });
  it('does not count a pinned pawn as a recapturing defender', () => {
    const fen = '4k3/4p3/3p4/8/8/8/8/3QR1K1 w - - 0 1';
    expect(words(fen, 'Qxd6')).toContain('no immediate legal recapture');
    expect(words(fen, 'Qxd6')).toContain('gain of 1 pawn');
  });
  it('finds a safe knight fork and rejects an apparent fork that loses the knight', () => {
    const safe = '4k3/8/2r3q1/8/8/5N2/8/4K3 w - - 0 1';
    expect(words(safe, 'Ne5')).toContain('A fork');
    const unsafe = '4k3/8/2rp2q1/8/8/5N2/8/4K3 w - - 0 1';
    expect(words(unsafe, 'Ne5')).not.toContain('A fork');
  });
  it('does not call an equally valued, protected target undefended', () => {
    expect(words('4k3/1p6/2p5/8/8/5N2/8/4K3 w - - 0 1', 'Ne5')).not.toContain('no legal defender');
  });
  it('recognises a new absolute pin', () => {
    expect(words('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'Bb5')).toContain('pins the knight on c6');
  });
  it('recognises a centre challenge and a passed pawn', () => {
    expect(words(position('e4', 'c5', 'Nf3', 'd6', 'd4'), 'cxd4')).toContain('capture');
    expect(words(position('e4'), 'd5')).toContain('challenges the pawn on e4');
    expect(words('4k3/8/8/4P3/8/8/8/4K3 w - - 0 1', 'e6')).toContain('No enemy pawn remains ahead');
  });
  it('reports lost castling rights and retreat from a real attack', () => {
    expect(words('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'Rh2')).toContain('gives up castling');
    expect(words('4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 12', 'Nc3')).toContain('where it was attacked');
  });
  it('explains a discovered attack, a new defender and a skewer', () => {
    expect(words('4k3/8/7q/8/8/8/3P4/2B1K3 w - - 0 12', 'd3')).toContain('discovered attack');
    expect(words('4k3/8/8/8/r3N3/8/8/1N2K3 w - - 0 12', 'b1c3')).toContain('now defends the knight on e4');
    expect(words('7k/1r6/8/8/8/1q6/3N4/R3K3 w - - 0 12', 'Rb1')).toContain('lines up the queen on b3 with the rook on b7');
  });
  it('describes opened files and newly blocked diagonals', () => {
    expect(words('4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 12', 'exd5')).toContain('e-file without any pawns');
    expect(words('4k3/8/8/8/8/8/2B2N2/4K3 w - - 0 12', 'Nd3')).toContain('blocks a diagonal');
    expect(words('4k3/8/7q/8/8/8/3P4/2B1K3 w - - 0 12', 'd3')).toContain('clears a diagonal');
  });
  it('handles en passant, promotions, determinism and bounded output', () => {
    expect(words('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'exd6')).toContain('en passant');
    expect(words('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a8=Q+')).toContain('becomes a queen');
    const a = explainMove(START_FEN, 'e4'); expect(a).toEqual(explainMove(START_FEN, 'e4'));
    expect(a!.points.length).toBeLessThanOrEqual(4); expect(a!.shapes.arrows.length + a!.shapes.marks.length).toBeLessThanOrEqual(4);
  });
});
