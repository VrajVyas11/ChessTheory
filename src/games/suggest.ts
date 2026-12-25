import { formatLine, playLine, START_FEN } from '@/domain/chess';
import type { Color } from '@/domain/types';
import { scoreOf } from './facts';
import { chanceSwing, count, expectedScore, percent } from './patterns/shared';
import { firstKeys } from './positions';
import { bookKey } from './replay';
import type { Game } from './types';

/** What has to be known of an opening to suggest it. The shipped ones in `@/content` fit. */
export interface Candidate { id: string; color: Color; name: string; tagline: string; style: string; moves: string[]; fen: string }
export interface Suggestion<T extends Candidate> { opening: T; reason: string }

/** Fewer games with a colour than this say little about what somebody plays. */
export const NEEDED = 8;
const MOST = 3;
/** An opening counts as played from here on. */
const MIN_REACHED = 3;
const MIN_SHARE = 0.1;
/** A position needs this many games before a new answer to it is suggested. */
const MIN_FACED = 5;
const FACED_SHARE = 0.2;
/** With this share of an opening's games in one of its variations, that variation is the better name for it. */
const MOSTLY = 0.75;
/** The same bounds as the opening results in Insights: a smaller gap may be chance. */
const MIN_SCORED = 6;
const CLEAR_GAP = 15;
const MIN_STYLE = 10;

const SIDE: Record<Color, string> = { white: 'White', black: 'Black' };
/** The catalogue calls sharp openings "Attacking"; its other styles are calmer. */
const isSharp = (o: Candidate): boolean => o.style === 'Attacking';

const scored = (list: readonly Game[]): number => scoreOf(list.map((game) => ({ game })));
const predicted = (list: readonly Game[]): number | null => (list.length >= MIN_SCORED ? expectedScore(list.map((game) => ({ game }))) : null);
/** Clearly fewer points than the ratings say these games should have brought. */
function fallsShort(list: readonly Game[]): boolean {
  const expected = predicted(list);
  return expected !== null && expected - scored(list) >= Math.max(CLEAR_GAP, chanceSwing(list.length, expected));
}
const predictionOf = (list: readonly Game[]): string => {
  const expected = predicted(list);
  return expected === null ? '' : ` The ratings predict about ${percent(expected)}.`;
};
const inBoth = (a: ReadonlySet<Game>, b: ReadonlySet<Game>): number => [...a].filter((g) => b.has(g)).length;

export interface Advice<T extends Candidate> {
  /** Games with this colour. Below `NEEDED` there are no suggestions. */
  games: number;
  suggestions: Suggestion<T>[];
  /** Openings the user plays and has in the library already, the most played first. */
  known: T[];
}

/** Which openings of one colour fit the games: first those the user plays, then answers to positions they really face. */
export function suggestOpenings<T extends Candidate>(games: readonly Game[], color: Color, openings: readonly T[], owned: (id: string) => boolean): Advice<T> {
  const mine = games.filter((g) => !g.foreign && g.color === color);
  const total = count(mine.length, 'game');
  if (mine.length < NEEDED) return { games: mine.length, suggestions: [], known: [] };

  const byPosition = new Map<string, Set<Game>>();
  for (const g of mine) for (const key of firstKeys(g)) byPosition.set(key, (byPosition.get(key) ?? new Set()).add(g));
  const played = openings.filter((o) => o.color === color).map((opening) => ({ opening, games: byPosition.get(bookKey(opening.fen)) ?? new Set<Game>() }));
  type Played = typeof played[number];

  const regular = played.filter((p) => p.games.size >= Math.max(MIN_REACHED, mine.length * MIN_SHARE));
  const known = regular.filter((p) => owned(p.opening.id)).sort((a, b) => b.games.size - a.games.size).map((p) => p.opening);
  const inLibrary = new Set(played.filter((p) => owned(p.opening.id)).flatMap((p) => [...p.games]));
  const covered = new Set<Game>();
  const isCovered = (list: ReadonlySet<Game>, by: ReadonlySet<Game>) => inBoth(list, by) * 2 >= list.size;
  const suggestions: Suggestion<T>[] = [];

  // Openings that cost points come up earlier, because there is more to gain.
  const weight = (p: Played) => p.games.size * (fallsShort([...p.games]) ? 1.5 : 1);
  for (const p of [...regular].sort((a, b) => weight(b) - weight(a))) {
    const exact = regular.filter((x) => x.opening.moves.length > p.opening.moves.length && inBoth(p.games, x.games) >= p.games.size * MOSTLY)
      .sort((a, b) => b.opening.moves.length - a.opening.moves.length)[0] ?? p;
    if (suggestions.length === MOST) break;
    if (owned(exact.opening.id) || isCovered(exact.games, inLibrary) || isCovered(exact.games, covered)) continue;
    const list = [...exact.games];
    suggestions.push({ opening: exact.opening, reason: `You reached this in ${list.length} of your ${total} as ${SIDE[color]} and scored ${percent(scored(list))}.${predictionOf(list)}` });
    p.games.forEach((g) => covered.add(g));
  }

  const style = bestStyle(mine, played);
  // Where the user stands before the first move of the opening that is their own choice, by position.
  const faced = new Map<string, { list: Set<Game>; at: number; answers: T[] }>();
  for (const { opening } of played) {
    if (owned(opening.id) || suggestions.some((s) => s.opening.id === opening.id)) continue;
    const at = lastFaced(opening, byPosition, Math.max(MIN_FACED, mine.length * FACED_SHARE));
    if (!at) continue;
    const entry = faced.get(at.key) ?? { list: at.list, at: at.ply, answers: [] };
    entry.answers.push(opening);
    faced.set(at.key, entry);
  }
  for (const { list, at, answers } of [...faced.values()].sort((a, b) => b.list.size - a.list.size)) {
    if (suggestions.length === MOST) break;
    if (isCovered(list, inLibrary) || (isCovered(list, covered) && !fallsShort([...list]))) continue;
    // Without a clear liking for sharp play, a calm opening is the safer advice. The catalogue's order decides the rest.
    const fits = (o: T) => (o.style === style?.name ? 0 : isSharp(o) ? 2 : 1);
    const opening = answers.reduce((a, b) => (fits(b) < fits(a) ? b : a));
    const why = style && opening.style === style.name ? ` You do well in ${style.name.toLowerCase()} openings: ${percent(style.score)} in ${count(style.games, 'game')}, and ${percent(style.usual)} in the others.` : '';
    suggestions.push({ opening, reason: `You faced ${formatLine(opening.moves.slice(0, at))} in ${list.size} of your ${total} as ${SIDE[color]} and scored ${percent(scored([...list]))}.${predictionOf([...list])} This is one way to meet it.${why}` });
    list.forEach((g) => covered.add(g));
  }
  return { games: mine.length, suggestions, known };
}

