import { attackers } from '../tactics';
import { mine, scoreOf, type Facts } from '../facts';
import { fenBefore, type Step } from '../replay';
import { compared, count, examplesOf, gameLink, MIN_CASES, reviewAt, shortfall, showGame, timesIn, type Evidence, type Found, type Spot } from './shared';

/** Habits that show in the moves alone, so they are found in every game and not only in reviewed ones. */

interface Habit { id: string; title: string; detail: (these: number, all: number) => string; advice: string; minShare: number; spots: Spot[]; from: Facts[]; anyScore?: boolean }

const MIN_HABIT = 4;
/** Habits only count as a weakness when the games with them went worse. */
function habit({ id, title, detail, advice, minShare, spots, from, anyScore }: Habit): Found[] {
  const these = spots.map((s) => s.f);
  const others = from.filter((f) => !these.includes(f));
  if (spots.length < (anyScore ? MIN_CASES : MIN_HABIT) || spots.length < from.length * minShare) return [];
  const cost = shortfall(these, others);
  if (others.length >= MIN_CASES ? cost <= (anyScore ? 0 : 0.05) : !anyScore || scoreOf(these) > 60) return [];
  return [{
    id, kind: 'weakness', area: 'plans', title, detail: detail(spots.length, from.length) + compared(these, others), advice,
    count: spots.length, total: from.length, tally: timesIn(spots.length, from.length), examples: examplesOf(spots), action: showGame(spots[0]!), cost: spots.length * Math.max(0.05, cost),
  }];
}
const spot = (f: Facts, ply: number): Spot => ({ f, ply, review: reviewAt(f, ply) });
const moveOf = (f: Facts, move: number): number => move * 2 - (f.game.color === 'white' ? 1 : 0);

const SETUP_BY = 9;
const BREAK_BY = 15;
const played = (steps: Step[], from: string, to: string, by: number): boolean => steps.some((s) => s.from === from && s.to === to && s.ply <= by * 2);

/** ...d6, ...g6 and ...Bg7 with the knight on f6: the plan is to hit the centre with ...c5 or ...e5. */
export function missingBreak(e: Evidence): Found[] {
  const from = e.all.filter((f) => {
    const own = mine(f);
    return f.game.color === 'black' && f.steps.length >= BREAK_BY * 2 && played(own, 'f8', 'g7', SETUP_BY) && played(own, 'g7', 'g6', SETUP_BY)
      && played(own, 'd7', 'd6', SETUP_BY) && played(own, 'g8', 'f6', SETUP_BY);
  });
  const isBreak = (s: Step) => s.piece === 'p' && (s.to === 'c5' || s.to === 'e5') && 'ce'.includes(s.from[0]!);
  const spots = from.filter((f) => !mine(f).some((s) => isBreak(s) && s.ply <= BREAK_BY * 2)).map((f): Spot => {
    // Best shown where the engine wanted the break too.
    const wanted = f.review?.moves.find((m) => m.ply <= BREAK_BY * 2 && /^[ce]5$/.test(m.best.san));
    return spot(f, wanted?.ply ?? moveOf(f, 12));
  });
  return habit({
    id: 'no-break', title: 'You wait too long with ...c5 or ...e5', from, spots, minShare: 0.3, anyScore: true,
    detail: (n, all) => `In ${n} of ${count(all, 'game')} with the Pirc or King's Indian setup you had played neither pawn move by move ${BREAK_BY}.`,
    advice: 'This setup lets White have the centre so that you can attack it. Once you have castled, look for ...e5 or ...c5 on every move.',
  });
}

const CASTLE_BY = 12;
export function lateCastling(e: Evidence): Found[] {
  // Without queens the king is often better in the middle.
  const from = e.all.filter((f) => f.steps.length >= 30 && !f.steps.some((s) => s.captured === 'q' && s.ply <= CASTLE_BY * 2));
  const spots = from.filter((f) => !mine(f).some((s) => s.castles && s.ply <= CASTLE_BY * 2)).map((f) => spot(f, moveOf(f, CASTLE_BY)));
  return habit({
    id: 'late-castling', title: 'You castle late or not at all', from, spots, minShare: 0.25,
    detail: (n, all) => `In ${n} of ${count(all, 'game')} you had not castled by move ${CASTLE_BY} although the queens were still on.`,
    advice: `Make castling the goal of your first ten moves. Before starting anything in the centre, ask whether your king is safe.`,
  });
}

/** Moves from the repertoire and moves the engine likes are not a bad habit. */
const blameless = (f: Facts, ply: number): boolean => ply <= (f.book?.plies ?? 0) || reviewAt(f, ply)?.judgement === 'best';
const OPENING_MOVES = 8;

