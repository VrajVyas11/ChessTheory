import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Repertoire } from '@/domain/types';
import { useStore } from '@/store';
import { nodeCardKey, type Cards } from '@/train';
import { chapter, learn, lineOf, make } from './fixture';
import { NEXT_MS } from './Session';
import Test from './Test';

vi.mock('@/analysis', () => ({ analyseOnce: () => Promise.resolve([]) }));
vi.mock('@/content', () => ({ BUNDLED_ID: 'bundled', isShipped: () => false, loadShipped: vi.fn() }));
vi.mock('@/board', async (real) => ({ ...await real<typeof import('@/board')>(), playSound: vi.fn() }));

const grade = vi.fn();
let visit = 0;
const open = (at: string, reps: Repertoire[], cards: Cards) => {
  useStore.setState({ ready: true, repertoires: Object.fromEntries(reps.map((r) => [r.id, r])), activeId: reps[0]!.id, cards, grade });
  const [pathname, search = ''] = at.split('?');
  // Each visit has a key of its own, as in the browser.
  return render(<StrictMode><MemoryRouter initialEntries={[{ pathname, search, key: `visit${visit++}` }]}><Test /></MemoryRouter></StrictMode>);
};
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const square = (name: string) => document.querySelector<HTMLElement>(`[data-square="${name}"]`)!;
const move = (uci: string) => { fireEvent.click(square(uci.slice(0, 2))); fireEvent.click(square(uci.slice(2, 4))); };
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const title = () => screen.getByRole('heading', { level: 2 }).textContent;

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); grade.mockClear(); });
afterEach(() => vi.useRealTimers());

const LINE = 'e4 d6 d4 Nf6';
const one = make('Pirc', 'black', LINE);
const keys = (rep: Repertoire) => grade.mock.calls.map(([r, id, g]) => [nodeCardKey(r, rep.nodes[id]!), g]);

describe('whole lines', () => {
  const start = async (rep: Repertoire = one, cards = learn(rep)) => {
    const view = open('/test', [rep], cards);
    fireEvent.click(screen.getByRole('radio', { name: 'Whole lines' }));
    press(/^Test me on/);
    await wait(700);
    return view;
  };

  it('plays the opponent and goes from right answers to a clean result', async () => {
    await start();
    expect(title()).toBe('White played 1.e4');
    move('d7d6');
    await wait(400);
    expect(title()).toBe('White played 2.d4');
    move('g8f6');
    expect(title()).toBe('Line finished without a mistake');
    expect(grade.mock.calls.map((c) => c[2])).toEqual(['good', 'good']);
    await wait(NEXT_MS);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 of 1 line without a mistake');
    expect(screen.queryByText(/missed/)).toBeNull();
  });

  it('shows the right move after a wrong one, plays it and goes on', async () => {
    await start();
    move('a7a6');
    await wait(0);
    expect(title()).toBe("a6 isn't the move");
    expect(screen.getByText(/^1…d6/)).toBeInTheDocument();
    // Nothing goes on by itself after a mistake.
    await wait(10_000);
    expect(title()).toBe("a6 isn't the move");
    press(/Go on/);
    await wait(700);
    expect(title()).toBe('White played 2.d4');
    move('g8f6');
    expect(title()).toBe('Line finished');
    expect(grade.mock.calls.map((c) => c[2])).toEqual(['again', 'good']);
    await wait(NEXT_MS);
    press(/See your results/);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('0 of 1 line without a mistake');
    expect(screen.getByText(/You found 1 of 2 moves. The one you missed comes back sooner/)).toBeInTheDocument();
    expect(screen.getByText('You played a6')).toBeInTheDocument();
  });

  it('grades a position once, however many lines go through it', async () => {
    const rep = make('Pirc', 'black', 'e4 d6 d4 Nf6', 'e4 d6 Nc3 e5');
    await start(rep);
    for (let line = 0; line < 2; line++) {
      move(line ? 'a7a6' : 'd7d6');
      await wait(0);
      if (line) press(/Go on/);
      await wait(700);
      move(title()!.includes('d4') ? 'g8f6' : 'e7e5');
      if (line) press(/See your results/);
      else await wait(NEXT_MS + 700);
    }
    const graded = keys(rep);
    expect(graded).toHaveLength(3);
    expect(new Set(graded.map(([k]) => k)).size).toBe(3);
    // Right the first time and wrong the second is still a missed position.
    expect(screen.getByText('The position you missed')).toBeInTheDocument();
  });

  it('lets a move from another line pass without counting it', async () => {
    const rep = make('Pirc', 'black', LINE, 'e4 c5 Nf3 d6');
    await start(rep, learn(rep, [lineOf(rep, LINE)]));
    move('c7c5');
    expect(title()).toBe('c5 is right in another line');
    expect(grade).not.toHaveBeenCalled();
    press('Try again');
    move('d7d6');
    expect(grade.mock.calls.map((c) => c[2])).toEqual(['good']);
  });
});

