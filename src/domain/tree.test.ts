import { describe, expect, it } from 'vitest';
import { positionKey } from './chess';
import { addLine, addMove, annotate, chapterOf, continuations, courseChapters, createRepertoire, describePath, linesOf, mergeRepertoire, nodeId, positionIndex, promote, removeChapter, removeNode, saveChapter } from './tree';

const empty = () => createRepertoire({ id: 'test', name: 'Test', color: 'black', now: 1 });
describe('immutable repertoire editing', () => {
  it('preserves move numbers for custom starting positions', () => {
    const start = createRepertoire({ id: 'custom', name: '', color: 'black', startFen: empty().nodes.root!.fen.replace('w KQkq - 0 1', 'b KQkq - 0 12') });
    const next = addMove(start, 'root', 'd6')!;
    expect(describePath(next.rep, next.id)).toBe('12… d6');
  });
  it('uses destination move numbers when merging the same position with different clocks', () => {
    const into = empty();
    const from = createRepertoire({ id: 'other', name: '', color: 'black', startFen: into.nodes.root!.fen.replace('0 1', '0 12') });
    const source = addLine(from, 'root', ['e4', 'd6']);
    const result = mergeRepertoire(into, source.rep);
    expect(describePath(result.rep, source.id)).toBe('1. e4 d6');
    expect(result.rep.nodes[source.id]!.fen).toBe(addLine(into, 'root', ['e4', 'd6']).rep.nodes[source.id]!.fen);
  });
  it('marks annotation-only merges as edited so bundled notes enter backups', () => {
    const a = addLine(empty(), 'root', ['e4']);
    const bundled = { ...a.rep, source: 'bundled' as const, edited: false };
    const result = mergeRepertoire(bundled, annotate(a.rep, a.id, { comment: 'Imported idea' }));
    expect(result.added).toBe(0);
    expect(result.rep.edited).toBe(true);
    expect(result.rep.nodes[a.id]!.comment).toBe('Imported idea');
    expect(bundled.nodes[a.id]!.comment).toBeUndefined();
    expect(mergeRepertoire(a.rep, a.rep).rep).toBe(a.rep);
  });
  it('adds legal moves with stable ids and preserves the original and untouched nodes', () => {
    const a = empty();
    const b = addLine(a, a.rootId, ['e4', 'd6', 'illegal', 'd4']);
    expect(Object.keys(a.nodes)).toEqual(['root']);
    expect(b.added).toBe(2);
    expect(b.id).toBe(addLine(empty(), 'root', ['e2e4', 'd7d6']).id);
    expect(addMove(b.rep, 'root', 'e4')?.rep).toBe(b.rep);
    const c = addMove(b.rep, 'root', 'd4')!;
    expect(c.rep.nodes[b.id]).toBe(b.rep.nodes[b.id]);
    expect(nodeId('root', 'e2e4')).not.toBe(nodeId('root', 'd2d4'));
  });
  it('promotes, annotates, removes subtrees and their chapters without mutating history', () => {
    let rep = addLine(empty(), 'root', ['e4', 'd6']).rep;
    const d = addLine(rep, 'root', ['d4', 'Nf6']);
    rep = d.rep;
    const d4 = rep.nodes[d.id]!.parentId!;
    const ch = { id: 'ch', opening: 'test', name: 'Chapter', nodeId: d4, summary: '', plans: [] };
    rep = saveChapter(rep, ch);
    expect(chapterOf(rep, d.id)).toEqual(ch);
    expect(promote(rep, d4).nodes.root!.children[0]).toBe(d4);
    expect(rep.nodes.root!.children[0]).not.toBe(d4);
    expect(annotate(rep, d.id, { comment: 'Idea' }).nodes[d.id]!.comment).toBe('Idea');
    expect(rep.nodes[d.id]!.comment).toBeUndefined();
    expect(removeChapter(rep, ch.id).chapters).toEqual([]);
    const cut = removeNode(rep, d4);
    expect(cut.nodes[d.id]).toBeUndefined();
    expect(cut.chapters).toEqual([]);
    expect(removeNode(rep, 'root')).toBe(rep);
    expect(courseChapters(empty())).toHaveLength(1);
  });
  it('merges new moves, preserves existing notes and rejects different starting positions', () => {
    const a = addLine(empty(), 'root', ['e4', 'd6']);
    const b = addLine(empty(), 'root', ['e4', 'e5']);
    const e4 = a.rep.nodes[a.id]!.parentId!;
    const merged = mergeRepertoire(annotate(a.rep, e4, { comment: 'Keep' }), annotate(b.rep, e4, { comment: 'Replace' }));
    expect(merged.added).toBe(1);
    expect(merged.rep.nodes[e4]!.comment).toBe('Keep');
    expect(merged.rep.nodes[e4]!.children).toHaveLength(2);
    const other = createRepertoire({ id: 'other', name: '', color: 'black', startFen: a.rep.nodes[a.id]!.fen });
    expect(mergeRepertoire(a.rep, other).rep).toBe(a.rep);
  });
  it('stops lines at the selected level and assigns the deepest chapter', () => {
    const a = addLine(empty(), 'root', ['e4', 'd6', 'd4', 'Nf6']);
    const before = a.rep.nodes[a.id]!.parentId!;
    let rep = annotate(a.rep, a.id, { level: 3 });
    rep = saveChapter(rep, { id: 'deep', opening: 'x', name: '', nodeId: before, summary: '', plans: [] });
    expect(linesOf(rep, 1)[0]!.sans).toEqual(['e4', 'd6', 'd4']);
    expect(linesOf(rep, 4)[0]!.sans).toHaveLength(4);
    expect(linesOf(rep, 1)[0]!.chapterId).toBe('deep');
    expect(linesOf(rep, 4)[0]!.decisions).toEqual([linesOf(rep)[0]!.nodeIds[0], before]);
  });
  it('finds continuations through transpositions and clears removed links', () => {
    const a = addLine(empty(), 'root', ['Nf3', 'Nf6', 'g3', 'g6', 'Bg2']);
    const b = addLine(a.rep, 'root', ['g3', 'g6', 'Nf3', 'Nf6']);
    const twin = b.rep.nodes[a.id]!.parentId!;
    expect(positionKey(b.rep.nodes[twin]!.fen)).toBe(positionKey(b.rep.nodes[b.id]!.fen));
    expect(positionIndex(b.rep).get(positionKey(b.rep.nodes[b.id]!.fen))).toBe(twin);
    expect(continuations(b.rep, b.rep.nodes[b.id]!, positionIndex(b.rep)).map((n) => n.san)).toEqual(['Bg2']);
    const linked = { ...b.rep, nodes: { ...b.rep.nodes, [b.id]: { ...b.rep.nodes[b.id]!, transposesTo: twin } } };
    const line = linesOf(linked).find((l) => l.id === b.id)!;
    expect(line.sans, 'goes on where the position is studied').toEqual(['g3', 'g6', 'Nf3', 'Nf6', 'Bg2']);
    expect(line.nodeIds.slice(3)).toEqual([b.id, a.id]);
    expect(line.decisions.every((d) => line.nodeIds.includes(d) || d === 'root')).toBe(true);
    expect(removeNode(linked, twin).nodes[b.id]!.transposesTo).toBeUndefined();
    expect(addMove(linked, b.id, 'Bg2')!.rep.nodes[b.id]!.transposesTo).toBeUndefined();
  });
});

