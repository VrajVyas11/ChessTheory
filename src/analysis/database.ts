import { Chess } from 'chess.js';
import { positionKey } from '@/domain/chess';

export interface DbMove {
  san: string;
  uci: string;
  games: number;
  share: number;
  white: number;
  draws: number;
  black: number;
}

export interface DbResult {
  total: number;
  moves: DbMove[];
  opening?: { eco: string; name: string };
}

/** The rating groups of Lichess, by the rating each one starts at. The same list is in api/explorer.ts. */
export const RATING_BANDS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500] as const;
export type RatingBand = (typeof RATING_BANDS)[number];
export type DbSource = 'masters' | 'club' | 'strong' | `r${RatingBand}`;

export type DbErrorKind = 'offline' | 'auth' | 'rate-limit' | 'network';

export class DbError extends Error {
  kind: DbErrorKind;
  retryAfterMs?: number;

  constructor(kind: DbErrorKind, message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'DbError';
    this.kind = kind;
    this.retryAfterMs = retryAfterMs;
  }
}

const TOKEN_STORAGE_KEY = 'chess-theory.lichessToken';
const RATE_LIMIT_PAUSE_MS = 60_000;
const CACHE_LIMIT = 200;

const CASTLE_MAP: Record<string, string> = {
  e1h1: 'e1g1',
  e1a1: 'e1c1',
  e8h8: 'e8g8',
  e8a8: 'e8c8',
};

let memoryToken: string | null | undefined = undefined;
let rateLimitedUntil = 0;
let queueTail: Promise<void> = Promise.resolve();
const resultCache = new Map<string, DbResult>();

function readStoredToken(): string | null {
  if (memoryToken !== undefined) return memoryToken;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_STORAGE_KEY) : null;
    memoryToken = raw && raw.trim() ? raw.trim() : null;
  } catch {
    memoryToken = null;
  }
  return memoryToken;
}

