import { describe, expect, it } from 'vitest';
import { CATALOGUE } from './content';
import { headOf, NAME, PATHS, searchName } from './site';

const pages = PATHS.map((path) => ({ path, ...headOf(path) }));

describe('the title and description of each page', () => {
  it('are its own and short enough to be shown', () => {
    expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
    expect(new Set(pages.map((p) => p.description)).size).toBe(pages.length);
    for (const p of pages) {
      expect(p.title, p.path).toContain(NAME);
      expect(p.title.length, p.title).toBeLessThanOrEqual(p.path.startsWith('/openings/') ? 68 : 66);
      expect(p.description.length, p.description).toBeGreaterThan(p.listed ? 90 : 40);
      expect(p.description.length, p.description).toBeLessThanOrEqual(175);
      expect(p.description, p.description).toMatch(/[.!?]$/);
    }
  });

  it('offers search engines the pages that help somebody new, and nothing that shows the visitor’s own work', () => {
    expect(pages.filter((p) => p.listed && !p.path.startsWith('/openings/')).map((p) => p.path)).toEqual(['/', '/openings', '/practice', '/puzzles', '/games', '/explore', '/board', '/endgames', '/model']);
    for (const path of ['/learn/italian-giuoco', '/games/abc', '/openings/no-such-opening', '/nothing']) expect(headOf(path).listed, path).toBe(false);
  });

  it('uses the names people type', () => {
    expect(['French: Advance Variation', 'Sicilian: Najdorf', 'Slav Defence', 'Ruy Lopez: Berlin Defence', 'Italian Game'].map(searchName)).toEqual(['French Defense Advance Variation', 'Sicilian Najdorf', 'Slav Defense', 'Ruy Lopez Berlin Defense', 'Italian Game']);
    expect(new Set(CATALOGUE.map((o) => searchName(o.name))).size).toBe(CATALOGUE.length);
    for (const p of pages) if (p.path.startsWith('/openings/')) expect(p.title, p.path).toMatch(/: theory/);
  });

  it('takes an address with a slash at the end for the same page', () => {
    expect(headOf('/puzzles/')).toEqual(headOf('/puzzles'));
  });
});
