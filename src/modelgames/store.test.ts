import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/store/db';
import { gameKey, MODEL_KEY, readModelResults, useModelGames } from './store';

beforeEach(async () => { await db.kv.clear(); useModelGames.setState({ ready: false, best: {} }); });
const stored = async () => (await db.kv.get(MODEL_KEY))?.value;
const key = gameKey('italian', 'abc');

describe('results of model games', () => {
  it('keeps the best result and reads it back', async () => {
    const { finish, hydrate } = useModelGames.getState();
    finish(key, { found: 9, good: 1, of: 20 });
    finish(key, { found: 7, good: 8, of: 20 });
    finish(key, { found: 9, good: 2, of: 20 });
    await expect.poll(stored).toEqual({ [key]: { found: 9, good: 2, of: 20 } });
    useModelGames.setState({ best: {} });
    await hydrate();
    expect(useModelGames.getState()).toMatchObject({ ready: true, best: { [key]: { found: 9, good: 2, of: 20 } } });
  });
  it('adds to what another tab has saved', async () => {
    await db.kv.put({ key: MODEL_KEY, value: { other: { found: 1, good: 0, of: 2 } } });
    useModelGames.getState().finish(key, { found: 3, good: 0, of: 20 });
    await expect.poll(stored).toEqual({ other: { found: 1, good: 0, of: 2 }, [key]: { found: 3, good: 0, of: 20 } });
  });
  it.each([null, 4, [], { a: null }, { a: { found: 3, good: 0, of: 2 } }, { a: { found: -1, good: 0, of: 2 } }, { a: { found: '1', good: 0, of: 2 } }])('turns down %j', (value) => {
    expect(readModelResults(value)).toBeNull();
  });
});
