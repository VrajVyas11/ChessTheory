import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLine, createRepertoire } from '@/domain/tree';
import { db } from '@/store/db';
import { useStore } from '@/store';

const mockBundled = () => {
  const base = createRepertoire({ id: 'black-pirc-kid', name: 'Pirc & KID', color: 'black', description: 'Shipped Black repertoire', now: 0 });
  const withLine = addLine(base, base.rootId, ['e4', 'd6', 'd4', 'Nf6']).rep;
  return { ...withLine, source: 'bundled' as const, contentVersion: 1, createdAt: 0, updatedAt: 0 };
};

vi.mock('@/content', () => ({
  BUNDLED_ID: 'black-pirc-kid',
  isShipped: (id: string) => id === 'black-pirc-kid',
  loadShipped: async () => mockBundled(),
}));

import Library from './Library';

function renderLibrary() {
  return render(
    <MemoryRouter initialEntries={['/library']}>
      <Routes>
        <Route path="/library" element={<Library />} />
        <Route path="/explore" element={<div>Explore screen</div>} />
        <Route path="/learn" element={<div>Learn screen</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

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
  useStore.setState({ undoStack: {}, saveError: null });
  await useStore.getState().hydrate();

  if (!URL.createObjectURL) {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: vi.fn(() => 'blob:mock') });
  }
  if (!URL.revokeObjectURL) {
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: vi.fn() });
  }
});

