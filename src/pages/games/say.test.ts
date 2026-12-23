import { expect, it } from 'vitest';
import type { Game, MoveReview } from '@/games';
import { explanation } from './say';

const game = { sans: ['e4'], opening: null } as unknown as Game;
const move = (why: string) => ({ ply: 1, cls: 'mistake', why, best: { san: 'Be2', uci: 'f1e2' }, causes: ['other'], before: 20, after: -200 }) as unknown as MoveReview;

it('gives the cost when hiding the better move leaves nothing to say', () => {
  const why = 'Be2 was better: a few moves later White wins a pawn. White played e4.';
  expect(explanation(game, move(why), null, false)).toBe('The score goes from +0.2 to −2.0.');
  expect(explanation(game, move(why), null, true)).toBe(why);
  expect(explanation(game, move('e4 leaves the knight on c3 undefended. Be2 was better.'), null, false)).toBe('It leaves the knight on c3 undefended.');
});
