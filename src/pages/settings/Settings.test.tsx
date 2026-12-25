import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLine, createRepertoire } from '@/domain/tree';
import { db } from '@/store/db';
import { useStore } from '@/store';
import { THEMES, toLch } from '@/theme';

const setPersonalTokenSpy = vi.fn();

vi.mock('@/analysis', () => ({
  setPersonalToken: (token: string | null) => setPersonalTokenSpy(token),
}));

vi.mock('@/content', () => ({
  BUNDLED_ID: 'black-pirc-kid',
  isShipped: () => true,
  loadShipped: async () => ({
    ...addLine(createRepertoire({ id: 'black-pirc-kid', name: 'Pirc & KID', color: 'black', now: 0 }), 'root', ['e4', 'd6']).rep,
    source: 'bundled' as const,
    contentVersion: 1,
    createdAt: 0,
    updatedAt: 0,
  }),
}));

import Settings from './Settings';

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
  }
});

beforeEach(async () => {
  await Promise.all([db.repertoires.clear(), db.cards.clear(), db.saved.clear(), db.days.clear(), db.kv.clear()]);
  localStorage.clear();
  setPersonalTokenSpy.mockClear();
  await useStore.getState().hydrate();
});

describe('Settings', () => {
  it('applies changes immediately and persists them across hydrate', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Settings /></MemoryRouter>);

    await user.click(screen.getByRole('radio', { name: 'Wood' }));
    await user.click(screen.getByRole('checkbox', { name: 'Sound' }));
    await user.click(screen.getByRole('checkbox', { name: 'Board coordinates' }));

    fireEvent.change(screen.getByLabelText('New lines per session'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Moves per review session'), { target: { value: '25' } });
    await user.click(screen.getByRole('radio', { name: '1 min' }));

    const s = useStore.getState().settings;
    expect(s.board).toBe('wood');
    expect(s.sound).toBe(false);
    expect(s.coordinates).toBe(false);
    expect(s.newPerSession).toBe(7);
    expect(s.reviewsPerSession).toBe(25);
    expect(s.engineSeconds).toBe(60);

    // Wait for background IndexedDB writes, then reset memory state and re-hydrate.
    await new Promise((r) => setTimeout(r, 40));
    await act(async () => {
      useStore.setState({
        settings: {
          sound: true, openings: ['black-pirc-kid'], levels: {}, newPerSession: 3, reviewsPerSession: 12, fromMoveOne: true, engineSeconds: 30, reviewDepth: 'deep', coordinates: true, board: 'teal', coach: 'clara', speak: false, theme: 'paper', lastTheme: 'paper', themes: [],
        },
      });
      await useStore.getState().hydrate();
    });

    expect(useStore.getState().settings).toMatchObject({
      board: 'wood',
      sound: false,
      coordinates: false,
      newPerSession: 7,
      reviewsPerSession: 25,
      engineSeconds: 60,
    });
  });

  it('switches to a ready-made theme, and starts an own one from it', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Settings /></MemoryRouter>);
    expect(screen.getByRole('radio', { name: 'Warm paper' })).toBeChecked();
    expect(screen.queryByLabelText('Name')).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Slate' }));
    expect(useStore.getState().settings.theme).toBe('slate');

    await user.click(screen.getByRole('button', { name: 'Make your own' }));
    const slate = THEMES.find((t) => t.id === 'slate')!;
    expect(useStore.getState().settings.themes).toEqual([{ ...slate, id: expect.stringMatching(/^own-/), name: 'My theme' }]);
    expect(screen.getByRole('radio', { name: 'My theme' })).toBeChecked();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ocean' } });
    await user.click(screen.getByRole('radio', { name: 'Main' }));
    const code = screen.getByLabelText('Code');
    await user.clear(code);
    await user.type(code, '0A7');
    expect(useStore.getState().settings.themes[0]!.primary).toBe(slate.primary);
    await user.type(code, 'FA0');
    expect(useStore.getState().settings.themes[0]).toMatchObject({ name: 'Ocean', page: slate.page, primary: '#0a7fa0' });

    fireEvent.change(screen.getByLabelText('Brightness'), { target: { value: '0' } });
    expect(useStore.getState().settings.themes[0]!.primary).toBe('#000000');
    fireEvent.change(screen.getByLabelText('Brightness'), { target: { value: '63' } });
    // Black has no hue, but the sliders kept it.
    expect(toLch(useStore.getState().settings.themes[0]!.primary).h).toBeCloseTo(toLch('#0a7fa0').h, 0);
  });

  it('deletes an own theme only after a question', async () => {
    const user = userEvent.setup();
    useStore.getState().updateSettings({ theme: 'own-1', themes: [{ id: 'own-1', name: 'Cave', page: '#101010', primary: '#ff8800', secondary: '#00ccaa' }] });
    render(<MemoryRouter><Settings /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: 'Delete theme' }));
    expect(useStore.getState().settings.themes).toHaveLength(1);
    const dialog = screen.getByRole('dialog', { name: 'Delete this theme' });
    expect(dialog).toHaveTextContent('Cave');
    await user.click(within(dialog).getByRole('button', { name: 'Delete theme' }));
    expect(useStore.getState().settings).toMatchObject({ themes: [], theme: 'midnight' });
    expect(screen.queryByRole('radio', { name: 'Cave' })).toBeNull();
  });

  it('saves and clears the personal Lichess token and links to create one', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Settings /></MemoryRouter>);

    const link = screen.getByRole('link', { name: 'Create a token on Lichess' });
    expect(link).toHaveAttribute('href', 'https://lichess.org/account/oauth/token/create');

    const input = screen.getByLabelText('Personal Lichess token');
    expect(input).toHaveAttribute('type', 'password');

    fireEvent.change(input, { target: { value: '  lip_secret123  ' } });
    expect(setPersonalTokenSpy).toHaveBeenLastCalledWith('lip_secret123');

    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(setPersonalTokenSpy).toHaveBeenLastCalledWith(null);
    expect(input).toHaveValue('');
  });

  it('confirms and resets progress only for the selected repertoire', async () => {
    const user = userEvent.setup();
    const other = addLine(createRepertoire({ id: 'rep-other', name: 'Caro-Kann', color: 'black' }), 'root', ['e4', 'c6']).rep;
    useStore.getState().putRepertoire(other);
    const bundled = useStore.getState().repertoires['black-pirc-kid']!;
    useStore.getState().grade(bundled, bundled.rootId, 'good');
    useStore.getState().grade(other, other.rootId, 'good');

    render(<MemoryRouter><Settings /></MemoryRouter>);

    const resetButtons = screen.getAllByRole('button', { name: 'Reset progress' });
    await user.click(resetButtons[1]!);

    const dialog = screen.getByRole('dialog', { name: 'Reset progress' });
    expect(dialog).toHaveTextContent('Caro-Kann');
    expect(dialog).toHaveTextContent('1 studied position');

    await user.click(within(dialog).getByRole('button', { name: 'Reset progress' }));

    await waitFor(() => {
      const cards = Object.values(useStore.getState().cards);
      expect(cards.filter((c) => c.repId === 'rep-other')).toHaveLength(0);
      expect(cards.filter((c) => c.repId === 'black-pirc-kid')).toHaveLength(1);
    });
  });

  it('lists credits for Stockfish, Lichess, and Colin M.L. Burnett', () => {
    render(<MemoryRouter><Settings /></MemoryRouter>);
    expect(screen.getByText('Stockfish')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'GPL-3.0' })).toHaveAttribute('href', '/engine/COPYING.txt');
    expect(screen.getByText('Lichess')).toBeInTheDocument();
    expect(screen.getByText('Colin M.L. Burnett')).toBeInTheDocument();
  });
});
