import { Chess, type Square } from 'chess.js';
import { play, playLine, type Played } from '@/domain/chess';
import type { Color } from '@/domain/types';
import { flip, swapped } from './causes';
import { PIECE_NAME } from './names';
import { fensOf, stepsOf } from './replay';
import { attackers, bestCapture, capturesIn, exchangeOn, gainOf, kingSquare, material, other, pinBy, quietPart, sideToMove, VALUE } from './tactics';
import type { Game, MoveReview } from './types';
import { inThirdPerson } from './voice';

/**
 * Why a sound move was not the best one. Worked out from the stored review when it is shown, so it also works for
 * old reviews. A reason is only given when the board or the engine's line shows it. Otherwise the size has to do.
 */
export interface Comparison {
  /** The idea of the better move, without naming it. */
  hint: string;
  /** The same with the better move in it. */
  why: string;
  /** The game is won, lost or mate whichever move is played, so how it stands is said already. */
  settled?: boolean;
}
interface Reason { hint: string; why: string; /** It names material that is worth less here than it looks. */ worth?: boolean }

interface Scene {
  fen: string;
  me: 'w' | 'b';
  /** The move played and the engine's choice. */
  move: Played;
  best: Played;
  /** The opponent's answer to the move played, and to the best move. */
  reply: Played | undefined;
  answer: Played | undefined;
  /** Best play after each of them, that move included. */
  line: Played[];
  bestLine: Played[];
  /** Material each line wins for the mover: at most after the move played, at least after the best one. */
  got: number;
  bestGot: number;
  /** How much better the best move is, in pawns. */
  gap: number;
  bestEnd: string;
  /** Where the opponent has just taken something. */
  takenOn: string | null;
}

/** From here on, in centipawns, a side is winning whatever the exact number. */
const DECIDED = 450;
/** No more than this, in pawns, is within what the engine changes its mind about. */
const NOTHING = 0.15;
const MATE = 9000;

export function compareWithBest(game: Game, m: MoveReview, mates: { before?: number | null; after?: number | null } = {}): Comparison | null {
  const fen = fensOf(game)[m.ply - 1];
  const move = fen ? play(fen, game.ucis[m.ply - 1]!) : null;
  const best = fen ? play(fen, m.best.uci) : null;
  if (!fen || !move || !best || move.uci === best.uci) return null;
  const color: Color = m.ply % 2 ? 'white' : 'black';
  const own = color === game.color && !game.foreign;
  const said = compare(sceneOf(game, m, fen, move, best), m, color, mates);
  return own ? said : { ...said, hint: inThirdPerson(said.hint, color), why: inThirdPerson(said.why, color) };
}

function sceneOf(game: Game, m: MoveReview, fen: string, move: Played, best: Played): Scene {
  const me = sideToMove(fen);
  const bestLine = playLine(fen, m.best.line);
  const line = [move, ...playLine(move.fen, m.reply?.line ?? [])];
  const start = material(fen, me);
  const end = (moves: Played[]) => quietPart(moves.slice(0, 8)).at(-1)?.fen ?? fen;
  const ends = { line: end(line), best: end(bestLine) };
  const before = stepsOf(game)[m.ply - 2];
  return {
    fen, me, move, best, line, bestLine, reply: line[1], answer: bestLine[1],
    got: material(ends.line, me) - start + (sideToMove(ends.line) === me ? bestCapture(ends.line) : 0),
    bestGot: material(ends.best, me) - start - (sideToMove(ends.best) === me ? 0 : bestCapture(ends.best)),
    bestEnd: ends.best, gap: ((m.before - m.after) * (me === 'w' ? 1 : -1)) / 100, takenOn: before?.captured ? before.to : null,
  };
}

