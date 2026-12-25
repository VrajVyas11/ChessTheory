import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFullEngine } from '@/analysis/build';
import { createPool, type Evaluation, type Evaluator } from './evaluator';

const answer: Evaluation = { cp: 10, mate: null, depth: 12, line: ['e2e4'] };
/** Like a real engine it can only work on one position. A second question at the same time would get lost. */
function engines() {
  const made: { threads: number; asked: string[] }[] = [];
  const create = (threads: number): Evaluator => {
    const me = { threads, asked: [] as string[] };
    made.push(me);
    let busy = false;
    return {
      close: vi.fn(),
      evaluate: async (fen) => {
        if (busy) throw new Error('Two positions at once.');
        busy = true;
        me.asked.push(fen);
        await new Promise((done) => { setTimeout(done, 1); });
        busy = false;
        return [answer];
      },
    };
  };
  return { made, create };
}
const positions = Array.from({ length: 30 }, (_, i) => `position ${i}`);
const askAll = (pool: Evaluator) => Promise.all(positions.map((fen) => pool.evaluate(fen, { nodes: 1 })));

afterEach(() => useFullEngine.setState({ status: 'none' }));

describe('the engines of a review', () => {
  it('share the positions between several small engines', async () => {
    const { made, create } = engines();
    expect(await askAll(createPool(3, create))).toHaveLength(30);
    expect(made.map((e) => e.threads)).toEqual([1, 1, 1]);
    expect(made.flatMap((e) => e.asked).sort()).toEqual([...positions].sort());
  });

  it('give the full engine one position at a time, in order', async () => {
    useFullEngine.setState({ status: 'ready' });
    const { made, create } = engines();
    expect(await askAll(createPool(3, create))).toHaveLength(30);
    expect(made).toEqual([{ threads: 3, asked: positions }]);
  });
});
