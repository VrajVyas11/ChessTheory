import type { Color } from '@/domain/types';
import { START_FEN, positionKey } from '@/domain/chess';
import { parsePgn, type PgnGame, type PgnMove } from '@/pgn';
import { fetchChesscom, findChesscom, openingName } from './sites/chesscom';
import { SiteError, type Ask } from './sites/http';
import { fetchLichess, fetchLichessGame, findLichess, lichessId } from './sites/lichess';
import { flip } from './replay';
import { MIN_PLIES } from './sites/moves';
import type { Game, Site, Speed } from './types';

/** Games by any players: from a PGN, a Lichess link or a player's recent games. Nothing is stored here. */

/** A game that can be looked at from either side. */
export interface PgnChoice { white: string; black: string; result: string; date: string; moves: number; from: (color: Color) => Game }

/** Reads pasted or uploaded PGN text. `problems` are sentences for the user. */
export function readPgnGames(text: string): { games: PgnChoice[]; problems: string[] } {
  const { games, problems } = parsePgn(text);
  const chunks = text.replace(/^\uFEFF/, '').split(/^(?=\[Event\s)/m).filter((c) => c.trim());
  const notes = problems.map((p) => (games.length > 1 ? `Game ${p.game}: ` : '') + p.message);
  const found = games.flatMap((game, i): PgnChoice[] => {
    const name = games.length > 1 ? `Game ${i + 1}` : 'This game';
    const line = mainLine(game);
    if (positionKey(game.startFen) !== positionKey(START_FEN)) { notes.push(`${name} starts from a set-up position. Only games from the normal start can be reviewed.`); return []; }
    if (line.length < MIN_PLIES) { if (line.length || games.length > 1) notes.push(`${name} is too short to review.`); return []; }
    const clocks = readClocks(chunks.length === games.length ? chunks[i]! : games.length === 1 ? text : '', line.length);
    const h = game.headers;
    return [{ white: known(h.White) ?? 'White', black: known(h.Black) ?? 'Black', result: game.result, date: known(h.Date) ?? '', moves: Math.ceil(line.length / 2), from: (color) => toGame(game, line, clocks, color) }];
  });
  // Any text at all, not a game with something wrong in it.
  if (games.every((g) => !g.root.length && !Object.keys(g.headers).length)) return { games: [], problems: ['No game was found in this text. Paste a PGN with its moves, or a link to a game on lichess.org.'] };
  if (!found.length && !notes.length) notes.push('There are no moves in this text. Paste the whole PGN, with the move list.');
  return { games: found, problems: [...new Set(notes)] };
}

const known = (v: string | undefined): string | undefined => (v && !/^[?.\s-]*$/.test(v) ? v : undefined);

function mainLine(game: PgnGame): PgnMove[] {
  const out: PgnMove[] = [];
  for (let m = game.root[0]; m; m = m.children[0]) out.push(m);
  return out;
}

/** Clock times stand in comments after each move, outside variations. */
function readClocks(pgn: string, plies: number): (number | null)[] {
  const clocks = Array<number | null>(plies).fill(null);
  let ply = 0;
  let depth = 0;
  for (const [token] of pgn.replace(/^\[.*\]\s*$/gm, '').matchAll(/\{[^}]*\}|[()]|[^\s{}()]+/g)) {
    if (token === '(') depth++;
    else if (token === ')') depth--;
    else if (depth) continue;
    else if (token[0] === '{') {
      const m = /%clk\s+(\d+):(\d+):([\d.]+)/.exec(token);
      if (m && ply && ply <= plies) clocks[ply - 1] = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    } else if (/^(?:\d+\.+)?(?:[a-hKQRBNO]|0-0)/.test(token)) ply++;
  }
  return clocks;
}

function toGame(pgn: PgnGame, line: PgnMove[], clocks: (number | null)[], color: Color): Game {
  const h = pgn.headers;
  const player = (side: 'White' | 'Black') => ({ name: known(h[side]) ?? side, rating: Number(h[`${side}Elo`]) || null });
  const [start, increment] = (h.TimeControl ?? '').split('+').map(Number);
  const link = [h.Link, h.Site, h.GameUrl].find((x) => x && /^https:\/\/(www\.)?(chess\.com|lichess\.org)\/./.test(x));
  const ucis = line.map((m) => m.uci);
  const mated = line.at(-1)!.san.endsWith('#');
  const { result, ending } = resultOf(pgn, color, mated);
  return {
    id: `pgn:${fingerprint([h.White, h.Black, h.Date, h.UTCTime, ucis.join('')].join('|'))}`, site: 'pgn', url: link ?? '', foreign: true, color,
    playedAt: dateOf(h), rated: false, me: player(color === 'white' ? 'White' : 'Black'), opponent: player(color === 'white' ? 'Black' : 'White'),
    result, ending, speed: speedOf(start, increment), clock: start ? { start, increment: increment || 0 } : null,
    opening: h.ECO && (h.Opening || h.ECOUrl) ? { eco: h.ECO, name: h.Opening ?? openingName(h.ECOUrl) } : null,
    ucis, sans: line.map((m) => m.san), clocks,
  };
}