/** The last position on the way into an opening that the user faces often and in which it is their move. White's very first move is no answer to anything. */
function lastFaced(o: Candidate, byPosition: Map<string, Set<Game>>, least: number): { key: string; ply: number; list: Set<Game> } | null {
  const keys = firstKeysOf(o);
  for (let ply = o.moves.length - 1; ply > 0; ply--) {
    if ((ply % 2 === 0) !== (o.color === 'white')) continue;
    const list = byPosition.get(keys[ply]!);
    if (list && list.size >= least) return { key: keys[ply]!, ply, list };
  }
  return null;
}

const paths = new WeakMap<Candidate, string[]>();
function firstKeysOf(o: Candidate): string[] {
  let keys = paths.get(o);
  if (!keys) paths.set(o, (keys = [START_FEN, ...playLine(START_FEN, o.moves).map((p) => p.fen)].map(bookKey)));
  return keys;
}

/** The style of opening that brings clearly more points than the others. Null when the games don't show one. */
function bestStyle(mine: readonly Game[], played: readonly { opening: Candidate; games: ReadonlySet<Game> }[]): { name: string; score: number; usual: number; games: number } | null {
  const byStyle = new Map<string, Game[]>();
  for (const g of mine) {
    const deepest = played.filter((p) => p.games.has(g)).sort((a, b) => b.opening.moves.length - a.opening.moves.length)[0];
    if (deepest) byStyle.set(deepest.opening.style, [...(byStyle.get(deepest.opening.style) ?? []), g]);
  }
  for (const [name, list] of byStyle) {
    const others = [...byStyle].filter(([other]) => other !== name).flatMap(([, x]) => x);
    if (list.length < MIN_STYLE || others.length < MIN_STYLE) continue;
    const [score, usual] = [scored(list), scored(others)];
    if (score - usual >= Math.max(CLEAR_GAP, chanceSwing(Math.min(list.length, others.length), usual))) return { name, score, usual, games: list.length };
  }
  return null;
}

export interface Answers { color: Color; /** The first move of the game: the user's own as White, the opponent's as Black. */ first: 'e4' | 'd4' | 'other'; sharp: boolean }

/** Three openings for somebody without games, each against something else where possible. */
export function suggestByAnswers<T extends Candidate>({ color, first, sharp }: Answers, openings: readonly T[], owned: (id: string) => boolean): Suggestion<T>[] {
  const starts = (o: T) => (o.moves[0] === 'e4' || o.moves[0] === 'd4' ? o.moves[0] : 'other') === first;
  const fitting = openings.filter((o) => o.color === color && starts(o) && !owned(o.id));
  const order = [...fitting.filter((o) => isSharp(o) === sharp), ...fitting.filter((o) => isSharp(o) !== sharp)];
  const chosen: T[] = [];
  const isNew = (o: T) => !chosen.some((c) => c.moves[1] === o.moves[1]);
  for (const o of order) if (chosen.length < MOST && isSharp(o) === sharp && isNew(o)) chosen.push(o);
  for (const o of order) if (chosen.length < MOST && !chosen.includes(o)) chosen.push(o);
  return chosen.map((opening) => ({ opening, reason: `${opening.tagline}. Starts with ${formatLine(opening.moves.slice(0, 2))}.${isSharp(opening) === sharp ? '' : ` It is ${sharp ? 'calmer' : 'sharper'} than you asked for.`}` }));
}
