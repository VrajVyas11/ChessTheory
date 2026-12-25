import type { Kind } from './pick';
import type { Scope } from './pool';

/** Infinity isn't JSON, so "all" is 0. */
export const ALL = 0;
export const SIZES: Record<Kind, number[]> = { positions: [10, 20], lines: [5, 10] };

export interface Choice { scope: Scope; kind: Kind; count: Record<Kind, number> }

const KEY = 'chess-theory:test';
const FIRST: Choice = { scope: {}, kind: 'positions', count: { positions: 10, lines: 5 } };

const text = (x: unknown) => (typeof x === 'string' ? x : undefined);

/** What was chosen last in this browser. Anything it can't read is left at the default. */
export function readChoice(): Choice {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Choice>;
    const size = (kind: Kind) => (d.count && [...SIZES[kind], ALL].includes(d.count[kind]) ? d.count[kind] : FIRST.count[kind]);
    const { rep, opening, chapter } = d.scope ?? {};
    return {
      scope: text(rep) ? { rep, opening: text(opening), chapter: text(chapter) } : {},
      kind: d.kind === 'lines' ? 'lines' : 'positions',
      count: { positions: size('positions'), lines: size('lines') },
    };
  } catch {
    return FIRST;
  }
}

export function keepChoice(choice: Choice): void {
  try { localStorage.setItem(KEY, JSON.stringify(choice)); } catch { /* Then the next visit starts with the default. */ }
}

/** The sizes worth offering for this many questions, "all" last. */
export const sizesFor = (kind: Kind, total: number): number[] => [...SIZES[kind].filter((n) => n < total), ALL];
export const sizeFor = (kind: Kind, wanted: number, total: number): number => (sizesFor(kind, total).includes(wanted) ? wanted : ALL);