function compare(s: Scene, m: MoveReview, color: Color, mates: { before?: number | null; after?: number | null }): Comparison {
  const mate = aboutMate(s, m, color, mates);
  if (mate) return { ...mate, settled: true };
  const { gap, best } = s;
  const reason = REASONS.reduce<Reason | null>((found, look) => found ?? look(s), null);
  const sign = color === 'white' ? 1 : -1;
  const [was, now] = [m.before * sign, m.after * sign];
  const either = Math.min(was, now) > DECIDED ? 'You have a winning position either way.' : Math.max(was, now) < -DECIDED ? 'Your opponent is winning either way.' : '';
  if (either) return { settled: true, hint: gap > NOTHING && reason ? `${reason.hint} ${either}` : either, why: `${reason?.why ?? `${best.san} was the engine's choice.`} ${either}` };
  if (gap <= NOTHING) return { hint: 'It is about as strong as the engine\'s first choice.', why: `${reason?.why ?? `${best.san} was the engine's choice.`} The engine sees almost no difference.` };
  const size = reason?.worth ? `Here that is worth only about ${pawns(gap)}.` : `The difference is ${gap < 0.45 ? 'small, ' : ''}about ${pawns(gap)}.`;
  return { hint: `${reason?.hint ?? 'There was a slightly better move.'} ${size}`, why: `${reason?.why ?? `${best.san} was a little better.`} ${size}` };
}
const pawns = (n: number): string => (n.toFixed(1) === '1.0' ? 'one pawn' : `${n.toFixed(1).replace('.0', '')} pawns`);

function aboutMate(s: Scene, m: MoveReview, color: Color, { before, after }: { before?: number | null; after?: number | null }): Comparison | null {
  const sign = color === 'white' ? 1 : -1;
  const [was, now] = [m.before * sign, m.after * sign];
  const b = s.best.san;
  if (s.move.san.endsWith('#')) return { hint: 'Checkmate.', why: `${b} was ${b.endsWith('#') ? 'checkmate too' : 'the engine\'s choice'}.` };
  if (was >= MATE) {
    // The count before the move includes the move itself.
    const [fast, slow] = [before ? Math.abs(before) : null, after ? Math.abs(after) + 1 : null];
    if (now < MATE) return { hint: `There was a forced checkmate${fast ? ` in ${fast}` : ''}.`, why: `${b} forces checkmate${fast ? ` in ${fast}` : ''}.` };
    if (fast && slow && slow > fast) return { hint: `It still forces checkmate, in ${slow}. There was one in ${fast}.`, why: `${b} mates in ${fast}. ${s.move.san} takes ${slow} moves.` };
    return { hint: 'It leads to checkmate just as well.', why: `${b} leads to checkmate too.` };
  }
  if (was <= -MATE) {
    const longer = before && after && Math.abs(before) > Math.abs(after);
    return { hint: `Checkmate can't be stopped any more.${longer ? ' Another move would only have put it off.' : ''}`, why: longer ? `${b} puts the checkmate off a little, but doesn't stop it.` : `${b} doesn't stop the checkmate either.` };
  }
  return null;
}

/* ---- Reasons, the most concrete first. Each is silent unless it is sure. ---- */

const REASONS: ((s: Scene) => Reason | null)[] = [
  winsMaterial, takesBack, savesMaterial, pinsDearer, order, trade, allows, protects, givesUpCastling, attacks, takesPawn, castles, prepares, develops, passer, centre, offers, betterSquare, rookFile, luft, space, sameSquare,
];
const named = (type: string): string => PIECE_NAME[type]!;
const list = (items: string[]): string => items.join(' and ');

function winsMaterial(s: Scene): Reason | null {
  const { best, got, me, fen, takenOn, gap } = s;
  // Nothing counts as won while the other side still threatens to take something.
  const turned = sideToMove(s.bestEnd) === me ? flip(s.bestEnd) : null;
  const bestGot = s.bestGot - (turned ? bestCapture(turned) : 0);
  const more = bestGot - got;
  if (bestGot < 1 || got >= 1 || more < 1) return null;
  if (best.move.captured && best.move.to === takenOn) return null;
  const prize = swapped(fen, s.bestEnd, other(me));
  // A single pawn a few moves later often has its price, so then the score has to agree.
  if (!prize || material(s.bestEnd, me) - material(fen, me) !== bestGot || (more < 2 && gap < 0.5)) return null;
  const worth = gap < more * 0.6;
  return gainOf(best) >= 1 ? { hint: `There was ${prize} to win.`, why: `${best.san} wins ${prize}.`, worth }
    : { hint: `There was a way to win ${prize}.`, why: `${best.san} wins ${prize} within a few moves.`, worth };
}

function takesBack({ best, move, takenOn }: Scene): Reason | null {
  if (!best.move.captured || best.move.to !== takenOn || move.move.to === takenOn) return null;
  return { hint: `There was something to take back on ${takenOn}.`, why: `${best.san} takes back on ${takenOn} at once.` };
}

/** The move played leaves something to be taken that the best move keeps. */
function savesMaterial(s: Scene): Reason | null {
  const { move, best, reply, got, bestGot } = s;
  if (!reply?.move.captured || -got < VALUE[reply.move.captured] || bestGot - got < 1 || gainOf(reply) < 1) return null;
  // Lost after the best move as well: then that move avoids nothing.
  const still = play(best.fen, reply.uci);
  if (still?.move.captured && gainOf(still) >= 1) return null;
  const how = `${move.san} lets your opponent win the ${named(reply.move.captured)} on ${reply.move.to} with ${reply.san}.`;
  return { hint: how, why: `${how} ${best.san} avoids that.` };
}

/** A pawn that can simply be taken, even if something else is given for it later. */
function takesPawn({ best, move }: Scene): Reason | null {
  if (best.move.captured !== 'p' || gainOf(best) < 1 || move.move.to === best.move.to) return null;
  return { hint: `There was a pawn to take on ${best.move.to}.`, why: `${best.san} takes the pawn on ${best.move.to}.` };
}

/** A piece or pawn that was already under attack is covered by the best move only. */
function protects({ fen, move, best, me }: Scene): Reason | null {
  const turned = flip(fen);
  // After a check hardly any reply is legal, which would make everything look safe.
  if (!turned || best.move.captured || best.san.includes('+')) return null;
  const loose = (at: string) => new Map(capturesIn(at).filter((m) => gainOf({ san: m.san, uci: m.lan, fen: m.after, move: m }) >= 1).map((m) => [m.to as string, m.captured!]));
  const [before, left, kept] = [loose(turned), loose(move.fen), loose(best.fen)];
  if (kept.size) return null;
  const [on, type] = [...before].filter(([q]) => left.has(q)).sort((a, b) => VALUE[b[1]] - VALUE[a[1]])[0] ?? [];
  if (!on || !type) return null;
  const how = best.move.from === on ? 'moves it to safety' : attackers(best.fen, on, me).includes(best.move.to) ? 'protects it' : 'takes care of it';
  return { hint: `The ${named(type)} on ${on} is still under attack.`, why: `The ${named(type)} on ${on} is still under attack. ${best.san} ${how}.` };
}

/** What a move threatens to take from where it lands, and did not threaten before. */
function threatsOf(from: string, p: Played): { square: string; type: string }[] {
  if (p.move.piece === 'k' || exchangeOn(p.fen, p.move.to) > (p.move.captured ? VALUE[p.move.captured] : 0)) return [];
  const turned = flip(p.fen);
  if (!turned) return [];
  const old = new Set(new Chess(from).moves({ square: p.move.from, verbose: true }).filter((m) => m.captured).map((m) => m.to as string));
  return new Chess(turned).moves({ square: p.move.to, verbose: true })
    .filter((m) => m.captured && !old.has(m.to) && gainOf({ san: m.san, uci: m.lan, fen: m.after, move: m }) >= 1)
    .sort((a, b) => VALUE[b.captured!] - VALUE[a.captured!])
    .map((m) => ({ square: m.to, type: m.captured! }));
}

/** A bishop or rook that ties a dearer piece to the king wins something even where it can be taken. */
function pinsDearer({ fen, best }: Scene): Reason | null {
  const found = pinBy(best.fen, best.move.to);
  if (!found || found.behind.type !== 'k' || VALUE[found.pinned.type] <= VALUE[best.move.piece] || pinBy(fen, best.move.from)?.pinned.square === found.pinned.square) return null;
  const what = `the ${named(found.pinned.type)} on ${found.pinned.square} to the king`;
  return { hint: `There was a way to pin ${what}.`, why: `${best.san} pins ${what}.` };
}

/** What a move does to the other side, in words that follow "which". `next` is the answer in the engine's line. */
function effectOf(from: string, p: Played, whose: 'your' | 'the', next: Played | undefined): string | null {
  const pinned = pinBy(p.fen, p.move.to);
  if (pinned && pinned.pinned.type !== 'p' && exchangeOn(p.fen, p.move.to) === 0 && pinBy(from, p.move.from)?.pinned.square !== pinned.pinned.square) {
    return `pins ${whose} ${named(pinned.pinned.type)} on ${pinned.pinned.square} to the ${named(pinned.behind.type)}`;
  }
  const all = threatsOf(from, p);
  const pieces = all.filter((t) => t.type !== 'p');
  // An attack on a pawn only means something when the other side has to look after it.
  const cares = (q: string) => !!next && (next.move.from === q || attackers(next.fen, q, next.move.color).length > attackers(p.fen, q, next.move.color).length);
  const targets = pieces.length ? pieces.slice(0, 2) : p.move.captured ? [] : all.filter((t) => cares(t.square)).slice(0, 1);
  return targets.length ? `${p.move.piece === 'p' && targets[0]!.type === 'p' ? 'challenges' : 'attacks'} ${list(targets.map((t) => `${whose} ${named(t.type)} on ${t.square}`))}` : null;
}

/** The opponent's answer hurts, and after the best move it would not be there. */
function allows(s: Scene): Reason | null {
  const { best, reply, line } = s;
  const how = allowed(s);
  if (!how || !reply) return null;
  const again = play(best.fen, reply.uci);
  // Still there, still safe and still doing the same: then it is no difference.
  if (again && again.move.piece === reply.move.piece && exchangeOn(again.fen, again.move.to) <= (again.move.captured ? VALUE[again.move.captured] : 0) && replyDoes(best.fen, again, best, line[2]) === replyDoes(s.move.fen, reply, s.move, line[2])) return null;
  return { hint: `${how} There was a move that avoids this.`, why: `${how} ${best.san} avoids this.` };
}
function allowed({ move, reply, line }: Scene): string | null {
  const what = reply && replyDoes(move.fen, reply, move, line[2]);
  return what ? `${move.san} lets your opponent play ${reply.san}, which ${what}.` : null;
}
function replyDoes(fen: string, reply: Played, move: Played, next: Played | undefined): string | null {
  const { captured, piece, to } = reply.move;
  // Taking back is expected, and so is a pawn that is taken back at once.
  if (captured && move.move.captured && to === move.move.to) return null;
  if (captured === 'p' && next?.move.captured && next.move.to === to) return null;
  if (captured && captured !== 'p') {
    const gain = gainOf(reply);
    const back = next?.move.captured ? VALUE[next.move.captured] : 0;
    if (gain > 0) return back >= VALUE[captured] ? null : `takes your ${named(captured)} on ${to}`;
    return captured === piece ? `trades ${many(piece)}` : `trades a ${named(piece)} for your ${named(captured)}`;
  }
  return effectOf(fen, reply, 'your', next) ?? (reply.san.endsWith('+') && !captured ? 'comes with check' : null);
}
const many = (type: string): string => (type === 'q' ? 'queens' : `${named(type)}s`);

const rights = (fen: string, me: 'w' | 'b'): string => fen.split(' ')[2]!.replace(me === 'w' ? /[^KQ]/g : /[^kq]/g, '');
const castled = (p: Played): boolean => p.san.startsWith('O-O');
const queens = (fen: string): boolean => /q/.test(fen.split(' ', 1)[0]!) && /Q/.test(fen.split(' ', 1)[0]!);

function givesUpCastling({ fen, move, best, me }: Scene): Reason | null {
  if (castled(move) || move.move.piece !== 'k' || !rights(fen, me) || !queens(move.fen) || (!castled(best) && rights(best.fen, me) !== rights(fen, me))) return null;
  const how = `${move.san} gives up castling.`;
  return { hint: how, why: `${how} ${best.san} keeps ${castled(best) ? 'your king safe' : 'it possible'}.` };
}

function attacks({ fen, best, answer }: Scene): Reason | null {
  const does = effectOf(fen, best, 'the', answer);
  if (!does) return null;
  return { hint: does.startsWith('pins') ? `There was a pin on the ${/pins the (\w+)/.exec(does)![1]}.` : `There was a move that ${does}.`, why: `${best.san} ${does}.` };
}

function castles({ best, move }: Scene): Reason | null {
  return castled(best) && !castled(move) ? { hint: 'It was a good moment to castle.', why: `${best.san} brings your king to safety first.` } : null;
}

/** Both moves belong to the engine's plan, and only the order differs. */
function order(s: Scene): Reason | null {
  const { move, best, line, bestLine } = s;
  // A move that only answers a check doesn't show a plan.
  const later = bestLine.some((p, i) => i > 0 && i % 2 === 0 && p.uci === move.uci && !bestLine[i - 1]!.san.includes('+'));
  if (!later) return null;
  const after = line.some((p, i) => i > 0 && i % 2 === 0 && p.uci === best.uci);
  const now = allowed(s);
  const how = now ? ` Played at once, ${now}` : '';
  return { hint: `The idea is right, but another move comes first.${how}`,
    why: `${after ? `The engine plays the same two moves the other way round: ${best.san} first, then ${move.san}.` : `The engine plays ${best.san} first and ${move.san} after it.`}${how}` };
}

function prepares({ fen, me, best, bestLine }: Scene): Reason | null {
  const next = bestLine[2];
  if (!next || best.move.captured || next.move.captured || next.move.from === best.move.to || (next.move.piece === 'k' && !castled(next))) return null;
  const turned = flip(best.fen);
  if (!turned || !play(turned, next.uci)) return null;
  const rank = me === 'w' ? Number(next.move.to[1]) : 9 - Number(next.move.to[1]);
  const guards = (on: string) => attackers(on, next.move.to, me);
  const opened = (castled(next) || 'nbr'.includes(next.move.piece)) && !play(fen, next.uci);
  const supported = next.move.piece === 'p' && rank >= 4 && guards(best.fen).includes(best.move.to) && !guards(fen).includes(best.move.from);
  if (opened && castled(next)) return { hint: 'There was a move that makes castling possible.', why: `${best.san} makes castling possible.` };
  return opened || supported ? { hint: 'There was a move that prepares the next step.', why: `${best.san} prepares ${next.san}.` } : null;
}

const HOME = { w: ['b1', 'g1', 'c1', 'f1'], b: ['b8', 'g8', 'c8', 'f8'] };
const develop = (p: Played, me: 'w' | 'b'): boolean => 'nb'.includes(p.move.piece) && HOME[me].includes(p.move.from) && Number(p.fen.split(' ')[5]) <= 15;
function develops({ best, move, me }: Scene): Reason | null {
  if (!develop(best, me) || develop(move, me)) return null;
  const name = named(best.move.piece);
  return { hint: `There was still a ${name} to develop.`, why: `${best.san} develops the ${name}${castled(move) ? ' before castling' : ''}.` };
}

const square = (f: number, r: number): string => (f >= 0 && f < 8 && r >= 1 && r <= 8 ? `${'abcdefgh'[f]}${r}` : '');
const at = (s: string): [number, number] => [s.charCodeAt(0) - 97, Number(s[1])];
const pawnsOf = (fen: string, side: 'w' | 'b'): string[] => new Chess(fen).board().flat().flatMap((p) => (p?.type === 'p' && p.color === side ? [p.square] : []));

function centre({ best, move, me }: Scene): Reason | null {
  if (best.move.piece !== 'p' || best.move.captured) return null;
  const [f, r] = at(best.move.to);
  const step = me === 'w' ? 1 : -1;
  const theirs = pawnsOf(best.fen, other(me));
  const hit = [f - 1, f + 1].map((x) => square(x, r + step)).filter((q) => theirs.includes(q));
  const what = `the pawn${hit.length > 1 ? 's' : ''} on ${list(hit)}`;
  if (hit.length) return { hint: `There was a way to challenge ${what}.`, why: `${best.san} challenges ${what}.` };
  const central = (p: Played) => p.move.piece === 'p' && /^[de][45]$/.test(p.move.to);
  return central(best) && !central(move) ? { hint: 'There was space to take in the centre.', why: `${best.san} takes space in the centre.` } : null;
}

function passer({ best, me }: Scene): Reason | null {
  if (best.move.piece !== 'p') return null;
  const [f, r] = at(best.move.to);
  const blocked = pawnsOf(best.fen, other(me)).some((q) => { const [x, y] = at(q); return Math.abs(x - f) <= 1 && (y - r) * (me === 'w' ? 1 : -1) > 0; });
  return blocked ? null : { hint: 'There was a passed pawn to push.', why: `${best.san} pushes the passed pawn.` };
}

/** One of the two moves trades pieces and the other one doesn't. */
function trade({ move, best, reply, answer }: Scene): Reason | null {
  const traded = (p: Played, back: Played | undefined): string | null => {
    const { captured, piece, to } = p.move;
    if (!captured || captured === 'p' || piece === 'p' || back?.move.to !== to || !back.move.captured || VALUE[captured] !== VALUE[piece]) return null;
    return captured === piece ? many(piece) : `a ${named(piece)} for a ${named(captured)}`;
  };
  const [mine, theirs] = [traded(move, reply), traded(best, answer)];
  if (mine && best.move.to === move.move.to) return { hint: `It is right to take on ${best.move.to}, but not to trade ${mine}.`, why: `${move.san} trades ${mine}. ${best.san} takes with the ${named(best.move.piece)} instead.` };
  if (mine && !best.move.captured) return { hint: `The engine would not trade ${mine} yet.`, why: `${move.san} trades ${mine}. ${best.san} keeps the pieces on the board.` };
  if (theirs && !move.move.captured) return { hint: `The engine would trade ${theirs} here.`, why: `${best.san} trades ${theirs}.` };
  return null;
}

/** The best move opens the way for a trade that was not possible before. */
function offers({ fen, best, answer, bestLine, reply }: Scene): Reason | null {
  const back = bestLine[2];
  const type = answer?.move.captured;
  if (best.move.captured || !answer || !type || 'pk'.includes(type) || answer.move.piece !== type || back?.move.to !== answer.move.to || reply?.uci === answer.uci) return null;
  const turned = flip(fen);
  if (!turned || play(turned, answer.uci)) return null;
  return { hint: `There was a way to offer a trade of ${many(type)}.`, why: `${best.san} offers a trade of ${many(type)}.` };
}

/** Two pieces could go to the same square, and it was the other one's turn. */
function sameSquare({ move, best }: Scene): Reason | null {
  const { to, piece, captured } = best.move;
  if (move.move.to !== to || move.move.from === best.move.from) return null;
  if (captured) return { hint: `It is right to take on ${to}, but with another piece.`, why: `Both moves take on ${to}. The engine takes with the ${named(piece)}.` };
  if (piece !== move.move.piece) return null;
  return { hint: `${to} is the right square, but for the other ${named(piece)}.`, why: `Both moves bring a ${named(piece)} to ${to}. The engine brings the one from ${best.move.from}.` };
}

/** The same piece, but on a square from where it does more. */
function betterSquare({ move, best, me }: Scene): Reason | null {
  if (move.move.from !== best.move.from || !'nbr'.includes(best.move.piece) || best.move.captured || move.move.captured) return null;
  const reach = (p: Played) => { const turned = flip(p.fen); return turned ? new Chess(turned).moves({ square: p.move.to }).length : null; };
  const [here, there] = [reach(move), reach(best)];
  const name = named(best.move.piece);
  const hint = `The ${name} had a more active square.`;
  if (here !== null && there !== null && there - here >= 3) return { hint, why: `The ${name} is more active on ${best.move.to}, where it has ${there} moves. On ${move.move.to} it has ${here}.` };
  const rank = (p: Played) => (me === 'w' ? Number(p.move.to[1]) : 9 - Number(p.move.to[1]));
  return name !== 'rook' && rank(move) <= 2 && rank(best) >= 4 ? { hint, why: `${best.san} keeps the ${name} active. ${move.san} takes it back.` } : null;
}

function rookFile({ best, me, move }: Scene): Reason | null {
  const { piece, from, to } = best.move;
  if (piece !== 'r' || from[0] === to[0] || best.move.captured) return null;
  if (attackers(best.fen, to, me).some((q) => q[0] === to[0] && q !== from && new Chess(best.fen).get(q as Square)?.type === 'r')) return { hint: 'There was a way to double the rooks.', why: `${best.san} doubles the rooks on the ${to[0]}-file.` };
  const has = (side: 'w' | 'b') => pawnsOf(best.fen, side).some((q) => q[0] === to[0]);
  // Without a pawn of its own in the way the rook looks down the file. Two rooks for the same file is another matter.
  if (has(me) || move.move.to === to) return null;
  const kind = has(other(me)) ? 'half-open' : 'open';
  return { hint: `There was ${kind === 'open' ? 'an open' : 'a half-open'} file for a rook.`, why: `${best.san} puts a rook on the ${kind} ${to[0]}-file.` };
}

/** A pawn move in front of a king that is shut in by its own men. */
function luft({ fen, best, me }: Scene): Reason | null {
  if (best.move.piece !== 'p') return null;
  const king = kingSquare(fen, me);
  const [f, r] = at(king);
  if (r !== (me === 'w' ? 1 : 8) || f === 3 || f === 4) return null;
  const exits = (on: string) => [f - 1, f, f + 1].map((x) => square(x, me === 'w' ? 2 : 7)).filter((q) => q && !new Chess(on).get(q as Square) && !attackers(on, q, other(me)).length).length;
  return !exits(fen) && exits(best.fen) ? { hint: 'Your king could use an escape square.', why: `${best.san} gives your king an escape square.` } : null;
}

function space({ best, me }: Scene): Reason | null {
  if (best.move.piece !== 'p' || best.move.captured) return null;
  const [f, r] = at(best.move.to);
  if ((me === 'w' ? r : 9 - r) < 4 || f === 3 || f === 4) return null;
  if (f === 2 && Number(best.fen.split(' ')[5]) <= 12) return { hint: 'There was a way to fight for the centre.', why: `${best.san} fights for the centre.` };
  const wing = f < 3 ? 'queenside' : 'kingside';
  return { hint: `There was space to take on the ${wing}.`, why: `${best.san} takes space on the ${wing}.` };
}
