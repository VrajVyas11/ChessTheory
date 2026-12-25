import { useEffect, useState } from 'react';
import { analyseOnce } from '@/analysis';
import { formatScore, moveNumber, play, playLine, positionEnding, START_FEN, turnOf } from '@/domain/chess';
import { explainMove } from '@/domain/explain';
import type { Tip } from '@/domain/structure';
import { isOurTurn } from '@/domain/tree';
import type { Color, Line, RepNode, Repertoire } from '@/domain/types';
import { sideName } from '@/store';
import { standing } from '../games/say';

/** The score may come from this many moves before the end, so long as every move since shipped with the opening. */
const NEAR = 3;
const PLANS = 3;

export interface Ending {
  /** "White is a little better". Null while nothing is known. */
  verdict: string | null;
  /** "+0.4", from White's side. */
  score: string | null;
  ahead: Color;
  /** What that means for the learner. */
  meaning: string | null;
  /** The chapter's own plans, or the engine's next moves when nobody wrote any. */
  aims: string[];
  written: boolean;
  thinking: boolean;
  /** Mate or a draw: nothing is left to plan. */
  over: boolean;
}

const last = (rep: Repertoire, line: Line): RepNode => rep.nodes[line.nodeIds.at(-1) ?? rep.rootId]!;

/** The score that came with the opening. A move the learner added may have changed everything, so nothing before it counts. */
export function knownScore(rep: Repertoire, line: Line): number | null {
  for (const id of line.nodeIds.slice(-NEAR).reverse()) {
    const node = rep.nodes[id]!;
    if (node.cp !== undefined) return node.cp;
    if (node.custom) return null;
  }
  return null;
}

/**
 * A plan of the chapter that says nothing for the end of this line: it has been carried out (castling, or all the moves it
 * names, any of them after "or"), or none of the moves it names can be played now. What to do if the opponent does something always stays.
 */
