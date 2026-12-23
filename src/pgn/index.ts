import { Chess } from 'chess.js';
import { START_FEN, play, positionKey, turnOf } from '../domain/chess';
import { createRepertoire, nodeId, pathTo } from '../domain/tree';
import type { Color, Level, Repertoire, Shapes, Tone } from '../domain/types';

export interface PgnMove { san: string; uci: string; comment?: string; shapes?: Shapes; nags?: number[]; children: PgnMove[] }
export interface PgnGame { headers: Record<string, string>; startFen: string; intro?: string; introShapes?: Shapes; root: PgnMove[]; result: string }
export interface PgnProblem { game: number; line: number; message: string }
const tones: Record<string, Tone> = { G: 'good', R: 'bad', B: 'plan', Y: 'threat' };
const colors: Record<Tone, string> = { good: 'G', bad: 'R', plan: 'B', threat: 'Y', user: 'U' };
const glyphs: Record<string, number> = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };
const positions = new WeakMap<PgnMove, string>();
function join(a: string | undefined, b: string): string { return [...new Set([...(a?.split('\n\n') ?? []), ...b.split('\n\n')].filter(Boolean))].join('\n\n'); }
function mergeShapes(a: Shapes | undefined, b: Shapes): Shapes {
  const unique = <T,>(items: T[]) => [...new Map(items.map(v => [JSON.stringify(v), v])).values()];
  return { arrows: unique([...(a?.arrows ?? []), ...b.arrows]), marks: unique([...(a?.marks ?? []), ...b.marks]) };
}
function annotation(raw: string): { text: string; shapes: Shapes } {
  const shapes: Shapes = { arrows: [], marks: [] };
  const text = raw.replace(/\[%([a-z]+)\s+([^\]]*)\]/gi, (whole: string, tag: string, data: string) => {
    if (/^(clk|eval|emt)$/i.test(tag)) return '';
    if (!/^(cal|csl)$/i.test(tag)) return whole;
    for (const item of data.split(',')) {
      const m = /^([A-Za-z])([a-h][1-8])([a-h][1-8])?$/.exec(item.trim());
      if (!m) continue;
      const tone = tones[m[1]!.toUpperCase()] ?? 'user';
      if (tag.toLowerCase() === 'cal' && m[3]) shapes.arrows.push({ from: m[2]!, to: m[3], tone });
      if (tag.toLowerCase() === 'csl' && !m[3]) shapes.marks.push({ square: m[2]!, tone });
    }
    return '';
  }).replace(/[ \t]+/g, ' ').trim();
  return { text, shapes };
}

