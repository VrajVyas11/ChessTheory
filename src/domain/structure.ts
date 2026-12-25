import { BOOK, type Advice, type Structure, type Tips } from './structureBook';
import type { Color, Shapes, Square } from './types';

/**
 * Reads the pawn structure of a position and says what to do in it. Everything named in the advice is checked against the
 * position first, and what doesn't hold there is left out. Nothing here is worked out by an engine.
 */
export interface Tip { text: string; /** Where the pawn moves and pieces it names go. */ to: Square[] }
export interface Target { piece: 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen'; to: Square; /** The one that can go there in one move, or that stands there. */ from: Square | null }
export interface Guide {
  /** The same for every position with this structure on this side of it. */
  key: string;
  /** Null when the structure isn't a known one. The plans are then only facts read off the board. */
  name: string | null;
  about: string;
  plans: Tip[];
  /** Pawn moves that open the position. */
  breaks: Target[];
  pieces: Target[];
  avoid: string | null;
  trades: string | null;
  shapes: Shapes;
}

type Piece = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
type Wing = 'king' | 'queen' | 'centre';
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' } as const;
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 } as const;
const FILES = 'abcdefgh';

/** The pieces of one side, with the squares turned so that the structure's first side always plays up the board. */
export class Side {
  readonly men = new Map<Square, Piece>();
  private files = new Map<string, Square[]>();
  readonly up: 1 | -1;
  constructor(up: 1 | -1) { this.up = up; }
  put(s: Square, piece: Piece): void {
    this.men.set(s, piece);
    if (piece === 'p') this.files.set(s[0]!, [...this.onFile(s[0]!), s]);
  }
  all(piece: Piece): Square[] { return [...this.men].filter(([, p]) => p === piece).map(([s]) => s); }
  at(piece: Piece, ...squares: Square[]): boolean { return squares.some((s) => this.men.get(s) === piece); }
  /** Is there a bishop that travels on squares of this one's colour? */
  bishop(like: Square): boolean { return this.all('b').some((s) => dark(s) === dark(like)); }
  onFile(file: string): Square[] { return this.files.get(file) ?? []; }
  /** How far the pawns in the centre have come, all together. */
  get space(): number { return this.all('p').filter((s) => 'cdef'.includes(s[0]!)).reduce((sum, s) => sum + (this.up === 1 ? Number(s[1]) - 2 : 7 - Number(s[1])), 0); }
  wing(files: 'abcd' | 'efgh'): number { return this.all('p').filter((s) => files.includes(s[0]!)).length; }
  /** How many of this side's pawns attack a square. */
  guards(s: Square): number { return [-1, 1].filter((d) => this.at('p', shift(s, d, -this.up))).length; }
  get king(): Wing {
    const [king = 'e1'] = this.all('k');
    const back = this.up === 1 ? '12' : '78';
    if (!back.includes(king[1]!)) return 'centre';
    return 'gh'.includes(king[0]!) ? 'king' : 'abc'.includes(king[0]!) ? 'queen' : 'centre';
  }
  get worth(): number { return [...this.men.values()].reduce((sum, p) => sum + WORTH[p], 0); }
}

/** A position as one of the structure's two sides sees it. */
export interface View { my: Side; their: Side; queens: boolean }

const dark = (s: Square): boolean => (s.charCodeAt(0) + Number(s[1])) % 2 === 0;
const shift = (s: Square, files: number, ranks: number): Square => `${FILES[s.charCodeAt(0) - 97 + files] ?? '?'}${Number(s[1]) + ranks}`;
const mirror = (s: Square): Square => `${s[0]}${9 - Number(s[1])}`;

interface Position { a: Side; b: Side; /** Whether the first side is really Black, so that squares have to be turned back. */ turned: boolean }

function read(fen: string, first: Color): Position {
  const turned = first === 'black';
  const a = new Side(1), b = new Side(-1);
  fen.split(' ')[0]!.split('/').forEach((row, i) => {
    let file = 0;
    for (const c of row) {
      if (/\d/.test(c)) { file += Number(c); continue; }
      const square = `${FILES[file++]}${8 - i}`;
      const white = c === c.toUpperCase();
      (white !== turned ? a : b).put(turned ? mirror(square) : square, c.toLowerCase() as Piece);
    }
  });
  return { a, b, turned };
}

type Term = { has?: Square; none?: string }[];
/** "d4 e2|e3 -c : d5" is pawns on d4 and on e2 or e3, none on the c-file, against a pawn on d5. */
const terms = (text: string): Term[] => text.trim().split(/\s+/).filter(Boolean).map((term) => term.split('|').map((x) => (x[0] === '-' ? { none: x[1]! } : { has: x })));
const RULES = BOOK.map((at) => ({ at, when: at.when.map((pattern) => {
  const [mine = '', theirs = ''] = pattern.split(':');
  return [terms(mine), terms(theirs)] as const;
}) }));
const holds = (side: Side, all: Term[]): boolean => all.every((term) => term.some(({ has, none }) => (has ? side.at('p', has) : !side.onFile(none!).length)));

