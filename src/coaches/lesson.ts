import { formatScore } from '@/domain/chess';
import type { Mistake, RepNode, Repertoire } from '@/domain/types';
import { moveLabel, noteFor } from '@/shared';
import { sideName } from '@/store';
import { attackOf, clubPlayers, pawns, percent, planOf, sentence, tradeOf, unlessAnswer } from './facts';
import { phrase } from './phrase';
import type { Coach } from './types';

const opponent = (rep: Repertoire) => sideName(rep.color === 'white' ? 'black' : 'white');
const parentOf = (rep: Repertoire, node: RepNode) => (node.parentId === null ? undefined : rep.nodes[node.parentId]);
const attackBy = (rep: Repertoire, node: RepNode): string | null => {
  const before = parentOf(rep, node);
  return before ? attackOf(before.fen, node.uci) : null;
};
const tradeBy = (rep: Repertoire, node: RepNode): string | null => {
  const before = parentOf(rep, node);
  return before ? tradeOf(before.fen, node.uci) : null;
};

/** The question while the learner has to find `answer`, after the move `last`. It never names the answer. */
export function askMove(coach: Coach, rep: Repertoire, last: RepNode, answer: RepNode, seed: number): string {
  if (last.parentId === null) return phrase(coach, 'first', seed, { us: sideName(rep.color) });
  const them = opponent(rep);
  const label = moveLabel(last);
  return phrase(coach, 'ask', seed, { them, last: label, fact: askedWith(coach, rep, last, answer) });
}

function askedWith(coach: Coach, rep: Repertoire, last: RepNode, answer: RepNode): string | null {
  switch (coach.eye) {
    case 'attack': return unlessAnswer(attackBy(rep, last), answer);
    case 'share': return last.share === undefined ? null : `${opponent(rep)} played ${moveLabel(last)}, as ${clubPlayers(last.share)} do here.`;
    case 'price': return unlessAnswer(tradeBy(rep, last), answer);
    case 'score': return last.cp === undefined ? null : formatScore(last.cp);
    default: return null;
  }
}

export interface Shown {
  /** Paragraphs, the coach's main sentence first. */
  lines: string[];
  points: string[];
  /** Why the move is played, where the main sentence is about something else. */
  reason: { label: string; text: string } | null;
  /** About the opponent's last move, and the wrong move to avoid. */
  them: { label: string; text: string } | null;
  trap: { label: string; text: string } | null;
}

/** What to say with a move that is shown. */
export function showMove(coach: Coach, rep: Repertoire, node: RepNode, seed: number): Shown {
  const note = noteFor(rep, node);
  const before = parentOf(rep, node);
  const last = before && before.parentId !== null ? before : null;
  const theirs = last && noteFor(rep, last);
  const slip = before?.mistakes?.[0];
  const trap = slip ? phrase(coach, 'trap', seed, { san: slip.san, cost: pawns(slip.loss), share: percent(slip.share) }) : null;
  const themText = (text: string | null | undefined) => (theirs && text ? { label: theirs.title, text } : null);
  if (coach.eye === 'idea') return { lines: note.text ? [note.text] : [], points: note.points.slice(0, 2), reason: null, them: themText(theirs?.text), trap: trap ? headed(trap) : null };

  // The others start with a sentence of their own and add the note, or the first fact about the move.
  // After a sentence on something else it has to be clear which move the note is about.
  const start = (lead: string, about: 'this' | 'other', them: Shown['them'], rest: Shown['trap'] = null): Shown => {
    const why = note.authored ? note.text : note.points.find((p) => p !== lead) ?? (note.points.length ? null : note.text);
    const label = about === 'other' && !!why;
    return { lines: [lead, label ? null : why].filter((x): x is string => !!x), points: [], reason: label ? { label: note.title, text: why } : null, them, trap: rest };
  };
  const say = (fact: string | null) => phrase(coach, 'show', seed, { fact, them: opponent(rep), last: last && moveLabel(last) });
  const theirWhy = themText(theirs?.text);
  const warning = trap ? headed(trap) : null;

  switch (coach.eye) {
    case 'attack': return start(say(attackBy(rep, node)), 'this', themText(theirs?.authored ? theirs.text : (last && attackBy(rep, last)) ?? theirs?.text), warning);
    case 'price': return start(say(tradeBy(rep, node)), 'this', theirWhy, warning);
    case 'plan': return start(say(planOf(node.fen, rep.color, seed)), 'other', theirWhy, warning);
    case 'check': {
      if (trap) return start(trap, 'other', theirWhy);
      // This check is about the opponent's move already.
      const change = last && attackBy(rep, last);
      return start(say(change), 'other', change ? null : theirWhy);
    }
    case 'score': {
      if (trap) return start(trap, 'other', theirWhy);
      return start(say(node.cp === undefined ? null : formatScore(node.cp)), 'this', theirWhy);
    }
    default: {
      if (trap) return start(trap, 'other', themText([last?.share === undefined ? null : `${sentence(clubPlayers(last.share))} play it.`, theirs?.text].filter(Boolean).join(' ')));
      return start(say(howOften(last) ?? (node.cp === undefined ? null : `Stockfish gives ${formatScore(node.cp)} after this move.`)), 'other', theirWhy);
    }
  }
}

/** The first sentence is the heading of the paragraph. */
function headed(text: string): { label: string; text: string } {
  const end = text.indexOf('. ') + 1;
  return { label: text.slice(0, end), text: text.slice(end + 1) };
}

function howOften(last: RepNode | null): string | null {
  if (last?.share === undefined) return null;
  const tail = last.share < 0.05 ? ', so you will rarely meet it' : last.share >= 0.3 ? ', so expect it often' : '';
  return `${sentence(clubPlayers(last.share))} play ${moveLabel(last)} here${tail}.`;
}

/** Why a move was wrong. `reply` is the opponent's answer to it. */
export function wrongMove(coach: Coach, miss: { why: string; reply: string; fen: string; share?: number }, answer: RepNode, seed: number): string {
  const fact = coach.eye === 'attack' ? unlessAnswer(attackOf(miss.fen, miss.reply), answer)
    : coach.eye === 'share' && miss.share !== undefined ? `${percent(miss.share)} of club players play this move here.` : null;
  return phrase(coach, 'wrong', seed, { why: miss.why, fact });
}

/** The most common mistake on the way, for the coach who talks in numbers. */
export function trapPassed(coach: Coach, rep: Repertoire, decisions: Iterable<string>): string | null {
  if (coach.eye !== 'share') return null;
  let worst: { slip: Mistake; at: RepNode } | null = null;
  for (const id of decisions) {
    const at = rep.nodes[id];
    for (const slip of at?.mistakes ?? []) if (!worst || slip.share > worst.slip.share) worst = { slip, at: at! };
  }
  if (!worst) return null;
  const { slip, at } = worst;
  return `${at.parentId === null ? 'On the first move' : `After ${moveLabel(at)}`}, ${percent(slip.share)} of club players go wrong with ${slip.san}.`;
}
