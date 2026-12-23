import { addLine, createRepertoire, linesOf } from '@/domain/tree';
import { nodeCardKey, review } from '@/train';
import { session } from './session';

function fixture() {
  const empty = createRepertoire({ id: 'a', color: 'black', name: 'Test' });
  const rep = addLine(empty, empty.rootId, ['e4', 'd6', 'd4', 'Nf6']).rep;
  const lines = linesOf(rep);
  const key = nodeCardKey(rep, rep.nodes[lines[0]!.decisions[0]!]!);
  return { rep, lines, key };
}

it('skips unavailable steps and sizes the actual next lesson', () => {
  const { rep, lines } = fixture();
  const plan = session(rep, lines, {}, 3, 10);
  expect(plan.now.url).toBe('/train?mode=learn');
  expect(plan.now.detail).toBe('1 line · 2 moves');
  expect(plan.weak).toEqual([]);
  expect(plan.steps.map(step => step.playable)).toEqual([false, true, false, true]);
});

it('prioritises overdue reviews and identifies missed moves and local tomorrow', () => {
  const { rep, lines, key } = fixture();
  const card = { ...review(undefined, key, rep.id, 'again'), due: Date.now() - 1 };
  expect(session(rep, lines, { [key]: card }, 3, 10).now.url).toBe('/train?mode=review');
  const next = new Date();
  next.setDate(next.getDate() + 1);
  next.setHours(0, 0, 0, 0);
  const later = { ...card, due: next.getTime() };
  const plan = session(rep, lines, { [key]: later }, 3, 10);
  expect(plan.now.url).toBe('/train?mode=weak');
  expect(plan.due).toEqual([later]);
  expect(plan.weak).toEqual([later]);
  expect(plan.learned).toBe(1);
});
