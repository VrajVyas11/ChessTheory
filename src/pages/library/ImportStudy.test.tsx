import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { ImportPgnPanel } from './ImportPgnPanel';

const pgn = ['Advance', 'Exchange'].map((name, i) => `[Event "Caro-Kann: ${name}"]\n[StudyName "Caro-Kann"]\n[ChapterName "${name}"]\n[Variant "Standard"]\n\n1. e4 c6 2. d4 d5 3. ${i ? 'exd5 cxd5' : 'e5 Bf5'} *\n\n\n`).join('');
const answer = (body: string, status = 200) => vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(body, { status }))));
const link = () => screen.getByLabelText('Link of the study or chapter');
beforeEach(() => { render(<MemoryRouter><ImportPgnPanel /></MemoryRouter>); });
afterEach(() => { vi.unstubAllGlobals(); });

it('gets a study by its link and shows the usual preview', async () => {
  answer(pgn);
  await userEvent.type(link(), 'https://lichess.org/study/DLEsBNez{Enter}');
  expect(await screen.findByText('games found')).toBeInTheDocument();
  expect(screen.getByLabelText('Repertoire name')).toHaveValue('Caro-Kann');
  expect(screen.getByRole('button', { name: 'Import repertoire' })).toBeEnabled();
});

it('also takes the link where the PGN goes', async () => {
  answer(pgn);
  fireEvent.change(screen.getByLabelText('PGN text'), { target: { value: 'https://lichess.org/study/DLEsBNez' } });
  await userEvent.click(screen.getByRole('button', { name: 'Preview import' }));
  expect(await screen.findByText('games found')).toBeInTheDocument();
});

it('explains a wrong link without asking Lichess, and a private study', async () => {
  answer('', 403);
  await userEvent.type(link(), 'https://lichess.org/abcdefgh');
  await userEvent.click(screen.getByRole('button', { name: 'Get study' }));
  expect(screen.getByRole('alert')).toHaveTextContent('This is not the link of a Lichess study.');
  expect(fetch).not.toHaveBeenCalled();
  await userEvent.clear(link());
  await userEvent.type(link(), 'https://lichess.org/study/DLEsBNez{Enter}');
  expect(await screen.findByText(/This study is private/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Get study' })).toBeEnabled();
});
