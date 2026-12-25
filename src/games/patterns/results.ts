import { chanceFor } from '../judge';
import { scoreOf, type Facts } from '../facts';
import { chanceSwing, count, examplesOf, expectedScore, MIN_CASES, percent, resultsOf, showGame, type Evidence, type Found, type Spot } from './shared';

const WINNING = 88;
/** Better than this for two moves in a row counts as a winning position, so one lucky moment doesn't. */
function firstPly(f: Facts, test: (chance: number) => boolean): number | null {
  const chances = f.review!.evals.map((cp) => chanceFor(f.game.color, cp));
  for (let ply = 0; ply + 3 < chances.length; ply++) if ([0, 1, 2, 3].every((i) => test(chances[ply + i]!))) return ply;
  return null;
}

/** The move after `from` that cost the most. */
function turningPoint(f: Facts, from: number): Spot {
  const later = f.review!.moves.filter((m) => m.ply > from).sort((a, b) => b.loss - a.loss)[0];
  return later ? { f, ply: later.ply, review: later } : { f, ply: f.review!.moves.at(-1)!.ply };
}

export function winningPositions(e: Evidence): Found[] {
  const reached = e.reviewed.flatMap((f) => {
    const ply = firstPly(f, (c) => c >= WINNING);
    return ply === null ? [] : [{ f, ply }];
  });
  const missed = reached.filter(({ f }) => f.game.result !== 'win');
  const share = missed.length / reached.length;
  if (missed.length >= MIN_CASES && share >= 0.25) {
    const spots = missed.map(({ f, ply }) => turningPoint(f, ply));
    return [{
      id: 'winning-not-won', kind: 'weakness', area: 'endgame', title: 'Winning positions slip away',
      detail: `You had a winning position in ${count(reached.length, 'game')} and did not win ${missed.length} of them. Those ended in ${resultsOf(missed.map((m) => m.f))}.`,
      advice: 'When you are clearly ahead, trade pieces, keep your king safe and look first at what your opponent wants. You no longer need brilliant moves.',
      count: missed.length, total: reached.length, tally: `${missed.length} of ${count(reached.length, 'winning position')} not won`, examples: examplesOf(spots), action: showGame(spots[0]!), cost: missed.length * 0.6,
    }];
  }
  if (reached.length < 6 || share > 0.12) return [];
  const won = reached.length - missed.length;
  return [{
    id: 'converts', kind: 'strength', area: 'endgame', title: 'You win your winning positions',
    detail: `You had a winning position in ${count(reached.length, 'game')} and won ${won} of them.`,
    advice: 'Trust your technique: going into a simple, slightly better endgame is a good plan for you.',
    count: won, total: reached.length, examples: examplesOf(reached.filter(({ f }) => f.game.result === 'win').map(({ f, ply }) => ({ f, ply: ownPly(f, ply) }))),
    action: null, cost: won * 0.1,
  }];
}
/** The user's first move from this position on. */
const ownPly = (f: Facts, ply: number): number => (ply % 2 === (f.game.color === 'white' ? 0 : 1) ? ply + 1 : ply + 2);

export function defends(e: Evidence): Found[] {
  const lost = e.reviewed.flatMap((f) => {
    const ply = firstPly(f, (c) => c <= 100 - WINNING);
    return ply === null ? [] : [{ f, ply }];
  });
  const saved = lost.filter(({ f }) => f.game.result !== 'loss');
  if (saved.length < MIN_CASES || saved.length < lost.length * 0.25) return [];
  return [{
    id: 'defends', kind: 'strength', area: 'endgame', title: 'You keep fighting in bad positions',
    detail: `You were close to lost in ${count(lost.length, 'game')} and still got something from ${saved.length} of them: ${resultsOf(saved.map((s) => s.f))}.`,
    advice: 'Keep setting problems when you are worse. It works for you.',
    count: saved.length, total: lost.length, examples: examplesOf(saved.map(({ f, ply }) => ({ f, ply: ownPly(f, ply) })).filter((s) => s.ply <= s.f.game.ucis.length)),
    action: null, cost: saved.length * 0.3,
  }];
}

