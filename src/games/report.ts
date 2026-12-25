import type { Repertoire } from '@/domain/types';
import { factsOf, tally, type Facts } from './facts';
import { groupOpenings } from './openings';
import { findPatterns, repeatedMoves } from './patterns';
import { fenBefore } from './replay';
import type { Cause, Game, GameFilter, GameReview, GamesReport, Phase } from './types';

export const NO_FILTER: GameFilter = { site: null, color: null, speed: null, days: null, rated: null };
const DAY = 24 * 3600 * 1000;

export function filterGames(games: Game[], filter: GameFilter, now = Date.now()): Game[] {
  const { site, color, speed, days, rated } = filter;
  return games.filter((g) => (!site || g.site === site) && (!color || g.color === color) && (!speed || g.speed === speed)
    && (rated === null || g.rated === rated) && (!days || g.playedAt >= now - days * DAY));
}

export interface ReportOptions { now?: number; activeId?: string }

export function buildReport(
  games: Game[], reviews: Record<string, GameReview>, repertoires: Repertoire[], filter: GameFilter, options: ReportOptions = {},
): GamesReport {
  const all = filterGames(games.filter((g) => !g.foreign), filter, options.now).map((g) => factsOf(g, reviews[g.id], repertoires));
  const reviewed = all.filter((f) => f.review);
  const openings = groupOpenings(all, repertoires);
  const evidence = { all, reviewed, openings, repertoires, activeId: options.activeId ?? null };
  const ofColor = (color: Game['color']) => tally(all.filter((f) => f.game.color === color));
  return {
    games: all.length, reviewed: reviewed.length, overall: tally(all),
    byColor: { white: ofColor('white'), black: ofColor('black') },
    openings: openings.map((o) => o.row),
    byPhase: { opening: phaseTotals(reviewed, 'opening'), middlegame: phaseTotals(reviewed, 'middlegame'), endgame: phaseTotals(reviewed, 'endgame') },
    causes: countCauses(reviewed),
    trend: reviewed.map(({ game, review }) => ({ gameId: game.id, playedAt: game.playedAt, accuracy: review!.accuracy, rating: game.me.rating }))
      .sort((a, b) => a.playedAt - b.playedAt),
    patterns: findPatterns(evidence),
    repeats: repeatedMoves(evidence),
    mistakes: reviewed.flatMap((f) => f.mistakes.map((review) => ({ gameId: f.game.id, ply: review.ply, fen: fenBefore(f.game, review.ply), review })))
      .sort((a, b) => b.review.loss - a.review.loss),
  };
}

function phaseTotals(reviewed: Facts[], phase: Phase) {
  const moves = reviewed.flatMap((f) => f.review!.moves.filter((m) => m.phase === phase));
  const loss = moves.reduce((sum, m) => sum + m.loss, 0);
  return { moves: moves.length, loss: moves.length ? Math.round((loss / moves.length) * 10) / 10 : 0, blunders: moves.filter((m) => m.judgement === 'blunder').length };
}

function countCauses(reviewed: Facts[]): GamesReport['causes'] {
  const counts = new Map<Cause, number>();
  for (const f of reviewed) for (const m of f.mistakes) for (const c of m.causes) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts].map(([cause, count]) => ({ cause, count })).sort((a, b) => b.count - a.count);
}