/** A streaming lexer and explicit variation stack keep long games off the JS call stack. */
export function parsePgn(input: string): { games: PgnGame[]; problems: PgnProblem[] } {
  const games: PgnGame[] = [], problems: PgnProblem[] = [];
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  type State = { fen: string; list: PgnMove[]; last?: PgnMove; beforeFen: string; beforeList: PgnMove[]; blocked: boolean };
  let game: PgnGame | undefined, state: State | undefined, stack: State[] = [];
  // Study exports repeat opening positions across many games. Bound this cache so
  // large files avoid repeating chess.js legality/SAN work without retaining the file.
  const legal = new Map<string, ReturnType<typeof play>>();
  let line = 1, i = 0, invalidStart = false;
  const problem = (message: string, at = line) => problems.push({ game: games.length + 1, line: at, message });
  const ensure = () => game ??= { headers: {}, startFen: START_FEN, root: [], result: '*' };
  const begin = () => {
    const g = ensure();
    if (!state) {
      invalidStart = false;
      try { g.startFen = new Chess(g.headers.FEN ?? START_FEN).fen(); }
      catch { problem('The starting position is invalid. This game was skipped.'); invalidStart = true; }
      state = { fen: g.startFen, list: g.root, beforeFen: g.startFen, beforeList: g.root, blocked: invalidStart };
    }
    return state;
  };
  const finish = () => { if (game) { if (!state) begin(); games.push(game); } game = undefined; state = undefined; stack = []; };
  try {
    while (i < text.length) {
      const c = text[i]!;
      if (/\s/.test(c)) { if (c === '\n') line++; i++; continue; }
      if (c === '%' && (i === 0 || text[i - 1] === '\n')) { while (i < text.length && text[i] !== '\n') i++; continue; }
      if (c === '[') {
        const m = /^\[\s*([\w]+)\s+"((?:\\.|[^"\\])*)"\s*\]/.exec(text.slice(i));
        if (m) {
          if (stack.length) {
            problem('A variation is missing its closing bracket.');
            finish();
          } else if (state && (game!.root.length || state.blocked)) finish();
          ensure().headers[m[1]!] = m[2]!.replace(/\\(["\\])/g, '$1');
          if (state && !game!.root.length && !stack.length) state = undefined;
          line += (m[0].match(/\n/g) ?? []).length; i += m[0].length; continue;
        }
      }
      if (c === '{' || c === ';') {
        const at = line, start = ++i;
        while (i < text.length && text[i] !== (c === '{' ? '}' : '\n')) { if (text[i] === '\n') line++; i++; }
        const note = annotation(text.slice(start, i));
        if (c === '{') { if (i === text.length) problem('A comment is missing its closing brace.', at); else i++; }
        const s = begin();
        if (!s.blocked) {
          if (s.last) { if (note.text) s.last.comment = join(s.last.comment, note.text); s.last.shapes = mergeShapes(s.last.shapes, note.shapes); }
          else {
            if (note.text) ensure().intro = join(ensure().intro, note.text);
            if (note.shapes.arrows.length || note.shapes.marks.length) ensure().introShapes = mergeShapes(ensure().introShapes, note.shapes);
          }
        }
        continue;
      }
      if (c === '(') {
        const s = begin(); stack.push(s);
        state = { fen: s.beforeFen, list: s.beforeList, beforeFen: s.beforeFen, beforeList: s.beforeList, blocked: invalidStart };
        i++; continue;
      }
      if (c === ')') { if (stack.length) state = stack.pop()!; else problem('A variation has an extra closing bracket.'); i++; continue; }
      const start = i, at = line;
      if (c === '$') { i++; while (/\d/.test(text[i] ?? '')) i++; }
      else while (i < text.length && !/[\s{}();$]/.test(text[i]!)) i++;
      if (i === start) { i++; continue; }
      let token = text.slice(start, i).replace(/^\d+\.(?:\.\.)?/, '').replace(/^\.+/, '');
      if (!token) continue;
      if (/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(token)) { if (!stack.length) { ensure().result = token === '½-½' ? '1/2-1/2' : token; finish(); } continue; }
      const s = begin();
      if (/^\$\d+$/.test(token) || glyphs[token]) {
        if (!s.blocked && s.last) s.last.nags = [...new Set([...(s.last.nags ?? []), glyphs[token] ?? Number(token.slice(1))])];
        continue;
      }
      if (s.blocked) continue;
      const nag = /([!?]+)$/.exec(token)?.[1];
      token = token.replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
      s.beforeFen = s.fen; s.beforeList = s.list;
      const key = `${s.fen}|${token}`;
      let made = legal.get(key);
      if (made === undefined) {
        made = /^(--|Z0|0000)$/.test(token) ? null : play(s.fen, token);
        if (legal.size >= 8192) legal.clear();
        legal.set(key, made);
      }
      if (!made) { problem(/^(--|Z0|0000)$/.test(token) ? 'A null move skips a turn and cannot be studied; the rest of this variation was skipped.' : `“${token}” is not a legal move here; the rest of this variation was skipped.`, at); s.blocked = true; continue; }
      const move: PgnMove = { san: made.san, uci: made.uci, children: [] };
      if (nag && glyphs[nag]) move.nags = [glyphs[nag]!];
      s.list.push(move); positions.set(move, made.fen); s.fen = made.fen; s.last = move; s.list = move.children;
    }
    if (stack.length) problem('A variation is missing its closing bracket.');
    finish();
  } catch { problem('This part of the file could not be read; the legal moves have been kept.'); finish(); }
  return { games, problems };
}

export function gamesToRepertoire(games: PgnGame[], meta: { id: string; name: string; color: Color }): Repertoire {
  const rep = createRepertoire({ ...meta, startFen: games[0]?.startFen ?? START_FEN });
  const comments = new Map<string, Set<string>>();
  const chapters: { gi: number; title: string; game: PgnGame; path: string[] }[] = [];
  let skipped = 0;
  for (const [gi, game] of games.entries()) {
    if (positionKey(game.startFen) !== positionKey(rep.nodes[rep.rootId]!.fen)) { skipped++; continue; }
    if (game.intro) rep.nodes[rep.rootId]!.comment = join(rep.nodes[rep.rootId]!.comment, game.intro);
    if (game.introShapes) rep.nodes[rep.rootId]!.shapes = mergeShapes(rep.nodes[rep.rootId]!.shapes, game.introShapes);
    const sameCounters = game.startFen === rep.nodes[rep.rootId]!.fen;
    const pending = game.root.map(move => ({ move, parentId: rep.rootId })).reverse();
    while (pending.length) {
      const { move, parentId } = pending.pop()!, parent = rep.nodes[parentId]!;
      const id = nodeId(parentId, move.uci);
      let node = rep.nodes[id];
      if (!node) {
        const fen = (sameCounters ? positions.get(move) : undefined) ?? play(parent.fen, move.uci)?.fen;
        if (!fen) continue;
        node = rep.nodes[id] = { id, parentId, san: move.san, uci: move.uci, fen, ply: parent.ply + 1, children: [], level: 1, custom: true };
        parent.children.push(id);
      }
      if (move.comment) {
        const seen = comments.get(id) ?? new Set<string>();
        if (!seen.has(move.comment)) { node.comment = join(node.comment, move.comment); seen.add(move.comment); comments.set(id, seen); }
      }
      if (move.shapes) node.shapes = mergeShapes(node.shapes, move.shapes);
      if (move.nags) node.nags = [...new Set([...(node.nags ?? []), ...move.nags])];
      for (let j = move.children.length - 1; j >= 0; j--) pending.push({ move: move.children[j]!, parentId: id });
    }
    const h = game.headers;
    const useful = (v: string | undefined) => v && !/^(\?|unknown|casual game|rated .* game)$/i.test(v) ? v : undefined;
    const title = useful(h.ChapterName) ?? useful(h.Event) ?? [useful(h.White), useful(h.Black)].filter(Boolean).join(' – ');
    if (title && game.root[0]) {
      const path: string[] = []; let parent = rep.rootId;
      for (let m: PgnMove | undefined = game.root[0]; m; m = m.children[0]) { parent = nodeId(parent, m.uci); path.push(parent); }
      chapters.push({ gi, title, game, path });
    }
  }
  const counts = new Map<string, number>();
  for (const chapter of chapters) for (const id of chapter.path) counts.set(id, (counts.get(id) ?? 0) + 1);
  const chapterNodes = new Set<string>();
  for (const { gi, title, game, path } of chapters) {
    const id = path.find(id => counts.get(id) === 1) ?? path.at(-1)!;
    if (chapterNodes.has(id) || !rep.nodes[id]) continue;
    chapterNodes.add(id);
    rep.chapters.push({ id: `import-${gi + 1}`, opening: meta.id, name: title, nodeId: id, summary: game.intro ?? '', plans: [] });
  }
  if (skipped) rep.description = `${skipped} game${skipped === 1 ? '' : 's'} with a different starting position ${skipped === 1 ? 'was' : 'were'} skipped.`;
  return rep;
}

export function guessColor(games: PgnGame[]): Color {
  const choices = { white: new Map<string, Set<string>>(), black: new Map<string, Set<string>>() };
  for (const game of games) {
    const stack = [{ moves: game.root, fen: game.startFen }];
    while (stack.length) {
      const { moves, fen } = stack.pop()!;
      const map = choices[turnOf(fen)], key = positionKey(fen), set = map.get(key) ?? new Set<string>();
      for (const move of moves) { set.add(move.uci); const next = positions.get(move) ?? play(fen, move.uci)?.fen; if (next) stack.push({ moves: move.children, fen: next }); }
      if (moves.length) map.set(key, set);
    }
  }
  const branches = (color: Color) => [...choices[color].values()].reduce((n, s) => n + Math.max(0, s.size - 1), 0);
  return branches('white') > branches('black') ? 'black' : 'white';
}

const safeComment = (s: string) => s.replace(/[{}]/g, c => c === '{' ? '(' : ')');
function note(node: { comment?: string; shapes?: Shapes; nags?: number[] }): string[] {
  const out = (node.nags ?? []).map(n => `$${n}`);
  const bits: string[] = node.comment ? [safeComment(node.comment)] : [];
  if (node.shapes?.arrows.length) bits.push(`[%cal ${node.shapes.arrows.map(a => `${colors[a.tone]}${a.from}${a.to}`).join(',')}]`);
  if (node.shapes?.marks.length) bits.push(`[%csl ${node.shapes.marks.map(a => `${colors[a.tone]}${a.square}`).join(',')}]`);
  if (bits.length) out.push(`{ ${bits.join(' ')} }`);
  return out;
}
function numbered(fen: string, san: string): string { const fields = fen.split(' '); return `${fields[5] ?? '1'}${fields[1] === 'b' ? '...' : '.'} ${san}`; }
/** With `ownNotes` only the notes on moves that the user added. */
export function linePgn(rep: Repertoire, id: string, ownNotes = false): string {
  const root = rep.nodes[rep.rootId]!;
  const tokens = ownNotes ? [] : note(root);
  let fen = root.fen;
  for (const n of pathTo(rep, id)) {
    tokens.push(numbered(fen, n.san), ...(ownNotes && !n.custom ? [] : note(n)));
    fen = n.fen;
  }
  return tokens.join(' ');
}
export function writePgn(rep: Repertoire, opts: { fromNodeId?: string; maxLevel?: Level; event?: string } = {}): string {
  const root = rep.nodes[opts.fromNodeId ?? rep.rootId] ?? rep.nodes[rep.rootId]!;
  const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, ' ');
  const headers: Record<string, string> = { Event: opts.event ?? rep.name, Site: '?', Date: '????.??.??', Round: '?', White: rep.color === 'white' ? rep.name : '?', Black: rep.color === 'black' ? rep.name : '?', Result: '*' };
  if (root.fen !== START_FEN) { headers.SetUp = '1'; headers.FEN = root.fen; }
  const tokens = note(root);
  type Task = { kind: 'group'; id: string } | { kind: 'move'; id: string } | { kind: 'text'; text: string };
  const tasks: Task[] = [{ kind: 'group', id: root.id }];
  while (tasks.length) {
    const task = tasks.pop()!;
    if (task.kind === 'text') { tokens.push(task.text); continue; }
    const n = rep.nodes[task.id]; if (!n) continue;
    if (task.kind === 'move') { tokens.push(numbered(rep.nodes[n.parentId!]!.fen, n.san), ...note(n)); continue; }
    const kids = n.children.filter(id => rep.nodes[id] && rep.nodes[id]!.level <= (opts.maxLevel ?? 4));
    const first = kids[0]; if (!first) continue;
    tasks.push({ kind: 'group', id: first });
    for (let j = kids.length - 1; j >= 1; j--) { const id = kids[j]!; tasks.push({ kind: 'text', text: ')' }, { kind: 'group', id }, { kind: 'move', id }, { kind: 'text', text: '(' }); }
    tasks.push({ kind: 'move', id: first });
  }
  tokens.push('*');
  const lines: string[] = []; let row = '';
  // Wrap between PGN tokens. Wrapping inside a note changes the text on reimport.
  for (const word of tokens) {
    if (row && row.length + word.length + 1 > 80) { lines.push(row); row = ''; }
    row += (row ? ' ' : '') + word;
  }
  if (row) lines.push(row);
  return Object.entries(headers).map(([k, v]) => `[${k} "${escape(v)}"]`).join('\n') + '\n\n' + lines.join('\n') + '\n';
}
