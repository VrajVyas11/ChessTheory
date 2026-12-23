import { describe, expect, it } from 'vitest';
import { loadShipped } from '@/content';
import { writePgn } from '@/pgn';
import { changesOf, hasOwnMoves, ownMoves, withChanges } from './own';
import { addLine, removeNode } from './tree';

describe('what leaves the app of a shipped opening', () => {
  it('is nothing while the user has added nothing, not even through a copy', async () => {
    const italian = await loadShipped('italian');
    expect(hasOwnMoves(italian)).toBe(false);
    expect(hasOwnMoves({ ...italian, id: 'copy', source: 'user', base: 'italian' })).toBe(false);
    expect(Object.keys(ownMoves(italian).nodes)).toHaveLength(1);
  });

  it('is the move the user added and the way there', async () => {
    const italian = await loadShipped('italian');
    const mine = addLine(italian, italian.rootId, ['e4', 'a5', 'Na3']).rep;
    expect(hasOwnMoves(mine)).toBe(true);
    expect(writePgn(ownMoves(mine), { event: 'x' }).split('\n\n')[1]!.trim()).toBe('1. e4 1... a5 2. Na3 *');
  });

  it('is only the changes in a backup, which bring everything back', async () => {
    const italian = await loadShipped('italian');
    const added = addLine(italian, italian.rootId, ['e4', 'a5', 'Na3']).rep;
    const line = Object.values(added.nodes).find((n) => n.ply === 6 && !n.custom)!;
    const removed = removeNode(added, line.id);
    const [first, , ...rest] = removed.chapters;
    const chapters = [{ ...first!, name: 'Changed' }, ...rest, { ...first!, id: 'mine', name: 'New' }];
    const noted = { ...removed, chapters, edited: true, nodes: { ...removed.nodes, [removed.rootId]: { ...removed.nodes[removed.rootId]!, comment: 'Mine' } } };
    const saved = changesOf(noted, italian);
    expect(Object.keys(saved.nodes).length).toBeLessThan(8);
    expect(saved.chapters.map((c) => c.name)).toEqual(['Changed', 'New']);
    for (const n of Object.values(italian.nodes)) if (n.comment) expect(JSON.stringify(saved)).not.toContain(n.comment);
    const back = withChanges(JSON.parse(JSON.stringify(saved)), italian);
    expect(Object.keys(back.nodes).sort()).toEqual(Object.keys(noted.nodes).sort());
    for (const [id, n] of Object.entries(noted.nodes)) expect(back.nodes[id]!.children).toEqual(n.children);
    expect(back.nodes[back.rootId]!.comment).toBe('Mine');
    expect(back.chapters).toEqual(noted.chapters);
  });
});
