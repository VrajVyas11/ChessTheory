import { describe, expect, it, vi } from 'vitest';
import { addLine, createRepertoire, linesOf, saveChapter } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import type { Run } from '@/train';
import { relationTo } from './relation';

vi.mock('@/content', () => ({ BUNDLED_ID: 'bundled', isShipped: () => false, loadShipped: vi.fn() }));

const build = (color: 'white' | 'black', ...lines: string[]): Repertoire =>
  lines.reduce((rep, l) => addLine(rep, 'root', l.split(' ')).rep, createRepertoire({ id: 'r', name: 'Mine', color }));
const runsOf = (rep: Repertoire, guided = true): Run[] => linesOf(rep).map((line) => ({ line, startAt: 0, graded: new Set(line.decisions), guided }));
const second = (rep: Repertoire, guided = true) => { const q = runsOf(rep, guided); return relationTo(rep, q, q[1]!); };

describe('how a line follows on from the last one', () => {
  it('names the opponent’s new move', () => {
    const rep = build('black', 'e4 d6 d4 Nf6 Nc3 g6 Be2 Bg7', 'e4 d6 d4 Nf6 Nc3 g6 h3 Bg7');
    expect(second(rep)).toBe('Same as the last line until 4.Be2. This time White plays 4.h3.');
    const white = build('white', 'e4 e5 Nf3 Nc6 Bc4 Bc5', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3');
    expect(second(white)).toBe('Same as the last line until 3…Bc5. This time Black plays 3…Nf6.');
  });
  it('does not name the learner’s own new move', () => {
    const rep = build('black', 'e4 d6 d4 Nf6 Nc3 g6', 'e4 d6 d4 Nf6 Nc3 e5');
    expect(second(rep)).toBe('Same as the last line up to 3.Nc3. This time you answer it differently.');
  });
  it('says nothing when hardly anything is shared, for the first line and for missed moves', () => {
    const rep = build('black', 'e4 d6 d4 Nf6', 'e4 d6 Nc3 g6');
    expect(second(rep)).toBeNull();
    const long = build('black', 'e4 d6 d4 Nf6 Nc3 g6', 'e4 d6 d4 Nf6 Bd3 g6');
    const q = runsOf(long);
    expect(relationTo(long, q, q[0]!)).toBeNull();
    const again = { ...q[1]!, graded: new Set<string>() };
    expect(relationTo(long, [q[0]!, again], again)).toBeNull();
    const same = { ...q[0]! };
    expect(relationTo(long, [q[0]!, same], same)).toBeNull();
  });
  it('names a new chapter, with or without a shared beginning', () => {
    let rep = build('black', 'e4 d6 d4 Nf6 Nc3 g6', 'd4 Nf6 c4 g6');
    for (const [i, name] of ['Pirc', 'King’s Indian: 1.d4'].entries()) rep = saveChapter(rep, { id: `c${i}`, opening: '', name, nodeId: rep.nodes.root!.children[i]!, summary: '', plans: [] });
    expect(second(rep)).toBe('New chapter: King’s Indian.');
    expect(second(rep, false)).toBe('From another chapter: King’s Indian.');
  });
});
