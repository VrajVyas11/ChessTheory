import { describe, expect, it } from 'vitest';
import { CATALOGUE } from '@/content';
import { playLine, START_FEN, turnOf } from '@/domain/chess';
import { loadModelGames, modelGamesOf } from './games';

describe('the model games', () => {
  it('cover every opening', () => {
    expect(CATALOGUE.filter((o) => modelGamesOf(o.id).length < 3).map((o) => o.id)).toEqual([]);
  });
  it.each(CATALOGUE.map((o) => [o.id, o] as const))('%s: legal, won by the right side, and the list matches', async (id, o) => {
    const games = await loadModelGames(id);
    const list = modelGamesOf(id);
    expect(games.map((g) => g.id)).toEqual(list.map((g) => g.id));
    expect(new Set(games.map((g) => g.moves.join())).size).toBe(games.length);
    games.forEach((g, i) => {
      const line = playLine(START_FEN, g.moves);
      expect(line.length).toBe(g.moves.length);
      expect(g.result).toBe(o.color === 'white' ? '1-0' : '0-1');
      const at = line[g.start - 1]!;
      expect(turnOf(at.fen)).toBe(o.color);
      expect([at.fen.split(' ')[0], at.uci.slice(0, 4)]).toEqual([list[i]!.fen.split(' ')[0], list[i]!.last]);
      expect([g.white, g.black, g.year]).toEqual([list[i]!.white, list[i]!.black, list[i]!.year]);
      expect(line.length - g.start).toBeGreaterThan(15);
    });
  });
});
