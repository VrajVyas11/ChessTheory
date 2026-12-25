import type { PieceSymbol } from 'chess.js';
import { play, type Played } from '@/domain/chess';
import { secondsLeft, secondsSpent, shortOfTime, tooFast } from './clock';
import type { Evaluation } from './evaluator';
import { chanceFor } from './judge';
import { PIECE_NAME } from './names';
import { stepsOf } from './replay';
import { attackers, bestCapture, exchangeOn, gainOf, kingSquare, material, other, pinBy, quietLine, sideToMove, targetsOf, VALUE } from './tactics';
import type { Cause, Game } from './types';

/** A bad move with what the engine says about the position before and after it. */
export interface Slip { game: Game; ply: number; fen: string; fenAfter: string; before: Evaluation; after: Evaluation }

interface Scene {
  fen: string;
  fenAfter: string;
  me: 'w' | 'b';
  /** The move played, and the engine's choice. */
  move: Played;
  best: Played;
  /** The engine's play after the move, cut off where no exchange is left hanging. */
  line: Played[];
  bestLine: Played[];
  /** Material the user loses in `line`, counted from before the move, and gains in `bestLine`. */
  lost: number;
  won: number;
  before: Evaluation;
  after: Evaluation;
  chances: { before: number; after: number };
  /** The opponent has just taken something, so winning material may only mean taking back. */
  takesBack: boolean;
}
interface Finding { cause: Cause; why: string }

const piece = (type: PieceSymbol): string => PIECE_NAME[type]!;
const instead = (s: Scene): string => ` ${s.best.san} was better.`;
const list = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0] ?? '');

/** Finds why a move was bad. Each check only speaks when the board and the engine's line both show it. */
export function explainSlip({ game, ply, fen, fenAfter, before, after }: Slip): { causes: Cause[]; why: string } {
  const me = sideToMove(fen);
  const move = play(fen, game.ucis[ply - 1]!)!;
  const best = play(fen, before.line[0]!)!;
  const line = quietLine(fenAfter, after.line);
  const bestLine = quietLine(fen, before.line);
  const start = material(fen, me);
  const scene: Scene = {
    fen, fenAfter, me, move, best, line, bestLine, before, after,
    lost: line.length ? swing(line.at(-1)!.fen, me, start, -1) : 0,
    won: bestLine.length ? swing(bestLine.at(-1)!.fen, me, start, 1) : 0,
    takesBack: !!stepsOf(game)[ply - 2]?.captured,
    chances: { before: chanceFor(me === 'w' ? 'white' : 'black', before.cp), after: chanceFor(me === 'w' ? 'white' : 'black', after.cp) },
  };
  const known = CHECKS.flatMap((check) => check(scene) ?? []);
  const threat = known.length ? null : missedThreat(scene);
  const found = threat ? [threat] : known;
  const causes = [...new Set(found.map((f) => f.cause))].slice(0, 2);
  let why = found[0]?.why ?? inGeneral(scene);
  const left = secondsLeft(game, ply);
  if (shortOfTime(game, ply)) {
    causes.push('time-pressure');
    why += ` You had ${seconds(left!)} left.`;
  } else if (tooFast(game, ply)) {
    causes.push('rushed');
    why += ` You played it in ${seconds(secondsSpent(game, ply)!)} with ${minutes(left!)} on the clock.`;
  }
  return { causes: found.length ? causes : ['other', ...causes], why };
}

/** Material won (1) or lost (-1) since the start, not counting what the next capture would give back. */
function swing(fen: string, me: 'w' | 'b', start: number, sign: 1 | -1): number {
  const now = (material(fen, me) - start) * sign;
  return (sideToMove(fen) === me) === (sign === -1) ? now - bestCapture(fen) : now;
}
/** What a line did, told from the position it ends in. */
function outcome(line: Played[], from: string, me: 'w' | 'b', verb: 'lost' | 'won'): string {
  const winner = verb === 'won' ? me : other(me);
  const queened = line.find((p) => p.move.promotion && p.move.color === winner);
  if (queened) return `${verb === 'won' ? 'you have' : 'your opponent has'} a new ${piece(queened.move.promotion!)}`;
  return `you have ${verb} ${swapped(from, line.at(-1)!.fen, verb === 'won' ? other(me) : me)}`;
}

