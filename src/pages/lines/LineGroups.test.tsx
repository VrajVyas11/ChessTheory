import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { addLine, createRepertoire, linesOf } from '@/domain/tree';
import type { Line, Repertoire } from '@/domain/types';
import { lineNames } from '@/shared';
import type { Strength } from '@/train';
import { LineList } from './LineList';
import { countLines } from './rowHeight';

const FIRST = ['e4', 'd4', 'c4', 'Nf3', 'g3', 'b3', 'f4', 'Nc3', 'a3', 'h3'];
const REPLY = ['e5', 'd5', 'c5', 'Nf6', 'g6'];
const rep: Repertoire = FIRST.flatMap((a) => REPLY.map((b) => [a, b])).reduce(
  (r, sans) => addLine(r, r.rootId, sans).rep, createRepertoire({ id: 'r', name: 'Test', color: 'black' }));
const lines: Line[] = linesOf(rep, 4);
const names = lineNames(rep, lines);
const strengths = new Map(lines.map((l) => [l.id, 'new' as Strength]));
const show = () => render(
  <MemoryRouter><LineList rep={rep} groups={[{ id: 'all', name: 'Everything', lines }]} names={names} strengths={strengths} showLevel={false} /></MemoryRouter>);
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-line]')];

describe('the list of lines', () => {
  it('draws only the rows near the screen and says where each belongs', () => {
    show();
    expect(lines).toHaveLength(50);
    expect(rows().length).toBeGreaterThan(3);
    expect(rows().length).toBeLessThan(25);
    expect(rows()[0]).toHaveAttribute('aria-posinset', '1');
    expect(rows()[0]).toHaveAttribute('aria-setsize', '50');
    expect(screen.getByRole('heading', { name: /Everything/ })).toHaveTextContent('50');
  });

  it('moves the selection and the focus with the arrow keys, also past the rows that were drawn', () => {
    show();
    const drawn = rows().length;
    act(() => rows().at(-1)!.querySelector('button')!.focus());
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    const row = document.activeElement!.closest<HTMLElement>('[data-line]')!;
    expect(row).toHaveAttribute('aria-posinset', String(drawn + 1));
    expect(row.dataset.line).toBe(lines[drawn]!.id);
    expect(document.activeElement).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement!.closest('[data-line]')).toHaveAttribute('aria-posinset', String(drawn));
  });
});

describe('countLines', () => {
  it('breaks between words, never inside one', () => {
    expect(countLines([], 5, 100)).toBe(1);
    expect(countLines([40, 40], 5, 85)).toBe(1);
    expect(countLines([40, 40], 5, 84)).toBe(2);
    expect(countLines([200, 10], 5, 100)).toBe(2);
  });
});
