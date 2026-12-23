import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A browser with a cache and an engine of 6 bytes in two parts. */
function browser({ isolated = true, broken = false } = {}) {
  const kept = new Map<string, Response>();
  vi.stubGlobal('crossOriginIsolated', isolated);
  vi.stubGlobal('caches', {
    open: async () => ({ put: async (k: string, r: Response) => void kept.set(k, r), match: async (k: string) => kept.get(k)?.clone() }),
    delete: async () => { kept.clear(); return true; },
  });
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/engine/full.json') return new Response(JSON.stringify({ size: 6, parts: ['a.bin', 'b.bin'] }));
    if (broken && url.endsWith('b.bin')) return new Response(null, { status: 500 });
    return new Response(new Uint8Array(url.endsWith('a.bin') ? [1, 2, 3, 4] : [5, 6]));
  });
  URL.createObjectURL = vi.fn(() => 'blob:engine');
  URL.revokeObjectURL = vi.fn();
  return kept;
}
const load = async () => { vi.resetModules(); return import('./build'); };

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('choosing the engine', () => {
  it('runs on one core where the browser does not allow more', async () => {
    browser({ isolated: false });
    const { engineFile, boardOptions, canRunFull } = await load();
    expect(engineFile()).toBe('/engine/lite-single.js');
    expect(boardOptions()).toContain('setoption name Threads value 1');
    expect(canRunFull()).toBe(false);
  });

  it('downloads the full engine in parts, uses it and finds it on the next visit', async () => {
    const kept = browser();
    let build = await load();
    expect(build.engineFile()).toBe('/engine/lite.js');
    await build.downloadFull();
    expect(build.useFullEngine.getState()).toMatchObject({ status: 'ready', share: 1 });
    expect(kept.size).toBe(1);

    await build.engineFile();
    build.engineStarted();
    build = await load();
    expect(build.useFullEngine.getState().status).toBe('ready');
    expect(await build.engineFile()).toBe(`/engine/full.js#${encodeURIComponent('blob:engine')}`);
    expect(await build.reviewFile()).toMatch(/full\.js/);
    await build.removeFull();
    expect(kept.size).toBe(0);
    expect(build.engineFile()).toBe('/engine/lite.js');
  });

  it('goes back to the standard engine when the browser has thrown the full one away', async () => {
    const kept = browser();
    let build = await load();
    await build.downloadFull();
    kept.clear();
    build = await load();
    expect(await build.engineFile()).toBe('/engine/lite.js');
    expect(build.useFullEngine.getState().status).toBe('none');
  });

  it('goes back to the standard engine after the full one took the page down, without a second download later', async () => {
    browser();
    let build = await load();
    await build.downloadFull();
    await build.engineFile(); // the page dies before the engine answers
    build = await load();
    expect(build.engineFile()).toBe('/engine/lite.js');
    expect(build.useFullEngine.getState()).toMatchObject({ status: 'none', error: expect.stringContaining('memory') });
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    await build.downloadFull();
    expect(build.useFullEngine.getState()).toMatchObject({ status: 'ready', error: null });
  });

  it('says so when a part does not arrive, and keeps nothing', async () => {
    const kept = browser({ broken: true });
    const build = await load();
    await build.downloadFull();
    expect(build.useFullEngine.getState()).toMatchObject({ status: 'error', error: expect.stringContaining('download failed') });
    expect(kept.size).toBe(0);
    expect(build.engineFile()).toBe('/engine/lite.js');
  });
});
