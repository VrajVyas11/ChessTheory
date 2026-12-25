/**
 * Picks the model games: 3 to 5 master games for each opening, won by the side the opening is for.
 *
 *   node tools/games/build.mjs <cache folder> [--cached] [opening ids]
 *
 * The games come from the Lichess masters database (https://lichess.org/api#tag/Opening-Explorer). Every answer is kept
 * in the cache folder, so a second run asks for nothing twice; with --cached it asks for nothing at all.
 * Needs LICHESS_TOKEN in .env.local. The token is only sent to explorer.lichess.ovh and never written anywhere.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = join(ROOT, 'src/modelgames');
const [cache, ...rest] = process.argv.slice(2);
if (!cache) throw new Error('Name a folder for the cache.');
const cachedOnly = rest.includes('--cached');
const only = rest.filter((a) => !a.startsWith('--'));
mkdirSync(cache, { recursive: true });
mkdirSync(join(OUT, 'data'), { recursive: true });

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (fen) => fen.split(' ').slice(0, 4).join(' ');
const catalogue = read(join(ROOT, 'src/content/catalogue.json'));

/* ---- Lichess ---- */
const token = cachedOnly ? '' : /^LICHESS_TOKEN=["']?([^"'\r\n]+)/m.exec(readFileSync(join(ROOT, '.env.local'), 'utf8'))?.[1].trim();
let asked = 0;

/** One request at a time, about one a second. */
async function ask(path, name) {
  const file = join(cache, name);
  if (existsSync(file)) return readFileSync(file, 'utf8');
  if (cachedOnly) return null;
  for (let attempt = 0; attempt < 4; attempt++) {
    await wait(1000);
    asked++;
    let status = 0;
    try {
      const res = await fetch(`https://explorer.lichess.ovh/${path}`, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(15_000) });
      status = res.status;
      const body = await res.text();
      if (status === 200) { writeFileSync(file, body); return body; }
    } catch { /* tried again below */ }
    if (status === 401 || status === 403) throw new Error(`Lichess said ${status}. Check the token.`);
    if (status === 404) return null;
    await wait(status === 429 ? 61_000 : 3000);
  }
  return null;
}

/* ---- Stockfish, to leave out games in which the winner went badly wrong ---- */
const DEPTH = 10;
let engine;
function startEngine() {
  const process_ = spawn(process.execPath, [join(ROOT, 'node_modules/stockfish/bin/stockfish-19-lite-single.js')], { stdio: ['pipe', 'pipe', 'ignore'] });
  let listener = () => undefined;
  createInterface({ input: process_.stdout }).on('line', (l) => listener(l));
  const send = (s) => process_.stdin.write(`${s}\n`);
  send('uci');
  /** Centipawns from White's side. */
  const score = (fen) => new Promise((resolve) => {
    const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
    let cp = 0;
    listener = (l) => {
      const m = / score (cp|mate) (-?\d+)/.exec(l);
      if (m) cp = m[1] === 'cp' ? Number(m[2]) : Number(m[2]) > 0 ? 10000 : -10000;
      if (l.startsWith('bestmove')) resolve(cp * sign);
    };
    send(`position fen ${fen}`);
    send(`go depth ${DEPTH} movetime 2000`);
  });
  return { score, stop: () => process_.kill() };
}

/** From the position where the guessing begins to the last one. */
async function scores(game) {
  const file = join(cache, `${game.id}-from-${game.start}.json`);
  if (existsSync(file)) return read(file);
  engine ??= startEngine();
  const out = [];
  for (const fen of game.fens.slice(game.start)) out.push(new Chess(fen).isGameOver() ? (out.at(-1) ?? 0) : await engine.score(fen));
  writeFileSync(file, JSON.stringify(out));
  return out;
}

const chance = (cp) => 100 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp))));

/** What the winner's moves cost from the starting point on, and how the game stood at the end. */
function quality(evals, color) {
  const mine = (cp) => (color === 'white' ? chance(cp) : 100 - chance(cp));
  let worst = 0, sum = 0, n = 0;
  for (let i = 0; i + 1 < evals.length; i += 2) {
    const loss = Math.max(0, mine(evals[i]) - mine(evals[i + 1]));
    worst = Math.max(worst, loss); sum += loss; n++;
  }
  return { worst, mean: sum / Math.max(1, n), end: mine(evals.at(-1)) };
}

/* ---- Openings ---- */
/** Repertoires that answer several first moves have no single position that every one of their games passes. */
const BROAD = new Map([['e4-others', 2], ['black-pirc-kid', 4], ['against-the-english', 2]]);