/** Strength: one colour scores clearly better than the other. */
export function betterColor(e: Evidence): Found[] {
  const [white, black] = (['white', 'black'] as const).map((c) => e.all.filter((f) => f.game.color === c)) as [Facts[], Facts[]];
  if (Math.min(white.length, black.length) < 10) return [];
  const [good, other, name] = scoreOf(white) > scoreOf(black) ? [white, black, 'White'] : [black, white, 'Black'];
  const [score, usual] = [scoreOf(good), scoreOf(other)];
  // White wins a little more often at every level, so that alone is no strength.
  if (score - usual < Math.max(name === 'White' ? 12 : 6, chanceSwing(Math.min(white.length, black.length), usual))) return [];
  const wins = good.filter((f) => f.game.result === 'win');
  return [{
    id: 'color', kind: 'strength', area: 'plans', title: `You are strong with ${name}`,
    detail: `You scored ${percent(score)} in ${count(good.length, 'game')} with ${name} and ${percent(usual)} with the other colour.`,
    advice: `Your openings with ${name} work, so put your study time into the other colour.`,
    count: wins.length, total: good.length, examples: examplesOf(wins.map((f) => ({ f, ply: Math.min(f.game.ucis.length, name === 'White' ? 21 : 22) }))), action: null,
    cost: ((score - usual) / 100) * good.length * 0.3,
  }];
}

const MIN_RATED = 8;
const GAP = 75;

/** Results against clearly stronger and clearly weaker players, measured against what the ratings predict. */
export function opponents(e: Evidence): Found[] {
  const by = (test: (gap: number) => boolean) => e.all.filter(({ game: { me, opponent } }) => me.rating && opponent.rating && test(opponent.rating - me.rating));
  const groups = [
    { id: 'stronger', list: by((g) => g >= GAP), who: 'stronger opponents' },
    { id: 'weaker', list: by((g) => g <= -GAP), who: 'lower-rated opponents' },
  ];
  return groups.flatMap(({ id, list, who }): Found[] => {
    if (list.length < MIN_RATED) return [];
    const [score, expected] = [scoreOf(list), expectedScore(list)!];
    const gap = score - expected;
    if (Math.abs(gap) < Math.max(8, chanceSwing(list.length, expected))) return [];
    const bad = gap < 0;
    const wanted = list.filter((f) => (bad ? f.game.result !== 'win' : f.game.result !== 'loss'));
    const spots = wanted.map((f): Spot => (f.review && bad ? turningPoint(f, 0) : { f, ply: Math.min(f.game.ucis.length, f.game.color === 'white' ? 21 : 22) }));
    return [{
      id: `against-${id}`, kind: bad ? 'weakness' : 'strength', area: 'plans',
      title: bad ? (id === 'stronger' ? 'You do worse than you should against stronger opponents' : 'You drop points against lower-rated opponents')
        : id === 'stronger' ? 'You hold your own against stronger opponents' : 'You are reliable against lower-rated opponents',
      detail: `You scored ${percent(score)} in ${count(list.length, 'game')} against ${who}. The ratings suggest ${percent(expected)}.`,
      advice: bad
        ? id === 'stronger' ? 'Play your normal openings and plans. A higher rating is no reason to hold back or to gamble.' : 'Play these games as seriously as the others: keep your pieces protected and let the opponent make the first mistake.'
        : id === 'stronger' ? 'Look for more of these games. They teach you the most and you can take points in them.' : 'Your basics are sound. Playing stronger opponents would teach you more.',
      count: wanted.length, total: list.length, tally: bad ? `${wanted.length} of ${count(list.length, 'game')} not won` : undefined, examples: examplesOf(spots), action: bad && spots[0] ? showGame(spots[0]) : null, cost: (Math.abs(gap) / 100) * list.length,
    }];
  });
}
