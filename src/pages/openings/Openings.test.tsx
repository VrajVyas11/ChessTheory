import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { CATALOGUE } from '@/content';
import { useStore } from '@/store';
import { db } from '@/store/db';
import OpeningPage from './OpeningPage';
import Openings from './Openings';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  // The offline test replaces this action. Hydration only restores saved data.
  useStore.setState({ addOpening: useStore.getInitialState().addOpening });
  await useStore.getState().hydrate();
  render(<MemoryRouter initialEntries={['/openings']}><Routes>
    <Route path="/openings" element={<Openings />} /><Route path="/openings/:id" element={<OpeningPage />} /><Route path="/learn" element={<p>Learn screen</p>} />
  </Routes></MemoryRouter>);
});

describe('Openings', () => {
  it('shows every opening of a colour exactly once', async () => {
    const user = userEvent.setup();
    for (const color of ['White', 'Black'] as const) {
      await user.click(screen.getByRole('radio', { name: new RegExp(color) }));
      const names = CATALOGUE.filter((o) => o.color === color.toLowerCase()).map((o) => o.name);
      expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent).sort()).toEqual([...names].sort());
    }
    expect(screen.getByRole('button', { name: "Learn the Pirc and King's Indian" })).toBeInTheDocument();
  });

  it('finds openings by name, by moves and by style', async () => {
    const user = userEvent.setup();
    const names = () => screen.queryAllByRole('heading', { level: 3 }).filter(h => within(h).queryByRole('link')).map(h => h.textContent);
    const search = screen.getByRole('searchbox', { name: 'Search openings' });
    await user.type(search, 'queens gambit');
    expect(names()).toEqual(["Queen's Gambit"]);
    await user.clear(search);
    await user.type(search, 'reti');
    expect(names()).toEqual(['Réti Opening']);
    await user.clear(search);
    await user.type(search, '1.e4 e5 2.f4');
    expect(names()).toEqual(["King's Gambit"]);
    await user.clear(search);
    await user.type(search, 'nothing like this');
    expect(screen.getByRole('heading', { name: 'No White opening fits' })).toBeInTheDocument();
    expect(names()).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Show all openings' }));
    expect(names()).toHaveLength(CATALOGUE.filter((o) => o.color === 'white').length);
    await user.click(screen.getByRole('combobox', { name: 'First moves' }));
    await user.click(screen.getByRole('option', { name: 'Against the French' }));
    expect(names().every((n) => n!.startsWith('French'))).toBe(true);
    // The other colour has other groups, so it starts with all of them.
    await user.click(screen.getByRole('radio', { name: /Black/ }));
    expect(names()).toHaveLength(CATALOGUE.filter((o) => o.color === 'black').length);
  });

  it('adds an opening and starts with it', async () => {
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add the Italian Game' }));
    expect(await screen.findByText('Learn screen')).toBeInTheDocument();
    expect(useStore.getState()).toMatchObject({ activeId: 'italian', settings: { openings: ['black-pirc-kid', 'italian'] } });
  });

  it('says so when an opening does not load', async () => {
    useStore.setState({ addOpening: () => Promise.reject(new Error('offline')) });
    const card = screen.getByRole('heading', { name: 'London System' }).closest('li')!;
    await userEvent.setup().click(within(card).getByRole('button'));
    expect(await within(card).findByRole('alert')).toHaveTextContent('didn’t load');
    expect(within(card).getByRole('button', { name: 'Add the London System' })).toBeEnabled();
  });

  it('explains an opening before it is added', async () => {
    const user = userEvent.setup();
    await user.click(screen.getByRole('link', { name: 'Italian Game' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Italian Game' })).toBeInTheDocument();
    const chapters = within((await screen.findByRole('heading', { name: 'Variations and plans' })).closest('section')!);
    expect(chapters.getAllByRole('heading', { level: 3 })).toHaveLength(CATALOGUE.find((o) => o.id === 'italian')!.chapters);
    expect(chapters.getAllByText('Main line')[0]!.closest('p')).toHaveTextContent(/1\. ?e4 e5 2\. ?Nf3 Nc6 3\. ?Bc4/);
    expect(screen.getByRole('heading', { name: 'Common mistakes in the Italian Game' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /Ruy Lopez/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Ruy Lopez' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add the Ruy Lopez' }));
    expect(await screen.findByText('Learn screen')).toBeInTheDocument();
    expect(useStore.getState().activeId).toBe('ruy-lopez');
  });
});
