import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchStudy, isLink, MAX_BYTES, readStudyLink } from './lichessStudy';

const chapter = (name: string, more = '') => `[Event "My lines: ${name}"]\n[StudyName "My \\"best\\" lines"]\n[ChapterName "${name}"]\n${more}\n1. e4 c6 *\n\n\n`;
const answer = (body: BodyInit | null, status = 200) => {
  const fake = vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })));
  vi.stubGlobal('fetch', fake);
  return fake;
};
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('the link', () => {
  it.each([
    ['https://lichess.org/study/DLEsBNez', { study: 'DLEsBNez' }],
    [' lichess.org/study/DLEsBNez/ ', { study: 'DLEsBNez' }],
    ['https://lichess.org/study/DLEsBNez/AQcYBZ8U#3', { study: 'DLEsBNez', chapter: 'AQcYBZ8U' }],
    ['https://lichess.org/study/embed/DLEsBNez/AQcYBZ8U?theme=x', { study: 'DLEsBNez', chapter: 'AQcYBZ8U' }],
    ['https://lichess.org/api/study/DLEsBNez.pgn', { study: 'DLEsBNez' }],
  ])('%s', (text, link) => expect(readStudyLink(text)).toEqual(link));
  it.each(['', 'https://lichess.org/abcdefgh', 'https://lichess.org/study/all/hot', 'https://lichess.org/study/short', 'https://evil.org/lichess.org/study/DLEsBNez', 'https://lichess.org.evil.org/study/DLEsBNez', '1. e4 e5'])(
    'is not "%s"', (text) => expect(readStudyLink(text)).toBeNull());
  it('is told apart from PGN', () => {
    expect(isLink('https://lichess.org/study/DLEsBNez')).toBe(true);
    expect(isLink('[Site "https://lichess.org/x"]\n1. e4')).toBe(false);
  });
});

describe('the study', () => {
  it('is fetched without cookies and named after itself', async () => {
    const fake = answer(chapter('Advance') + chapter('Exchange'));
    const study = await fetchStudy({ study: 'DLEsBNez' });
    expect(study).toMatchObject({ name: 'My "best" lines', variants: 0 });
    expect(study.pgn.match(/\[Event /g)).toHaveLength(2);
    expect(fake.mock.calls[0]).toEqual(['https://lichess.org/api/study/DLEsBNez.pgn?clocks=false', expect.objectContaining({ credentials: 'omit' })]);
  });
  it('can be one chapter', async () => {
    const fake = answer(chapter('Advance'));
    expect((await fetchStudy({ study: 'DLEsBNez', chapter: 'AQcYBZ8U' })).name).toBe('My "best" lines: Advance');
    expect(fake.mock.calls[0]![0]).toContain('/study/DLEsBNez/AQcYBZ8U.pgn');
  });
  it('leaves out variants, and says so when nothing else is there', async () => {
    const house = chapter('House', '[Variant "Crazyhouse"]\n');
    answer(house + chapter('Advance', '[Variant "Standard"]\n'));
    const study = await fetchStudy({ study: 'DLEsBNez' });
    expect(study.variants).toBe(1);
    expect(study.pgn).not.toContain('Crazyhouse');
    answer(house);
    await expect(fetchStudy({ study: 'DLEsBNez' })).rejects.toThrow('only has chess variants');
  });
  it.each([[401, 'private'], [403, 'turned off sharing'], [404, 'no study at this address'], [429, 'Wait a minute'], [502, 'error 502']])('explains error %i', async (status, words) => {
    answer('x', status);
    await expect(fetchStudy({ study: 'DLEsBNez' })).rejects.toThrow(words);
  });
  it('explains an empty study, one that is too large and a missing connection', async () => {
    answer('\n');
    await expect(fetchStudy({ study: 'DLEsBNez' })).rejects.toThrow('empty');
    answer(new Uint8Array(MAX_BYTES + 1));
    await expect(fetchStudy({ study: 'DLEsBNez' })).rejects.toThrow('too large');
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(fetchStudy({ study: 'DLEsBNez' })).rejects.toThrow('Check your connection');
  });
  it('gives up when Lichess stays silent, and stops when asked', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => new Promise((_ok, fail) => signal!.addEventListener('abort', () => fail(signal!.reason as Error))));
    const slow = expect(fetchStudy({ study: 'DLEsBNez' })).rejects.toThrow('took too long');
    await vi.advanceTimersByTimeAsync(21_000);
    await slow;
    const control = new AbortController();
    const stopped = expect(fetchStudy({ study: 'DLEsBNez' }, control.signal)).rejects.toMatchObject({ name: 'AbortError' });
    control.abort();
    await stopped;
  });
});
