import { stepsOf } from '../replay';
import type { Color } from '@/domain/types';
import type { Game, Speed } from '../types';
import { cleanUsername, get, SiteError, unknownPlayer, type Ask } from './http';
import { MIN_PLIES, readMoves } from './moves';

interface Side { user?: { name: string }; rating?: number; aiLevel?: number }
export interface LichessGame {
  id: string; rated: boolean; variant: string; speed: string; createdAt: number; status: string; winner?: 'white' | 'black';
  players: { white: Side; black: Side }; opening?: { eco: string; name: string }; moves?: string; clocks?: number[];
  clock?: { initial: number; increment: number };
}

const ENDINGS: Record<string, string> = {
  mate: 'checkmate', resign: 'resignation', outoftime: 'time', timeout: 'leaving the game', stalemate: 'stalemate',
  cheat: 'a rules violation', insufficientMaterialClaim: 'not enough pieces to win',
};
const UNPLAYED = new Set(['created', 'started', 'aborted', 'noStart', 'unknownFinish']);
const SPEEDS: Record<string, Speed> = { ultraBullet: 'bullet', bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', classical: 'classical', correspondence: 'daily' };

/** Null for variants, aborted games and games too short to say anything about. */
export function parseLichess(raw: LichessGame, username: string): Game | null {
  const is = (side: Side) => side.user?.name.toLowerCase() === username.toLowerCase();
  const color = is(raw.players.white) ? 'white' : is(raw.players.black) ? 'black' : null;
  return color && parseLichessFor(raw, color);
}

const nameOf = (side: Side): string => side.user?.name ?? (side.aiLevel ? `Stockfish level ${side.aiLevel}` : 'Anonymous');

/** The same, seen from one side of the board whoever sat there. */
export function parseLichessFor(raw: LichessGame, color: Color): Game | null {
  const speed = SPEEDS[raw.speed];
  if (raw.variant !== 'standard' || !speed || UNPLAYED.has(raw.status)) return null;
  const list = raw.moves?.split(' ') ?? [];
  const moves = list.length < MIN_PLIES ? null : readMoves(list);
  if (!moves) return null;
  const [me, opponent] = color === 'white' ? [raw.players.white, raw.players.black] : [raw.players.black, raw.players.white];
  const daily = speed === 'daily';
  const game: Game = {
    id: `lichess:${raw.id}`, site: 'lichess', url: `https://lichess.org/${raw.id}`, playedAt: raw.createdAt, rated: raw.rated, color,
    me: { name: nameOf(me), rating: me.rating ?? null }, opponent: { name: nameOf(opponent), rating: opponent.rating ?? null },
    result: !raw.winner ? 'draw' : raw.winner === color ? 'win' : 'loss', ending: ENDINGS[raw.status] ?? 'agreement',
    speed, clock: !daily && raw.clock ? { start: raw.clock.initial, increment: raw.clock.increment } : null,
    opening: raw.opening ? { eco: raw.opening.eco, name: raw.opening.name } : null,
    ...moves, clocks: moves.ucis.map((_, i) => (daily ? null : raw.clocks?.[i] ?? null)).map((c) => (c === null ? null : c / 100)),
  };
  if (raw.status === 'draw') game.ending = drawEnding(game);
  return game;
}

/** Lichess only says "draw", so the reason is read from the last position. */
function drawEnding(game: Game): string {
  const steps = stepsOf(game);
  const taken = steps.filter((s) => s.captured).length;
  if (taken >= 29) return 'not enough pieces to win';
  const quiet = steps.length - 1 - steps.findLastIndex((s) => s.captured || s.piece === 'p');
  if (quiet >= 100) return 'the 50-move rule';
  const last = game.ucis.slice(-8);
  return last.length === 8 && last.slice(0, 4).every((m, i) => m === last[i + 4]) ? 'repetition' : 'agreement';
}

const API = 'https://lichess.org/api';

/** The eight characters that name a game in a Lichess address, or null. */
export const lichessId = (text: string): string | null =>
  /lichess\.org\/(?:game\/export\/|embed\/(?:game\/)?)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:[/?#\s]|$)/.exec(text)?.[1] ?? null;

export async function fetchLichessGame(id: string, color: Color, ask: Ask): Promise<Game> {
  const res = await get('lichess', `https://lichess.org/game/export/${id}?clocks=true&opening=true&evals=false`, ask);
  if (!res) throw new SiteError('Lichess has no game at this address. Check the link.');
  const raw = (await res.json()) as LichessGame;
  if (raw.variant !== 'standard') throw new SiteError('This game is a variant. Only standard chess can be reviewed.');
  const game = parseLichessFor(raw, color);
  if (!game) throw new SiteError('This game is still running or too short to review.');
  return game;
}

/** Newest first, a few at a time, as they arrive. */
export async function* fetchLichess(username: string, ask: Ask, range: { max: number; since?: number; until?: number }): AsyncGenerator<Game[]> {
  const query = new URLSearchParams({ max: String(range.max), clocks: 'true', opening: 'true', perfType: 'bullet,blitz,rapid,classical,correspondence' });
  if (range.since) query.set('since', String(range.since));
  if (range.until) query.set('until', String(range.until));
  const res = await get('lichess', `${API}/games/user/${username}?${query}`, ask, 'application/x-ndjson');
  // The account was found a moment ago, so a missing list is Lichess' problem and not the name's.
  if (!res?.body) throw new SiteError('Lichess didn\'t send the games. Try again in a few minutes.');
  const reader = res.body.pipeThrough(new TextDecoderStream() as TransformStream<Uint8Array, string>).getReader();
  let rest = '';
  let seen = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read().catch((e: unknown) => {
        if (ask.signal?.aborted) throw e;
        throw new SiteError('The connection to Lichess was lost. The games that arrived are saved. Sync again for the rest.');
      });
      const lines = (rest + (value ?? '')).split('\n');
      rest = done ? '' : lines.pop()!;
      const found = lines.filter((l) => l.trim()).slice(0, range.max - seen);
      seen += found.length;
      if (found.length) yield found.flatMap((l) => parseLichess(JSON.parse(l) as LichessGame, username) ?? []);
      if (done || seen >= range.max) return;
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

export async function findLichess(typed: string, ask: Ask): Promise<string> {
  const name = cleanUsername('lichess', typed);
  const res = await get('lichess', `${API}/user/${name}`, ask);
  const user = res && ((await res.json()) as { username?: string; disabled?: boolean });
  if (!user) throw unknownPlayer('lichess', name);
  if (user.disabled) throw new SiteError(`The Lichess account "${name}" is closed, so its games can't be read.`);
  return user.username ?? name;
}
