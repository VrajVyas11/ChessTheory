import { describe, expect, it, vi } from 'vitest';
import { play } from '@/domain/chess';
import { readInfo, type Evaluation } from './evaluator';
import recorded from './fixtures/engine.json';
import { fenBefore } from './replay';
import { isMistake } from './judge';
import { newProgress, reviewGame, type Step, SCAN_NODES } from './review';
import { decidedBy, movesOf } from './summary';
import { openingOf } from './theory';
import { DEMO } from './demo';
import { mistakeTasks } from './tasks';
import type { Game } from './types';
import { makeGame, makeReview } from './testkit';

const game = recorded.game as unknown as Game;
const tape = recorded.tape as unknown as Record<string, Evaluation[]>;
const answer = async (fen: string, limit: { nodes: number; count?: number }) => tape[`${fen}|${limit.nodes}|${limit.count ?? 1}`]!;

const { plies: BOOK } = await openingOf(game.ucis);

describe('reviewing a recorded game', () => {
  it('covers every move of both players and the whole game in the graph', async () => {
    const r = await reviewGame(game, answer, { book: BOOK });
    expect(r.version).toBe(2);
    expect(r.evals).toHaveLength(game.ucis.length + 1);
    expect(r.mates).toHaveLength(game.ucis.length + 1);
    expect(r.moves.every((m) => (m.ply % 2 === 1) === (game.color === 'white'))).toBe(true);
    expect(movesOf(r).map((m) => m.ply)).toEqual(game.ucis.map((_, i) => i + 1));
    expect(r.accuracy).toBeGreaterThan(50);
    expect(r.theirAccuracy).toBeGreaterThan(50);
    for (const m of movesOf(r)) {
      const blamed = !['best', 'good'].includes(m.judgement);
      expect(!!m.why).toBe(blamed);
      expect(m.causes.length > 0).toBe(blamed);
      expect(play(fenBefore(game, m.ply), m.best.uci)?.san).toBe(m.best.san);
      if (isMistake(m.judgement)) expect(m.accepts).toContain(m.best.uci);
      expect(m.ply <= BOOK && m.loss <= 10 ? m.cls : 'book').toBe('book');
    }
    expect(r.moves.some((m) => isMistake(m.judgement))).toBe(true);
    // The user is "you" in their own mistakes. The other side is named.
    expect(r.theirs!.some((m) => /\byour?\b/i.test(m.why))).toBe(false);
  });
  it('does a quarter of the deeper work when it should be fast', async () => {
    const sum = async (fast: boolean) => {
      let nodes = 0;
      await reviewGame(game, async (fen, limit) => {
        if (limit.nodes > SCAN_NODES) nodes += limit.nodes;
        return tape[`${fen}|${fast && limit.nodes > SCAN_NODES ? limit.nodes * 4 : limit.nodes}|${limit.count ?? 1}`]!;
      }, { book: BOOK, fast });
      return nodes;
    };
    expect(await sum(true)).toBe(await sum(false) / 4);
  });
  it('gives a graph and provisional classes early and never goes backwards', async () => {
    const steps: Step[] = [];
    await reviewGame(game, answer, { book: BOOK, onStep: (s) => steps.push(s) });
    const firstLook = steps.filter((s) => s.stage === 'scan').at(-1)!;
    expect(firstLook.evals.every((cp) => cp !== null)).toBe(true);
    expect(firstLook.classes.every(Boolean)).toBe(true);
    expect(firstLook.done / firstLook.total).toBeLessThan(0.25);
    expect(steps.every((s, i) => !i || s.done >= steps[i - 1]!.done)).toBe(true);
    expect(steps.at(-1)!.done).toBe(steps.at(-1)!.total);
  });
  it('carries on after a stop without asking the engine twice', async () => {
    const progress = newProgress();
    let left = 60;
    const stopping = vi.fn(async (...args: Parameters<typeof answer>) => { if (left-- <= 0) throw new Error('stopped'); return answer(...args); });
    await expect(reviewGame(game, stopping, { progress, book: BOOK })).rejects.toThrow('stopped');
    expect(progress.scan.size + progress.main.size).toBe(60);
    const rest = vi.fn(answer);
    const r = await reviewGame(game, rest, { progress, now: 5, book: BOOK });
    const whole = vi.fn(answer);
    expect(r).toEqual(await reviewGame(game, whole, { now: 5, book: BOOK }));
    expect(rest).toHaveBeenCalledTimes(whole.mock.calls.length - 60);
  });
  it('reads engine lines from White\'s side', () => {
    expect(readInfo('info depth 12 seldepth 15 multipv 1 score cp 35 nodes 1 nps 1 pv e7e5 g1f3', false)).toMatchObject({ cp: -35, mate: null, rank: 1, line: ['e7e5', 'g1f3'] });
    expect(readInfo('info depth 9 multipv 2 score mate -3 nodes 1 pv a2a3', true)).toMatchObject({ cp: -10000, mate: -3, rank: 2 });
    expect(readInfo('info depth 9 score cp 20 lowerbound nodes 1 pv a2a3', true)).toBeNull();
  });
});