function isOver(rep: Repertoire, line: Line, plan: string): boolean {
  const mine = new Set(line.nodeIds.map((id) => rep.nodes[id]!).filter((n) => !isOurTurn(rep, n)).map((n) => n.san.replace(/[+#]$/, '')));
  if (/^Castle\b/.test(plan) && [...mine].some((san) => san.startsWith('O-O'))) return true;
  if (isPast(rep, line, plan)) return true;
  // Black's moves are written with dots. White's can't be told apart from squares.
  const named = [...plan.matchAll(/(?:\.\.\.|…)([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O(?:-O)?)/g)].map((m) => m[1]!);
  if (rep.color !== 'black' || !named.length) return false;
  if (/ or (?:\.\.\.|…)/.test(plan) ? named.some((san) => mine.has(san)) : named.every((san) => mine.has(san))) return true;
  if (/\b(if|when|after|against)\b/i.test(plan)) return false;
  const [board, , castling, , ...counts] = last(rep, line).fen.split(' ');
  const now = [board, 'b', castling, '-', ...counts].join(' ');
  return !named.some((san) => !mine.has(san) && play(now, san));
}

/** The plan is for an opponent's move with a number, such as "against 3.Nc3", and the line went another way there. */
function isPast(rep: Repertoire, line: Line, plan: string): boolean {
  const theirs = rep.color === 'black' ? /(\d+)\.(?!\.)([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O(?:-O)?)/g : /(\d+)(?:\.\.\.|…)([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O(?:-O)?)/g;
  const named = [...plan.matchAll(theirs)];
  return named.length > 0 && named.every(([, number, san]) => {
    const ply = Number(number) * 2 - (rep.color === 'black' ? 1 : 0);
    const made = line.nodeIds.map((id) => rep.nodes[id]!).find((n) => n.ply === ply);
    return !!made && made.san.replace(/[+#]$/, '') !== san;
  });
}

/** What is still to do of the plans of the deepest chapter around this line that has any. */
export function plansFor(rep: Repertoire, line: Line): string[] {
  const left = (plans: string[]) => plans.filter((p) => !isOver(rep, line, p)).slice(0, PLANS);
  // A session may stop before the end of the line. Then all its moves are the line's own, and its chapter may not have begun.
  const end = line.nodeIds.indexOf(line.id);
  const own = rep.chapters.find((c) => c.id === line.chapterId);
  if (own?.plans.length && (end >= 0 || line.nodeIds.includes(own.nodeId))) return left(own.plans);
  for (const id of line.nodeIds.slice(0, end < 0 ? undefined : end + 1).reverse()) {
    const c = rep.chapters.find((x) => x.nodeId === id);
    if (c?.plans.length) return left(c.plans);
  }
  return [];
}

/** Leaves out the advice that one of the chapter's plans gives as well: it names all the same squares. */
export function stillNew(tips: readonly Tip[], said: readonly string[]): Tip[] {
  return tips.filter(({ to }) => !to.length || !said.some((plan) => to.every((square) => plan.includes(square))));
}

/** What a score at the end of an opening means for the side that played it. */
export function meaningFor(cp: number, me: Color, fromStart: boolean): string {
  const mine = me === 'white' ? cp : -cp;
  const black = me === 'black' && fromStart;
  if (mine >= 350) return 'You are winning here.';
  if (mine >= 150) return 'The opening went very well for you.';
  if (mine >= 50) return black ? 'Better than Black usually gets.' : 'That is a good result for you.';
  if (mine > -50) return black ? 'That is a good result for Black.' : 'Both sides can play for a win.';
  if (mine > -100 && black) return 'That is normal for Black.';
  if (mine > -150) return 'You have a little to make up.';
  return `This line ${mine > -350 ? 'is difficult for you' : 'leaves you in trouble'}. Look for a better move in Explore.`;
}

/** The engine's next moves, and what the learner's own next one does on the board. */
export function nextMoves(node: RepNode, me: Color, pv: readonly string[]): string[] {
  const moves = playLine(node.fen, pv.slice(0, 4));
  if (!moves.length) return [];
  const label = (i: number) => `${moveNumber(node.ply + i + 1)}${moves[i]!.san}`;
  const text = moves.map((m, i) => (i && (node.ply + i) % 2 ? m.san : label(i))).join(' ');
  const mine = turnOf(node.fen) === me ? 0 : 1;
  const point = moves[mine] && explainMove(moves[mine - 1]?.fen ?? node.fen, moves[mine]!.uci)?.points[0]?.split(/(?<=\.) /)[0];
  return [`Stockfish goes on with ${text}.`, ...(point ? [`${label(mine)}: ${point[0]!.toLowerCase()}${point.slice(1)}`] : [])];
}

/** Who is better at the end of a line and how to go on. Asks Stockfish only for what the repertoire doesn't say. */
export function useLineEnd(rep: Repertoire, line: Line, shown: boolean): Ending | null {
  const node = last(rep, line);
  const over = shown ? positionEnding(node.fen) : null;
  const known = knownScore(rep, line);
  const plans = plansFor(rep, line);
  const asks = shown && !over && (known === null || (!plans.length && !node.pv?.length));
  const [found, setFound] = useState<{ id: string; cp: number | null; mate: number | null; pv: string[] } | null>(null);
  const engine = found?.id === node.id ? found : null;

  useEffect(() => {
    if (!asks) return;
    const stop = new AbortController();
    const say = (cp: number | null, mate: number | null, pv: string[]) => { if (!stop.signal.aborted) setFound({ id: node.id, cp, mate, pv }); };
    analyseOnce(node.fen, { depth: 16, multipv: 1, signal: stop.signal })
      .then(([best]) => say(best?.cp ?? null, best?.mate ?? null, best?.pv ?? []))
      .catch(() => say(null, null, []));
    return () => stop.abort();
  }, [asks, node.id, node.fen]);

  if (!shown) return null;
  if (over) {
    const loser = turnOf(node.fen);
    const mate = over === 'checkmate';
    return { verdict: mate ? 'Checkmate' : `Draw by ${over}`, score: null, ahead: 'white', meaning: mate ? `${sideName(loser === 'white' ? 'black' : 'white')} has won.` : null, aims: [], written: false, thinking: false, over: true };
  }
  const cp = known ?? engine?.cp ?? null;
  const mate = known === null ? engine?.mate : null;
  const next = plans.length > 1 ? [] : nextMoves(node, rep.color, node.pv?.length ? node.pv : engine?.pv ?? []);
  const aims = plans.length ? [...plans, ...next.slice(0, 1)] : next;
  return {
    verdict: cp === null ? null : standing(cp, mate), score: cp === null ? null : formatScore(cp), ahead: (cp ?? 0) >= 0 ? 'white' : 'black',
    meaning: cp === null ? null : meaningFor(cp, rep.color, rep.nodes[rep.rootId]!.fen === START_FEN),
    aims, written: plans.length > 0, thinking: asks && !engine, over: false,
  };
}
