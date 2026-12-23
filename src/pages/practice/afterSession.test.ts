import { describe, expect, it } from 'vitest';
import { nodeId, addLine, createRepertoire, linesOf, saveChapter } from '@/domain/tree';
import type { Line } from '@/domain/types';
import { lineNames } from '@/shared/lineNames';
import { nodeCardKey, review, type Cards } from '@/train';
import { afterSession } from './afterSession';

describe('after a session', () => {
  let rep = addLine(createRepertoire({ id: 'after', name: 'Pirc', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6']).rep;
  rep = addLine(rep, 'root', ['e4', 'd6', 'Nc3', 'g6']).rep;
  rep = addLine(rep, 'root', ['d4', 'Nf6']).rep;
  rep = saveChapter(rep, { id: 'e4', opening: 'x', name: 'Pirc: 1.e4', nodeId: nodeId('root', 'e2e4'), summary: '', plans: [] });
  rep = saveChapter(rep, { id: 'd4', opening: 'x', name: 'Indian: 1.d4', nodeId: nodeId('root', 'd2d4'), summary: '', plans: [] });
  const lines = linesOf(rep);
  const names = lineNames(rep, lines);
  const know = (list: Line[], now = Date.now()) => list.flatMap((l) => l.decisions).reduce<Cards>((c, d) => {
    const key = nodeCardKey(rep, rep.nodes[d]!);
    return { ...c, [key]: review(undefined, key, rep.id, 'good', now) };
  }, {});
  const e4 = lines.filter((l) => l.chapterId === 'e4');
  const chapter = { mode: 'learn', chapterId: 'e4', scope: '&chapter=e4', lines: e4, all: e4 };
  const all = { mode: 'learn', chapterId: null, scope: '', lines, all: lines };

  it('goes on with the next line of the chapter, then the next chapter', () => {
    expect(afterSession(rep, lines, know(e4.slice(0, 1)), names, chapter)).toMatchObject({ label: 'Next line: Pirc: 2.Nc3', to: '/train?mode=learn&chapter=e4', line: e4[1] });
    expect(afterSession(rep, lines, know(e4), names, chapter)).toMatchObject({ label: 'Next chapter: Indian: 1.d4', to: '/learn/d4' });
  });

  it('finishes due reviews before anything new, and ends in a game when all is learned', () => {
    expect(afterSession(rep, lines, know(e4, 0), names, { ...all, mode: 'review' }).label).toBe('Review 3 more moves');
    expect(afterSession(rep, lines, know(e4), names, { ...all, mode: 'review' }).label).toBe('Learn a new line: Indian: 1.d4');
    expect(afterSession(rep, lines, know(lines), names, all)).toEqual({ label: 'Play a practice game', to: '/spar' });
  });
});
