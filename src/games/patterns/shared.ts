import type { Repertoire } from '@/domain/types';
import { mean, pointsOf, scoreOf, type Facts } from '../facts';
import type { OpeningGroup } from '../openings';
import { fenBefore } from '../replay';
import type { Game, MoveReview, Pattern, PatternExample } from '../types';

export interface Evidence {
  all: Facts[];
  reviewed: Facts[];
  openings: OpeningGroup[];
  repertoires: Repertoire[];
  /** Training and Explore open the active repertoire, so only its lines get such a link. Null: every repertoire counts as active. */
  activeId: string | null;
}

/** A pattern with what it costs, in game points, so that different kinds can be put in one order. */
export type Found = Pattern & { cost: number };

/** One or two cases are never a pattern. */
export const MIN_CASES = 3;
const MAX_EXAMPLES = 4;

export interface Spot { f: Facts; ply: number; review?: MoveReview }

export function exampleAt({ f, ply, review }: Spot): PatternExample {
  const { game } = f;
  const uci = game.ucis[ply - 1]!;
  const best = (review ?? reviewAt(f, ply))?.best;
  return {
    gameId: game.id, ply, fen: fenBefore(game, ply), played: { from: uci.slice(0, 2), to: uci.slice(2, 4), san: game.sans[ply - 1]! },
    better: best && best.uci !== uci ? { from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), san: best.san } : null,
  };
}
export const reviewAt = (f: Facts, ply: number): MoveReview | undefined => f.review?.moves.find((m) => m.ply === ply);

/** The clearest cases first, from different games where possible. */
export function examplesOf(spots: Spot[]): PatternExample[] {
  const sorted = [...spots].sort((a, b) => (b.review?.loss ?? 0) - (a.review?.loss ?? 0));
  const seen = new Set<string>();
  const first = sorted.filter((s) => !seen.has(s.f.game.id) && seen.add(s.f.game.id));
  return [...first, ...sorted.filter((s) => !first.includes(s))].slice(0, MAX_EXAMPLES).map(exampleAt);
}

export const gameLink = (game: Game, ply: number): string => `/games/${encodeURIComponent(game.id)}?ply=${ply}`;
export const showGame = ({ f, ply }: Spot): Pattern['action'] => ({ label: 'Look at one of these games', to: gameLink(f.game, ply) });
export const PRACTISE: Pattern['action'] = { label: 'Practise your own mistakes', to: '/games/practice' };
/** Only the active repertoire can be opened from here. */
export const isActive = (e: Evidence, repId: string | null): repId is string => !!repId && (e.activeId === null || e.activeId === repId);

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** "6 times in 14 games" */
export const timesIn = (n: number, games: number): string => `${n} times in ${count(games, 'game')}`;
export const percent = (n: number): string => `${Math.round(n)}%`;
export const joined = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0] ?? '');
/** "2 wins, 1 draw and 5 losses" */
export function resultsOf(list: Facts[]): string {
  const n = (r: Game['result']) => list.filter((f) => f.game.result === r).length;
  const parts: [number, string, string][] = [[n('win'), 'win', 'wins'], [n('draw'), 'draw', 'draws'], [n('loss'), 'loss', 'losses']];
  return joined(parts.filter(([k]) => k > 0).map(([k, one, many]) => count(k, one, many)));
}

/** The score the ratings predict, in percent. Null when too few ratings are known. */
export function expectedScore(list: Pick<Facts, 'game'>[]): number | null {
  const known = list.flatMap(({ game: { me, opponent } }) => (me.rating && opponent.rating ? [1 / (1 + 10 ** ((opponent.rating - me.rating) / 400))] : []));
  return known.length >= list.length * 0.8 && known.length ? 100 * mean(known) : null;
}
/** How far a score can be from the expected one by chance, in points of percent. A smaller gap says nothing. */
export const chanceSwing = (games: number, expected: number): number => 1.5 * Math.sqrt((expected * (100 - expected)) / games);

/** Points per game that `these` fall short of `others`. Zero when there is too little to compare with. */
export const shortfall = (these: Facts[], others: Facts[]): number =>
  (these.length && others.length >= MIN_CASES ? mean(others.map((f) => pointsOf(f.game))) - mean(these.map((f) => pointsOf(f.game))) : 0);

/** "You scored 38% in them and 55% in the others." Says nothing when there is little to compare with. */
export const compared = (these: Facts[], others: Facts[]): string =>
  (others.length >= MIN_CASES ? ` You scored ${percent(scoreOf(these))} in them and ${percent(scoreOf(others))} in the others.` : ` Those games ended in ${resultsOf(these)}.`);

export const lossOf = (spots: Spot[]): number => spots.reduce((sum, s) => sum + (s.review?.loss ?? 0), 0) / 100;
