import { act, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { NEW_PROGRESS, usePuzzles } from '@/puzzles';
import { dayKey } from '@/store';
import { DailyPuzzle } from './DailyPuzzle';

const card = <MemoryRouter><DailyPuzzle /></MemoryRouter>;

it('is drawn by the build without a day, then shows the puzzle and how it went', async () => {
  usePuzzles.setState({ progress: NEW_PROGRESS });
  expect(renderToString(card)).toContain('One new puzzle every day');
  render(card);
  expect(screen.getByRole('link')).toHaveAttribute('href', '/puzzles?daily=1');
  expect(await screen.findByText(/^(White|Black) to move$/, {}, { timeout: 10_000 })).toBeInTheDocument();
  act(() => usePuzzles.setState({ progress: { ...NEW_PROGRESS, daily: { [dayKey()]: 'solved' } } }));
  expect(screen.getByText('Solved today')).toBeInTheDocument();
  expect(screen.getByText('1 day in a row')).toBeInTheDocument();
  act(() => usePuzzles.setState({ progress: { ...NEW_PROGRESS, daily: { [dayKey()]: 'failed' } } }));
  expect(screen.getByText(/Missed today/)).toBeInTheDocument();
});