function resultOf(pgn: PgnGame, color: Color, mated: boolean): Pick<Game, 'result' | 'ending'> {
  const result = pgn.result === '*' ? pgn.headers.Result ?? '*' : pgn.result;
  if (result !== '1-0' && result !== '0-1') return { result: 'draw', ending: result === '1/2-1/2' ? 'a draw' : 'unfinished' };
  // The last one, as a whole word, because Chess.com puts the winner's name in front: "TimeLord won by resignation".
  const said = [...(pgn.headers.Termination ?? '').matchAll(/\btime\b|\bresign|\babandon/gi)].at(-1)?.[0].toLowerCase();
  return {
    result: (result === '1-0') === (color === 'white') ? 'win' : 'loss',
    ending: mated ? 'checkmate' : said === 'time' ? 'time' : said === 'abandon' ? 'leaving the game' : 'resignation',
  };
}

function speedOf(start?: number, increment?: number): Speed {
  if (!start) return 'classical';
  const seconds = start + 40 * (increment || 0);
  return seconds < 180 ? 'bullet' : seconds < 480 ? 'blitz' : seconds < 1500 ? 'rapid' : 'classical';
}

function dateOf(h: Record<string, string>): number {
  const [y, m, d] = (h.UTCDate ?? h.Date ?? '').split('.').map(Number);
  const [hour = 12, minute = 0] = (h.UTCTime || '12:00').split(':').map(Number).filter(Number.isFinite);
  return y ? Date.UTC(y, (m || 1) - 1, d || 1, hour, minute) : 0;
}

/** Short and stable, so pasting the same game twice finds the first copy. */
function fingerprint(text: string): string {
  let [a, b] = [0x811c9dc5, 0x1000193];
  for (const c of text) {
    a = Math.imul(a ^ c.charCodeAt(0), 0x01000193) >>> 0;
    b = Math.imul(b + c.charCodeAt(0), 0x85ebca6b) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}

/**
 * What a pasted text is: PGN, a Lichess link, or a link that can't be read. Throws an error written for the user.
 */
export async function findGames(text: string, ask: Ask): Promise<{ games: PgnChoice[]; problems: string[] }> {
  const typed = text.trim();
  if (/^\S*chess\.com\/\S*$/i.test(typed)) {
    throw new SiteError('Chess.com does not let other apps open a single game by its link. Copy the PGN from its Share menu and paste it here, or pick the game from the player\'s recent games.');
  }
  const id = /^\S+$/.test(typed) ? lichessId(typed) : null;
  if (!id) {
    if (/^https?:\S+$/.test(typed)) throw new SiteError('Only links to games on lichess.org can be opened. Paste the PGN of the game instead.');
    return readPgnGames(text);
  }
  const white = await fetchLichessGame(id, 'white', ask);
  return { problems: [], games: [choiceOf(white)] };
}

/** Lets a game that was read for one side be seen from both. */
function choiceOf(game: Game): PgnChoice {
  const white = game.color === 'white' ? game : flip(game);
  return {
    white: white.me.name, black: white.opponent.name, result: white.result === 'draw' ? '1/2-1/2' : white.result === 'win' ? '1-0' : '0-1',
    date: new Date(white.playedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), moves: Math.ceil(white.ucis.length / 2),
    from: (color) => ({ ...(color === 'white' ? white : flip(white)), foreign: true }),
  };
}

export const RECENT = 20;
/** A player's latest games, newest first, without connecting the account. */
export async function recentGames(site: Site, typed: string, ask: Ask, max = RECENT): Promise<{ name: string; games: Game[]; more: boolean }> {
  const name = await (site === 'chesscom' ? findChesscom : findLichess)(typed, ask);
  const games: Game[] = [];
  const batches = site === 'chesscom' ? fetchChesscom(name, ask, () => games.length < max) : fetchLichess(name, ask, { max });
  for await (const batch of batches) {
    games.push(...batch);
    if (games.length >= max) break;
  }
  if (!games.length) throw new SiteError(`${name} has no games of standard chess here yet.`);
  return { name, more: games.length >= max, games: games.slice(0, max).map((g) => ({ ...g, foreign: true })) };
}
