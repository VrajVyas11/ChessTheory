import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { makeRepertoire } from '@/games/testkit';
import { useStore } from '@/store';
import Lines from './Lines';

beforeEach(() => { vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600); });
afterEach(() => { vi.restoreAllMocks(); });

it('shows the other repertoire\'s lines after switching, without falling over the old selection', () => {
  const A = makeRepertoire('white', ['e4 e5 Nf3', 'e4 c5 Nf3'], 'A');
  const B = makeRepertoire('black', ['e4 g6', 'd4 g6 c4 Bg7'], 'B');
  act(() => useStore.setState({ ready: true, repertoires: { A, B }, activeId: 'A' }));
  render(<MemoryRouter><Lines /></MemoryRouter>);
  const shown = () => [...document.querySelectorAll<HTMLElement>('[data-line]')].map((row) => row.dataset.line!);
  const before = shown();
  expect(before.length).toBeGreaterThan(0);
  act(() => useStore.getState().setActive('B'));
  expect(shown().length).toBeGreaterThan(0);
  expect(shown().some((id) => before.includes(id))).toBe(false);
});
