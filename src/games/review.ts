import { playLine, positionKey } from '@/domain/chess';
import type { Color } from '@/domain/types';
import { explainSlip } from './causes';
import { classify, gradeOf, LIMITS, lossOf, mayBeBrilliant, mayBeGreat, plainClass, type Ply } from './classes';
import type { Evaluate, Evaluation } from './evaluator';
import { accuracyOf, chanceFor, isMistake, phaseOf } from './judge';
import { fensOf, stepsOf } from './replay';
import { material } from './tactics';
import { breathe } from './theory';
import { REVIEW_VERSION, type Game, type GameReview, type LiveReview, type MoveClass, type MoveReview } from './types';
import { inThirdPerson } from './voice';

type Looks = Map<number, Evaluation[]>;
/** Positions looked at so far, by how long, so that a stopped review carries on where it was. */
export interface Progress { scan: Looks; main: Looks; check: Looks }
export const newProgress = (): Progress => ({ scan: new Map(), main: new Map(), check: new Map() });

/** A first look at every position gives the graph within a few seconds. */
export const SCAN_NODES = 10_000;
/** Enough to see nearly every tactic, and a normal game takes less than a minute on a laptop. */
export const MAIN_NODES = 100_000;
/** Moves that look like errors, or like great ones, get a longer look before anyone is blamed or praised. */
export const CHECK_NODES = 500_000;
/** The best line and the second choice. The long look adds a third, to know which other moves are fine too. */
const LINES = 2;
const CHECK_LINES = 3;
/** Positions that get the long look, so that a wild game does not take minutes. */
const MOST_CHECKS = 22;
/** A move this close to the best one, in winning chances, is accepted as an answer too. */
const AS_GOOD = 3;
const LINE_LENGTH = 8;

export type Step = Pick<LiveReview, 'stage' | 'at' | 'evals' | 'classes'> & {
  /** Engine work done and to do, in nodes. */
  done: number; total: number;
};
export interface ReviewOptions {
  signal?: AbortSignal;
  progress?: Progress;
  now?: number;
  /** Moves at the start that are known theory or in the user's repertoire. */
  book?: number;
  onStep?: (step: Step) => void;
  /** Looks at a quarter as much, for many games at once. */
  fast?: boolean;
}

/** How much less engine work a fast review does after the first look. */
const FAST = 0.25;
/** Engine work of a review, in nodes. How many key moments there are is a guess. */
export const workFor = (plies: number, fast = false): number =>
  (plies + 1) * SCAN_NODES + ((plies + 1) * MAIN_NODES + Math.min(MOST_CHECKS, Math.round(plies / 5)) * CHECK_NODES) * (fast ? FAST : 1);

const moverOf = (ply: number): Color => (ply % 2 ? 'white' : 'black');

