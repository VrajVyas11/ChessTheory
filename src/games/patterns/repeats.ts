import { moveNumber } from '@/domain/chess';
import { mean, type Facts } from '../facts';
import { visitsOf } from '../positions';
import { bookKey, fenBefore } from '../replay';
import { drillAddress } from '../tasks';
import type { Pattern } from '../types';
import { count, exampleAt, gameLink, percent, resultsOf, type Evidence, type Found, type Spot } from './shared';

const MOST = 3;

/** The very same mistake again: one position, one wrong move, two games or more. */
export function repeatedMoves(e: Evidence): Pattern[] {
  const mistakes = new Map<string, { position: string; uci: string; spots: Spot[] }>();
  for (const f of e.reviewed) {
    for (const review of f.mistakes) {
      const position = bookKey(fenBefore(f.game, review.ply));
      const uci = f.game.ucis[review.ply - 1]!;
      const group = mistakes.get(`${position}|${uci}`) ?? { position, uci, spots: [] };
      group.spots.push({ f, ply: review.ply, review });
      mistakes.set(`${position}|${uci}`, group);
    }
  }
  const facts = new Map(e.all.map((f) => [f.game.id, f]));
  const visits = visitsOf(e.all.map((f) => f.game), new Set([...mistakes.values()].map((m) => m.position)));
  return [...mistakes].flatMap(([id, { position, uci, spots }]): Found[] => {
    const here = visits.get(position)!;
    const factsOf = (list: typeof here): Facts[] => [...new Set(list.map((v) => facts.get(v.game.id)!))];
    // Games that wait for their review count too: the move is as bad there.
    const these = factsOf(here.filter((v) => v.game.ucis[v.ply - 1] === uci));
    if (these.length < 2) return [];
    const all = factsOf(here);
    const last = spots.reduce((a, b) => (b.f.game.playedAt > a.f.game.playedAt ? b : a));
    const { best } = last.review!;
    const san = last.f.game.sans[last.ply - 1]!;
    const loss = mean(spots.map((s) => s.review!.loss));
    return [{
      id: `repeat:${id}`, kind: 'weakness', area: last.review!.phase === 'opening' ? 'opening' : 'tactics',
      title: `You played ${moveNumber(last.ply)}${san} here in ${count(these.length, 'game')}`,
      detail: `${these.length === all.length ? `This position came up in ${count(all.length, 'game')}, and you played ${san} each time.` : `This position came up in ${count(all.length, 'game')}. In ${these.length} of them you played ${san}.`} Those games ended in ${resultsOf(these)}.`,
      advice: `${moveNumber(last.ply)}${best.san} is better. ${san} costs about ${percent(loss)} of your winning chances.`,
      count: these.length, total: all.length, examples: [exampleAt(last)],
      action: { label: 'Look at the latest game', to: gameLink(last.f.game, last.ply) },
      drill: drillAddress({ position, played: uci }), cost: (loss / 100) * these.length,
    }];
  }).sort((a, b) => b.cost - a.cost).slice(0, MOST).map(({ cost: _cost, ...p }) => p);
}