/** Optional personal Lichess token stored in localStorage. Without one the site's own function asks Lichess. */
export function setPersonalToken(token: string | null): void {
  const clean = token && token.trim() ? token.trim() : null;
  memoryToken = clean;
  try {
    if (typeof localStorage !== 'undefined') {
      if (clean) localStorage.setItem(TOKEN_STORAGE_KEY, clean);
      else localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors (private mode, disabled storage).
  }
}

function abortError(): Error {
  const err = new Error('Database request aborted');
  err.name = 'AbortError';
  return err;
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function cacheKey(fen: string, source: DbSource): string {
  return `${source}|${positionKey(fen)}`;
}

function readCache(key: string): DbResult | null {
  const hit = resultCache.get(key);
  if (!hit) return null;
  resultCache.delete(key);
  resultCache.set(key, hit);
  return hit;
}

function writeCache(key: string, result: DbResult): void {
  if (resultCache.has(key)) resultCache.delete(key);
  resultCache.set(key, result);
  while (resultCache.size > CACHE_LIMIT) {
    const oldest = resultCache.keys().next().value;
    if (oldest === undefined) break;
    resultCache.delete(oldest);
  }
}

function rateLimitError(): DbError {
  const remaining = Math.max(1000, rateLimitedUntil - Date.now());
  const seconds = Math.ceil(remaining / 1000);
  return new DbError(
    'rate-limit',
    `Lichess asked us to pause. Requests resume in about ${seconds} seconds.`,
    remaining,
  );
}

/** Convert Lichess king-takes-rook castling UCI (e1h1) to standard UCI (e1g1), only when a king castles. */
export function normaliseExplorerUci(fen: string, uci: string): string {
  const target = CASTLE_MAP[uci];
  if (!target) return uci;
  try {
    const chess = new Chess(fen);
    const from = uci.slice(0, 2);
    const piece = chess.get(from as never);
    if (!piece || piece.type !== 'k') return uci;
    const expectedColor = uci.startsWith('e1') ? 'w' : 'b';
    if (piece.color !== expectedColor) return uci;
    const made = chess.move({ from: target.slice(0, 2), to: target.slice(2, 4) });
    if (made.isKingsideCastle() || made.isQueensideCastle()) return target;
    return uci;
  } catch {
    return uci;
  }
}

function buildRequest(fen: string, source: DbSource): { url: string; headers?: Record<string, string> } {
  const token = readStoredToken();
  // The site's own function, api/explorer.ts. Move counters don't matter, and without them more positions are already cached.
  if (!token) return { url: `/api/explorer?source=${source}&fen=${encodeURIComponent(positionKey(fen))}` };
  const ratings = source === 'club' ? '1200,1400,1600,1800' : source === 'strong' ? '2200,2500' : source.slice(1);
  const query = source === 'masters' ? 'masters?topGames=0'
    : `lichess?variant=standard&speeds=blitz,rapid,classical&ratings=${ratings}&recentGames=0&topGames=0`;
  return { url: `https://explorer.lichess.ovh/${query}&fen=${encodeURIComponent(fen)}`, headers: { Authorization: `Bearer ${token}` } };
}

interface RawMove {
  uci?: string;
  san?: string;
  white?: number;
  draws?: number;
  black?: number;
}

interface RawResponse {
  white?: number;
  draws?: number;
  black?: number;
  moves?: RawMove[];
  opening?: { eco?: string; name?: string } | null;
}

function parseResponse(fen: string, raw: RawResponse): DbResult {
  const totalWhite = raw.white ?? 0;
  const totalDraws = raw.draws ?? 0;
  const totalBlack = raw.black ?? 0;
  const total = totalWhite + totalDraws + totalBlack;

  const moves: DbMove[] = (raw.moves ?? []).map((m) => {
    const w = m.white ?? 0;
    const d = m.draws ?? 0;
    const b = m.black ?? 0;
    const games = w + d + b;
    return {
      san: m.san ?? '',
      uci: normaliseExplorerUci(fen, m.uci ?? ''),
      games,
      share: total > 0 ? games / total : 0,
      white: games > 0 ? w / games : 0,
      draws: games > 0 ? d / games : 0,
      black: games > 0 ? b / games : 0,
    };
  });

  const opening =
    raw.opening && raw.opening.eco && raw.opening.name
      ? { eco: raw.opening.eco, name: raw.opening.name }
      : undefined;

  return opening ? { total, moves, opening } : { total, moves };
}

/** Query the Lichess opening explorer through a serial queue with caching and 429 backoff. */
export function queryDatabase(fen: string, source: DbSource, signal?: AbortSignal): Promise<DbResult> {
  if (signal?.aborted) return Promise.reject(abortError());

  const key = cacheKey(fen, source);
  const cached = readCache(key);
  if (cached) return Promise.resolve(cached);

  if (Date.now() < rateLimitedUntil) return Promise.reject(rateLimitError());
  if (isOffline()) {
    return Promise.reject(new DbError('offline', 'You appear to be offline. Check your connection and try again.'));
  }

  return new Promise<DbResult>((resolve, reject) => {
    const run = async () => {
      if (signal?.aborted) {
        reject(abortError());
        return;
      }

      const again = readCache(key);
      if (again) {
        resolve(again);
        return;
      }

      if (Date.now() < rateLimitedUntil) {
        reject(rateLimitError());
        return;
      }

      if (isOffline()) {
        reject(new DbError('offline', 'You appear to be offline. Check your connection and try again.'));
        return;
      }

      const { url, headers } = buildRequest(fen, source);
      try {
        const res = await fetch(url, { method: 'GET', headers, signal });
        if (res.status === 401) {
          reject(new DbError('auth', 'Lichess requires a personal token to load opening data. Add one in Settings.'));
          return;
        }
        if (res.status === 429) {
          rateLimitedUntil = Date.now() + RATE_LIMIT_PAUSE_MS;
          reject(rateLimitError());
          return;
        }
        if (!res.ok) {
          reject(new DbError('network', `Opening database returned an error (${res.status}). Try again in a moment.`));
          return;
        }
        const json = (await res.json()) as RawResponse;
        const result = parseResponse(fen, json);
        writeCache(key, result);
        resolve(result);
      } catch (err) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
          reject(abortError());
          return;
        }
        if (isOffline()) {
          reject(new DbError('offline', 'You appear to be offline. Check your connection and try again.'));
          return;
        }
        reject(new DbError('network', 'Could not reach the opening database. Try again in a moment.'));
      }
    };

    // Always advance the serial queue even if a task throws or aborts.
    queueTail = queueTail.then(run, run);
  });
}

/** Internal test reset helper. Not re-exported from src/analysis/index.ts. */
export function __resetDatabaseForTests(): void {
  memoryToken = undefined;
  rateLimitedUntil = 0;
  queueTail = Promise.resolve();
  resultCache.clear();
}
