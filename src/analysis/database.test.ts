import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { START_FEN } from '@/domain/chess';
import { GET } from '../../api/explorer';
import {
  __resetDatabaseForTests,
  DbError,
  normaliseExplorerUci,
  queryDatabase,
  RATING_BANDS,
  setPersonalToken,
} from './database';

const WHITE_CASTLE_FEN = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
const BLACK_CASTLE_FEN = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R b KQkq - 0 1';
const QUEEN_ON_E1_FEN = '4k3/8/8/8/8/8/8/4Q2r w - - 0 1';

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  localStorage.clear();
  __resetDatabaseForTests();
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
  __resetDatabaseForTests();
});

describe('normaliseExplorerUci', () => {
  it('converts Lichess king-takes-rook castling UCI when a king is castling', () => {
    expect(normaliseExplorerUci(WHITE_CASTLE_FEN, 'e1h1')).toBe('e1g1');
    expect(normaliseExplorerUci(WHITE_CASTLE_FEN, 'e1a1')).toBe('e1c1');
    expect(normaliseExplorerUci(BLACK_CASTLE_FEN, 'e8h8')).toBe('e8g8');
    expect(normaliseExplorerUci(BLACK_CASTLE_FEN, 'e8a8')).toBe('e8c8');
  });

  it('does not rewrite non-castling moves that happen to match e1h1', () => {
    expect(normaliseExplorerUci(QUEEN_ON_E1_FEN, 'e1h1')).toBe('e1h1');
    expect(normaliseExplorerUci(START_FEN, 'e1h1')).toBe('e1h1');
    expect(normaliseExplorerUci(START_FEN, 'e2e4')).toBe('e2e4');
  });
});

describe('queryDatabase', () => {
  it('uses proxy paths when no personal token is set', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      okResponse({
        white: 50,
        draws: 20,
        black: 30,
        opening: { eco: 'B07', name: 'Pirc Defense' },
        moves: [{ uci: 'e2e4', san: 'e4', white: 50, draws: 20, black: 30 }],
      }),
    );

    const club = await queryDatabase(START_FEN, 'club');
    expect(club.total).toBe(100);
    expect(club.opening).toEqual({ eco: 'B07', name: 'Pirc Defense' });
    expect(club.moves[0]).toMatchObject({ san: 'e4', uci: 'e2e4', share: 1, white: 0.5, draws: 0.2, black: 0.3 });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(`/api/explorer?source=club&fen=${encodeURIComponent('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -')}`);

    await queryDatabase(START_FEN, 'strong');
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('source=strong&');

    await queryDatabase(START_FEN, 'masters');
    expect(String(fetchMock.mock.calls[2]?.[0])).toContain('source=masters&');
  });

  it('calls Lichess directly with Authorization header when personal token is set', async () => {
    setPersonalToken('lip_test_token');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      okResponse({ white: 1, draws: 0, black: 0, moves: [] }),
    );

    await queryDatabase(START_FEN, 'masters');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/^https:\/\/explorer\.lichess\.ovh\/masters\?topGames=0&fen=/);
    expect((init?.headers as Record<string, string>)?.Authorization).toBe('Bearer lip_test_token');
  });

  it('asks for one rating group, through the site or with a personal token', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => okResponse({ white: 1, draws: 0, black: 0, moves: [] }));
    await queryDatabase(START_FEN, 'r1400');
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/explorer?source=r1400&');
    __resetDatabaseForTests();
    setPersonalToken('lip_test_token');
    for (const source of ['r1400', 'r0', 'club'] as const) await queryDatabase(START_FEN, source);
    expect(fetchMock.mock.calls.slice(1).map(([url]) => new URL(String(url)).searchParams.get('ratings'))).toEqual(['1400', '0', '1200,1400,1600,1800']);
  });

  it('has the same rating groups as the function of the site', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => okResponse({ white: 1, draws: 0, black: 0, moves: [] }));
    const ask = (source: string) => GET(new Request(`https://site.example/api/explorer?${new URLSearchParams({ source, fen: START_FEN.split(' ').slice(0, 4).join(' ') })}`));
    for (const band of RATING_BANDS) {
      expect((await ask(`r${band}`)).status).toBe(200);
      expect(new URL(String(fetchMock.mock.lastCall?.[0])).searchParams.get('ratings')).toBe(String(band));
    }
    for (const source of ['r1300', 'r', 'r1000,1200', '1000']) expect((await ask(source)).status).toBe(400);
  });

  it('serialises requests so only one fetch runs at a time', async () => {
    let active = 0;
    let maxActive = 0;
    const resolvers: Array<() => void> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          resolvers.push(() => {
            active -= 1;
            resolve(okResponse({ white: 1, draws: 0, black: 0, moves: [] }));
          });
        }),
    );

    const flush = () => new Promise<void>((r) => setTimeout(r, 0));

    const p1 = queryDatabase(START_FEN, 'club');
    const p2 = queryDatabase(START_FEN, 'strong');
    const p3 = queryDatabase(START_FEN, 'masters');

    await flush();
    expect(active).toBe(1);
    expect(resolvers).toHaveLength(1);

    resolvers.shift()!();
    await p1;
    await flush();
    expect(active).toBe(1);

    resolvers.shift()!();
    await p2;
    await flush();
    expect(active).toBe(1);

    resolvers.shift()!();
    await p3;
    expect(maxActive).toBe(1);
  });

  it('caches results in memory', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      okResponse({ white: 10, draws: 5, black: 5, moves: [] }),
    );
    await queryDatabase(START_FEN, 'masters');
    await queryDatabase(START_FEN, 'masters');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('handles 401 with an auth error guiding user to Settings', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 401 }));
    await expect(queryDatabase(START_FEN, 'masters')).rejects.toMatchObject({
      name: 'DbError',
      kind: 'auth',
      message: expect.stringMatching(/Settings/i),
    });
  });

  it('handles 429 by pausing uncached requests for about one minute', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(okResponse({ white: 4, draws: 1, black: 1, moves: [] }));

    let caught: unknown;
    try {
      await queryDatabase(START_FEN, 'club');
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(DbError);
    expect((caught as DbError).kind).toBe('rate-limit');

    // Immediate retry is rejected without calling fetch.
    await expect(queryDatabase(START_FEN, 'club')).rejects.toMatchObject({ kind: 'rate-limit' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // After 60 seconds requests resume.
    vi.advanceTimersByTime(60_000);
    const res = await queryDatabase(START_FEN, 'club');
    expect(res.total).toBe(6);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reports offline when navigator.onLine is false', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    await expect(queryDatabase(START_FEN, 'club')).rejects.toMatchObject({ kind: 'offline' });
  });
});