function openingOf(entry) {
  const file = read(join(ROOT, `src/content/openings/${entry.id}.json`));
  const list = [{ ply: 0, up: null, fen: '' }];
  const byId = new Map();
  for (const n of file.nodes) {
    const node = { ply: list[n.p].ply + 1, up: list[n.p], fen: n.f };
    list.push(node);
    byId.set(n.id, node);
  }
  const home = key(entry.fen);
  const inside = (node) => { for (let n = node; n; n = n.up) if (n.fen && key(n.fen) === home) return true; return false; };
  const broad = BROAD.get(entry.id);
  const chapters = file.chapters.map((c) => ({ name: c.name, node: byId.get(c.nodeId) }))
    .filter((c) => c.node && key(c.node.fen) !== home && (inside(c.node) || (broad && c.node.ply >= broad)));
  return { ...entry, broad: !!broad, home, chapters, known: new Set(list.slice(1).map((n) => key(n.fen))) };
}

const ERAS = [[1952, 1979], [1980, 1999], [2000, 2013], [2014, 2030]];

async function found(o) {
  const fens = [...new Set(o.chapters.map((c) => c.node.fen))].slice(0, 11).map((fen) => [fen, '']);
  if (!o.broad) fens.unshift(...ERAS.map(([a, b]) => [o.fen, `&since=${a}&until=${b}`]));
  else fens.push(...fens.slice(0, 11).map(([fen]) => [fen, '&until=1999']));
  const games = new Map();
  for (const [fen, years] of fens) {
    const name = `at-${key(fen).replaceAll('/', '_').replaceAll(' ', '-')}${years.replace(/\D+/g, '-')}.json`;
    const text = await ask(`masters?topGames=15&moves=0&fen=${encodeURIComponent(fen)}${years}`, name);
    for (const g of (text ? JSON.parse(text).topGames : []) ?? []) if (g.winner === o.color) games.set(g.id, g);
  }
  return [...games.values()];
}

/* ---- Choosing ---- */
/** Only used to prefer some games over others. */
const CHAMPIONS = /^(Botvinnik|Smyslov|Tal|Petrosian|Spassky|Fischer|Karpov|Kasparov|Kramnik|Anand|Topalov|Carlsen|Ding|Gukesh|Euwe)\b(?!, Tigran L)/;
const FAMOUS = /^(Korchnoi|Kortschnoj|Bronstein|Keres|Geller|Larsen|Portisch|Timman|Short|Ivanchuk|Shirov|Morozevich|Svidler|Aronian|Nakamura|Caruana|Gelfand|Polgar|Leko|Adams|Grischuk|Mamedyarov|Nepomniachtchi|Giri|So|Karjakin|Radjabov|Firouzja|Praggnanandhaa|Hou|Beliavsky|Stein|Polugaevsky|Nunn|Miles|Bareev|Vachier)\b/;
const FAST = /blitz|rapid|speed|online|titled|playchess|chess\.com|lichess|chess24|\bINT\b|internet|esports|aimchess|chessable|charity cup|gen cup|legends of chess|skilling|meltwater/i;
/** One minute each, several players on a side, or not begun from move 1. */
const NOT_A_MODEL = (h) => /\b1m\b|bullet|armageddon|blindfold|simul|casablanca|960/i.test(`${h.Event} ${h.Site}`) || `${h.White}${h.Black}`.includes('/');
const surname = (name) => name.split(',')[0].trim().split(' ')[0];
const era = (year) => ERAS.findIndex(([a, b]) => year >= a && year <= b);
const fullName = (name) => /,\s*[^\s.,]{3,}/.test(name) ? 1 : 0;

function promise(g, color) {
  const [us, them] = color === 'white' ? [g.white, g.black] : [g.black, g.white];
  const by = (r) => (Math.max(2350, Math.min(2850, r || 2500)) - 2350) / 500;
  return by(us.rating) * 3 + by(them.rating) + (CHAMPIONS.test(us.name) ? 2 : FAMOUS.test(us.name) ? 1 : 0) + (CHAMPIONS.test(them.name) ? 0.7 : 0) + (fullName(us.name) + fullName(them.name)) * 0.6;
}

/** Takes the best one again and again, with less for what is there already. */
function choose(list, count, value, alike) {
  const left = [...list], taken = [];
  while (left.length && taken.length < count) {
    const best = left.map((g) => ({ g, v: value(g) - taken.reduce((t, x) => t + alike(g, x), 0) })).sort((a, b) => b.v - a.v)[0];
    taken.push(best.g);
    left.splice(left.indexOf(best.g), 1);
  }
  return taken;
}