describe('chapterOf with a chapter for everything else', () => {
  it('names no chapter while the move can still lead to several', () => {
    let rep = createRepertoire({ id: 'r', name: 'R', color: 'black' });
    const london = addLine(rep, 'root', ['d4', 'Nf6', 'Bf4']);
    const rare = addLine(london.rep, 'root', ['b3', 'Nf6']);
    rep = rare.rep;
    const base = { opening: 'o', summary: '', plans: [] };
    rep = { ...rep, chapters: [{ ...base, id: 'rare', name: 'Rare', nodeId: 'root' }, { ...base, id: 'london', name: 'London', nodeId: london.id }] };
    const d4 = rep.nodes[london.id]!.parentId!;
    expect(chapterOf(rep, 'root')).toBeNull();
    expect(chapterOf(rep, d4)).toBeNull();
    expect(chapterOf(rep, london.id)?.id).toBe('london');
    expect(chapterOf(rep, rare.id)?.id).toBe('rare');
  });
});

describe('courseChapters', () => {
  it('keeps lines that no chapter covers, so an import never hides them', () => {
    const base = createRepertoire({ id: 'r', name: 'R', color: 'white' });
    const a = addLine(base, 'root', ['e4', 'e5']);
    const b = addLine(a.rep, 'root', ['d4', 'd5']);
    const one = { ...b.rep, chapters: [{ id: 'open', opening: 'r', name: 'Open', nodeId: a.id, summary: '', plans: [] }] };
    expect(courseChapters(one).map((c) => c.id)).toEqual(['open', 'all']);
    const both = { ...one, chapters: [...one.chapters, { ...one.chapters[0]!, id: 'closed', nodeId: b.id }] };
    expect(courseChapters(both).map((c) => c.id)).toEqual(['open', 'closed']);
  });
});
