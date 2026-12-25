import type { Line, Repertoire } from '@/domain/types';
import type { Cards, StudyCard } from '@/train';
import type { Finished, Group, Place, Pool } from './pool';

/**
 * One question of a test. The board starts after `from` moves of the line and the question is over after `to`:
 * for a single position that is the opponent's move and the answer, for a whole line all of it.
 */
export interface Round { rep: Repertoire; line: Line; from: number; to: number; group: Group }

export type Kind = 'positions' | 'lines';
type Random = () => number;

const DAY = 86_400_000;

export function shuffled<T>(list: readonly T[], random: Random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** From 1 to 3: a little more for what was not asked for a while, and for what went wrong before. */
export function weight(card: StudyCard | undefined, now: number): number {
  if (!card) return 2;
  const rested = Math.min(1, Math.max(0, now - card.lastReview) / (14 * DAY));
  return 1 + rested + card.wrong / Math.max(1, card.right + card.wrong);
}

/** A random order in which heavier things tend to come first. */
function weighted<T>(list: readonly T[], weigh: (x: T) => number, random: Random): T[] {
  return list.map((x) => ({ x, at: Math.max(random(), 1e-9) ** (1 / weigh(x)) })).sort((a, b) => b.at - a.at).map((r) => r.x);
}

/** Takes one from each chapter in turn, so that a large chapter doesn't fill the test. */
function spread<T>(list: readonly T[], groupOf: (x: T) => string, count: number, random: Random): T[] {
  const groups = new Map<string, T[]>();
  for (const x of list) {
    const held = groups.get(groupOf(x));
    if (held) held.push(x);
    else groups.set(groupOf(x), [x]);
  }
  const order = shuffled([...groups.values()], random);
  const out: T[] = [];
  for (let turn = 0; out.length < Math.min(count, list.length); turn++) {
    for (const g of order) if (turn < g.length && out.length < count) out.push(g[turn]!);
  }
  return out;
}

/** Orders the questions so that neighbours have nothing in common, as far as that is possible. */
export function apart<T>(list: readonly T[], clash: (a: T, b: T) => boolean, random: Random): T[] {
  const left = shuffled(list, random);
  const out: T[] = [left.shift()!].filter((x) => x !== undefined);
  while (left.length) {
    const last = out[out.length - 1]!;
    const at = left.findIndex((x) => !clash(last, x));
    if (at < 0) break;
    out.push(...left.splice(at, 1));
  }
  // What only fits beside its own kind at the end may still fit in earlier.
  for (const x of left) {
    const fits = (i: number) => (i === 0 || !clash(out[i - 1]!, x)) && (i === out.length || !clash(out[i]!, x));
    const gap = Array.from({ length: out.length + 1 }, (_, i) => i).find(fits);
    out.splice(gap ?? out.length, 0, x);
  }
  return out;
}

const groupKey = (x: { rep: Repertoire; group: Group }) => `${x.rep.id}|${x.group.id}`;

function shareLine(a: Place, b: Place): boolean {
  if (a.rep.id !== b.rep.id) return false;
  const [few, many] = a.lineIds.size < b.lineIds.size ? [a, b] : [b, a];
  return [...few.lineIds].some((id) => many.lineIds.has(id));
}

/** The question for a position: the opponent's last move, then the learner's answer. */
export function roundAt(place: Place, random: Random = Math.random): Round {
  const nth = Math.min(place.lines.length - 1, Math.floor(random() * place.lines.length));
  const line = place.lines[nth]!;
  const at = line.nodeIds.indexOf(place.nodeIds[nth]!) + 1;
  return { rep: place.rep, line, from: Math.max(0, at - 1), to: at + 1, group: place.group };
}

export function pickPositions(places: Place[], cards: Cards, count: number, random: Random = Math.random, now = Date.now()): Round[] {
  const weigh = (p: Place) => weight(cards[p.key], now);
  const some = (early: boolean, n: number) => spread(weighted(places.filter((p) => p.early === early), weigh, random), groupKey, n, random);
  const main = some(false, count);
  // First moves only fill up what is missing.
  const chosen = [...main, ...some(true, count - main.length)];
  return apart(chosen, shareLine, random).map((p) => roundAt(p, random));
}

export function pickLines(lines: Finished[], cards: Cards, count: number, keyOf: (rep: Repertoire, nodeId: string) => string, random: Random = Math.random, now = Date.now()): Round[] {
  // A line needs a look as much as the move in it that needs it most.
  const weigh = (f: Finished) => Math.max(...f.line.decisions.map((d) => weight(cards[keyOf(f.rep, d)], now)));
  const chosen = spread(weighted(lines, weigh, random), groupKey, count, random);
  return apart(chosen, (a, b) => groupKey(a) === groupKey(b), random)
    .map((f) => ({ rep: f.rep, line: f.line, from: 0, to: f.line.nodeIds.length, group: f.group }));
}

export const available = (pool: Pool, kind: Kind): number => (kind === 'lines' ? pool.lines : pool.places).length;