export async function reviewGame(game: Game, evaluate: Evaluate, options: ReviewOptions = {}): Promise<GameReview> {
  const { signal, progress = newProgress(), book = 0, onStep, fast } = options;
  const [mainNodes, checkNodes] = [MAIN_NODES, CHECK_NODES].map((n) => (fast ? n * FAST : n)) as [number, number];
  const fens = fensOf(game);
  const steps = stepsOf(game);
  const all = [...fens.keys()];
  // Known theory needs no second look.
  const played = all.slice(Math.min(book, all.length - 1));
  const best = (i: number): Evaluation[] | undefined => progress.check.get(i) ?? progress.main.get(i) ?? progress.scan.get(i);

  const holdings = (ply: number, color: Color) => material(fens[ply]!, color === 'white' ? 'w' : 'b');
  const plyAt = (ply: number): Omit<Ply, 'checked'> & { ply: number } => {
    const before = ply > 1 ? steps[ply - 2]! : null;
    return {
      ply, fen: fens[ply - 1]!, fenAfter: fens[ply]!, uci: game.ucis[ply - 1]!, before: best(ply - 1)!, after: afterOf(ply), book: ply <= book,
      banked: ply > 2 ? Math.max(0, holdings(ply - 1, moverOf(ply)) - holdings(ply - 3, moverOf(ply))) : 0,
      previous: before && {
        uci: game.ucis[ply - 2]!, captured: !!before.captured,
        loss: lossOf({ fen: fens[ply - 2]!, uci: game.ucis[ply - 2]!, before: best(ply - 2)!, after: afterOf(ply - 1) }),
      },
    };
  };
  const drawnHere = game.result === 'draw' && endsByRule(fens);
  /** Seen side by side with the best moves a move may hold up better than on its own. Then that counts. */
  const afterOf = (ply: number): Evaluation => {
    // The engine sees one position at a time, so it doesn't know that the game has just been drawn.
    if (ply === game.ucis.length && drawnHere) return { ...best(ply)![0]!, cp: 0, mate: null };
    const after = best(ply)![0]!;
    const lines = progress.check.get(ply - 1);
    const played = lines?.find((l) => l.line[0] === game.ucis[ply - 1]);
    const chance = (e: Evaluation) => chanceFor(moverOf(ply), e.cp);
    return played && chance(lines![0]!) - chance(played) <= AS_GOOD && chance(played) > chance(after) ? { ...played, line: after.line.length ? played.line.slice(1) : [] } : after;
  };

  /* ---- Progress ---- */

  const classes: (MoveClass | null)[] = game.ucis.map(() => null);
  /** What the long look will cost is a guess until the other two are done. */
  let checks = Math.min(MOST_CHECKS, Math.round(all.length / 5));
  let done = 0;
  const step = (stage: Step['stage'], at: number) => {
    for (const ply of [at, at + 1]) {
      if (ply < 1 || ply > game.ucis.length || !best(ply - 1) || !best(ply)) continue;
      classes[ply - 1] = plainClass({ fen: fens[ply - 1]!, uci: game.ucis[ply - 1]!, before: best(ply - 1)!, after: best(ply)![0]!, book: ply <= book }).cls;
    }
    onStep?.({
      stage, at, classes: [...classes], evals: all.map((i) => best(i)?.[0]!.cp ?? null),
      done, total: all.length * SCAN_NODES + played.length * mainNodes + checks * checkNodes,
    });
  };
  const pass = async (stage: Step['stage'], positions: number[], nodes: number, count: number) => {
    const looks = progress[stage];
    const missing = positions.filter((i) => !looks.has(i));
    done += (positions.length - missing.length) * nodes;
    await Promise.all(missing.map(async (i) => {
      const found = await evaluate(fens[i]!, { nodes, count }, signal);
      looks.set(i, found);
      done += nodes;
      step(stage, i);
    }));
  };

  /* ---- Three looks ---- */

  await pass('scan', all, SCAN_NODES, LINES);
  await pass('main', played, mainNodes, LINES);

  const candidates: { ply: number; weight: number }[] = [];
  for (let ply = book + 1; ply <= game.ucis.length; ply++) {
    const p = plyAt(ply);
    const loss = lossOf(p);
    if (loss > LIMITS.good - 1) candidates.push({ ply, weight: loss });
    else if (mayBeGreat(p) || mayBeBrilliant(p)) candidates.push({ ply, weight: 100 });
    if (ply % 8 === 0) await breathe();
  }
  const chosen = new Set<number>();
  for (const { ply } of candidates.sort((a, b) => b.weight - a.weight)) {
    const more = [ply - 1, ply].filter((i) => !chosen.has(i));
    if (chosen.size + more.length > Math.max(MOST_CHECKS, progress.check.size)) break;
    more.forEach((i) => chosen.add(i));
  }
  checks = chosen.size;
  await pass('check', [...chosen].sort((a, b) => a - b), checkNodes, CHECK_LINES);

  /* ---- Verdicts ---- */

  const moves: MoveReview[] = [];
  for (let ply = 1; ply <= game.ucis.length; ply++) {
    signal?.throwIfAborted();
    moves.push(reviewMove(game, { ...plyAt(ply), checked: chosen.has(ply - 1) && chosen.has(ply) }));
    await breathe();
  }
  const evals = all.map((i) => (i ? afterOf(i) : best(0)![0]!));
  const scores = evals.map((e) => e.cp);
  const depths = evals.map((e) => e.depth).filter(Boolean).sort((a, b) => a - b);
  const accuracy = (color: Color) => Math.round(accuracyOf(scores, color) * 10) / 10;
  const own = (m: MoveReview) => moverOf(m.ply) === game.color;
  return {
    gameId: game.id, version: REVIEW_VERSION, depth: depths[depths.length >> 1] ?? 0, evals: scores, mates: evals.map((e) => e.mate),
    accuracy: accuracy(game.color), theirAccuracy: accuracy(game.color === 'white' ? 'black' : 'white'),
    moves: moves.filter(own), theirs: moves.filter((m) => !own(m)), reviewedAt: options.now ?? Date.now(), ...(fast ? { fast } : {}),
  };
}

/** The last position is there for the third time, or fifty moves went by without a capture or a pawn move. */
export function endsByRule(fens: string[]): boolean {
  const last = fens.at(-1)!;
  return Number(last.split(' ')[4]) >= 100 || fens.filter((f) => positionKey(f) === positionKey(last)).length >= 3;
}

function reviewMove(game: Game, p: Ply & { ply: number }): MoveReview {
  const { ply, fen, fenAfter, before, after, uci } = p;
  const { cls, loss, second, gave } = classify(p);
  const judgement = gradeOf(cls, loss);
  const color = moverOf(ply);
  const found = isMistake(judgement) || judgement === 'inaccuracy' ? explainSlip({ game, ply, fen, fenAfter, before: before[0]!, after }) : { causes: [], why: '' };
  const top = chanceFor(color, before[0]!.cp);
  // When the fault was missing a mate, only another mate makes up for it, however good the rest is.
  const mates = (c: Evaluation) => !!c.mate && c.mate > 0 === (color === 'white');
  const mateOnly = cls === 'miss' && mates(before[0]!);
  const accepts = before.filter((c) => c.line[0] && (!mateOnly || mates(c)) && c.line[0] !== uci && top - chanceFor(color, c.cp) <= AS_GOOD).map((c) => c.line[0]!);
  return {
    ply, before: before[0]!.cp, after: after.cp, best: inWords(fen, before[0]!.line)!, reply: inWords(fenAfter, after.line),
    loss: Math.round(loss * 10) / 10, judgement, cls, phase: phaseOf(fen, ply), causes: found.causes,
    why: color === game.color && !game.foreign ? found.why : inThirdPerson(found.why, color),
    ...(isMistake(judgement) ? { accepts } : {}),
    ...(second ? { second: { san: inWords(fen, second.line)!.san, cp: second.cp } } : {}),
    ...(gave ? { gave } : {}),
  };
}

function inWords(fen: string, line: string[]): MoveReview['reply'] {
  const played = playLine(fen, line.slice(0, LINE_LENGTH));
  return played[0] ? { uci: played[0].uci, san: played[0].san, line: played.map((p) => p.san) } : null;
}
