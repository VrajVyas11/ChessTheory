import { mean } from '../facts';
import { PHASE_NAME, PIECE_NAME, PIECES_NAME } from '../names';
import { afterCapture, drillAddress, pieceTaken } from '../tasks';
import type { Cause, Phase } from '../types';
import { count, examplesOf, lossOf, percent, PRACTISE, timesIn, type Evidence, type Found, type Spot } from './shared';

const all = (e: Evidence): Spot[] => e.reviewed.flatMap((f) => f.mistakes.map((review) => ({ f, ply: review.ply, review })));
const movesOf = (e: Evidence): Spot[] => e.reviewed.flatMap((f) => f.review!.moves.map((review) => ({ f, ply: review.ply, review })));
const games = (spots: Spot[]): number => new Set(spots.map((s) => s.f.game.id)).size;

const PHASE_MOVES = 40;
const PHASE_ADVICE: Record<Phase, string> = {
  opening: 'Learn the first moves of the lines you meet most, and look at your opponent\'s threat before each developing move.',
  middlegame: 'Before every move, check what your opponent could take or attack next. That alone prevents most of these.',
  endgame: 'Bring your king to the centre early and count pawn races to the end before you start one.',
};

const PHASE_PRAISE: Record<Phase, string> = {
  opening: 'You come out of the opening in good shape. Put your study time into what follows it.',
  middlegame: 'Keep the pieces on when you have the choice.',
  endgame: 'Trade into an endgame when you have the choice.',
};

/** One phase costs clearly more, or clearly less, per move than the other two. */
export function phases(e: Evidence): Found[] {
  const moves = movesOf(e);
  return (['opening', 'middlegame', 'endgame'] as const).flatMap((phase): Found[] => {
    const inside = moves.filter((s) => s.review!.phase === phase);
    const outside = moves.filter((s) => s.review!.phase !== phase);
    if (inside.length < PHASE_MOVES || outside.length < PHASE_MOVES) return [];
    const [here, there] = [mean(inside.map((s) => s.review!.loss)), mean(outside.map((s) => s.review!.loss))];
    const slips = all(e).filter((s) => s.review!.phase === phase);
    const total = all(e).length;
    const worse = here >= there * 1.4 && slips.length >= 5 && games(slips) >= 3;
    const better = here <= there * 0.6 && games(inside) >= 5;
    if (!worse && !better) return [];
    const name = PHASE_NAME[phase];
    const rate = `Each ${name} move costs you ${here.toFixed(1)}% of your winning chances on average, and the other moves ${there.toFixed(1)}%.`;
    return [{
      id: `phase:${phase}`, kind: worse ? 'weakness' : 'strength', area: phase === 'opening' ? 'opening' : phase === 'endgame' ? 'endgame' : 'tactics',
      title: worse ? `The ${name} is where your games slip` : `Your ${name} play is solid`,
      detail: worse ? `${slips.length} of your ${count(total, 'mistake')} came there. ${rate}` : `Only ${slips.length} of your ${count(total, 'mistake')} came there. ${rate}`,
      advice: worse ? PHASE_ADVICE[phase] : PHASE_PRAISE[phase],
      count: slips.length, total, examples: examplesOf(slips), action: worse ? PRACTISE : null,
      ...(worse && { tally: `${slips.length} mistakes in ${count(e.reviewed.length, 'game')}`, drill: drillAddress({ phase }) }),
      cost: worse ? lossOf(slips) * 0.5 : ((there - here) / 100) * inside.length,
    }];
  });
}

const CAUSES: Partial<Record<Cause, { title: string; what: string; advice: string }>> = {
  'hung-piece': { title: 'You leave pieces undefended', what: 'a piece of yours was left without enough protection and fell', advice: 'Before you let go of a piece, name every enemy piece that can reach its square. Then check what your move stopped protecting.' },
  'missed-capture': { title: 'You miss free pieces', what: 'you could have won material with one capture', advice: 'After each move by your opponent, look at all captures first, even the ones that seem odd.' },
  'missed-mate': { title: 'You miss checkmates', what: 'a forced checkmate was there', advice: 'When the enemy king is exposed, go through every check before anything else.' },
  'allowed-mate': { title: 'You overlook mating attacks', what: 'your move allowed a forced checkmate', advice: 'When enemy pieces gather near your king, look at each of their checks before you move.' },
  'back-rank': { title: 'Your back rank is weak', what: 'your king was shut in and got mated on the back rank', advice: 'Give your king a way out with a pawn move such as h3 or h6 once the rooks are in play.' },
  fork: { title: 'You walk into forks', what: 'one enemy piece attacked two of yours at once', advice: 'Look at the squares from which a knight or queen would hit two of your pieces, above all when one of them is your king.' },
  pin: { title: 'You walk into pins', what: 'a piece got pinned and then lost', advice: 'Don\'t leave a piece on the same line as your king or queen when a bishop or rook can reach that line.' },
  'missed-threat': { title: 'You overlook what your opponent threatens', what: 'your opponent had a reply that won material by force', advice: 'Before you move, ask what your opponent would play if it were their turn. Then check that your move deals with it.' },
  'king-safety': { title: 'You weaken your own king', what: 'you opened your king\'s shelter and your opponent went straight for it', advice: 'Leave the pawns in front of your king where they are unless you have a concrete reason.' },
  'pawn-push': { title: 'Your pawn moves leave holes', what: 'a pawn move lost the pawn or gave up a square at once', advice: 'Pawns can\'t go back. Before pushing one, look at the squares it stops guarding.' },
  'bad-trade': { title: 'You start trades that lose material', what: 'you gave up more than you got back', advice: 'Count attackers and defenders on the square before the first capture, and add up what each side loses.' },
  passive: { title: 'You retreat when you could act', what: 'you moved a piece back without need while something active was there', advice: 'When nothing is attacked, look for a check, a capture or a pawn move in the centre before moving a piece back.' },
};
const SHARE = 0.12;