describe('single positions', () => {
  const start = async (rep: Repertoire = one, cards = learn(rep)) => {
    open('/test', [rep], cards);
    press(/^Test me on/);
    await wait(700);
  };

  it('asks every position, takes "I don\'t know" as a miss and asks the missed ones again without a new grade', async () => {
    await start();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 1 of 2');
    for (let i = 0; i < 2; i++) {
      if (title() === 'White played 1.e4') {
        press("I don't know");
        expect(title()).toBe('The move is 1…d6');
        press(i ? /See your results/ : /Next question/);
      } else {
        move('g8f6');
        expect(title()).toBe('2…Nf6 is right');
        await wait(NEXT_MS);
      }
      await wait(700);
    }
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 of 2 right');
    expect(screen.getByText("You didn't know it")).toBeInTheDocument();
    expect(grade.mock.calls.map((c) => c[2]).sort()).toEqual(['again', 'good']);
    grade.mockClear();
    press(/Test the missed ones again/);
    await wait(700);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 1 of 1');
    move('d7d6');
    await wait(NEXT_MS);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 of 1 right');
    expect(grade).not.toHaveBeenCalled();
    press(/New test/);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Test me');
  });

  it('waits when asked to, and keeps the results when it is ended early', async () => {
    await start();
    move(title() === 'White played 1.e4' ? 'd7d6' : 'g8f6');
    press('Pause');
    await wait(NEXT_MS * 3);
    expect(title()).toMatch(/is right$/);
    press(/Next question/);
    await wait(700);
    press(/End test/);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 of 1 right');
    expect(screen.getByText(/You ended the test after 1 of 2 questions/)).toBeInTheDocument();
  });

  it('does not call the answer of another repertoire wrong', async () => {
    const other = make('Sicilian', 'black', 'e4 c5');
    open('/test', [one, other], { ...learn(one), ...learn(other) });
    press(/^Test me on 3/);
    await wait(700);
    for (let i = 0; i < 3; i++) {
      if (title() !== 'White played 1.e4') { move('g8f6'); await wait(NEXT_MS + 700); continue; }
      const pirc = !!screen.queryByText('Pirc');
      move(pirc ? 'c7c5' : 'd7d6');
      expect(title()).toBe(`${pirc ? 'c5' : 'd6'} is right in another line`);
      press('Try again');
      move(pirc ? 'd7d6' : 'c7c5');
      await wait(NEXT_MS + 700);
    }
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('3 of 3 right');
  });

  it('goes back to the choice when nothing was answered', async () => {
    await start();
    press(/End test/);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Test me');
    expect(grade).not.toHaveBeenCalled();
  });
});

describe('choosing', () => {
  const two = chapter(chapter(make('Mine', 'black', 'e4 d6 d4 Nf6', 'd4 Nf6 c4 g6'), 'Pirc', 'e4'), 'Indian', 'd4');

  it('says so when nothing is finished, and offers a line to learn', () => {
    open('/test', [one], {});
    expect(screen.getByText(/no finished lines yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Learn a line/ })).toHaveAttribute('href', expect.stringContaining('/train?mode=learn'));
  });

  it('offers the wider test when only the asked part has nothing', () => {
    open('/test?chapter=Indian', [two], learn(two, [lineOf(two, 'e4 d6 d4 Nf6')]));
    expect(screen.getByText(/not finished a line in Indian yet. You have finished 1 line elsewhere/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Test the line you have finished' })).toHaveAttribute('href', '/test?all=1');
  });

  it('does not take the moves before a chapter for the chapter', () => {
    const rep = chapter(chapter(make('Mine', 'black', 'e4 d6 d4 Nf6 Nc3 g6', 'e4 d6 d4 Nf6 Bd3 e5'), 'Main', 'e4 d6 d4 Nf6 Nc3'), 'Side', 'e4 d6 d4 Nf6 Bd3');
    open('/test?chapter=Side', [rep], learn(rep, [lineOf(rep, 'e4 d6 d4 Nf6 Nc3 g6')]));
    expect(screen.getByText(/not finished a line in Side yet/)).toBeInTheDocument();
  });

  it('opens on the part in the address and can be widened', () => {
    open('/test?chapter=Pirc', [two], learn(two));
    expect(screen.getByRole('button', { name: /Test me on 2 positions/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('combobox', { name: /Part/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Everything in Mine' }));
    expect(screen.getByRole('button', { name: /Test me on 4 positions/ })).toBeInTheDocument();
  });

  it('opens on a branch and names it', () => {
    const node = lineOf(two, 'd4 Nf6 c4 g6').nodeIds[2]!;
    open(`/test?node=${node}`, [two], learn(two));
    expect(screen.getByText('Only the lines after 2.c4')).toBeInTheDocument();
    press('Test everything in Mine');
    expect(screen.getByRole('button', { name: /Test me on 4 positions/ })).toBeInTheDocument();
  });

  it('starts with the last choice', () => {
    localStorage.setItem('chess-theory:test', JSON.stringify({ scope: { rep: 'Mine', chapter: 'Indian' }, kind: 'lines', count: { positions: 10, lines: 5 } }));
    open('/test', [two], learn(two));
    expect(screen.getByRole('button', { name: /Test me on 1 line/ })).toBeInTheDocument();
  });
});
