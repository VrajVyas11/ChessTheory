import { expect, it, vi } from 'vitest';
import { isValidFen, play, playLine, positionEnding, turnOf } from '@/domain/chess';
import { ENDGAMES, HOLD, judgeEnding, judgeScore, readEndgames, useEndgames } from '.';
import tablebase from './tablebase.json';

const of = (id: string) => ENDGAMES.find((e) => e.id === id)!;

it('has the result the tablebase gives for every position, with the learner to move', () => {
  expect(Object.fromEntries(ENDGAMES.map((e) => [e.id, e.goal]))).toEqual(tablebase.results);
  for (const e of ENDGAMES) {
    expect(isValidFen(e.fen), e.id).toBe(true);
    expect(positionEnding(e.fen), e.id).toBeNull();
    expect(turnOf(e.fen), e.id).toBe(e.color);
    expect(e.fen.split(' ')[0]!.replace(/[^a-z]/gi, '').length, e.id).toBeLessThanOrEqual(7);
  }
});

it('judges games that are over by the rules', () => {
  const [rook, corner] = [of('rook-mate'), of('queen-against-bishop-pawn')];
  expect(judgeEnding(rook, [rook.fen])).toBeNull();
  expect(judgeEnding(rook, ['4k2R/8/4K3/8/8/8/8/8 b - - 1 1'])).toMatchObject({ solved: true });
  expect(judgeEnding(rook, ['k7/1R6/2K5/8/8/8/8/8 b - - 1 1'])).toMatchObject({ solved: false, title: 'Stalemate' });
  // The queen takes the pawn and Black, in the corner, has no move.
  const game = playLine(corner.fen, ['Ka1', 'Qxc2']);
  expect(game).toHaveLength(2);
  expect(judgeEnding(corner, game.map((p) => p.fen))).toMatchObject({ solved: true, title: 'Stalemate' });
  expect(judgeEnding(corner, ['8/8/8/8/8/1K6/1Q6/k7 b - - 1 1'])).toMatchObject({ solved: false });
});

it('says when the goal is lost or reached, from the learner\'s side', () => {
  const [win, hold] = [of('opposition'), of('philidor')];
  const after = play(win.fen, 'Kc6')!.fen;
  expect(judgeScore(win, after, { cp: 700 }, 'Kc6', 1)).toBeNull();
  expect(judgeScore(win, after, { cp: 0 }, 'c6', 1)).toMatchObject({ solved: false, title: 'The win is gone' });
  expect(judgeScore(win, '2Q5/8/1K6/8/8/8/k7/8 b - - 0 9', { cp: 9980 }, 'c8=Q', 9)).toMatchObject({ solved: true });
  // Black's scores count the other way round.
  expect(judgeScore(hold, hold.fen, { cp: 9970 }, 'Kf8', 1)).toMatchObject({ solved: false, title: 'The draw is gone' });
  expect(judgeScore(hold, hold.fen, { cp: 20 }, 'Rb6', HOLD - 1)).toBeNull();
  expect(judgeScore(hold, hold.fen, { cp: 20 }, 'Rb6', HOLD)).toMatchObject({ solved: true });
});

it('asks for mate where mate is the lesson, and for the pawn where the queen was there from the start', () => {
  const [mate, pawn] = [of('queen-mate'), of('queen-against-pawn')];
  expect(judgeScore(mate, mate.fen, { cp: 9980 }, 'Qd7', 3)).toBeNull();
  expect(judgeScore(pawn, pawn.fen, { cp: 900 }, 'Qa5+', 1)).toBeNull();
  expect(judgeScore(pawn, '8/8/8/8/8/2K5/4Q3/2k5 b - - 0 9', { cp: 9990 }, 'Qxe2', 9)).toMatchObject({ solved: true });
});

it('keeps what was solved and refuses damaged progress', async () => {
  const { db } = await import('@/store/db');
  useEndgames.getState().finish('lucena');
  useEndgames.getState().finish('lucena');
  useEndgames.getState().finish('philidor');
  await vi.waitFor(async () => expect((await db.kv.get('endgames'))?.value).toEqual({ solved: ['lucena', 'philidor'] }));
  useEndgames.setState({ progress: { solved: [] } });
  await useEndgames.getState().hydrate();
  expect(useEndgames.getState().progress.solved).toEqual(['lucena', 'philidor']);
  expect(readEndgames({ solved: [1] })).toBeNull();
  expect(readEndgames(undefined)).toBeNull();
});

it('keeps an endgame that is solved while the saved ones are still loading', async () => {
  useEndgames.setState({ progress: { solved: [] } });
  const loading = useEndgames.getState().hydrate();
  useEndgames.getState().finish('opposition');
  await loading;
  expect(useEndgames.getState().progress.solved).toContain('opposition');
});
