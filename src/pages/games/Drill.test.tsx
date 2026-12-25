import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { useGames, type Game, type GameReview } from '@/games';
import Insights from '../insights/Insights';
import MistakePractice from './MistakePractice';

const gameOf = (i: number, over: Partial<Game> = {}): Game => ({
  id: `lichess:${i}`, site: 'lichess', url: '', playedAt: i, rated: true, color: 'black', speed: 'rapid',
  me: { name: 'Student', rating: null }, opponent: { name: `Rival ${i}`, rating: null }, opening: null, result: 'loss', ending: 'checkmate', clock: null, clocks: [],
  sans: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'], ucis: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'], ...over,
});
const reviewOf = (game: Game): GameReview => ({
  gameId: game.id, accuracy: 74, reviewedAt: 1, depth: 12, evals: [0, 15, 20, 26, 20, 0, 10000, 10000],
  moves: [{ ply: 6, before: 0, after: 10000, best: { uci: 'g7g6', san: 'g6', line: ['g6'] }, reply: { uci: 'h5f7', san: 'Qxf7#', line: ['Qxf7#'] },
    loss: 50, judgement: 'blunder', phase: 'opening', causes: ['allowed-mate'], why: 'Block the attack on f7.' }],
});
/** The same mistake in three games, and another one in a fourth. */
const same = [1, 2, 3].map(i => gameOf(i));
const other = gameOf(4, { rated: false, sans: ['Nf3', 'e5', 'e4', 'Nc6', 'Bc4', 'Nd4'], ucis: ['g1f3', 'e7e5', 'e2e4', 'b8c6', 'f1c4', 'c6d4'] });
const games = [...same, other];
const reviews = Object.fromEntries(games.map(g => [g.id, reviewOf(g)]));
reviews[other.id]!.moves[0]!.best = { uci: 'f8c5', san: 'Bc5', line: ['Bc5'] };

const pages = (path: string) => render(<MemoryRouter initialEntries={[path]}><Routes>
  <Route path="/insights" element={<Insights />} /><Route path="/games/practice" element={<MistakePractice />} />
</Routes></MemoryRouter>);
const button = (name: string) => screen.getByRole('button', { name });
const move = async (piece: string, to: string) => {
  await userEvent.click(screen.getByRole('gridcell', { name: piece }));
  await userEvent.click(screen.getByRole('gridcell', { name: to }));
};

beforeAll(() => useGames.getState().hydrate());
beforeEach(() => useGames.setState({ ready: true, games, reviews, accounts: [] }));

it('shows a repeated mistake first and practises that one position', async () => {
  pages('/insights?color=black');
  const cards = screen.getAllByRole('article');
  expect(within(cards[0]!).getByRole('heading', { name: 'You played 3…Nf6 here in 3 games' })).toBeInTheDocument();
  expect(within(cards[0]!).getByText(/^3…g6 is better/)).toBeInTheDocument();
  expect(within(cards[0]!).getByRole('link', { name: 'Look at the latest game' })).toHaveAttribute('href', '/games/lichess%3A3?ply=6');
  const cause = screen.getByRole('heading', { name: 'You overlook mating attacks' }).closest('article')!;
  expect(within(cause).getByText('4 times in 4 games')).toBeInTheDocument();
  expect(within(cause).getByRole('link', { name: 'Practise these positions' })).toHaveAttribute('href', '/games/practice?cause=allowed-mate&color=black');
  await userEvent.click(within(cards[0]!).getByRole('link', { name: 'Practise this position' }));
  expect(screen.getByText('A repeated mistake · Position 1 of 1')).toBeInTheDocument();
  expect(screen.getByText('You played 3…Nf6 here in 3 games.')).toBeInTheDocument();
  await move('g7, black pawn', 'g6');
  await userEvent.click(button('See results'));
  expect(screen.getByText('You found 1 of 1 better moves on the first try.')).toBeInTheDocument();
  expect(screen.getByText('Nothing is left to practise here.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'View insights' })).toHaveAttribute('href', '/insights?color=black');
});

it('says what is left after a round and goes on with it', async () => {
  pages('/games/practice?cause=allowed-mate');
  expect(screen.getByText('Allowed a checkmate · Position 1 of 2')).toBeInTheDocument();
  // The latest game comes first.
  await move('f8, black bishop', 'c5');
  await userEvent.click(button('Next position'));
  await move('g8, black knight', 'f6');
  await userEvent.click(button('Try again'));
  await move('g7, black pawn', 'g6');
  await userEvent.click(button('See results'));
  expect(screen.getByText('You found 1 of 2 better moves on the first try.')).toBeInTheDocument();
  expect(screen.getByText('Still left: 1 you missed.')).toBeInTheDocument();
  await userEvent.click(button('Practise the one left'));
  await move('g7, black pawn', 'g6');
  await userEvent.click(button('See results'));
  expect(screen.getByText('Nothing is left to practise here.')).toBeInTheDocument();
});

it('keeps the filters of Insights, rated games included', async () => {
  pages('/insights');
  await userEvent.click(screen.getByRole('combobox', { name: 'Rated or not' }));
  await userEvent.click(screen.getByRole('option', { name: 'Not rated' }));
  expect(screen.getByText(/^1 game · /)).toBeInTheDocument();
  await userEvent.click(button('Clear filters'));
  expect(screen.getByText(/^4 games · /)).toBeInTheDocument();
});

it('practises only the filtered games', () => {
  pages('/games/practice?cause=allowed-mate&rated=no');
  expect(screen.getByText('Allowed a checkmate · Position 1 of 1')).toBeInTheDocument();
  expect(screen.getByText('You played 3…Nd4 in the game.')).toBeInTheDocument();
});