/** Null when the game doesn't fit: not legal, another result, too short or long, or never in the opening. */
function replay(id, pgn, o) {
  const chess = new Chess();
  try { chess.loadPgn(pgn); } catch { return null; }
  const h = chess.getHeaders();
  const moves = chess.history({ verbose: true });
  if (!moves.length || moves[0].before !== new Chess().fen()) return null;
  if (h.Result !== (o.color === 'white' ? '1-0' : '0-1')) return null;
  const length = Math.ceil(moves.length / 2);
  if (length < 20 || length > 55) return null;
  const fens = [moves[0].before, ...moves.map((m) => m.after)];
  const keys = fens.map(key);
  const home = keys.indexOf(o.home);
  const reached = o.chapters.map((c) => ({ name: c.name, at: keys.indexOf(key(c.node.fen)) })).filter((c) => c.at > 0).sort((a, b) => b.at - a.at)[0];
  if (o.broad ? !reached : home < 0) return null;
  let known = 0;
  while (known + 1 < keys.length && o.known.has(keys[known + 1])) known++;
  // The guessing begins where the variation does, but neither on move 2 nor deep in the middlegame.
  let start = Math.max(home, Math.min(Math.max(reached?.at ?? 0, 8), 18));
  if ((start % 2 === 0) !== (o.color === 'white')) start++;
  return { id, h, sans: moves.map((m) => m.san), last: moves[start - 1].from + moves[start - 1].to, fens, start, known, home, length, variation: reached?.name };
}

/** "Carlsen, Magnus" as "Magnus Carlsen". Some names end in a double full stop or a number that tells namesakes apart. */
const title = (name) => {
  const [last, first] = name.split(',').map((x) => x.trim().replace(/\.{2,}/g, '.').replace(/\d+$/, ''));
  return first ? `${first} ${last}` : last;
};
const year = (g) => Number(g.h.Date?.slice(0, 4)) || g.meta.year;

const used = new Set();
const index = {}, short = [];
let judging = Promise.resolve();
const plans = [];
for (const entry of catalogue.filter((c) => !only.length || only.includes(c.id))) {
  const o = openingOf(entry);
  const metas = await found(o);
  const likely = choose(metas, 26, (g) => promise(g, o.color), (a, b) =>
    (era(a.year) === era(b.year) ? 0.35 : 0) + (surname(a[o.color].name) === surname(b[o.color].name) ? 0.8 : 0) + (a.year === b.year && a.white.name === b.white.name && a.black.name === b.black.name ? 1 : 0));
  const games = [];
  for (const meta of likely) {
    if (games.length === 10) break;
    const pgn = await ask(`masters/pgn/${meta.id}`, `${meta.id}.pgn`);
    const g = pgn && replay(meta.id, pgn, o);
    if (g) games.push({ ...g, meta });
  }
  plans.push({ o, games });
  judging = judging.then(async () => { for (const g of games) g.quality = quality(await scores(g), o.color); });
  console.log(`${o.id}: ${metas.length} won games, ${games.length} looked at, ${asked} requests so far`);
}
await judging;
engine?.stop();

for (const { o, games } of plans) {
  const good = games.filter((g) => !NOT_A_MODEL(g.h) && g.quality.end >= 70 && g.quality.worst < 22);
  const value = (g) => promise(g.meta, o.color) + (g.length <= 42 ? 1 : g.length > 48 ? -1 : 0) - (FAST.test(`${g.h.Event} ${g.h.Site}`) ? 3.5 : 0)
    + Math.min(1.5, Math.max(0, g.known - Math.max(g.home, 4)) / 6) - g.quality.worst / 10 - g.quality.mean / 3 - (used.has(g.id) ? 3 : 0);
  const taken = choose(good, 5, value, (a, b) => (a.sans.join() === b.sans.join() ? 100 : 0) + (a.variation === b.variation ? 1.3 : 0) + (era(year(a)) === era(year(b)) ? 1 : 0)
    + (surname(a.h[o.color === 'white' ? 'White' : 'Black']) === surname(b.h[o.color === 'white' ? 'White' : 'Black']) ? 1.5 : 0))
    .sort((a, b) => year(a) - year(b));
  taken.forEach((g) => used.add(g.id));
  if (taken.length < 3) short.push(`${o.id} (${taken.length})`);
  const known = (x) => (x && !/^\?*$/.test(x) ? x : undefined);
  writeFileSync(join(OUT, `data/${o.id}.json`), `${JSON.stringify({ id: o.id, games: taken.map((g) => ({
    id: g.id, white: title(g.h.White), black: title(g.h.Black), whiteElo: Number(g.h.WhiteElo) || undefined, blackElo: Number(g.h.BlackElo) || undefined,
    event: known(g.h.Event), year: year(g), result: g.h.Result, start: g.start, moves: g.sans.join(' '),
  })) })}\n`);
  index[o.id] = taken.map((g) => [g.id, title(g.h.White), title(g.h.Black), year(g), g.fens[g.start].split(' ')[0], g.last, g.variation ?? '']);
}
// With opening ids given, the others stay as they are.
const old = only.length && existsSync(join(OUT, 'index.json')) ? read(join(OUT, 'index.json')) : {};
const rows = catalogue.map(({ id }) => [id, index[id] ?? old[id]]).filter(([, games]) => games);
writeFileSync(join(OUT, 'index.json'), `{\n${rows.map(([id, games]) => `${JSON.stringify(id)}:${JSON.stringify(games)}`).join(',\n')}\n}\n`);
console.log(`Done. ${Object.values(index).flat().length} games.${short.length ? ` Fewer than 3: ${short.join(', ')}.` : ''}`);