const seconds = (n: number): string => (n < 1 ? 'less than a second' : Math.round(n) === 1 ? '1 second' : `${Math.round(n)} seconds`);
const minutes = (n: number): string => (n < 90 ? seconds(n) : `${Math.round(n / 60)} minutes`);

const CHECKS: ((s: Scene) => Finding | null)[] = [
  allowedMate, missedMate, badTrade, hungPiece, fork, pin, looseLater, missedCapture, kingSafety, pawnPush, passive,
];

/** A mate further away than this is not something a club player overlooks; it only shows how bad the position is. */
const FAR = 5;
const mates = (e: Evaluation, side: 'w' | 'b'): number | null => (e.mate !== null && e.mate !== 0 && e.mate > 0 === (side === 'w') ? Math.abs(e.mate) : null);
const inMoves = (n: number): string => (n === 1 ? 'mate on the next move' : `mate in ${n}`);

function allowedMate(s: Scene): Finding | null {
  const n = mates(s.after, other(s.me));
  const reply = s.after.line[0] && play(s.fenAfter, s.after.line[0]);
  if (!n || n > FAR || !reply || mates(s.before, other(s.me))) return null;
  // The line's last move shows the pattern, as long as the engine's line reaches the mate.
  let at = s.fenAfter;
  let last: Played | null = null;
  for (const uci of s.after.line) {
    last = play(at, uci);
    if (!last) break;
    at = last.fen;
  }
  const row = s.me === 'w' ? '1' : '8';
  const onBackRank = !!last?.san.endsWith('#') && 'rq'.includes(last.move.promotion ?? last.move.piece) && last.move.to[1] === row
    && kingSquare(at, s.me)[1] === row && ownWall(at, s.me);
  const threat = `${s.move.san} allows ${inMoves(n)}${n === 1 ? `: ${reply.san}` : `, starting with ${reply.san}`}.`;
  return onBackRank
    ? { cause: 'back-rank', why: `${threat} Your king is shut in on the back rank by its own pawns.${instead(s)}` }
    : { cause: 'allowed-mate', why: `${threat}${instead(s)}` };
}

/** Every square in front of the king is blocked by its own men, at least two of them pawns. */
function ownWall(fen: string, me: 'w' | 'b'): boolean {
  const king = kingSquare(fen, me);
  const rank = me === 'w' ? '2' : '7';
  const rows = fen.split(' ', 1)[0]!.split('/');
  const row = rows[8 - Number(rank)]!.replace(/\d/g, (d) => ' '.repeat(Number(d)));
  const file = king.charCodeAt(0) - 97;
  const front = [file - 1, file, file + 1].filter((f) => f >= 0 && f < 8).map((f) => row[f]!);
  const mine = (c: string) => c !== ' ' && (c === c.toUpperCase()) === (me === 'w');
  return front.every(mine) && front.filter((c) => c.toLowerCase() === 'p').length >= 2;
}

function missedMate(s: Scene): Finding | null {
  const n = mates(s.before, s.me);
  if (!n || n > FAR || mates(s.after, s.me)) return null;
  return { cause: 'missed-mate', why: n === 1 ? `${s.best.san} was mate. ${s.move.san} let the king get away.` : `You had mate in ${n}, starting with ${s.best.san}. ${s.move.san} let the king get away.` };
}

/** The user started an exchange that loses material on that square. */
function badTrade(s: Scene): Finding | null {
  const { move, line, lost } = s;
  const reply = line[0];
  if (!move.move.captured || reply?.move.to !== move.move.to || !reply.move.captured || lost < 1) return null;
  const net = gainOf(move);
  if (net >= 0) return null;
  const gave = piece(move.move.promotion ?? move.move.piece);
  return { cause: 'bad-trade', why: `${move.san} gives up the ${gave} for a ${piece(move.move.captured)}, because ${reply.san} takes back.${instead(s)}` };
}