describe('positions to practise', () => {
  const all = mistakeTasks(DEMO.games, DEMO.reviews);
  it('asks for a better move that is legal where it is asked', () => {
    expect(all.length).toBeGreaterThan(5);
    for (const t of all) {
      expect(t.accepts).toContain(t.better.uci);
      expect(t.accepts).not.toContain(t.played.uci);
      expect(t.accepts.every((uci) => play(t.fen, uci))).toBe(true);
      expect(play(t.fen, t.played.uci)?.san).toBe(t.played.san);
      expect(t.fen.split(' ')[1]).toBe(t.color[0]);
    }
  });
  it('can be limited to a game, a move and a number', () => {
    const { gameId, ply } = all[0]!;
    const one = mistakeTasks(DEMO.games, DEMO.reviews, { gameId });
    expect(one.every((t) => t.gameId === gameId)).toBe(true);
    expect(one.map((t) => t.ply)).toEqual(one.map((t) => t.ply).sort((a, b) => a - b));
    expect(mistakeTasks(DEMO.games, DEMO.reviews, { gameId, ply })).toEqual([all[0]]);
    expect(mistakeTasks(DEMO.games, DEMO.reviews, { limit: 2 })).toEqual(all.slice(0, 2));
  });
});

describe('judging a move', () => {
  const plain = (cp: number, line: string[]): Evaluation => ({ cp, mate: null, depth: 12, line });
  it('counts only a mate as making up for a missed mate', async () => {
    const missed = makeGame('f3 e5 g4 a6', { color: 'black' });
    const engine = async (fen: string): Promise<Evaluation[]> => {
      if (fen === fenBefore(missed, 4)) return [{ cp: -10000, mate: -1, depth: 12, line: ['d8h4'] }, plain(-900, ['d7d5'])];
      if (fen.startsWith('rnbqkbnr/1ppp1ppp')) return [plain(-880, ['e2e4'])];
      return [plain(0, [fen.split(' ')[1] === 'w' ? 'h2h3' : 'h7h6'])];
    };
    const r = await reviewGame(missed, engine);
    expect(r.moves.at(-1)).toMatchObject({ cls: 'miss', accepts: ['d8h4'] });
  });
  it('scores the final position as equal when the rules made it a draw', async () => {
    const drawn = makeGame('e4 e5 Nf3 Nc6 Ng1 Nb8 Nf3 Nc6 Ng1 Nb8', { result: 'draw', ending: 'repetition' });
    const engine = async (fen: string) => [plain(300, [fen.split(' ')[1] === 'w' ? 'g1f3' : 'b8c6'])];
    expect((await reviewGame(drawn, engine)).evals.at(-1)).toBe(0);
    expect((await reviewGame({ ...drawn, result: 'loss', ending: 'time' }, engine)).evals.at(-1)).toBe(300);
  });
  it('says who was winning in a game that ended in a draw', () => {
    const drawn = makeGame('e4 e5 Nf3 Nc6', { result: 'draw', ending: 'agreement' });
    const text = decidedBy(drawn, makeReview(drawn, {}, { evals: [20, 100, 300, 900, 600] })).text;
    expect(text).toBe('White was winning after 2.Nf3, with a score of +9.0. It still ended in a draw.');
  });
});