/** The same reason again and again. */
export function repeatedCauses(e: Evidence): Found[] {
  const slips = all(e);
  return Object.entries(CAUSES).flatMap(([cause, text]): Found[] => {
    const these = slips.filter((s) => s.review!.causes.includes(cause as Cause));
    if (these.length < 4 || games(these) < 3 || these.length < slips.length * SHARE) return [];
    return [{
      id: `cause:${cause}`, kind: 'weakness', area: cause === 'king-safety' || cause === 'passive' || cause === 'pawn-push' ? 'plans' : 'tactics', title: text.title,
      detail: `In ${these.length} of your ${count(slips.length, 'mistake')} ${text.what}. It happened in ${count(games(these), 'game')} and cost ${percent((lossOf(these) * 100) / these.length)} of your winning chances each time on average.`,
      advice: text.advice, count: these.length, total: slips.length, examples: examplesOf(these), action: PRACTISE,
      tally: timesIn(these.length, e.reviewed.length), drill: drillAddress({ cause: cause as Cause }), cost: lossOf(these),
    }];
  });
}

/** Which piece is it that gets taken? */
export function hungPieceType(e: Evidence): Found[] {
  const hung = all(e).filter((s) => s.review!.causes.includes('hung-piece'));
  if (hung.length < 5) return [];
  const byType = new Map<string, Spot[]>();
  for (const s of hung) {
    const type = pieceTaken(s.f.game, s.review!);
    if (type) byType.set(type, [...(byType.get(type) ?? []), s]);
  }
  const [type, these] = [...byType].sort((a, b) => b[1].length - a[1].length)[0] ?? ['', []];
  if (these.length < 4 || these.length < hung.length / 2) return [];
  const many = PIECES_NAME[type]!;
  return [{
    id: `hung:${type}`, kind: 'weakness', area: 'tactics', title: `It is mostly your ${many} that ${type === 'q' ? 'gets' : 'get'} taken`,
    detail: `Of the ${hung.length} pieces you left hanging, ${these.length} were ${type === 'q' ? 'your queen' : many}.`,
    advice: `Whenever you move a ${PIECE_NAME[type]}, or move something that protects one, check that square twice.`,
    count: these.length, total: hung.length, examples: examplesOf(these), action: PRACTISE,
    tally: timesIn(these.length, e.reviewed.length), drill: drillAddress({ cause: 'hung-piece', piece: type }), cost: lossOf(these) * 0.4,
  }];
}

/** Moves right after the opponent took something go wrong more often than others. */
export function afterCaptures(e: Evidence): Found[] {
  const isAfter = (s: Spot) => afterCapture(s.f.game, s.ply);
  const [after, others] = [movesOf(e).filter(isAfter), movesOf(e).filter((s) => !isAfter(s))];
  const these = all(e).filter(isAfter);
  const rate = these.length / after.length;
  const usual = (all(e).length - these.length) / others.length;
  if (after.length < 30 || these.length < 5 || games(these) < 3 || rate < usual * 1.6) return [];
  return [{
    id: 'after-captures', kind: 'weakness', area: 'tactics', title: 'You slip right after your opponent captures',
    detail: `${percent(rate * 100)} of your moves after a capture were mistakes, against ${percent(usual * 100)} of the others. That is ${these.length} of ${count(after.length, 'move')}.`,
    advice: 'Taking back is not the only choice. Stop after each capture and look for a check, another capture or a better way to take back.',
    count: these.length, total: after.length, examples: examplesOf(these), action: PRACTISE,
    tally: timesIn(these.length, e.reviewed.length), drill: drillAddress({ after: 'capture' }), cost: lossOf(these) * 0.5,
  }];
}
