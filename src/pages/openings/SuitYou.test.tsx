import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { Color } from '@/domain/types';
import { useGames, type Game } from '@/games';
import { useStore } from '@/store';
import { SuitYou } from './SuitYou';

const gameOf = (i: number, color: Color, line: string): Game => {
  const pairs = line.split(' ').map((x) => x.split(':') as [string, string]);
  return {
    id: `lichess:${color}${i}`, site: 'lichess', url: '', playedAt: i, rated: true, color, speed: 'rapid', me: { name: 'Student', rating: null }, opponent: { name: 'Rival', rating: null },
    opening: null, result: i % 2 ? 'win' : 'loss', ending: 'resignation', clock: null, clocks: [], sans: pairs.map(([san]) => san), ucis: pairs.map(([, uci]) => uci),
  };
};
const ITALIAN = 'e4:e2e4 e5:e7e5 Nf3:g1f3 Nc6:b8c6 Bc4:f1c4 Be7:f8e7';
const list = (n: number, color: Color, line = ITALIAN) => Array.from({ length: n }, (_, i) => gameOf(i, color, line));

function Page() {
  const [color, setColor] = useState<Color>('white');
  return <MemoryRouter><SuitYou color={color} onColor={setColor} /></MemoryRouter>;
}
const open = async (games: Game[]) => {
  useGames.setState({ ready: true, games });
  render(<Page />);
  await userEvent.click(screen.getByRole('button', { name: 'Show suggestions' }));
  await screen.findByRole('list');
};
const names = () => within(screen.getByRole('list')).getAllByRole('link').map((a) => a.textContent);

beforeAll(async () => { await useStore.getState().hydrate(); await useGames.getState().hydrate(); });

it('is one line that needs no browser and no games until it is opened', () => {
  const html = renderToStaticMarkup(<Page />);
  expect(html).toContain('Openings that suit you');
  expect(html).not.toContain('<ul');
});

it('suggests from the games, with the numbers behind it', async () => {
  await open(list(9, 'white'));
  expect(screen.getByText('Based on your 9 games as White.')).toBeInTheDocument();
  expect(names()[0]).toBe('Italian Game');
  expect(screen.getByText('You reached this in 9 of your 9 games as White and scored 44%.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add the Italian Game' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Hide suggestions' }));
  expect(screen.queryByRole('list')).toBeNull();
});

it('says how many games are missing and asks instead', async () => {
  await open(list(5, 'white'));
  expect(screen.getByText(/need at least 8 as White\. You have 5\./)).toBeInTheDocument();
  expect(screen.getByText('Based on these answers, not on your games.')).toBeInTheDocument();
  expect(names()).toEqual(['Italian Game', 'Alapin Sicilian', 'French: Advance Variation']);
});

it('asks three questions when there are no games', async () => {
  await open([]);
  expect(screen.getByRole('link', { name: 'Import your games' })).toHaveAttribute('href', '/games');
  await userEvent.click(screen.getByRole('radio', { name: '1.c4, 1.Nf3' }));
  expect(names()).toEqual(['English Opening', 'Réti Opening', "King's Indian Attack"]);
  await userEvent.click(screen.getByRole('radio', { name: 'Black' }));
  await userEvent.click(screen.getByRole('radio', { name: '1.d4' }));
  await userEvent.click(screen.getByRole('radio', { name: 'Sharp' }));
  // The Pirc and King's Indian is in the library from the start.
  expect(names()).toEqual(['Grünfeld Defence', 'Dutch Defence: Leningrad', 'Semi-Slav Defence']);
});
