import { START_FEN } from '@/domain/chess';
import type { Game, Speed } from '../types';
import { cleanUsername, get, SiteError, unknownPlayer, type Ask } from './http';
import { MIN_PLIES, readMoves } from './moves';

interface Player { username: string; rating?: number; result: string }
export interface ChesscomGame {
  url: string; pgn?: string; time_control: string; end_time: number; rated: boolean; rules: string; time_class: string;
  initial_setup?: string; white: Player; black: Player;
}

const ENDINGS: Record<string, string> = {
  checkmated: 'checkmate', resigned: 'resignation', timeout: 'time', abandoned: 'leaving the game', lose: 'loss', agreed: 'agreement',
  repetition: 'repetition', stalemate: 'stalemate', insufficient: 'not enough pieces to win', '50move': 'the 50-move rule',
  timevsinsufficient: 'time, without enough pieces to win',
};
const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);
const SPEEDS = new Set(['bullet', 'blitz', 'rapid', 'daily']);

const idOf = (raw: ChesscomGame): string => `chesscom:${raw.url.split('/').pop()}`;

/** Null for variants, other starting positions and games too short to say anything about. */
export function parseChesscom(raw: ChesscomGame, username: string): Game | null {
  if (raw.rules !== 'chess' || !raw.pgn || !SPEEDS.has(raw.time_class)) return null;
  if (raw.initial_setup && raw.initial_setup.split(' ')[0] !== START_FEN.split(' ')[0]) return null;
  const color = raw.white.username.toLowerCase() === username.toLowerCase() ? 'white' : 'black';
  const [me, opponent] = color === 'white' ? [raw.white, raw.black] : [raw.black, raw.white];
  if (me.username.toLowerCase() !== username.toLowerCase()) return null;
  const { tags, sans, clocks } = readPgn(raw.pgn);
  const moves = sans.length < MIN_PLIES || tags.SetUp === '1' ? null : readMoves(sans);
  if (!moves) return null;
  const [start, increment] = raw.time_control.split('+').map(Number);
  const result = me.result === 'win' ? 'win' : DRAWS.has(me.result) ? 'draw' : 'loss';
  return {
    id: idOf(raw), site: 'chesscom', url: raw.url, playedAt: raw.end_time * 1000, rated: raw.rated, color,
    me: { name: me.username, rating: me.rating ?? null }, opponent: { name: opponent.username, rating: opponent.rating ?? null },
    result, ending: ENDINGS[result === 'win' ? opponent.result : me.result] ?? 'unknown',
    speed: raw.time_class as Speed, clock: raw.time_class !== 'daily' && start ? { start, increment: increment ?? 0 } : null,
    opening: tags.ECO ? { eco: tags.ECO, name: openingName(tags.ECOUrl) } : null,
    ...moves, clocks: raw.time_class === 'daily' ? clocks.map(() => null) : clocks,
  };
}

function readPgn(pgn: string): { tags: Record<string, string>; sans: string[]; clocks: (number | null)[] } {
  const tags = Object.fromEntries([...pgn.matchAll(/^\[(\w+) "(.*)"\]/gm)].map((m) => [m[1]!, m[2]!]));
  const body = pgn.replace(/^\[.*\]\s*$/gm, '');
  const sans: string[] = [];
  const clocks: (number | null)[] = [];
  for (const [token] of body.matchAll(/\{[^}]*\}|[^\s{}]+/g)) {
    if (token[0] === '{') {
      const clk = /%clk (\d+):(\d+):([\d.]+)/.exec(token);
      if (clk && sans.length) clocks[sans.length - 1] = Number(clk[1]) * 3600 + Number(clk[2]) * 60 + Number(clk[3]);
    } else if (/^[a-hKQRBNO]/.test(token)) {
      sans.push(token);
      clocks.push(null);
    }
  }
  return { tags, sans, clocks };
}

/**
 * The name at the end of an address such as ".../openings/Kings-Indian-Defense-Averbakh-Variation...7.Qd2-c5".
 * The moves after the name go, and so do endings like "with 1 e4". The address drops apostrophes and hyphens, so the usual ones come back.
 */
export function openingName(url = ''): string {
  const words = decodeURIComponent(url.split('/openings/')[1] ?? '').split('?')[0]!
    .replace(/(?:-with)?(?:-|\.{2,}|^)\d+(?:\.|-(?=[a-hKQRBNO])).*$/, '').replace(/\.+$/, '').replace(/-/g, ' ').trim();
  const name = words.replace(/\b(King|Queen|Bishop|Bird|Alekhine|Petrov|Philidor|Owen)s (?=[A-Z])/g, "$1's ").replace(/\b(Caro) (Kann)\b|\b(Nimzo|Bogo) (Indian)\b/g, (_, a, b, c, d) => `${a ?? c}-${b ?? d}`);
  return name && name !== 'Undefined' ? name : 'Unnamed opening';
}

const API = 'https://api.chess.com/pub/player';

/** Newest first, month by month, until `wanted` says stop. Games that `pick` turns down are not read, which is the slow part. */
export async function* fetchChesscom(username: string, ask: Ask, wanted: (month: { end: number }) => boolean, pick: (id: string, playedAt: number) => boolean = () => true): AsyncGenerator<Game[]> {
  const archives = await get('chesscom', `${API}/${username.toLowerCase()}/games/archives`, ask);
  if (!archives) throw unknownPlayer('chesscom', username);
  const months = ((await archives.json()) as { archives?: string[] }).archives ?? [];
  for (const url of months.reverse()) {
    const [year, month] = url.split('/').slice(-2).map(Number);
    if (!year || !month || !url.startsWith(`${API}/`)) throw new SiteError('Chess.com sent a list of games this app can\'t read.');
    if (!wanted({ end: Date.UTC(year, month, 1) })) return;
    const res = await get('chesscom', url, ask);
    const games = res ? ((await res.json()) as { games?: ChesscomGame[] }).games ?? [] : [];
    yield* inBatches(games.reverse(), (raw) => (pick(idOf(raw), raw.end_time * 1000) ? parseChesscom(raw, username) : null));
  }
}

/** Parsing a busy month takes a while, so the page gets a chance to draw in between. */
async function* inBatches<T>(list: T[], parse: (raw: T) => Game | null): AsyncGenerator<Game[]> {
  for (let i = 0; i < list.length; i += 25) {
    yield list.slice(i, i + 25).flatMap((raw) => parse(raw) ?? []);
    await new Promise((r) => setTimeout(r));
  }
}

export async function findChesscom(typed: string, ask: Ask): Promise<string> {
  const name = cleanUsername('chesscom', typed);
  const res = await get('chesscom', `${API}/${name.toLowerCase()}`, ask);
  if (!res) throw unknownPlayer('chesscom', name);
  // The address of the profile keeps the capitals the player chose.
  const profile = (await res.json()) as { url?: string; username?: string };
  return profile.url?.split('/').pop() || profile.username || name;
}