describe('Library', () => {
  it('uses the first playable game when a broken game precedes a custom start', async () => {
    const user = userEvent.setup();
    renderLibrary();
    const fen = '4k2r/8/8/8/8/8/8/R3K3 b Qk - 0 20';
    fireEvent.change(screen.getByLabelText('PGN text'), {
      target: { value: '[Event "Broken"]\n[FEN "bad"] e4 *\n[Event "Castles"]\n[FEN "' + fen + '"] 20...O-O 21.O-O-O *' },
    });
    await user.click(screen.getByRole('button', { name: 'Preview import' }));
    expect(await screen.findByLabelText('Repertoire name')).toHaveValue('Castles');
    await user.click(screen.getByRole('button', { name: 'Import repertoire' }));
    const active = useStore.getState().repertoires[useStore.getState().activeId]!;
    expect(active.nodes.root!.fen).toBe(fen);
    expect(Object.values(active.nodes).map(n => n.san)).toEqual(['', 'O-O', 'O-O-O']);
  });
  it('creates a new repertoire with live move validation and opens Explore', async () => {
    const user = userEvent.setup();
    renderLibrary();

    await user.click(screen.getByRole('button', { name: /new repertoire/i }));
    const dialog = screen.getByRole('dialog', { name: 'New repertoire' });

    await user.type(within(dialog).getByLabelText('Name'), 'Italian Game');
    await user.type(within(dialog).getByLabelText(/first moves/i), '1. e4 e5 2. Nf3 Qz9');

    expect(within(dialog).getByRole('alert')).toHaveTextContent('“Qz9” is not a legal move');
    expect(within(dialog).getByRole('button', { name: 'Create and open' })).toBeDisabled();

    const movesInput = within(dialog).getByLabelText(/first moves/i);
    await user.clear(movesInput);
    await user.type(movesInput, '1. e4 e5 2. Nf3 Nc6 3. Bc4');
    expect(within(dialog).getByText('5 moves ready.')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Create and open' }));

    expect(await screen.findByText('Explore screen')).toBeInTheDocument();
    const active = useStore.getState().repertoires[useStore.getState().activeId]!;
    expect(active.name).toBe('Italian Game');
    expect(active.color).toBe('white');
    expect(Object.keys(active.nodes).length - 1).toBe(5);
  });

  it('renames and edits description of a repertoire', async () => {
    const user = userEvent.setup();
    const rep = createRepertoire({ id: 'rep-1', name: 'Sicilian', color: 'black' });
    useStore.getState().putRepertoire(rep);
    renderLibrary();

    await user.click(screen.getByRole('button', { name: 'Rename Sicilian' }));
    const renameDialog = screen.getByRole('dialog', { name: 'Rename repertoire' });
    const nameInput = within(renameDialog).getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Sicilian Najdorf');
    await user.click(within(renameDialog).getByRole('button', { name: 'Save name' }));
    expect(useStore.getState().repertoires['rep-1']!.name).toBe('Sicilian Najdorf');

    await user.click(screen.getByRole('button', { name: 'Edit description for Sicilian Najdorf' }));
    const descDialog = screen.getByRole('dialog', { name: 'Edit description' });
    await user.type(within(descDialog).getByLabelText('Description'), 'Sharp counterattack');
    await user.click(within(descDialog).getByRole('button', { name: 'Save description' }));
    expect(useStore.getState().repertoires['rep-1']!.description).toBe('Sharp counterattack');
  });

  it('duplicates a repertoire and supports PGN export dialog', async () => {
    const user = userEvent.setup();
    const rep = addLine(createRepertoire({ id: 'rep-dup', name: 'London', color: 'white' }), 'root', ['d4', 'd5', 'Bf4']).rep;
    useStore.getState().putRepertoire(rep);
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    renderLibrary();

    await user.click(screen.getByRole('button', { name: 'Duplicate London' }));
    const copy = Object.values(useStore.getState().repertoires).find((r) => r.name === 'London (copy)');
    expect(copy).toBeDefined();
    expect(copy!.source).toBe('user');

    await user.click(screen.getByRole('button', { name: 'Export PGN for London' }));
    const exportDialog = screen.getByRole('dialog', { name: 'Export London' });
    await user.click(within(exportDialog).getByRole('radio', { name: /up to beginner/i }));
    await user.click(within(exportDialog).getByRole('button', { name: 'Download PGN' }));
    expect(clickSpy).toHaveBeenCalled();

    clickSpy.mockRestore();
  });

  it('never offers to delete the only repertoire', () => {
    renderLibrary();
    expect(screen.getByRole('button', { name: 'Rename Pirc & KID' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^delete/i })).not.toBeInTheDocument();
  });

  it('offers to restore an edited opening, and confirms delete with lost counts', async () => {
    const user = userEvent.setup();
    const bundled = useStore.getState().repertoires['black-pirc-kid']!;
    useStore.getState().edit({ ...bundled, edited: true, name: 'Pirc & KID Custom' });

    const own = addLine(createRepertoire({ id: 'rep-del', name: 'French', color: 'black' }), 'root', ['e4', 'e6', 'd4', 'd5']).rep;
    useStore.getState().putRepertoire(own);
    useStore.getState().grade(own, own.rootId, 'good');

    renderLibrary();

    await user.click(screen.getByRole('button', { name: 'Restore original' }));
    const restoreDialog = screen.getByRole('dialog', { name: 'Restore original repertoire' });
    await user.click(within(restoreDialog).getByRole('button', { name: 'Restore original' }));
    await waitFor(() => {
      expect(useStore.getState().repertoires['black-pirc-kid']!.edited).toBeUndefined();
    });

    // Delete confirmation names what will be lost including progress.
    await user.click(screen.getByRole('button', { name: 'Delete French' }));
    const deleteDialog = screen.getByRole('dialog', { name: 'Delete repertoire' });
    expect(deleteDialog).toHaveTextContent('French');
    expect(deleteDialog).toHaveTextContent('4 moves and 1 line');
    expect(deleteDialog).toHaveTextContent('1 studied position of progress');

    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete repertoire' }));
    await waitFor(() => {
      expect(useStore.getState().repertoires['rep-del']).toBeUndefined();
    });
  });

  it('previews PGN import before saving and links to Learn and Explore', async () => {
    const user = userEvent.setup();
    const beforeCount = Object.keys(useStore.getState().repertoires).length;
    renderLibrary();

    const pgn = `[Event "Caro-Kann Study"]\n\n1. e4 c6 2. d4 d5 3. Nc3 (3. e5 Bf5) 3... dxe4 *`;
    fireEvent.change(screen.getByLabelText('PGN text'), { target: { value: pgn } });
    await user.click(screen.getByRole('button', { name: 'Preview import' }));

    expect(await screen.findByText('game found')).toBeInTheDocument();
    expect(screen.getByLabelText('Repertoire name')).toHaveValue('Caro-Kann Study');
    // Not saved until confirmed.
    expect(Object.keys(useStore.getState().repertoires).length).toBe(beforeCount);

    await user.click(screen.getByRole('button', { name: 'Import repertoire' }));

    expect(Object.keys(useStore.getState().repertoires).length).toBe(beforeCount + 1);
    expect(screen.getByRole('link', { name: 'Open Learn' })).toHaveAttribute('href', '/learn');
    expect(screen.getByRole('link', { name: 'Open Explore' })).toHaveAttribute('href', '/explore');
  });

  it('merges PGN into existing repertoire through store.edit with warnings and undo support', async () => {
    const user = userEvent.setup();
    const target = addLine(createRepertoire({ id: 'rep-merge', name: 'My e4', color: 'white' }), 'root', ['e4', 'e5']).rep;
    useStore.getState().putRepertoire(target);

    renderLibrary();

    const pgn = `[Event "New lines"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 *`;
    fireEvent.change(screen.getByLabelText('PGN text'), { target: { value: pgn } });
    await user.click(screen.getByRole('button', { name: 'Preview import' }));
    await screen.findByText('game found');

    // Switch destination to merge and choose My e4.
    await user.click(screen.getByRole('radio', { name: 'Merge into existing' }));
    await user.click(screen.getByRole('combobox', { name: 'Target repertoire' }));
    await user.click(screen.getByRole('option', { name: /^My e4/ }));

    expect(screen.getByText('3 new moves will be added to My e4.')).toBeInTheDocument();

    // Flip colour to trigger side mismatch warning.
    await user.click(screen.getByRole('radio', { name: 'Black' }));
    expect(screen.getByText(/this import is set to black, but my e4 is for white/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Merge moves' }));

    const merged = useStore.getState().repertoires['rep-merge']!;
    expect(Object.keys(merged.nodes).length - 1).toBe(5);
    // Saved via store.edit so undo restores the original 2-move repertoire.
    act(() => {
      useStore.getState().undo('rep-merge');
    });
    expect(Object.keys(useStore.getState().repertoires['rep-merge']!.nodes).length - 1).toBe(2);
  });

  it('can merge only annotations, keeps existing notes and recognises a repeat import', async () => {
    const user = userEvent.setup();
    const target = addLine(createRepertoire({ id: 'notes', name: 'Notes', color: 'white' }), 'root', ['e4', 'e5']).rep;
    useStore.getState().putRepertoire(target);
    renderLibrary();
    const preview = async () => {
      fireEvent.change(screen.getByLabelText('PGN text'), { target: { value: '{Introduction} 1.e4 $1 {Centre} e5 $14 {[%cal Gg1f3]} *' } });
      await user.click(screen.getByRole('button', { name: 'Preview import' }));
      await user.click(screen.getByRole('radio', { name: 'Merge into existing' }));
      await user.click(screen.getByRole('combobox', { name: 'Target repertoire' }));
      await user.click(screen.getByRole('option', { name: /^Notes/ }));
      return screen.getByRole('button', { name: 'Merge moves' });
    };
    const merge = await preview();
    expect(merge).toBeEnabled();
    await user.click(merge);
    expect(screen.getByRole('status')).toHaveTextContent('Added annotations to Notes');
    const nodes = Object.values(useStore.getState().repertoires.notes!.nodes);
    expect(nodes[0]?.comment).toBe('Introduction');
    expect(nodes.find(n => n.san === 'e4')).toMatchObject({ comment: 'Centre', nags: [1] });
    expect(nodes.find(n => n.san === 'e5')).toMatchObject({ nags: [14], shapes: { arrows: [{ from: 'g1', to: 'f3' }] } });
    expect(await preview()).toBeDisabled();
    act(() => useStore.getState().undo('notes'));
    expect(useStore.getState().repertoires.notes!.nodes.root!.comment).toBeUndefined();
  });

  it('warns when merging a PGN with a different starting position', async () => {
    const user = userEvent.setup();
    const target = createRepertoire({ id: 'rep-std', name: 'Standard', color: 'white' });
    useStore.getState().putRepertoire(target);

    renderLibrary();

    const customFenPgn = `[Event "Endgame"]\n[SetUp "1"]\n[FEN "8/8/8/4k3/8/8/4K3/4R3 w - - 0 1"]\n\n1. Kd3+ Kd5 *`;
    fireEvent.change(screen.getByLabelText('PGN text'), { target: { value: customFenPgn } });
    await user.click(screen.getByRole('button', { name: 'Preview import' }));
    await screen.findByText('game found');

    await user.click(screen.getByRole('radio', { name: 'Merge into existing' }));
    await user.click(screen.getByRole('combobox', { name: 'Target repertoire' }));
    await user.click(screen.getByRole('option', { name: /^Standard/ }));

    expect(screen.getByRole('alert')).toHaveTextContent(/starting position differs from standard/i);
    expect(screen.getByRole('button', { name: 'Merge moves' })).toBeDisabled();
  });

  it('handles empty, non-PGN, and partly broken PGN files with line numbers', async () => {
    const user = userEvent.setup();
    renderLibrary();

    // Empty input
    await user.click(screen.getByRole('button', { name: 'Preview import' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/nothing to read yet/i);

    // Non-PGN input
    fireEvent.change(screen.getByLabelText('PGN text'), { target: { value: 'hello world not chess' } });
    await user.click(screen.getByRole('button', { name: 'Preview import' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/no legal chess moves were found/i);

    // Partly broken PGN keeps legal moves and shows problem with line number.
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    const brokenPgn = `[Event "Broken"]\n\n1. e4 e5\n2. Nf3 INVALID 3. Bc4 *`;
    fireEvent.change(screen.getByLabelText('PGN text'), { target: { value: brokenPgn } });
    await user.click(screen.getByRole('button', { name: 'Preview import' }));

    expect(await screen.findByText('Problems found')).toBeInTheDocument();
    expect(screen.getByText(/line 4/i)).toBeInTheDocument();
    expect(screen.getByText(/INVALID/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import repertoire' })).toBeEnabled();
  });

  it('shows a clear error when restoring a bad backup file', async () => {
    const user = userEvent.setup();
    const { container } = renderLibrary();

    const input = container.querySelector('#backup-file-input') as HTMLInputElement;
    const badFile = new File(['{not valid json'], 'bad-backup.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [badFile] } });

    const dialog = await screen.findByRole('dialog', { name: 'Restore backup' });
    expect(dialog).toHaveTextContent('replaces what this browser holds');

    await user.click(within(dialog).getByRole('button', { name: 'Replace current data' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This file is not a Chess Theory backup.');
  });
});