/** The pawn that can walk to a square: nothing but open road in between, and not further than three steps. */
function walker(side: Side, against: Side, to: Square): Square | null {
  if (side.at('p', to) || against.at('p', to)) return null;
  for (let n = 1; n <= 3; n++) {
    const from = shift(to, 0, -n * side.up);
    if (side.at('p', from)) return from;
    if (against.at('p', from)) return null;
    // A pawn stop that is only guarded by theirs would lose the pawn on the way.
    const helped = [-1, 1].some((d) => side.onFile(shift(from, d, 0)[0]!).some((s) => (Number(from[1]) - Number(s[1])) * side.up > 0));
    if (against.guards(from) && !helped) return null;
  }
  return null;
}

/** Would a piece of ours be at home there, as far as the pawns are concerned? */
function usable(side: Side, against: Side, piece: Piece, to: Square): boolean {
  if (piece === 'b' ? !side.bishop(to) : !side.all(piece).length) return false;
  if (side.at('p', to) || side.at('k', to) || against.guards(to)) return false;
  return !against.at('p', to) && !(against.men.has(to) && against.guards(to));
}

interface Reader { view: View; me: Color; first: Color; real: (s: Square) => Square }

/**
 * Fills in one piece of advice, or returns null when something it relies on isn't so. In the text:
 * {d5} a square · {+d5} our pawn goes there · {-d5} theirs does · {xcd5} our c-pawn can take on d5 · {Xcd5} theirs can
 * {@d5} our pawn is there · {!d5} theirs is · {N:d5} our knight could stand there · {n:d5} theirs could
 * {B=d5} our bishop of that colour · {b=d5} theirs · {|c} a file only they have pawns on · {||c} a file without pawns
 * {A} {B} the names of the two sides · {?...} says nothing, and only checks
 */
export function fill(text: string, { view: { my, their, queens }, me, first, real }: Reader): Tip | null {
  const other = me === 'white' ? 'black' : 'white';
  const move = (side: Color, san: string) => (side === 'black' ? '...' : '') + san;
  const to: Square[] = [];
  let sound = true;
  const need = (yes: unknown, words: string) => { if (!yes) sound = false; return words; };
  const words = text.replace(/\{([^}]+)\}/g, (_, token: string) => {
    if (token[0] === '?') return need(fill(`{${token.slice(1)}}`, { view: { my, their, queens }, me, first, real }), '');
    if (token === 'A' || token === 'B') return (token === 'A') === (first === 'white') ? 'White' : 'Black';
    const s = token.slice(-2), ours = /^[+x@NBRQ]/.test(token);
    const side = ours ? my : their, against = ours ? their : my;
    if (/^\|\|/.test(token)) return need(!my.onFile(token[2]!).length && !their.onFile(token[2]!).length, `${token[2]}-file`);
    if (token[0] === '|') return need(!my.onFile(token[1]!).length && their.onFile(token[1]!).length, `${token[1]}-file`);
    if (/^[+-]/.test(token)) {
      if (ours) to.push(real(s));
      // Nobody pushes the pawns in front of their own king to gain room.
      return need(walker(side, against, s) && !(ours && queens && my.king === 'queen' && 'ab'.includes(s[0]!)), move(ours ? me : other, real(s)));
    }
    if (/^x/i.test(token)) {
      const from = shift(s, token.charCodeAt(1) - s.charCodeAt(0), -side.up);
      return need(side.at('p', from) && against.at('p', s), move(ours ? me : other, `${token[1]}x${real(s)}`));
    }
    if (/^[@!]/.test(token)) return need(side.at('p', s), real(s));
    if (token[1] === '=') return need(side.bishop(s), `${dark(real(s)) ? 'dark' : 'light'}-squared bishop`);
    if (token[1] === ':') { if (ours) to.push(real(s)); return need(usable(side, against, token[0]!.toLowerCase() as Piece, s), real(s)); }
    return real(token);
  });
  return sound ? { text: words, to } : null;
}

const told = (list: Advice[] | undefined, r: Reader): Tip[] => (list ?? []).flatMap((x) => {
  const [when, text] = typeof x === 'string' ? [null, x] : x;
  return when && !when(r.view) ? [] : fill(text, r) ?? [];
});

