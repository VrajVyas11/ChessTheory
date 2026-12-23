import { play, START_FEN } from '@/domain/chess';
import { diffPositions, fromXY, parsePlacement, toXY } from './position';
import { advance, startTrack } from './track';

const diff = (a: string, b: string) => diffPositions(parsePlacement(a), parsePlacement(b));
const after = (fen: string, ...moves: string[]) => moves.reduce((f, m) => play(f, m)!.fen, fen);
const pairs = (d: ReturnType<typeof diff>) => d.moves.map((m) => m.from + m.to).sort();

describe('diffPositions', () => {
  it('finds a plain move, forwards and backwards', () => {
    const next = after(START_FEN, 'e4');
    expect(diff(START_FEN, next)).toEqual({ moves: [{ from: 'e2', to: 'e4', piece: 'wP' }], removed: [], added: [], jump: false });
    expect(pairs(diff(next, START_FEN))).toEqual(['e4e2']);
  });

  it('treats equal positions as no change', () => {
    expect(diff(START_FEN, START_FEN)).toEqual({ moves: [], removed: [], added: [], jump: false });
  });

  it('reports a capture and gives the piece back when undone', () => {
    const a = after(START_FEN, 'e4', 'd5');
    const b = after(a, 'exd5');
    expect(diff(a, b)).toMatchObject({ moves: [{ from: 'e4', to: 'd5' }], removed: [{ square: 'd5', piece: 'bP' }], added: [] });
    expect(diff(b, a)).toMatchObject({ moves: [{ from: 'd5', to: 'e4' }], removed: [], added: [{ square: 'd5', piece: 'bP' }] });
  });

  it('moves king and rook when castling', () => {
    const a = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    expect(pairs(diff(a, after(a, 'O-O')))).toEqual(['e1g1', 'h1f1']);
    expect(pairs(diff(a, after(a, 'O-O-O', 'O-O')))).toEqual(['a1d1', 'e1c1', 'e8g8', 'h8f8']);
  });

  it('removes the passed pawn in en passant', () => {
    const a = after(START_FEN, 'e4', 'a6', 'e5', 'd5');
    expect(diff(a, after(a, 'exd6'))).toMatchObject({ moves: [{ from: 'e5', to: 'd6' }], removed: [{ square: 'd5', piece: 'bP' }] });
  });

  it('turns a pawn into the promoted piece and back', () => {
    const a = '3r1k2/2P5/8/8/8/8/8/K7 w - - 0 1';
    const b = after(a, 'c7d8q');
    expect(diff(a, b)).toMatchObject({ moves: [{ from: 'c7', to: 'd8', piece: 'wQ', was: 'wP' }], removed: [{ square: 'd8', piece: 'bR' }] });
    expect(diff(b, a).moves).toEqual([{ from: 'd8', to: 'c7', piece: 'wP', was: 'wQ' }]);
  });

  it('calls an unrelated position a jump instead of moving everything', () => {
    const d = diff(START_FEN, 'r1bq1rk1/pp2bppp/2n1pn2/3p4/3P4/2NBPN2/PP3PPP/R1BQ1RK1 w - - 0 1');
    expect(d.jump).toBe(true);
    expect(d.moves).toEqual([]);
  });
});

describe('squares and screen positions', () => {
  it('maps both ways for both orientations', () => {
    expect(toXY('a8', 'white')).toEqual({ x: 0, y: 0 });
    expect(toXY('a8', 'black')).toEqual({ x: 7, y: 7 });
    for (const o of ['white', 'black'] as const) {
      for (const sq of ['a1', 'e4', 'h8', 'c6']) { const { x, y } = toXY(sq, o); expect(fromXY(x, y, o)).toBe(sq); }
    }
    expect(fromXY(8, 0, 'white')).toBeNull();
  });

  it('survives a broken FEN', () => {
    expect(parsePlacement('').size).toBe(0);
    expect(() => parsePlacement('zzz/99/PPPPPPPPPPPP')).not.toThrow();
  });
});

describe('advance', () => {
  it('keeps the identity of a piece and describes the change', () => {
    const start = startTrack(START_FEN);
    const next = advance(start, after(START_FEN, 'Nf3'), null);
    expect(next.pieces.find((p) => p.square === 'f3')!.id).toBe(start.pieces.find((p) => p.square === 'g1')!.id);
    expect(next.news).toBe('White knight g1 to f3.');
  });

  it('fades a captured piece, except under a piece the user dropped', () => {
    const a = after(START_FEN, 'e4', 'd5');
    const b = after(a, 'exd5');
    expect(advance(startTrack(a), b, null).ghosts).toMatchObject([{ square: 'd5', code: 'bP', covered: true }]);
    expect(advance(startTrack(a), b, 'd5').ghosts).toEqual([]);
  });

  it('describes a move and its reply, but not a longer jump, where it could only guess', () => {
    const news = (...moves: string[]) => advance(startTrack(START_FEN), after(START_FEN, ...moves), null).news;
    expect(news('e4', 'e5')).toBe('White pawn e2 to e4. Black pawn e7 to e5.');
    expect(news('d4', 'e5', 'dxe5')).toBe('New position.');
  });

  it('names castling, en passant and promotion', () => {
    const say = (fen: string, move: string) => advance(startTrack(fen), after(fen, move), null).news;
    expect(say('4k2r/8/8/8/8/8/8/4K3 b k - 0 1', 'O-O')).toBe('Black castles kingside.');
    expect(say(after(START_FEN, 'e4', 'a6', 'e5', 'd5'), 'exd6')).toBe('White pawn e5 to d6, takes pawn.');
    expect(say('3r1k2/2P5/8/8/8/8/8/K7 w - - 0 1', 'c7d8n')).toBe('White pawn c7 to d8, takes rook, promotes to knight.');
  });
});
