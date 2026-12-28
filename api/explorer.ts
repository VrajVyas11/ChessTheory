/**
 * Opening statistics from Lichess, which needs a token for them. The token stays here: visitors send only a position
 * and one of the databases below, the address is put together from those, and only the numbers go back.
 * Runs as a Vercel Function, on Cloudflare through functions/api/explorer.ts, and in the dev server through vite.config.ts.
 */
const EXPLORER = 'https://explorer.lichess.ovh';
const PLAYERS = 'lichess?variant=standard&speeds=blitz,rapid,classical&recentGames=0&topGames=0&ratings=';
/** One rating group of Lichess each, for the opponent in rated games. The same list is in src/analysis/database.ts. */
const BANDS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
const SOURCES = new Map([
  ['masters', 'masters?topGames=0'], ['club', `${PLAYERS}1200,1400,1600,1800`], ['strong', `${PLAYERS}2200,2500`],
  ...BANDS.map((from): [string, string] => [`r${from}`, `${PLAYERS}${from}`]),
]);
const PAUSE_MS = 60_000;
let pausedUntil = 0;

const refuse = (status: number, error: string, headers?: Record<string, string>) =>
  Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

/** The first four fields of a FEN: pieces, side to move, castling, en passant. */
function isPosition(fen: string): boolean {
  if (!/^[pnbrqkPNBRQK1-8/]{17,71} [wb] (?:-|(?=[KQkq])K?Q?k?q?) (?:-|[a-h][36])$/.test(fen)) return false;
  const board = fen.split(' ')[0]!;
  const ranks = board.split('/');
  return ranks.length === 8 && ranks.every((rank) => [...rank].reduce((n, c) => n + (Number(c) || 1), 0) === 8)
    && board.split('K').length === 2 && board.split('k').length === 2;
}

const count = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? n : 0);
const text = (t: unknown): string => (typeof t === 'string' ? t.slice(0, 200) : '');
type Raw = Record<string, unknown>;
const results = (r: Raw) => ({ white: count(r.white), draws: count(r.draws), black: count(r.black) });

export const GET = (request: Request): Promise<Response> => answer(request, process.env.LICHESS_TOKEN);

/** Browsers say where a request comes from. Other websites can't use this one's allowance. */
export function fromElsewhere(request: Request): boolean {
  const from = request.headers.get('sec-fetch-site');
  return !!from && from !== 'same-origin' && from !== 'none';
}

export async function answer(request: Request, secret: string | undefined): Promise<Response> {
  if (fromElsewhere(request)) return refuse(403, 'Only this site can use this address.');

  const { searchParams } = new URL(request.url);
  const path = SOURCES.get(searchParams.get('source') ?? '');
  const fen = searchParams.get('fen') ?? '';
  // Anything extra would only make a new entry in the cache, and so a new request to Lichess.
  if (!path || !isPosition(fen) || [...searchParams].length !== 2) return refuse(400, 'Send a source and a position.');

  const wait = pausedUntil - Date.now();
  if (wait > 0) return refuse(429, 'Lichess asked for a pause.', { 'Retry-After': String(Math.ceil(wait / 1000)) });

  try {
    const token = secret?.trim();
    const res = await fetch(`${EXPLORER}/${path}&fen=${encodeURIComponent(`${fen} 0 1`)}`, {
      headers: { Accept: 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      // Followed nowhere: the token is for Lichess only. A redirect counts as no answer below.
      redirect: 'manual', signal: AbortSignal.timeout(8000),
    });
    if (res.status === 429) {
      pausedUntil = Date.now() + PAUSE_MS;
      return refuse(429, 'Lichess asked for a pause.', { 'Retry-After': String(PAUSE_MS / 1000) });
    }
    if (res.status === 401) return refuse(401, 'Lichess wants a token.');
    if (!res.ok) return refuse(502, 'Lichess could not answer.');
    const raw = (await res.json()) as Raw;
    const opening = raw.opening as Raw | null | undefined;
    return Response.json({
      ...results(raw),
      moves: (Array.isArray(raw.moves) ? raw.moves as Raw[] : []).map((m) => ({ uci: text(m.uci), san: text(m.san), ...results(m) })),
      opening: opening ? { eco: text(opening.eco), name: text(opening.name) } : null,
    }, {
      headers: {
        // The numbers change slowly, so one visitor's answer serves everyone for a week.
        'Cache-Control': 'public, max-age=3600', 'Vercel-CDN-Cache-Control': 'public, s-maxage=604800, stale-while-revalidate=604800',
      }
    });
  } catch {
    // The reason may hold the address or headers, so it isn't passed on.
    return refuse(502, 'Lichess could not be reached.');
  }
}
