import { createEmptyCard, fsrs, Rating, type Card } from 'ts-fsrs';
import { positionKey } from '@/domain/chess';
import type { Line, RepNode, Repertoire } from '@/domain/types';

/**
 * One card per position where the repertoire side must find a move. Cards are keyed by position,
 * so the same position reached by another move order counts as already studied.
 */
export interface StudyCard {
  key: string;
  repId: string;
  /** Milliseconds since the epoch. */
  due: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  lastReview: number;
  /** Raw scheduler state, stored as is. */
  fsrs: Card;
  right: number;
  wrong: number;
  /** How it went the last time. Missing on cards from before this was kept. */
  last?: Grade;
}

export type Grade = 'again' | 'hard' | 'good' | 'easy';
export type Strength = 'new' | 'learning' | 'known' | 'mastered';

const DAY = 86_400_000;
const RATING = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy } as const;
const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: false, enable_short_term: false });

export const cardKey = (repId: string, fen: string): string => `${repId}|${positionKey(fen)}`;
export const nodeCardKey = (rep: Repertoire, node: RepNode): string => cardKey(rep.id, node.fen);

export function review(card: StudyCard | undefined, key: string, repId: string, grade: Grade, now = Date.now()): StudyCard {
  const before = card ? revive(card.fsrs) : createEmptyCard(new Date(now));
  const { card: next } = scheduler.next(before, new Date(now), RATING[grade]);
  return {
    key, repId, due: next.due.getTime(), stability: next.stability, difficulty: next.difficulty,
    reps: next.reps, lapses: next.lapses, lastReview: now, fsrs: next,
    right: (card?.right ?? 0) + (grade === 'again' ? 0 : 1),
    wrong: (card?.wrong ?? 0) + (grade === 'again' ? 1 : 0),
    last: grade,
  };
}

/** Dates turn into strings in JSON backups. */
function revive(c: Card): Card {
  return { ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined } as Card;
}

export function strength(card: StudyCard | undefined): Strength {
  if (!card) return 'new';
  if (card.stability >= 30) return 'mastered';
  return card.stability >= 4 ? 'known' : 'learning';
}
export const STRENGTHS: Strength[] = ['new', 'learning', 'known', 'mastered'];

export const isDue = (card: StudyCard | undefined, now = Date.now()): boolean => !!card && card.due <= now;

/** "today", "tomorrow", "in 5 days". */
export function dueLabel(due: number, now = Date.now()): string {
  if (due <= now) return 'now';
  const days = Math.ceil((due - now) / DAY);
  if (days <= 1) return 'tomorrow';
  if (days < 60) return `in ${days} days`;
  return `in ${Math.round(days / 30)} months`;
}

export type Cards = Record<string, StudyCard>;

export interface Progress { total: number; new: number; learning: number; known: number; mastered: number; due: number }

/** Counts each position once, however many lines pass through it. */
export function progressOf(rep: Repertoire, nodeIds: Iterable<string>, cards: Cards, now = Date.now()): Progress {
  const p: Progress = { total: 0, new: 0, learning: 0, known: 0, mastered: 0, due: 0 };
  const seen = new Set<string>();
  for (const id of nodeIds) {
    const node = rep.nodes[id];
    if (!node) continue;
    const key = nodeCardKey(rep, node);
    if (seen.has(key)) continue;
    seen.add(key);
    const card = cards[key];
    p.total++;
    p[strength(card)]++;
    if (isDue(card, now)) p.due++;
  }
  return p;
}

/** A line is as strong as its weakest decision. */
export function lineStrength(rep: Repertoire, line: Line, cards: Cards): Strength {
  let worst = 3;
  for (const id of line.decisions) {
    worst = Math.min(worst, STRENGTHS.indexOf(strength(cards[nodeCardKey(rep, rep.nodes[id]!)])));
  }
  return line.decisions.length ? STRENGTHS[worst]! : 'new';
}

/** Share of positions learned, counting half-learned ones as half. */
export const learnedShare = (p: Progress): number =>
  p.total ? (p.learning * 0.5 + p.known + p.mastered) / p.total : 0;
