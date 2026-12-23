import { childrenOf, isOurTurn, subtreeIds } from '@/domain/tree';
import type { Line, RepNode, Repertoire } from '@/domain/types';
import { isDue, nodeCardKey, type Cards } from './srs';

/**
 * A run is one pass through a line. Moves before `startAt` are played automatically;
 * from there on the learner finds every move of their side. Only decisions in `graded`
 * change the schedule, so easy lead-in moves don't inflate the numbers.
 */
export interface Run {
  line: Line;
  startAt: number;
  graded: Set<string>;
  /** Show and explain each move before asking for it. */
  guided: boolean;
}

const key = (rep: Repertoire, id: string) => nodeCardKey(rep, rep.nodes[id]!);

/** Index (into line.nodeIds) of the move the learner must find at this decision. */
const moveIndex = (line: Line, decision: string): number => line.nodeIds.indexOf(decision) + 1;

function toRun(line: Line, decisions: string[], guided: boolean): Run {
  const first = Math.min(...decisions.map((d) => moveIndex(line, d)));
  return { line, startAt: Math.max(0, first), graded: new Set(decisions), guided };
}

/**
 * Lines that still contain unseen positions, in study order, with what's new in each.
 * `taken` holds decisions another run of the session already teaches.
 */
export function lessonRuns(rep: Repertoire, lines: Line[], cards: Cards, limit: number, taken: Iterable<string> = []): Run[] {
  const covered = new Set([...taken].map((d) => key(rep, d)));
  const runs: Run[] = [];
  for (const line of lines) {
    if (runs.length >= limit) break;
    const fresh = line.decisions.filter((d) => !cards[key(rep, d)] && !covered.has(key(rep, d)));
    if (!fresh.length) continue;
    fresh.forEach((d) => covered.add(key(rep, d)));
    runs.push(toRun(line, fresh, true));
  }
  return runs;
}

/** Fewest passes that cover every due position: take the line with the most due ones each time. */
export function reviewRuns(rep: Repertoire, lines: Line[], cards: Cards, limit: number, now = Date.now()): Run[] {
  return coverRuns(rep, lines, limit, (d) => isDue(cards[key(rep, d)], now));
}

/** Positions answered wrong most often. */
export function weakRuns(rep: Repertoire, lines: Line[], cards: Cards, limit: number): Run[] {
  return coverRuns(rep, lines, limit, (d) => {
    const c = cards[key(rep, d)];
    return !!c && c.wrong > 0 && (c.stability < 21 || c.wrong / (c.right + c.wrong) > 0.3);
  });
}

/** Test a whole line from its first real decision, whatever its schedule says. */
export function lineRun(rep: Repertoire, line: Line, guided: boolean, cards: Cards): Run {
  const fresh = line.decisions.filter((d) => !cards[key(rep, d)]);
  if (guided && fresh.length) return toRun(line, fresh, true);
  return { line, startAt: 0, graded: new Set(line.decisions), guided };
}

/** Lines in which the opponent makes a known mistake, starting just before it. */
export function punishRuns(rep: Repertoire, lines: Line[], limit: number, random = Math.random): Run[] {
  const runs: Run[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const slip = line.nodeIds.find((id) => {
      const n = rep.nodes[id]!;
      return isOurTurn(rep, n) && n.nags?.some((g) => g === 2 || g === 4);
    });
    if (!slip || seen.has(slip) || !line.decisions.includes(slip)) continue;
    seen.add(slip);
    const from = line.nodeIds.indexOf(slip);
    runs.push({ line, startAt: from + 1, graded: new Set(line.decisions.filter((d) => line.nodeIds.indexOf(d) >= from)), guided: false });
  }
  return shuffle(runs, random).slice(0, limit);
}

function coverRuns(rep: Repertoire, lines: Line[], limit: number, wanted: (decision: string) => boolean): Run[] {
  const keys = new Map<string, string>();
  const position = (id: string) => {
    let k = keys.get(id);
    if (!k) keys.set(id, (k = key(rep, id)));
    return k;
  };
  const wantedByPosition = new Map<string, boolean>();
  const left = new Set<string>();
  const want = lines.map((line) => line.decisions.filter((d) => {
    const k = position(d);
    if (!wantedByPosition.has(k)) wantedByPosition.set(k, wanted(d));
    return wantedByPosition.get(k);
  }));
  want.flat().forEach((d) => left.add(position(d)));
  const runs: Run[] = [];
  while (left.size && runs.length < limit) {
    let best = -1;
    let bestHits: string[] = [];
    want.forEach((ds, i) => {
      const seen = new Set<string>();
      const hits = ds.filter((d) => {
        const k = position(d);
        if (!left.has(k) || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      if (hits.length > bestHits.length) [best, bestHits] = [i, hits];
    });
    if (best < 0) break;
    bestHits.forEach((d) => left.delete(position(d)));
    runs.push(toRun(lines[best]!, bestHits, false));
  }
  return runs;
}

/** Picks the opponent's reply the way real opponents do, by how often each move is played. */
export function pickReply(rep: Repertoire, nodeId: string, allowed: (n: RepNode) => boolean, random = Math.random): RepNode | null {
  const kids = childrenOf(rep, nodeId).filter(allowed);
  const weight = (n: RepNode) => Math.max(n.share ?? 0, 0.03);
  let x = random() * kids.reduce((t, k) => t + weight(k), 0);
  for (const k of kids) if ((x -= weight(k)) <= 0) return k;
  return kids[kids.length - 1] ?? null;
}

/** All decisions under a node, for progress bars. */
export function decisionsUnder(rep: Repertoire, id: string, maxLevel: number): string[] {
  return subtreeIds(rep, id).filter((n) => {
    const node = rep.nodes[n]!;
    return isOurTurn(rep, node) && node.children.some((c) => rep.nodes[c]!.level <= maxLevel) && node.level <= maxLevel;
  });
}

function shuffle<T>(list: T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
