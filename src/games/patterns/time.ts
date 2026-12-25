import { shortOfTime, tooFast } from '../clock';
import { isMistake } from '../judge';
import { drillAddress } from '../tasks';
import { count, examplesOf, lossOf, MIN_CASES, percent, PRACTISE, resultsOf, showGame, timesIn, type Evidence, type Found, type Spot } from './shared';

const timed = (e: Evidence): Spot[] => e.reviewed.filter((f) => f.game.clock).flatMap((f) => f.review!.moves.map((review) => ({ f, ply: review.ply, review })));
const timedGames = (e: Evidence): number => e.reviewed.filter((f) => f.game.clock).length;
const slips = (spots: Spot[]): Spot[] => spots.filter((s) => isMistake(s.review!.judgement));

export function losesOnTime(e: Evidence): Found[] {
  const losses = e.all.filter((f) => f.game.result === 'loss' && f.game.clock);
  const these = losses.filter((f) => f.game.ending === 'time');
  if (these.length < MIN_CASES || these.length < losses.length * 0.2) return [];
  // Were any of them still fine on the board? Only reviewed games can tell.
  const fine = these.filter((f) => f.review && (f.game.color === 'white' ? 1 : -1) * f.review.evals.at(-1)! > -100);
  const spots = these.map((f) => ({ f, ply: f.game.ucis.length - (f.game.ucis.length % 2 === (f.game.color === 'white' ? 1 : 0) ? 0 : 1) }));
  return [{
    id: 'loses-on-time', kind: 'weakness', area: 'time', title: 'Your clock loses games',
    detail: `${these.length} of your ${count(losses.length, 'loss', 'losses')} came on time.${fine.length ? ` In ${fine.length} of them the position was still about level or better.` : ''}`,
    advice: 'Decide faster in positions you know, and aim to have half your time left at move 20. Games with a few extra seconds per move also help.',
    count: these.length, total: losses.length, examples: examplesOf(spots), action: showGame(spots[0]!),
    tally: `${these.length} of ${count(losses.length, 'loss', 'losses')}`, cost: these.length * 0.4,
  }];
}

/** Compares how often moves go wrong in one situation and in all others. */
function morePerMove(e: Evidence, when: (s: Spot) => boolean, factor: number) {
  const moves = timed(e);
  const [inside, outside] = [moves.filter(when), moves.filter((s) => !when(s))];
  const these = slips(inside);
  const rate = these.length / inside.length;
  const usual = slips(outside).length / outside.length;
  const games = new Set(these.map((s) => s.f.game.id)).size;
  return inside.length >= 20 && outside.length >= 20 && these.length >= 5 && games >= 3 && rate >= usual * factor ? { inside, these, rate, usual } : null;
}

export function timeTrouble(e: Evidence): Found[] {
  const found = morePerMove(e, (s) => shortOfTime(s.f.game, s.ply), 1.5);
  if (!found) return [];
  const { inside, these, rate, usual } = found;
  const list = [...new Set(these.map((s) => s.f))];
  return [{
    id: 'time-trouble', kind: 'weakness', area: 'time', title: 'You make mistakes when time runs short',
    detail: `With less than a tenth of your time left, ${percent(rate * 100)} of your moves were mistakes, against ${percent(usual * 100)} before that. It happened in ${count(list.length, 'game')}, which ended in ${resultsOf(list)}.`,
    advice: 'Spend less time on moves where nothing is attacked, so that you still have time when it matters.',
    count: these.length, total: inside.length, examples: examplesOf(these), action: PRACTISE,
    tally: timesIn(these.length, timedGames(e)), drill: drillAddress({ cause: 'time-pressure' }), cost: lossOf(these) * 0.7,
  }];
}

export function rushes(e: Evidence): Found[] {
  const found = morePerMove(e, (s) => tooFast(s.f.game, s.ply), 1.25);
  if (!found) return [];
  const { inside, these, rate, usual } = found;
  return [{
    id: 'rushed', kind: 'weakness', area: 'time', title: 'You move too fast when you have time',
    detail: `You played ${count(inside.length, 'move')} within two seconds although plenty of time was left. ${these.length} of them were mistakes. That is ${percent(rate * 100)}, against ${percent(usual * 100)} of your other moves.`,
    advice: 'Take one breath before each move and ask what your opponent threatens. Two extra seconds a move cost you about a minute per game.',
    count: these.length, total: inside.length, examples: examplesOf(these), action: PRACTISE,
    tally: timesIn(these.length, timedGames(e)), drill: drillAddress({ cause: 'rushed' }), cost: lossOf(these) * 0.8,
  }];
}