/** The reply simply takes something that was not protected well enough. */
function hungPiece(s: Scene): Finding | null {
  const { move, best, line, lost, me, fen, fenAfter } = s;
  const reply = line[0];
  if (!reply?.move.captured || reply.move.captured === 'p' || lost < 2) return null;
  const gain = gainOf(reply);
  if (gain < 2) return null;
  const covered = bestCapture(best.fen);
  // The best move would have lost as much: the damage was done earlier.
  if (covered >= gain) return null;
  const name = `the ${piece(reply.move.captured)}`;
  const at = reply.move.to;
  const guards = attackers(fenAfter, at, me).length;
  const itself = move.move.to === at;
  // Taking and being taken back is a trade, and has its own check.
  if (itself && move.move.captured && gainOf(move) < 0) return null;
  const flipped = flip(fen);
  const wasHanging = !itself && !!flipped && exchangeOn(flipped, at) >= 2;
  const problem = itself
    ? guards ? `${move.san} puts ${name} where ${takerName(reply)} can take it.` : `${move.san} leaves ${name} undefended.`
    : wasHanging ? `${cap(name)} on ${at} was already under attack, and ${move.san} doesn't save it.`
      : guards ? `After ${move.san}, ${name} on ${at} isn't protected well enough.` : `${move.san} leaves ${name} on ${at} undefended.`;
  const cost = gain >= VALUE[reply.move.captured] && lost >= VALUE[reply.move.captured] ? `${reply.san} wins it.` : `${reply.san} wins material.`;
  return { cause: 'hung-piece', why: `${problem} ${cost} ${covered === 0 ? `${best.san} kept everything covered.` : `${best.san} was better.`}` };
}
const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
const takerName = (p: Played): string => `the ${piece(p.move.piece)} on ${p.move.from}`;

/** The same position with the other side to move, or null when that would leave a king in check. */
export function flip(fen: string): string | null {
  const parts = fen.split(' ');
  const me = sideToMove(fen);
  if (attackers(fen, kingSquare(fen, me), other(me)).length) return null;
  parts[1] = other(me);
  parts[3] = '-';
  return parts.join(' ');
}

/** What the piece that replied takes one or two moves later. */
const nextTake = ({ line }: Scene): Played | null => {
  const from = line[0]?.move.to;
  const at = line[2]?.move.from === from ? line[2] : line[4]?.move.from === from ? line[4] : null;
  return at?.move.captured ? at : null;
};

/** The reply attacks two things at once and the same piece takes one of them. */
function fork(s: Scene): Finding | null {
  const reply = s.line[0];
  const capture = nextTake(s);
  if (!reply || !capture || s.lost < 2) return null;
  const targets = targetsOf(reply.fen, reply.move.to);
  if (targets.length < 2 || !targets.some((t) => t.square === capture.move.to)) return null;
  const named = targets.sort((a, b) => VALUE[b.type] - VALUE[a.type]).slice(0, 2).map((t) => `your ${piece(t.type)} on ${t.square}`);
  return { cause: 'fork', why: `${s.move.san} allows ${reply.san}, which attacks ${list(named)} at the same time.${instead(s)}` };
}

/** An undefended piece is not taken at once but attacked, and falls a move later. */
function looseLater(s: Scene): Finding | null {
  const { move, line, lost, me, fenAfter } = s;
  const reply = line[0];
  const capture = nextTake(s);
  if (!reply || reply.move.captured || !capture || capture.move.captured === 'p' || lost < 2) return null;
  const at = capture.move.to;
  // It has to be a piece that stood there, undefended, when the reply came.
  const stayed = line.slice(1, line.indexOf(capture)).every((p) => p.move.to !== at);
  if (!stayed || attackers(fenAfter, at, me).length) return null;
  const name = `the ${piece(capture.move.captured!)}`;
  return { cause: 'hung-piece', why: `${move.san} leaves ${name} ${move.move.to === at ? '' : `on ${at} `}undefended. ${reply.san} attacks it, and it falls soon after.${instead(s)}` };
}

/** The reply wins material by force and the best move would have prevented it. Only asked when nothing more exact fits. */
function missedThreat(s: Scene): Finding | null {
  const { move, line, lost, won, fen, me } = s;
  const [reply] = line;
  // After a check the answer is often the only move, so there was nothing to overlook.
  if (!reply || lost < 2 || won + lost < 2 || move.san.includes('+')) return null;
  const take = nextTake(s);
  const hits = take && targetsNow(reply, take);
  const cost = outcome(line, fen, me, 'lost');
  return { cause: 'missed-threat', why: hits
    ? `${move.san} overlooks ${reply.san}, which attacks the ${piece(take.move.captured!)} on ${take.move.to}. A few moves later ${cost}.${instead(s)}`
    : `${move.san} overlooks ${reply.san}. A few moves later ${cost}.${instead(s)}` };
}
/** The reply itself attacks the piece that falls later. */
const targetsNow = (reply: Played, take: Played): boolean => take.move.captured !== 'p' && attackers(reply.fen, take.move.to, reply.move.color).includes(reply.move.to);

