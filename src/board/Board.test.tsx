import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { play, START_FEN } from '@/domain/chess';
import type { Color, Shapes, Square } from '@/domain/types';
import { Board, MiniBoard, playSound, setSoundEnabled, type BoardProps } from './index';

/** Lays the board out as 800 by 800 at the origin, which jsdom cannot do itself. */
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    { left: 0, top: 0, x: 0, y: 0, width: 800, height: 800, right: 800, bottom: 800, toJSON() {} });
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

const cell = (name: string) => screen.getByRole('gridcell', { name });
const at = (sq: Square, o: Color = 'white') => {
  const f = sq.charCodeAt(0) - 97, r = Number(sq[1]) - 1;
  return { clientX: (o === 'white' ? f : 7 - f) * 100 + 50, clientY: (o === 'white' ? 7 - r : r) * 100 + 50 };
};
const base = { pointerId: 1, isPrimary: true, pointerType: 'mouse' };
const grid = () => screen.getByRole('grid');
const press = (sq: Square, o?: Color, button = 0) => fireEvent.pointerDown(grid(), { ...base, ...at(sq, o), button, buttons: button === 2 ? 2 : 1 });
const moveTo = (sq: Square, o?: Color, buttons = 1) => fireEvent.pointerMove(grid(), { ...base, ...at(sq, o), buttons });
const release = (sq: Square, o?: Color, button = 0) => fireEvent.pointerUp(grid(), { ...base, ...at(sq, o), button });
const click = (sq: Square, o?: Color) => { press(sq, o); release(sq, o); };
const drag = (from: Square, to: Square, o?: Color) => { press(from, o); moveTo(to, o); release(to, o); };
const draw = (from: Square, to: Square) => { press(from, 'white', 2); moveTo(to, 'white', 2); release(to, 'white', 2); };
const shownAt = (home: Square) => document.querySelector(`[data-at="${home}"]`)?.getAttribute('data-shown');
const PROMOTION = '3r1k2/2P5/8/8/8/8/5K2/8 w - - 0 1';

/** A parent that accepts every move. */
function Game({ start = START_FEN, onMove, ...rest }: Partial<BoardProps> & { start?: string }) {
  const [fen, setFen] = useState(start);
  return <Board {...rest} fen={fen} movable={rest.movable ?? 'both'} onMove={(u) => { onMove?.(u); setFen(play(fen, u)!.fen); }} />;
}

describe('moving', () => {
  it('plays a move with two clicks and announces it', () => {
    const onMove = vi.fn();
    render(<Game onMove={onMove} />);
    click('e2');
    expect(cell('e2, white pawn')).toHaveAttribute('aria-selected', 'true');
    expect(document.querySelectorAll('[data-target]')).toHaveLength(2);
    click('e4');
    expect(onMove.mock.calls).toEqual([['e2e4']]);
    expect(cell('e4, white pawn')).toBeInTheDocument();
    expect(cell('e2')).toBeInTheDocument();
    expect(screen.getByText('White pawn e2 to e4.')).toHaveAttribute('aria-live', 'polite');
  });

  it('tells check and checkmate apart', () => {
    const { rerender } = render(<Board fen="4k3/8/4K3/8/8/8/8/R7 w - - 0 1" />);
    rerender(<Board fen="R3k3/8/4K3/8/8/8/8/8 b - - 1 1" />);
    expect(screen.getByText('White rook a1 to a8. Checkmate.')).toBeInTheDocument();
    rerender(<Board key="other" fen="4k3/8/8/4K3/8/8/8/R7 w - - 0 1" />);
    rerender(<Board key="other" fen="R3k3/8/8/4K3/8/8/8/8 b - - 1 1" />);
    expect(screen.getByText('White rook a1 to a8. Check.')).toBeInTheDocument();
  });

  it('works with real user clicks and with clicks from assistive technology', async () => {
    const onMove = vi.fn();
    vi.restoreAllMocks(); // no layout: the square comes from the element clicked
    render(<Game onMove={onMove} />);
    await userEvent.click(cell('e2, white pawn'));
    await userEvent.click(cell('e4'));
    fireEvent.click(cell('e7, black pawn'));
    fireEvent.click(cell('e5'));
    expect(onMove.mock.calls).toEqual([['e2e4'], ['e7e5']]);
  });

  it('plays a move by dragging', () => {
    const onMove = vi.fn();
    render(<Game onMove={onMove} />);
    press('g1');
    moveTo('f3');
    expect(document.querySelector('[data-at="g1"]')).toHaveAttribute('data-dragging', 'mouse');
    expect(cell('f3')).toHaveAttribute('data-over');
    release('f3');
    expect(onMove.mock.calls).toEqual([['g1f3']]);
    expect(document.querySelector('[data-dragging], [data-over], [data-snap]')).toBeNull();
    expect(shownAt('f3')).toBe('f3');
  });

  it('ignores an illegal target and a drop outside the board', () => {
    const onMove = vi.fn();
    render(<Game onMove={onMove} />);
    drag('e2', 'e5');
    click('e2');
    click('e6');
    press('e2');
    fireEvent.pointerMove(grid(), { ...base, clientX: 900, clientY: 50, buttons: 1 });
    fireEvent.pointerUp(grid(), { ...base, clientX: 900, clientY: 50 });
    expect(onMove).not.toHaveBeenCalled();
    expect(shownAt('e2')).toBe('e2');
    expect(document.querySelector('[data-selected]')).toBeNull();
  });

  it('puts the piece back when the parent keeps the position', () => {
    vi.useFakeTimers();
    const onMove = vi.fn();
    render(<Board fen={START_FEN} movable="white" onMove={onMove} />);
    drag('e2', 'e4');
    expect(onMove).toHaveBeenCalledWith('e2e4');
    expect(shownAt('e2')).toBe('e4');
    act(() => { vi.advanceTimersByTime(300); });
    expect(shownAt('e2')).toBe('e2');
  });

  it('cancels a drag with Escape', () => {
    const onMove = vi.fn();
    render(<Game onMove={onMove} />);
    press('e2');
    moveTo('e4');
    fireEvent.keyDown(window, { key: 'Escape' });
    release('e4');
    expect(onMove).not.toHaveBeenCalled();
    expect(document.querySelector('[data-dragging], [data-selected]')).toBeNull();
  });

  it('does nothing when it is view only or the other side is to move', () => {
    const onMove = vi.fn();
    const { rerender } = render(<Board fen={START_FEN} onMove={onMove} />);
    click('e2'); click('e4'); drag('e2', 'e4');
    rerender(<Board fen={START_FEN} movable="black" onMove={onMove} />);
    click('e2'); click('e4'); drag('e7', 'e5');
    expect(onMove).not.toHaveBeenCalled();
    expect(document.querySelector('[data-movable], [data-selected]')).toBeNull();
  });
});