/** Can a piece make this move on the board as it is? */
function reaches(piece: Piece, from: Square, to: Square, men: { has(s: Square): boolean }): boolean {
  const f = to.charCodeAt(0) - from.charCodeAt(0), r = Number(to[1]) - Number(from[1]);
  if (piece === 'n') return Math.abs(f * r) === 2;
  const straight = !f || !r, slant = Math.abs(f) === Math.abs(r);
  if (piece === 'b' ? !slant : piece === 'q' ? !straight && !slant : !straight) return false;
  for (let s = shift(from, Math.sign(f), Math.sign(r)); s !== to; s = shift(s, Math.sign(f), Math.sign(r))) if (men.has(s)) return false;
  return true;
}

function targets(tips: Tips, { view, real }: Reader): Pick<Guide, 'breaks' | 'pieces' | 'shapes'> {
  const { my, their } = view;
  const taken = { has: (s: Square) => my.men.has(s) || their.men.has(s) };
  const breaks = ((typeof tips.breaks === 'function' ? tips.breaks(view) : tips.breaks) ?? '').split(' ').filter(Boolean).flatMap((x): Target[] => {
    const to = x.slice(0, 2);
    const from = walker(my, their, to);
    const hits = [-1, 1].some((d) => their.at('p', shift(to, d, my.up)));
    const far = from && Math.abs(Number(from[1]) - Number(to[1])) > 2;
    if (view.queens && my.king === 'queen' && 'ab'.includes(to[0]!)) return [];
    return from && (hits || x.includes('*')) && (!far || x.includes('+')) ? [{ piece: 'pawn', to: real(to), from: real(from) }] : [];
  }).slice(0, 2);
  const pieces = (tips.pieces ?? '').split(' ').filter(Boolean).flatMap((x): Target[] => {
    const piece = x[0]!.toLowerCase() as 'n' | 'b' | 'r' | 'q', to = x.slice(1);
    if (!usable(my, their, piece, to)) return [];
    const own = my.all(piece).filter((s) => piece !== 'b' || dark(s) === dark(to));
    const from = own.find((s) => s === to) ?? own.find((s) => !taken.has(to) && reaches(piece, s, to, taken));
    // A piece that is already out has done its developing. It isn't sent backwards or to and fro.
    const rank = (s: Square) => (my.up === 1 ? Number(s[1]) : 9 - Number(s[1]));
    if (from !== to && /[nb]/.test(piece) && own.every((s) => (piece === 'b' ? rank(s) > 2 : rank(s) >= rank(to)))) return [];
    return [{ piece: NAMES[piece], to: real(to), from: from ? real(from) : null }];
  }).slice(0, 4);
  const shapes: Shapes = { arrows: [], marks: [] };
  const turned = { has: (s: Square) => taken.has(real(s)) };
  for (const { piece, from, to } of [...breaks, ...pieces]) {
    if (from === to || shapes.marks.some((m) => m.square === to)) continue;
    // No arrow through a piece or onto one: it would look like a move that can't be made.
    if (from && !turned.has(to) && (piece !== 'pawn' || reaches('r', from, to, turned))) shapes.arrows.push({ from, to, tone: 'plan' });
    // On another piece of ours, a mark would seem to be about that piece.
    else if (!my.men.has(real(to))) shapes.marks.push({ square: to, tone: 'plan' });
  }
  return { breaks, pieces, shapes };
}

const and = (words: string[]): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

const atHome = (my: Side, real: Reader['real']): string[] => [
  ...['b1', 'g1'].filter((s) => my.at('n', s)).map((s) => `the knight on ${real(s)}`), ...['c1', 'f1'].filter((s) => my.at('b', s)).map((s) => `the bishop on ${real(s)}`),
];

/** What anybody can see on the board: pieces still at home, the king in the centre, open files. */
function facts(my: Side, their: Side, queens: boolean, real: Reader['real']): string[] {
  const home = atHome(my, real);
  const open = [...FILES].filter((f) => !my.onFile(f).length && !their.onFile(f).length);
  const half = [...FILES].filter((f) => !my.onFile(f).length && their.onFile(f).length);
  const rooks = my.all('r');
  const out: string[] = [];
  if (home.length) out.push(`Finish developing: ${and(home)} ${home.length > 1 ? 'are' : 'is'} still at home.`);
  if (queens && my.at('k', 'e1', 'd1', 'e2', 'd2')) out.push('Your king is still in the centre. Think of its safety before you open the position.');
  if (rooks.length) {
    const free = (files: string[]) => files.filter((f) => !rooks.some((s) => s[0] === f));
    if (free(open).length) out.push(`The ${and(free(open).map((f) => `${f}-file`))} ${free(open).length > 1 ? 'are' : 'is'} open. A rook belongs there.`);
    else if (free(half).length) out.push(`You have no pawn on the ${free(half)[0]}-file, so a rook there presses on ${real(their.onFile(free(half)[0]!)[0]!)}.`);
  }
  return out;
}