/** The reply pins a piece and that piece falls. */
function pin(s: Scene): Finding | null {
  const reply = s.line[0];
  if (!reply || s.lost < 2) return null;
  const found = pinBy(reply.fen, reply.move.to);
  if (!found || !s.line.slice(2).some((p, i) => i % 2 === 0 && p.move.to === found.pinned.square && p.move.captured === found.pinned.type)) return null;
  const { pinned, behind } = found;
  return { cause: 'pin', why: `${s.move.san} allows ${reply.san}, which pins your ${piece(pinned.type)} on ${pinned.square} to the ${piece(behind.type)}. The ${piece(pinned.type)} then falls.${instead(s)}` };
}

/** A capture that simply won material was there. */
function missedCapture(s: Scene): Finding | null {
  const { best, move, won } = s;
  if (!best.move.captured || best.move.captured === 'p' || won < 2 || gainOf(best) < 2 || move.move.to === best.move.to) return null;
  const free = !attackers(best.fen, best.move.to, other(s.me)).length;
  const prize = `the ${piece(best.move.captured)} on ${best.move.to}`;
  return { cause: 'missed-capture', why: free ? `${cap(prize)} was free: ${best.san} just takes it. You played ${move.san}.` : `${best.san} wins material by taking ${prize}. You played ${move.san}.` };
}

const file = (square: string): number => square.charCodeAt(0) - 97;
const near = (a: string, b: string): boolean => Math.max(Math.abs(file(a) - file(b)), Math.abs(Number(a[1]) - Number(b[1]))) <= 2;

/** Moves that open the king's own shelter, when the opponent's best play goes for that king. */
function kingSafety(s: Scene): Finding | null {
  const { move, me, fen, line } = s;
  if (!/q/i.test(fen.split(' ', 1)[0]!.replace(me === 'w' ? /[A-Z]/g : /[a-z]/g, ''))) return null;
  const king = kingSquare(s.fenAfter, me);
  // One check or one trade is no attack: two of the opponent's next moves have to go for the king.
  const hits = line.filter((p, i) => i % 2 === 0 && !p.move.captured && (p.san.includes('+') || (p.move.piece !== 'p' && near(p.move.to, king))));
  const hit = hits[0];
  if (!hit || hits.length < 2) return null;
  if (move.move.piece === 'k' && !/O-O/.test(move.san)) {
    const rights = me === 'w' ? /[KQ]/ : /[kq]/;
    if (!rights.test(fen.split(' ')[2]!)) return null;
    return { cause: 'king-safety', why: `${move.san} gives up castling while the queens are still on, and ${hit.san} goes for your king.${instead(s)}` };
  }
  const home = me === 'w' ? ['1', '2', '3'] : ['8', '7', '6'];
  const castled = king[1] === home[0] && !'de'.includes(king[0]!);
  if (move.move.piece !== 'p' || !castled || Math.abs(file(move.move.from) - file(king)) > 1 || !home.includes(move.move.from[1]!)) return null;
  return { cause: 'king-safety', why: `${move.san} takes a pawn away from in front of your king, and ${hit.san} makes use of it.${instead(s)}` };
}

/** A pawn move that loses the pawn or hands over a square it used to guard. */
function pawnPush(s: Scene): Finding | null {
  const { move, me, line, fenAfter } = s;
  const reply = line[0];
  if (move.move.piece !== 'p' || move.move.captured || !reply || kingSafety(s)) return null;
  if (reply.move.captured === 'p' && reply.move.to === move.move.to && gainOf(reply) >= 1 && s.lost >= 1) {
    return { cause: 'pawn-push', why: `The pawn can't be held on ${move.move.to}: ${reply.san} wins it.${instead(s)}` };
  }
  const step = me === 'w' ? 1 : -1;
  const guarded = [-1, 1].map((d) => file(move.move.from) + d).filter((f) => f >= 0 && f < 8).map((f) => 'abcdefgh'[f]! + (Number(move.move.from[1]) + step));
  const byPawn = attackers(fenAfter, reply.move.to, me).some((from) => isPawn(fenAfter, from));
  if (reply.move.piece === 'p' || !guarded.includes(reply.move.to) || byPawn) return null;
  return { cause: 'pawn-push', why: `${move.san} stops guarding ${reply.move.to}, and ${reply.san} uses that square at once. Pawns can't go back.${instead(s)}` };
}
function isPawn(fen: string, square: string): boolean {
  const row = fen.split(' ', 1)[0]!.split('/')[8 - Number(square[1])]!.replace(/\d/g, (d) => ' '.repeat(Number(d)));
  return row[file(square)]!.toLowerCase() === 'p';
}

