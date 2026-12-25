import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { useGames, type Game, type GameReview } from '@/games';
import Insights from '../insights/Insights';
import Games from './Games';
import Review from './Review';
import MistakePractice from './MistakePractice';

const game: Game = {
  id: 'lichess:test', site: 'lichess', url: '', playedAt: 1, rated: false, color: 'black', speed: 'rapid',
  me: { name: 'Student', rating: null }, opponent: { name: 'Opponent', rating: null },
  opening: { eco: 'C20', name: 'King’s Pawn Game' }, result: 'loss', ending: 'checkmate', clock: null, clocks: [],
  sans: ['e4','e5','Bc4','Nc6','Qh5','Nf6','Qxf7#'], ucis: ['e2e4','e7e5','f1c4','b8c6','d1h5','g8f6','h5f7'],
};
const review: GameReview = {
  gameId: game.id, accuracy: 74, reviewedAt: 1, depth: 12, evals: [0,15,20,26,20,0,10000,10000],
  moves: [{ ply: 6, before: 0, after: 10000, best: { uci: 'g7g6', san: 'g6', line: ['g6'] },
    reply: { uci: 'h5f7', san: 'Qxf7#', line: ['Qxf7#'] }, loss: 50, judgement: 'blunder', phase: 'opening',
    causes: ['allowed-mate'], why: 'Block the attack on f7.' }],
};
const pages = (path: string) => render(<MemoryRouter initialEntries={[path]}>
  <Routes>
    <Route path="/games" element={<Games />} /><Route path="/games/:id" element={<Review />} />
    <Route path="/games/practice" element={<MistakePractice />} /><Route path="/insights" element={<Insights />} />
  </Routes>
</MemoryRouter>);
const arrow = () => document.querySelector('[data-arrow]')?.getAttribute('data-arrow') ?? undefined;
const button = (name: string) => screen.getByRole('button', { name });
const square = (name: string) => screen.getByRole('gridcell', { name });