function known(fen: string, me: Color): { at: Structure; position: Position; first: Color } | null {
  const other = me === 'white' ? 'black' : 'white';
  const sides = [me, other].map((first) => ({ first, position: read(fen, first as Color) })) as { first: Color; position: Position }[];
  for (const { at, when } of RULES) for (const { first, position } of sides) {
    if (at.only && at.only !== first) continue;
    // The second side of an even structure reads the same as the first.
    if (!at.b && first !== me) continue;
    if (when.some(([mine, theirs]) => holds(position.a, mine) && holds(position.b, theirs)) && (!at.also || at.also(position.a, position.b))) return { at, position, first };
  }
  return null;
}

/** The structure of a position and what the learner's side should do in it. Null when there is nothing worth saying. */
export function structureOf(fen: string, me: Color): Guide | null {
  const found = known(fen, me);
  if (!found) {
    const { a, b } = read(fen, me);
    const seen = facts(a, b, a.all('q').length > 0 && b.all('q').length > 0, (s) => (me === 'black' ? mirror(s) : s));
    return seen.length ? { key: 'facts', name: null, about: '', plans: seen.map((text) => ({ text, to: [] })), breaks: [], pieces: [], avoid: null, trades: null, shapes: { arrows: [], marks: [] } } : null;
  }
  const { at, position: { a, b, turned }, first } = found;
  const [my, their] = first === me ? [a, b] : [b, a];
  const reader: Reader = { view: { my, their, queens: my.all('q').length > 0 && their.all('q').length > 0 }, me, first, real: (s) => (turned ? mirror(s) : s) };
  const tips = first === me ? at.a : at.b!;
  const say = (text: string) => fill(text, reader)?.text ?? '';
  const home = atHome(my, reader.real);
  const lead = my.worth - their.worth;
  // With a piece more or less, the usual advice about trades no longer holds.
  const trades = lead >= 3 ? 'You have more material, so trades help you.' : lead <= -3 ? 'You have less material, so avoid trades that only simplify.' : told(tips.trades, reader)[0]?.text ?? null;
  return {
    key: `${at.id}/${first === me ? 'a' : 'b'}`,
    name: say(at.name) + (at.usual && at.usual !== first ? ', colours reversed' : ''),
    about: say(at.about),
    plans: [...told(tips.plans, reader).slice(0, 3), ...(home.length > 1 ? [{ text: `Before any of this, finish developing: ${and(home)} are still at home.`, to: [] }] : [])],
    avoid: told(tips.avoid, reader)[0]?.text ?? null,
    trades,
    ...targets(tips, reader),
  };
}

export interface CommonStructure { guide: Guide; /** How many of the positions have it. */ count: number }

/** The structures that most of these positions share, with the advice that holds in at least half of the positions with it. */
export function commonStructures(fens: readonly string[], me: Color, most = 2): CommonStructure[] {
  const groups = new Map<string, Guide[]>();
  for (const fen of fens) {
    const guide = structureOf(fen, me);
    if (guide?.name) groups.set(guide.key, [...(groups.get(guide.key) ?? []), guide]);
  }
  return [...groups.values()].filter((g) => g.length >= Math.max(1, fens.length / 4)).sort((x, y) => y.length - x.length).slice(0, most).map((guides) => {
    const usual = <T,>(pick: (g: Guide) => T[], id: (x: T) => string): T[] => {
      const seen = new Map<string, { x: T; n: number; places: number }>();
      for (const all of guides.map(pick)) all.forEach((x, i) => {
        const { n, places } = seen.get(id(x)) ?? { n: 0, places: 0 };
        seen.set(id(x), { x, n: n + 1, places: places + i });
      });
      // The most useful ones come first in each guide, so they do here.
      return [...seen.values()].filter(({ n }) => n * 2 >= guides.length).sort((x, y) => x.places / x.n - y.places / y.n).map(({ x }) => x);
    };
    const one = (pick: (g: Guide) => string | null) => usual((g) => [pick(g)].filter((x) => x !== null), (x) => x)[0] ?? null;
    const target = (x: Target) => x.piece + x.to;
    return { count: guides.length, guide: {
      ...guides[0]!, plans: usual((g) => g.plans, (x) => x.text).slice(0, 3), breaks: usual((g) => g.breaks, target).slice(0, 2), pieces: usual((g) => g.pieces, target).slice(0, 4),
      avoid: one((g) => g.avoid), trades: one((g) => g.trades), shapes: { arrows: [], marks: [] },
    } };
  });
}
