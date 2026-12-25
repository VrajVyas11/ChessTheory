import type { Line, Repertoire } from '@/domain/types';
import { reach } from './ready';
import { coverRuns, isMissed, shortened, type Run } from './runs';
import { nodeCardKey, type Cards, type StudyCard } from './srs';

const HOUR = 3_600_000;
/** A move found today rests until the next day, also when that day starts a little earlier. */
const REST = 20 * HOUR;
/** A move that went wrong just now, in a practice game for example, waits while there are others to ask. */
const JUST_NOW = HOUR;
/** A place where others go wrong, once it was asked. */
const TRAP_REST = 7 * 24 * HOUR;
/** Moves in one session, when that many are worth asking. The rest waits for the next one. */
export const WEAK_SPOTS = 10;
/** From here on a move counts as known. */
const KNOWN_DAYS = 21;
/** Moves from one line that aren't known well yet. More of them would be the whole line again. */
const PER_LINE = 3;
/** Up to here the moves come in every game anyway: the first two of each side. */
const EARLY = 4;
/** A slip counts when at least this share of players makes it and it costs this much, in centipawns. */
const COMMON = 0.05, COSTLY = 60;

interface Spot { id: string; key: string; why: string }

/**
 * What a "Weak spots" session asks: moves that went wrong first, then those that needed a hint, then a mix of places where
 * many players go wrong and moves that are not known well yet. Nothing found today comes again the same day.
 * `lines` are those of the learner's level, `all` those of every level. `limit` is the most moves to ask for.
 */
export function weakRuns(rep: Repertoire, lines: Line[], all: Line[], cards: Cards, limit: number, now = Date.now()): Run[] {
  const level = new Set(lines.flatMap((l) => l.decisions));
  const seen = new Set<string>();
  const missed: Spot[] = [], later: Spot[] = [], helped: Spot[] = [];
  const traps: (Spot & { cost: number; chapter: string })[] = [], shaky: (Spot & { stability: number; chapter: string; line: string; early: boolean })[] = [];
  const often = reach(rep);

  for (const line of [...lines, ...all]) for (const id of line.decisions) {
    const node = rep.nodes[id]!;
    const key = nodeCardKey(rep, node);
    if (seen.has(key)) continue;
    seen.add(key);
    const card: StudyCard | undefined = cards[key];
    const age = card ? now - card.lastReview : Infinity;
    const spot = { id, key };
    if (card?.last === 'good' && age < REST) continue;
    if (card && isMissed(card)) {
      (age < JUST_NOW ? later : missed).push({ ...spot, why: card.wrong === 1 ? 'You got this move wrong before.' : `You got this move wrong ${card.wrong} times.` });
      continue;
    }
    if (card?.last === 'hard' && card.stability < KNOWN_DAYS) {
      (age < JUST_NOW ? later : helped).push({ ...spot, why: 'You needed help with this move last time.' });
      continue;
    }
    const slips = node.ply > 1 && age > TRAP_REST && (card || level.has(id)) ? node.mistakes?.filter((m) => m.share >= COMMON && m.loss >= COSTLY) ?? [] : [];
    if (slips.length) {
      const share = slips.reduce((n, m) => n + m.share, 0);
      const cost = slips.reduce((n, m) => n + m.share * Math.min(m.loss, 300), 0) * Math.sqrt(often.get(key) ?? 0);
      traps.push({ ...spot, cost, chapter: line.chapterId ?? '', why: `${card ? '' : "You haven't learned this move yet. "}${Math.round(share * 100)}% of club players go wrong here.` });
    } else if (card && age > REST && card.stability < KNOWN_DAYS) {
      shaky.push({ ...spot, stability: card.stability, chapter: line.chapterId ?? '', line: line.id, early: node.ply < EARLY, why: "You don't know this move well yet." });
    }
  }

  const wrongFirst = (a: Spot, b: Spot) => cards[b.key]!.wrong - cards[a.key]!.wrong || cards[a.key]!.lastReview - cards[b.key]!.lastReview;
  const perLine = new Map<string, number>();
  const [some, more] = split(shaky.sort((a, b) => a.stability - b.stability), (x) => {
    const n = perLine.get(x.line) ?? 0;
    if (x.early || n >= PER_LINE) return false;
    perLine.set(x.line, n + 1);
    return true;
  });
  // The rest of a line, and the first moves of the game, only when there is little else.
  const [deep, early] = split(more, (x) => !x.early);
  const spots: Spot[] = [
    ...missed.sort(wrongFirst), ...helped,
    ...zip([...byChapter(traps.sort((a, b) => b.cost - a.cost))], [...byChapter(some)]), ...deep, ...early,
    ...later.sort(wrongFirst),
  ].slice(0, Math.min(WEAK_SPOTS, limit));
  if (!spots.length) return [];

  const rank = new Map(spots.map((x, i) => [x.key, i]));
  const keyOf = (id: string) => nodeCardKey(rep, rep.nodes[id]!);
  // A line of the learner's own level never asks for moves that belong to a higher one.
  const first = coverRuns(rep, lines, Infinity, (d) => rank.has(keyOf(d))).runs;
  const covered = new Set(first.flatMap((r) => [...r.graded].map(keyOf)));
  const rest = covered.size < rank.size ? coverRuns(rep, all, Infinity, (d) => rank.has(keyOf(d)) && !covered.has(keyOf(d))).runs : [];
  const place = (r: Run) => Math.min(...[...r.graded].map((d) => rank.get(keyOf(d))!));
  return [...first, ...rest]
    .sort((a, b) => place(a) - place(b))
    .map((r) => ({ ...shortened(r), why: new Map([...r.graded].map((d) => [d, spots[rank.get(keyOf(d))!]!.why])) }));
}

function split<T>(list: T[], test: (x: T) => boolean): [T[], T[]] {
  const yes: T[] = [], no: T[] = [];
  for (const x of list) (test(x) ? yes : no).push(x);
  return [yes, no];
}

/** One from each chapter in turn, so that a session doesn't stay in one corner of the opening. */
function* byChapter<T extends { chapter: string }>(list: T[]): Generator<T> {
  const groups = new Map<string, T[]>();
  for (const x of list) groups.set(x.chapter, [...(groups.get(x.chapter) ?? []), x]);
  for (let i = 0; [...groups.values()].some((g) => i < g.length); i++) for (const g of groups.values()) if (g[i]) yield g[i]!;
}

/** One from each list in turn. */
const zip = (a: Spot[], b: Spot[]): Spot[] => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter((x) => x !== undefined);
