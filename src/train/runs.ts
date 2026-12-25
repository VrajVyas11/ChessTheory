import { childrenOf, isOurTurn, subtreeIds } from '@/domain/tree';
import type { Line, RepNode, Repertoire } from '@/domain/types';
import { reach } from './ready';
import { isDue, nodeCardKey, type Cards, type StudyCard } from './srs';

/**
 * A run is one pass through a line. A lesson (`guided`) always goes from the first move to the last, and `startAt` is where
 * its new part begins. So does any run with `whole`. In the others the moves before `startAt` are played automatically; from there on the learner finds
 * every move of their side. Only decisions in `graded`
 * change the schedule, so easy lead-in moves don't inflate the numbers.
 */
export interface Run {
  line: Line;
  startAt: number;
  graded: Set<string>;
  /** Show and explain each move before asking for it. */
  guided: boolean;
  /** Begins at move 1, like a lesson. */
  whole?: boolean;
  /** Why these moves are asked, for the learner to read. */
  why?: ReadonlyMap<string, string>;
  /** Some of these moves have never been asked or taught before. */
  fresh?: boolean;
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

/** Stops after the last answer that is asked for: the rest of the line would only be repetition. */
export function shortened(run: Run): Run {
  const { line } = run;
  const end = Math.max(...[...run.graded].map((d) => line.nodeIds.indexOf(d))) + 2;
  const nodeIds = line.nodeIds.slice(0, end);
  const inside = new Set(nodeIds.slice(0, -1));
  // White's first move is asked at the start position, which is not in the line itself.
  const start = line.decisions.find((d) => !line.nodeIds.includes(d));
  return { ...run, line: { ...line, nodeIds, sans: line.sans.slice(0, end), decisions: line.decisions.filter((d) => inside.has(d) || d === start) } };
}

/** Fewest passes that cover every due position: take the line with the most due ones each time. They are played in tree order, so similar lines follow each other. */
export const reviewRuns = (rep: Repertoire, lines: Line[], cards: Cards, limit: number, now = Date.now()): Run[] =>
  planReview(rep, lines, cards, limit, now).runs;

/** `limit` counts moves. More than this many sessions of due moves is too much to catch up on without choosing. */
const BEHIND = 2;

/** `due` counts all due positions. When `behind`, the session has the ones that come up most in real games, those first, and the rest stay due. */
export function planReview(rep: Repertoire, lines: Line[], cards: Cards, limit: number, now = Date.now()): { runs: Run[]; due: number; behind: boolean } {
  const wanted = (d: string) => isDue(cards[key(rep, d)], now);
  const usual = coverRuns(rep, lines, limit, wanted);
  const fits = usual.runs.reduce((n, r) => n + r.graded.size, 0);
  if (usual.wanted <= fits * BEHIND) return { runs: usual.runs, due: usual.wanted, behind: false };
  const often = reach(rep);
  return { runs: coverRuns(rep, lines, limit, wanted, (k) => often.get(k) ?? 0).runs, due: usual.wanted, behind: true };
}

/** Went wrong before, and isn't known for certain since. */
export const isMissed = (c: StudyCard | undefined): boolean => !!c && c.wrong > 0 && (c.stability < 21 || c.wrong / (c.right + c.wrong) > 0.3);

/** Only the moves that went wrong, whenever that was. */
export function missedRuns(rep: Repertoire, lines: Line[], cards: Cards, limit: number): Run[] {
  return planMissed(rep, lines, cards, limit).runs;
}
/** `missed` counts all of them, also those that don't fit in this session. */
export function planMissed(rep: Repertoire, lines: Line[], cards: Cards, limit: number): { runs: Run[]; missed: number } {
  const { runs, wanted } = coverRuns(rep, lines, limit, (d) => isMissed(cards[key(rep, d)]));
  return { runs, missed: wanted };
}

/** Test a whole line from its first real decision, whatever its schedule says. */
export function lineRun(rep: Repertoire, line: Line, guided: boolean, cards: Cards): Run {
  const fresh = line.decisions.filter((d) => !cards[key(rep, d)]);
  if (guided && fresh.length) return toRun(line, fresh, true);
  return { line, startAt: 0, graded: new Set(line.decisions), guided };
}

/** Lines in which the opponent makes a known mistake, starting just before it. Those not asked for the longest time come first. */
export function punishRuns(rep: Repertoire, lines: Line[], limit: number, random = Math.random, cards: Cards = {}): Run[] {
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
  const asked = (r: Run) => cards[key(rep, r.line.nodeIds[r.startAt - 1]!)]?.lastReview ?? 0;
  return shuffle(runs, random).sort((a, b) => asked(a) - asked(b)).slice(0, limit);
}

/** `limit` is the most moves to ask for. `weight` says how much a position matters. The lines that matter most then come first, instead of tree order. */
export function coverRuns(rep: Repertoire, lines: Line[], limit: number, wanted: (decision: string) => boolean, weight?: (position: string) => number): { runs: Run[]; wanted: number } {
  const keys = new Map<string, string>();
  const position = (id: string) => {
    let k = keys.get(id);
    if (!k) keys.set(id, (k = key(rep, id)));
    return k;
  };
  const wantedByPosition = new Map<string, boolean>();
  const left = new Set<string>();
  const want = lines.map((line) => {
    const seen = new Set<string>();
    return line.decisions.filter((d) => {
      const k = position(d);
      if (!wantedByPosition.has(k)) wantedByPosition.set(k, wanted(d));
      if (!wantedByPosition.get(k) || seen.has(k)) return false;
      seen.add(k);
      left.add(k);
      return true;
    });
  });
  const total = left.size;
  // A position nobody is known to reach still counts for a little, so that it gets its turn.
  const worth = (d: string) => (weight ? weight(position(d)) + 1e-9 : 1);
  const runs: { at: number; run: Run }[] = [];
  let room = limit;
  while (left.size && room > 0) {
    let best = -1;
    let most = 0;
    want.forEach((ds, i) => {
      let sum = 0;
      for (const d of ds) if (left.has(position(d))) sum += worth(d);
      if (sum > most) [best, most] = [i, sum];
    });
    if (best < 0) break;
    const hits = want[best]!.filter((d) => left.has(position(d)));
    hits.forEach((d) => left.delete(position(d)));
    // The last line may have more than there is room for. It stops there then.
    const run = toRun(lines[best]!, hits.slice(0, room), false);
    runs.push({ at: best, run: hits.length > room ? shortened(run) : run });
    room -= hits.length;
  }
  if (!weight) runs.sort((a, b) => a.at - b.at);
  return { runs: runs.map((r) => r.run), wanted: total };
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