export function samePieceTwice(e: Evidence): Found[] {
  const from = e.all.filter((f) => f.steps.length >= 30);
  const spots = from.flatMap((f): Spot[] => {
    const at = new Set<string>();
    for (const s of mine(f)) {
      if (s.ply > OPENING_MOVES * 2) break;
      const again = at.delete(s.from);
      if ('nb'.includes(s.piece)) at.add(s.to);
      if (!again || s.captured || blameless(f, s.ply)) continue;
      const chased = attackers(fenBefore(f.game, s.ply), s.from, f.game.color === 'white' ? 'b' : 'w').length > 0;
      if (!chased) return [spot(f, s.ply)];
    }
    return [];
  });
  return habit({
    id: 'same-piece-twice', title: 'You move the same piece twice in the opening', from, spots, minShare: 0.25,
    detail: (n, all) => `In ${n} of ${count(all, 'game')} you moved a knight or bishop again within the first ${OPENING_MOVES} moves, without taking anything and without being attacked.`,
    advice: 'Bring out a new piece with each move until all of them are in play, unless there is something to win.',
  });
}

const QUEEN_BY = 6;
export function earlyQueen(e: Evidence): Found[] {
  const from = e.all.filter((f) => f.steps.length >= 30);
  const home = (f: Facts, square: string) => (f.game.color === 'white' ? '12' : '78').includes(square[1]!);
  const spots = from.flatMap((f): Spot[] => {
    const out = mine(f).find((s) => s.piece === 'q' && s.ply <= QUEEN_BY * 2 && !home(f, s.to));
    return out && !out.captured && !blameless(f, out.ply) ? [spot(f, out.ply)] : [];
  });
  return habit({
    id: 'early-queen', title: 'Your queen comes out too early', from, spots, minShare: 0.2,
    detail: (n, all) => `In ${n} of ${count(all, 'game')} your queen was in the open by move ${QUEEN_BY}.`,
    advice: 'Develop knights and bishops first. An early queen gets chased, and your opponent develops with every attack on it.',
  });
}

export function fianchettoBishop(e: Evidence): Found[] {
  const isHome = (f: Facts, s: Step) => s.piece === 'b' && s.to === (f.game.color === 'white' ? 'g2' : 'g7') && s.ply <= 24;
  const from = e.all.filter((f) => mine(f).some((s) => isHome(f, s)));
  const spots = from.flatMap((f): Spot[] => {
    let at: string | null = null;
    for (const s of mine(f)) {
      if (s.ply > 50) break;
      if (isHome(f, s)) at = s.to;
      else if (at && s.from === at) {
        const back = f.steps[s.ply];
        if (s.captured === 'n' && back?.to === s.to && back.captured === 'b') return blameless(f, s.ply) ? [] : [spot(f, s.ply)];
        at = s.piece === 'b' ? s.to : null;
      }
    }
    return [];
  });
  return habit({
    id: 'fianchetto-bishop', title: 'You give up the bishop that guards your king', from, spots, minShare: 0.2,
    detail: (n, all) => `In ${n} of ${count(all, 'game')} with a bishop on g7 or g2 you traded it for a knight before move 25.`,
    advice: 'Without that bishop the dark or light squares around your king stay weak. Only trade it when you win something clear for it.',
  });
}

const EARLY = 10;
/** Strength: the king is safe early and it shows in the results. */
export function quickCastling(e: Evidence): Found[] {
  const from = e.all.filter((f) => f.steps.length >= 30);
  const quick = from.filter((f) => mine(f).some((s) => s.castles && s.ply <= EARLY * 2));
  const others = from.filter((f) => !quick.includes(f));
  if (quick.length < 8 || quick.length < from.length * 0.6 || (others.length >= MIN_CASES && shortfall(others, quick) < 0.05)) return [];
  const first = quick[0]!;
  const ply = (f: Facts) => mine(f).find((s) => s.castles)!.ply;
  return [{
    id: 'quick-castling', kind: 'strength', area: 'plans', title: 'You get your king safe early',
    detail: `You castled within ${EARLY} moves in ${quick.length} of ${count(from.length, 'game')}.${compared(quick, others)}`,
    advice: 'Keep doing it. It gives you a free hand in the centre afterwards.',
    count: quick.length, total: from.length, examples: examplesOf(quick.map((f) => spot(f, ply(f)))),
    action: { label: 'Look at one of these games', to: gameLink(first.game, ply(first)) }, cost: 0.02 * quick.length,
  }];
}