beforeAll(async () => {
  HTMLDialogElement.prototype.showModal ??= function showModal() { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close ??= function close() { this.removeAttribute('open'); };
  await useGames.getState().hydrate(); });
const initial = useGames.getState();
beforeEach(() => {
  useGames.setState({ ...initial, ready: true, games: [game], reviews: { [game.id]: review },
    accounts: [{ site: 'lichess', username: game.me.name, lastSync: 1, games: 1 }] });
});

it('connects only the selected site and trimmed username, without contacting a real site', async () => {
  const addAccount = vi.fn().mockResolvedValue(undefined);
  useGames.setState({ games: [], reviews: {}, accounts: [], addAccount });
  pages('/insights');
  expect(screen.getByLabelText(/Example after/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('link', { name: 'Connect an account' }));
  await userEvent.click(screen.getByRole('radio', { name: 'Lichess' }));
  fireEvent.change(screen.getByLabelText('Lichess username'), { target: { value: ' Player ' } });
  await userEvent.click(button('Import games'));
  expect(addAccount).toHaveBeenCalledWith('lichess', 'Player', 100);
});

it('filters, steps through a class and shows the reply and the best move on opposite turns', async () => {
  pages('/games');
  await userEvent.click(screen.getByRole('combobox', { name: 'Both sides' }));
  await userEvent.click(screen.getByRole('option', { name: 'White' }));
  expect(screen.getByText('No games match these filters.')).toBeInTheDocument();
  await userEvent.click(button('Clear filters'));
  await userEvent.click(screen.getByRole('link', { name: /Opponent/ }));
  await userEvent.click(button('1 blunder by Black, step through them'));
  expect(screen.getByRole('heading', { name: 'Nf6 is a blunder' })).toBeInTheDocument();
  expect(arrow()).toBe('h5f7');
  await userEvent.click(button('Better move'));
  expect(arrow()).toBe('g7g6');
  await userEvent.click(button('Step through all moves again'));
  await userEvent.keyboard('{ArrowLeft}');
  expect(screen.queryByRole('heading', { name: 'Nf6 is a blunder' })).toBeNull();
  await userEvent.click(button('Next key moment'));
  expect(screen.getByRole('heading', { name: 'Nf6 is a blunder' })).toBeInTheDocument();
});

it('opens a review of the first version and brings it up to date in one press', async () => {
  const analyse = vi.fn();
  useGames.setState({ analyse });
  pages('/games/lichess%3Atest');
  expect(screen.getByText('What decided it')).toBeInTheDocument();
  expect(screen.getByText(/to a forced mate for White/)).toBeInTheDocument();
  await userEvent.click(button('Review again'));
  expect(analyse).toHaveBeenCalledWith([game.id]);
});

it('lets the user retry on the same board and keeps the answer hidden until asked', async () => {
  pages('/games/lichess%3Atest?ply=6');
  await userEvent.click(button('Retry'));
  expect(arrow()).toBeUndefined();
  expect(screen.queryByText(/g6/)).toBeNull();
  await userEvent.click(square('g8, black knight'));
  await userEvent.click(square('f6'));
  expect(screen.getByRole('heading', { name: 'Nf6 is not it' })).toBeInTheDocument();
  expect(arrow()).toBeUndefined();
  await userEvent.click(button('Try again'));
  await userEvent.click(button('Show the move'));
  expect(arrow()).toBe('g7g6');
  await userEvent.click(square('g7, black pawn'));
  await userEvent.click(square('g6'));
  expect(screen.getByRole('heading', { name: 'g6 is right' })).toBeInTheDocument();
});

it('shows percent, move and time while a game is reviewed, and stops', async () => {
  const stop = vi.fn();
  useGames.setState({ stop, waiting: [game.id], analysis: { running: true, done: 1, total: 3, gameId: game.id },
    live: { gameId: game.id, stage: 'main', at: 5, evals: [0, 15, 20, 26, 20, 0, null, null], classes: ['book', 'book', 'best', null, null, null, null], plies: 7, share: 0.42, secondsLeft: 12, secondsLeftAll: 50 } });
  pages('/games/lichess%3Atest');
  expect(screen.getByText('42%')).toBeInTheDocument();
  expect(screen.getByText('Move 3 of 4')).toBeInTheDocument();
  expect(screen.getByText('2 of 3')).toBeInTheDocument();
  expect(screen.getByText('About 12 seconds left')).toBeInTheDocument();
  await userEvent.click(button('Stop'));
  expect(stop).toHaveBeenCalled();
});

it('practises the actual mistake, retries and grades only the first attempt', async () => {
  pages('/games/practice?game=lichess%3Atest&ply=6');
  expect(screen.queryByText('Block the attack on f7.')).toBeNull();
  await userEvent.click(square('g8, black knight'));
  await userEvent.click(square('f6'));
  await userEvent.click(button('Try again'));
  await userEvent.click(square('g7, black pawn'));
  await userEvent.click(square('g6'));
  expect(screen.getByText('Block the attack on f7.')).toBeInTheDocument();
  await userEvent.click(button('See results'));
  expect(screen.getByText('You found 0 of 1 better moves on the first try.')).toBeInTheDocument();
});

it('shows opening results before engine review and offers analysis', async () => {
  const analyse = vi.fn();
  useGames.setState({ reviews: {}, analyse });
  pages('/insights');
  expect(screen.getByText('Results by opening')).toBeInTheDocument();
  expect(screen.queryByText('Accuracy over time')).toBeNull();
  await userEvent.click(button('Review game'));
  expect(analyse).toHaveBeenCalledWith([game.id]);
});

describe('choosing which games to review', () => {
  const analyse = vi.fn();
  /** Newest first: 30 games, every third one lost, won, drawn. */
  const many = Array.from({ length: 30 }, (_, i): Game => ({
    ...game, id: `lichess:${i}`, playedAt: 1e12 - i * 1e6, result: (['loss', 'win', 'draw'] as const)[i % 3]!, opponent: { name: `Rival ${i}`, rating: 1000 + i },
  }));
  const idsOf = (list: number[]) => list.map(i => `lichess:${i}`);
  const upTo = (n: number, step = 1) => Array.from({ length: Math.ceil(n / step) }, (_, i) => i * step);
  beforeEach(() => {
    analyse.mockClear();
    useGames.setState({ games: many, reviews: { 'lichess:3': { ...review, gameId: 'lichess:3' } }, analyse });
  });

  it('reviews the number the user wants, and never one that is done already', async () => {
    pages('/games');
    await userEvent.click(button('Review 10 games'));
    expect(analyse).toHaveBeenLastCalledWith(idsOf(upTo(11).filter(i => i !== 3)));
    await userEvent.click(screen.getByRole('combobox', { name: 'How many games' }));
    await userEvent.click(screen.getByRole('option', { name: 'All 29' }));
    await userEvent.click(button('Review 29 games'));
    expect(analyse.mock.lastCall![0]).toHaveLength(29);
  });

  it('filters by result and puts the strongest opponents first', async () => {
    pages('/games?result=loss&sort=rating');
    expect(screen.getByRole('heading', { name: '10 games' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Rival/ })[0]).toHaveTextContent('Rival 27');
    await userEvent.click(button('Review 9 games'));
    expect(analyse).toHaveBeenLastCalledWith(idsOf(upTo(30, 3).reverse().filter(i => i !== 3)));
  });

  it('selects all losses at once, single games and a range with Shift', async () => {
    pages('/games');
    await userEvent.click(button('Select games'));
    await userEvent.click(button('Losses 9'));
    expect(screen.getByText('9 games selected')).toBeInTheDocument();
    await userEvent.click(button('Clear'));
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: /^Rival 1,/ }));
    await user.keyboard('{Shift>}');
    await user.click(screen.getByRole('checkbox', { name: /^Rival 4,/ }));
    await user.keyboard('{/Shift}');
    expect(screen.getByRole('status')).toHaveTextContent('4 games selected, 1 of them again');
    await user.click(screen.getByRole('checkbox', { name: /^Rival 2,/ }));
    await user.click(button('Review 3 games'));
    expect(analyse).toHaveBeenLastCalledWith(idsOf([1, 3, 4]));
    expect(screen.queryByRole('checkbox', { name: /Rival/ })).toBeNull();
  });

  it('gets older games and says when there are none', async () => {
    const addAccount = vi.fn().mockResolvedValue(undefined);
    useGames.setState({ addAccount, accounts: [{ site: 'lichess', username: 'Student', lastSync: 1, games: 30 }] });
    pages('/games');
    await userEvent.click(button('Older games'));
    await userEvent.click(screen.getByRole('radio', { name: '300 more' }));
    await userEvent.click(button('Get games'));
    expect(addAccount).toHaveBeenCalledWith('lichess', 'Student', 330);
    expect(await screen.findByText(/no older games/)).toBeInTheDocument();
  });
});
