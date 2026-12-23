import { describe, expect, it } from 'vitest';
import { addLine, createRepertoire, linesOf } from '@/domain/tree';
import type { Level, Repertoire } from '@/domain/types';
import { lineNames } from '@/shared/lineNames';
import { nodeCardKey, review, type Cards } from '@/train';
import { nothingToDo } from './nothing';

const made = addLine(createRepertoire({ id: 'none', name: 'Pirc', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6']).rep;
// 2.d4 is marked as a mistake, and only shows from the second level on.
const rep: Repertoire = { ...made, nodes: Object.fromEntries(Object.values(made.nodes).map((n) => [n.id, { ...n, level: n.ply > 2 ? 2 as const : 1 as const, nags: n.san === 'd4' ? [2] : n.nags }])) };
const at = (mode: string, cards: Cards = {}, r = rep) => nothingToDo(r, cards, { mode, level: 1, scope: '&from=practice', linesAt: (l: Level) => linesOf(r, l), names: lineNames(r, linesOf(r, 1)) });
const know = (level: Level, now = Date.now()) => linesOf(rep, level).flatMap((l) => l.decisions).reduce<Cards>((c, d) => {
  const key = nodeCardKey(rep, rep.nodes[d]!);
  return { ...c, [key]: review(undefined, key, rep.id, 'good', now) };
}, {});

describe('a practice page with nothing to play', () => {
  it('says when reviews start or come back', () => {
    expect(at('review')).toMatchObject({ title: 'Review', why: expect.stringContaining('Nothing to review yet'), next: { to: '/train?mode=learn&from=practice', line: { sans: ['e4', 'd6'] } } });
    expect(at('review', know(1)).why).toMatch(/^You are up to date\. The next moves come back /);
  });

  it('sends weak spots to the reviews first, then to a new line', () => {
    expect(at('weak', know(1, 0)).next.label).toBe('Review 1 move');
    expect(at('weak').next.label).toMatch(/^Learn a new line: /);
  });

  it('names the level that has mistakes to punish or more to learn', () => {
    expect(at('punish')).toMatchObject({ title: 'Punish mistakes', next: { label: 'Punish mistakes at Club', to: '/train?mode=punish&from=practice&level=2' } });
    // The picture stops at the mistake, before the answer.
    expect(rep.nodes[at('punish').picture!]!.san).toBe('d4');
    expect(at('learn', know(1)).next).toMatchObject({ label: 'Learn a line at Club', to: '/train?mode=learn&from=practice&level=2' });
    expect(at('learn', know(4)).next.to).toBe('/spar?level=1');
  });

  it('asks for moves first when the repertoire is empty', () => {
    const empty = createRepertoire({ id: 'empty', name: 'Empty', color: 'white' });
    for (const mode of ['review', 'weak', 'punish', 'learn']) expect(at(mode, {}, empty).next.to).toBe('/explore');
  });
});