/** A piece went backwards, without being chased, while the best move did something active. */
function passive(s: Scene): Finding | null {
  const { move, best, me, fen } = s;
  const back = (Number(move.move.to[1]) - Number(move.move.from[1])) * (me === 'w' ? 1 : -1) < 0;
  if (!back || 'pk'.includes(move.move.piece) || move.move.captured || s.move.san.includes('+')) return null;
  const flipped = flip(fen);
  if (!flipped || exchangeOn(flipped, move.move.from) > 0) return null;
  const does = best.san.includes('+') ? 'gives check' : best.move.captured ? `takes on ${best.move.to}`
    : best.move.piece === 'p' && 'cdef'.includes(best.move.to[0]!) && '45'.includes(best.move.to[1]!) ? 'fights for the centre' : null;
  if (!does || best.move.from === move.move.from) return null;
  return { cause: 'passive', why: `${move.san} takes the ${piece(move.move.piece)} backwards though nothing was threatening it. ${best.san} ${does} instead.` };
}

/** No clear cause: say what happens next and what it costs, and nothing more. */
function inGeneral(s: Scene): string {
  const { move, best, line, lost, won, chances } = s;
  const [reply] = line;
  const drop = `your winning chances fall from ${Math.round(chances.before)}% to ${Math.round(chances.after)}%.`;
  const answer = (played: Played[]) => (played.length <= 5 ? `${played.map((p) => p.san).join(' ')}` : null);
  if (reply && lost >= 1) {
    const cost = outcome(line, s.fen, s.me, 'lost');
    return `${answer(line) ? `After ${move.san} ${answer(line)},` : move.san.includes('+') ? `After ${move.san} ${reply.san}, it takes only a few moves until` : `${move.san} lets your opponent play ${reply.san}, and a few moves later`} ${cost}.${instead(s)}`;
  }
  if (won >= 1 && !s.takesBack) {
    const prize = outcome(s.bestLine, s.fen, s.me, 'won');
    return `${best.san} was better: ${answer(s.bestLine) ? `after ${answer(s.bestLine)}` : 'a few moves later'} ${prize}. You played ${move.san}.`;
  }
  return `After ${move.san}${reply ? ` ${reply.san}` : ''}, ${drop}${instead(s)}`;
}

/** What `side` gave between two positions, with even trades left out: "a rook for a bishop", "a pawn". */
export function swapped(from: string, to: string, side: 'w' | 'b'): string {
  const lostBy = (who: 'w' | 'b') => (['q', 'r', 'b', 'n', 'p'] as const).map((t) => count(from, t, who) - count(to, t, who));
  const [gave, got] = [lostBy(side), lostBy(other(side))];
  // A knight for a bishop is an even trade too.
  const net = gave.map((n, i) => n - got[i]!);
  const minor = Math.min(Math.abs(net[2]!), Math.abs(net[3]!));
  if (net[2]! * net[3]! < 0) {
    net[2]! -= Math.sign(net[2]!) * minor;
    net[3]! -= Math.sign(net[3]!) * minor;
  }
  const words = (sign: 1 | -1) => list(net.flatMap((n, i) => (n * sign > 0 ? [amount(Math.abs(n), ['queen', 'rook', 'bishop', 'knight', 'pawn'][i]!)] : [])));
  return words(-1) ? `${words(1)} for ${words(-1)}` : words(1);
}
const count = (fen: string, type: string, side: 'w' | 'b'): number => fen.split(' ', 1)[0]!.split(side === 'w' ? type.toUpperCase() : type).length - 1;
const amount = (n: number, name: string): string => (n === 1 ? `a ${name}` : `${['', '', 'two', 'three', 'four'][n] ?? n} ${name}s`);
