import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeAll, expect, it } from 'vitest';
import { BUNDLED_ID, loadShipped } from '@/content';
import { createRepertoire } from '@/domain/tree';
import type { Line, Repertoire } from '@/domain/types';
import { getLines, useStore } from '@/store';
import { nodeCardKey, readiness, review, type Cards } from '@/train';
import { planRuns } from '../practice/Train';
import { Readiness } from './Readiness';
import { howOften, percent } from './readyText';

let rep: Repertoire;
let lines: Line[];
beforeAll(async () => { rep = await loadShipped(BUNDLED_ID); lines = getLines(rep, 1); });
const show = (r: Repertoire, cards: Cards, next?: Line) => {
  useStore.setState({ cards });
  return render(<MemoryRouter><Readiness rep={r} level={1} lines={r === rep ? lines : []} next={next} /></MemoryRouter>);
};
const learned = (count: number): Cards => Object.fromEntries(lines.slice(0, count).flatMap((l) => l.decisions).map((d) => {
  const key = nodeCardKey(rep, rep.nodes[d]!);
  return [key, review(undefined, key, rep.id, 'good')];
}));

it('says what the level is worth to a newcomer, and leaves the lesson to the line above', () => {
  show(rep, {}, lines[0]);
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^This level gets you ready for about \d+% of the games/);
  expect(screen.getByText(/Your next line has the answer/)).toBeInTheDocument();
  expect(screen.queryByRole('link')).toBeNull();
});

it('links the biggest gap to a lesson for exactly that line', () => {
  const cards = learned(3);
  show(rep, cards, lines[3]);
  const gap = readiness(rep, 1, lines, cards)!.gap!;
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^You’re ready for about/);
  const to = new URL(screen.getByRole('link', { name: 'Learn this' }).getAttribute('href')!, 'http://x').searchParams;
  const inChapter = lines.filter((l) => (l.chapterId ?? 'all') === to.get('chapter'));
  const [first] = planRuns(to.get('mode')!, rep, inChapter, [], cards, to.get('line'), { fresh: 3, review: 12 });
  expect(first!.line).toBe(gap.line);
  expect([...first!.graded].map((d) => nodeCardKey(rep, rep.nodes[d]!))).toContain(nodeCardKey(rep, gap.node));
});

it('stays away where there are no counts of real games', () => {
  const { container } = show(createRepertoire({ id: 'own', name: 'Own', color: 'white' }), {});
  expect(container).toBeEmptyDOMElement();
});

it('rounds honestly', () => {
  expect([0, 0.004, 0.724, 0.998, 1].map(percent)).toEqual(['0%', 'less than 1%', '72%', '99%', '100%']);
  expect([1, 0.7, 0.56, 0.11].map(howOften)).toEqual(['in every game', 'in most games', 'in about 1 in 2 games', 'in about 1 in 9 games']);
});