describe('promotion', () => {
  it('asks for a piece, then plays the move', async () => {
    const onMove = vi.fn();
    render(<Game start={PROMOTION} onMove={onMove} />);
    drag('c7', 'd8');
    expect(onMove).not.toHaveBeenCalled();
    expect(shownAt('c7')).toBe('d8');
    const picker = screen.getByRole('dialog', { name: 'Promote to' });
    expect(within(picker).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['queen', 'knight', 'rook', 'bishop']);
    await userEvent.click(within(picker).getByRole('button', { name: 'knight' }));
    expect(onMove.mock.calls).toEqual([['c7d8n']]);
    expect(cell('d8, white knight')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('cancels with Escape', () => {
    const onMove = vi.fn();
    render(<Game start={PROMOTION} onMove={onMove} />);
    click('c7'); click('c8');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(shownAt('c7')).toBe('c7');
    expect(onMove).not.toHaveBeenCalled();
  });
});

describe('keyboard', () => {
  it('moves the cursor, picks a piece up and drops it', async () => {
    const onMove = vi.fn();
    render(<Game onMove={onMove} />);
    await userEvent.tab();
    expect(cell('e2, white pawn')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}{ArrowDown}{ArrowRight}');
    expect(cell('g1, white knight')).toHaveFocus();
    await userEvent.keyboard('{Enter}{ArrowUp}{ArrowUp}{ArrowLeft} ');
    expect(onMove.mock.calls).toEqual([['g1f3']]);
    expect(cell('f3, white knight')).toHaveFocus();
  });

  it('keeps the cursor on the board and follows the orientation', async () => {
    render(<Game orientation="black" />);
    await userEvent.tab();
    expect(cell('e7, black pawn')).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowLeft}');
    expect(cell('f8, black bishop')).toHaveFocus();
  });

  it('chooses a promotion and returns to the board', async () => {
    const onMove = vi.fn();
    render(<Game start={PROMOTION} onMove={onMove} />);
    act(() => cell('c7, white pawn').focus());
    await userEvent.keyboard('{Enter}{ArrowUp}{Enter}');
    expect(screen.getByRole('button', { name: 'queen' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(onMove.mock.calls).toEqual([['c7c8n']]);
    expect(cell('c8, white knight')).toHaveFocus();
  });
});

describe('orientation', () => {
  it('turns squares, coordinates and dragging around', () => {
    const onMove = vi.fn();
    render(<Game orientation="black" onMove={onMove} />);
    const cells = screen.getAllByRole('gridcell');
    expect(cells[0]).toHaveAttribute('data-square', 'h1');
    expect(cells[0]).toHaveTextContent('1');
    expect(cells[63]).toHaveTextContent('a');
    drag('e2', 'e4', 'black');
    expect(onMove).toHaveBeenCalledWith('e2e4');
  });

  it('can hide coordinates', () => {
    render(<Board fen={START_FEN} coordinates={false} />);
    expect(grid()).toHaveTextContent('');
  });
});

describe('drawing', () => {
  function Sketch({ onChange }: { onChange?: (s: Shapes) => void }) {
    const [shapes, setShapes] = useState<Shapes>({ arrows: [], marks: [] });
    return <Board fen={START_FEN} userShapes={shapes} onUserShapesChange={(s) => { onChange?.(s); setShapes(s); }} />;
  }
  const arrows = () => [...document.querySelectorAll('[data-arrow]')].map((e) => e.getAttribute('data-arrow'));
  const marks = () => [...document.querySelectorAll('[data-mark]')].map((e) => e.getAttribute('data-mark'));

  it('draws arrows and marks, and removes one drawn twice', () => {
    render(<Sketch />);
    draw('g1', 'f3');
    draw('e2', 'e4');
    draw('d5', 'd5');
    expect(arrows().sort()).toEqual(['e2e4', 'g1f3']);
    expect(marks()).toEqual(['d5']);
    draw('g1', 'f3');
    draw('d5', 'd5');
    expect(arrows()).toEqual(['e2e4']);
    expect(marks()).toEqual([]);
  });

  it('previews the arrow while the button is down and drops it outside the board', () => {
    const onChange = vi.fn();
    render(<Sketch onChange={onChange} />);
    press('b1', 'white', 2);
    moveTo('c3', 'white', 2);
    expect(arrows()).toEqual(['b1c3']);
    fireEvent.pointerUp(grid(), { ...base, clientX: -20, clientY: 20, button: 2 });
    expect(arrows()).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('clears the drawing on a left click', () => {
    render(<Sketch />);
    draw('e2', 'e4');
    click('a5');
    expect(arrows()).toEqual([]);
  });

  it('takes over the context menu only when drawing is on', () => {
    const { unmount } = render(<Sketch />);
    expect(fireEvent.contextMenu(grid())).toBe(false);
    unmount();
    render(<Board fen={START_FEN} />);
    expect(fireEvent.contextMenu(grid())).toBe(true);
    draw('e2', 'e4');
    expect(arrows()).toEqual([]);
  });

  it('leaves the pieces alone when shapes change', () => {
    const { rerender } = render(<Board fen={START_FEN} />);
    const layer = document.querySelector('[data-at="e2"]')!.parentElement!;
    const seen = vi.fn();
    const watch = new MutationObserver(seen);
    watch.observe(layer, { subtree: true, childList: true, attributes: true });
    rerender(<Board fen={START_FEN} shapes={{ arrows: [{ from: 'e2', to: 'e4', tone: 'plan' }], marks: [{ square: 'e4', tone: 'good' }] }} />);
    expect(arrows()).toEqual(['e2e4']);
    expect(watch.takeRecords()).toEqual([]);
    watch.disconnect();
  });
});

describe('highlights', () => {
  it('shows the last move, the checked king and the feedback badge', () => {
    render(<Board fen="rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3" lastMove={{ from: 'd8', to: 'h4' }} feedback={{ square: 'h4', tone: 'bad' }} />);
    expect([...document.querySelectorAll('[data-last]')].map((e) => e.getAttribute('data-square'))).toEqual(['d8', 'h4']);
    expect(cell('e1, white king')).toHaveAttribute('data-check');
    expect(screen.getByRole('img', { name: 'Wrong move' })).toBeInTheDocument();
  });

  it('renders an invalid FEN without crashing', () => {
    render(<Board fen="not a position" movable="both" />);
    expect(screen.getAllByRole('gridcell')).toHaveLength(64);
  });
});

describe('MiniBoard', () => {
  it('is one labelled picture', () => {
    render(<MiniBoard fen={START_FEN} label="Start" shapes={{ arrows: [{ from: 'e2', to: 'e4', tone: 'plan' }], marks: [] }} lastMove={{ from: 'e2', to: 'e4' }} />);
    const img = screen.getByRole('img', { name: 'Start' });
    expect(img.querySelectorAll('image')).toHaveLength(32);
    expect(img.querySelectorAll('[data-arrow]')).toHaveLength(1);
  });
});

describe('playSound', () => {
  it('stays silent without audio support, and when audio fails', () => {
    expect(() => playSound('move')).not.toThrow();
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no device'); } });
    expect(() => playSound('done')).not.toThrow();
    setSoundEnabled(false);
    expect(() => playSound('bad')).not.toThrow();
    setSoundEnabled(true);
    vi.unstubAllGlobals();
  });
});
