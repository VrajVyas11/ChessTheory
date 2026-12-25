import type { Coach, Event, Facts } from './types';

/** A number for a text, to choose a wording by. */
export const seedOf = (text: string): number => {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
};

const fill = (wording: string, facts: Facts): string => wording.replace(/\{(\w+)\}/g, (_, name: string) => String(facts[name] ?? '')).trim();

/** What this coach says. The same seed gives the same wording, and the next number the next one, so nothing repeats at once. */
export function phrase(coach: Coach, event: Event, seed: number, facts: Facts): string {
  const { plain, fact } = coach.says[event];
  const list = facts.fact && fact ? fact : plain;
  return fill(list[Math.abs(seed) % list.length]!, facts);
}
