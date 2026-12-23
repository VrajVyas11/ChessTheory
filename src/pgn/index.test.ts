import { describe, expect, it } from 'vitest';
import { parsePgn, gamesToRepertoire, guessColor, writePgn, linePgn, type PgnMove } from './index';
import { addLine, createRepertoire } from '../domain/tree';

const meta = { id: 'test', name: 'My opening', color: 'black' as const };
const main = (moves: PgnMove[]) => { const out: string[] = []; for (let m = moves[0]; m; m = m.children[0]) out.push(m.san); return out; };
const clean = (moves: PgnMove[]): unknown => moves.map(m => ({ uci: m.uci, comment: m.comment, nags: m.nags, arrows: m.shapes?.arrows ?? [], marks: m.shapes?.marks ?? [], children: clean(m.children) }));
describe('real-world PGN', () => {
  it('recovers the next game after an unclosed variation', () => {
    const parsed = parsePgn('1.e4 (1.d4 d5 *\n[Event "Next"]\n1.c4 e5 *');
    expect(parsed.problems).toHaveLength(1);
    expect(parsed.games).toHaveLength(2);
    expect(parsed.games[1]!.headers.Event).toBe('Next');
    expect(main(parsed.games[1]!.root)).toEqual(['c4', 'e5']);
  });
  it('does not import moves from an invalid start, even inside variations', () => {
    const { games, problems } = parsePgn('[FEN "bad"] e4 (d4 d5) * [FEN ""] c4 *');
    expect(problems).toHaveLength(2);
    expect(games.map(g => g.root)).toEqual([[], []]);
  });
  it('keeps moves when chess.js normalises the starting FEN', () => {
    const parsed = parsePgn('[FEN "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -"] 1. e4 *');
    expect(parsed.problems).toEqual([]);
    expect(main(parsed.games[0]!.root)).toEqual(['e4']);
  });
  it('reads headers, escaped strings, nested variations and study annotations', () => {
    const { games, problems } = parsePgn('\uFEFF[Event "Study \\"A\\" \\\\ chapter"]\r\n{Intro}\r\n% ignored\r\n1.e4!$14 {King pawn [%cal Gd2d4,Rf3e5,Ba1h8,Yh7h5,Ua2a4] [%csl Re4] [%clk 0:03:00] [%eval 0.2]} (1.d4 d5 (1...Nf6) 2.c4) e5 ; reply\r\n2.Nf3 Nc6 3.Bc4 Nf6 4.0-0 *');
    expect(problems).toEqual([]); expect(games).toHaveLength(1);
    const g = games[0]!; expect(g.intro).toBe('Intro'); expect(g.headers.Event).toBe('Study "A" \\ chapter');
    expect(main(g.root)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'O-O']);
    expect(g.root[0]!.nags).toEqual([1, 14]); expect(g.root[0]!.comment).toBe('King pawn');
    expect(g.root[0]!.shapes!.arrows.map(a => a.tone)).toEqual(['good', 'bad', 'plan', 'threat', 'user']);
    expect(g.root[1]!.children.map(m => m.san)).toEqual(['d5', 'Nf6']);
  });
  it('preserves legal prefixes and recovers sibling variations and later games', () => {
    const p = parsePgn('1. e4 e5\n2. Nf3 illegal ignored (2... Nc6 3. Bc4) 3. d4 *\n[Event "next"]\n1. d4 d5 *');
    expect(p.problems).toHaveLength(1); expect(p.problems[0]).toMatchObject({ game: 1, line: 2 });
    expect(main(p.games[0]!.root)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
    expect(p.games[0]!.root[0]!.children[0]!.children[0]!.children[0]!.san).toBe('Nc6');
    expect(main(p.games[1]!.root)).toEqual(['d4', 'd5']);
  });
  it('recovers an illegal variation without damaging the main line', () => {
    const p = parsePgn('e4 (d4 e5 Qh5 (Nf3 Nc6)) e5 Nf3 *');
    expect(p.problems).toHaveLength(1); expect(main(p.games[0]!.root)).toEqual(['e4', 'e5', 'Nf3']);
  });
  it.each(['--', 'Z0', '0000'])('reports null move %s and keeps earlier moves', nullMove => {
    const p = parsePgn(`1.e4 ${nullMove} 2.Nf3 * 1.d4 d5 *`);
    expect(p.problems[0]!.message).toContain('skips a turn'); expect(main(p.games[0]!.root)).toEqual(['e4']); expect(p.games).toHaveLength(2);
  });
  it('handles custom black-to-move starts, malformed FEN and missing brackets without throwing', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 12';
    const p = parsePgn(`[SetUp "1"]\n[FEN "${fen}"]\n12... e5 13.Nf3 (13.Bc4`);
    expect(main(p.games[0]!.root)).toEqual(['e5', 'Nf3']); expect(p.problems).toHaveLength(1);
    expect(parsePgn('[FEN "bad"] e4 *').problems).toHaveLength(1);
    expect(parsePgn('')).toEqual({ games: [], problems: [] });
  });
  it('does not recurse for a long legal line', () => {
    const p = parsePgn('Nf3 Nf6 Ng1 Ng8 '.repeat(1500) + '*');
    expect(p.problems).toEqual([]); expect(main(p.games[0]!.root)).toHaveLength(6000);
    const rep = gamesToRepertoire(p.games, meta); expect(Object.keys(rep.nodes)).toHaveLength(6001);
    expect(parsePgn(writePgn(rep)).problems).toEqual([]);
  }, 30000);
  it('parses a 5 MB annotated study with bounded repeated-position work', () => {
    const note = 'Develop the pieces, keep the central pawns supported and check which pawn breaks the position allows. ';
    const game = `[Event "Opening chapter"]\n1. e4 {${note}} e5 {${note}} 2. Nf3 {${note}} Nc6 {${note}} 3. Bb5 {${note}} a6 {${note}} *\n`;
    const count = Math.ceil(5 * 1024 * 1024 / game.length);
    const p = parsePgn(game.repeat(count));
    expect(p.problems).toEqual([]); expect(p.games).toHaveLength(count); expect(main(p.games.at(-1)!.root)).toHaveLength(6);
  }, 30000);
});
describe('repertoire import and export', () => {
  it('uses the first game’s move numbers on a branch imported with different counters', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 12';
    const games = parsePgn('1.e4 e5 *\n[FEN "' + fen + '"] 12.d4 d5 *').games;
    const rep = gamesToRepertoire(games, meta);
    expect(writePgn(rep)).toContain('1. d4 1... d5');
    expect(Object.values(rep.nodes).find(n => n.san === 'd5')!.fen).toMatch(/ 0 2$/);
  });
  it('copies annotations along the selected line without other variations', () => {
    const rep = gamesToRepertoire(parsePgn('{Start} e4 $1 {Idea} e5 (c5 $14 {[%cal Gg1f3]}) *').games, meta);
    const tip = Object.values(rep.nodes).find(n => n.san === 'c5')!;
    const copy = parsePgn(linePgn(rep, tip.id)).games[0]!;
    expect(copy.intro).toBe('Start');
    expect(copy.root[0]).toMatchObject({ comment: 'Idea', nags: [1] });
    expect(copy.root[0]!.children).toMatchObject([{ san: 'c5', nags: [14], shapes: { arrows: [{ from: 'g1', to: 'f3' }] } }]);
  });
  it('preserves comment paragraphs and long notes through a PGN round trip', () => {
    const long = 'Look for forcing moves before deciding. '.repeat(4).trim();
    const input = '{First paragraph.\n\nSecond paragraph.} e4 $1 {' + long + '} {Another idea.} e5 (c5 $14 {Alternative.}) *';
    const game = parsePgn(input).games[0]!;
    const round = parsePgn(writePgn(gamesToRepertoire([game], meta))).games[0]!;
    expect(round.intro).toBe(game.intro);
    expect(clean(round.root)).toEqual(clean(game.root));
  });
  it('merges annotations, chapters and shared moves, reporting incompatible starts', () => {
    const games = parsePgn('[Event "One"] e4 {a} e5 * [ChapterName "Two"] e4 {a} {b} $1 c5 [%bad] *').games;
    // The unreadable token is a reported branch error, not a reason to lose notes.
    const rep = gamesToRepertoire(games, meta), move = rep.nodes[rep.nodes.root!.children[0]!]!;
    expect(move.comment).toBe('a\n\nb'); expect(move.custom).toBe(true); expect(rep.chapters.map(c => c.name)).toEqual(['One', 'Two']);
    const mismatch = parsePgn('[FEN "4k3/8/8/8/8/8/8/4K3 w - - 0 1"] Kd2 *').games;
    expect(gamesToRepertoire([...games, ...mismatch], meta).description).toContain('skipped');
  });
  it('infers the side with one reply across merged games', () => {
    expect(guessColor(parsePgn('e4 e5 * d4 d5 *').games)).toBe('black');
    expect(guessColor(parsePgn('e4 e5 * e4 c5 *').games)).toBe('white');
  });
  it.each([
    '{Start [%cal Gd2d4] [%csl Be4]} e4 {note} e5 (c5 Nf3 (Nc3)) Nf3 Nc6 (Nf6) *',
    'Nf3 d5 g3 Nf6 Bg2 * g3 d5 Nf3 Nf6 Bg2 *',
    '[FEN "4k2r/8/8/8/8/8/8/R3K3 b Qk - 0 20"] 20...O-O 21.O-O-O *',
    'd4 $1 {[%cal Gd2d4] [%csl Bd4]} d5 (Nf6) c4 *',
  ])('round-trips complete variation trees: %s', text => {
    const parsed = parsePgn(text); expect(parsed.problems).toEqual([]);
    const rep = gamesToRepertoire(parsed.games, meta), exported = writePgn(rep), round = parsePgn(exported);
    expect(round.problems).toEqual([]); expect(exported.split('\n').filter(l => l.startsWith('['))).toHaveLength(rep.nodes.root!.fen.includes(' w KQkq ') ? 7 : 9);
    expect(clean(round.games[0]!.root)).toEqual(clean(parsePgn(writePgn(gamesToRepertoire(round.games, meta))).games[0]!.root));
    expect(Object.keys(gamesToRepertoire(round.games, meta).nodes).length).toBe(Object.keys(rep.nodes).length);
    const roundRep = gamesToRepertoire(round.games, meta);
    const snapshot = (r: typeof rep) => Object.values(r.nodes).map(n => ({ id: n.id, children: n.children, fen: n.fen, san: n.san, comment: n.comment?.replace(/\s+/g, ' '), nags: n.nags ?? [], arrows: n.shapes?.arrows ?? [], marks: n.shapes?.marks ?? [] })).sort((a, b) => a.id.localeCompare(b.id));
    expect(snapshot(roundRep)).toEqual(snapshot(rep));
  });
  it('exports transposition leaves as leaves and honours levels and subtree starts', () => {
    let rep = createRepertoire(meta); const a = addLine(rep, 'root', ['Nf3', 'd5', 'g3']); rep = a.rep;
    const b = addLine(rep, 'root', ['g3', 'd5', 'Nf3']); rep = b.rep; rep.nodes[b.id]!.transposesTo = a.id;
    expect(parsePgn(writePgn(rep)).problems).toEqual([]);
    expect(linePgn(rep, b.id)).toBe('1. g3 1... d5 2. Nf3');
    rep.nodes[b.id]!.level = 3;
    expect(writePgn(rep, { maxLevel: 1 })).not.toContain('2. Nf3');
    const sub = parsePgn(writePgn(rep, { fromNodeId: a.id })); expect(sub.games[0]!.startFen).toBe(rep.nodes[a.id]!.fen);
  });
});
