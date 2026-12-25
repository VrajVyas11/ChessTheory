import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useStore } from '@/store';
import { CoachSays } from './CoachSays';
import * as speech from './speech';
import type { Moment } from './voice';

vi.mock('./speech', () => ({ sayNow: vi.fn(), stopTalking: vi.fn(), useReadAloud: vi.fn() }));
const line = () => vi.mocked(speech.useReadAloud).mock.lastCall![0];
let n = 0;
const at = (situation: Moment['situation']): Moment => ({ situation, key: `panel ${n++}` });

beforeEach(() => {
  vi.clearAllMocks();
  act(() => useStore.getState().updateSettings({ coach: 'clara', speak: false }));
});

it('changes the coach without leaving the page, and its keys stay inside', () => {
  const key = vi.fn();
  addEventListener('keydown', key);
  render(<CoachSays>Hello</CoachSays>);
  fireEvent.click(screen.getByRole('button', { name: 'Coach: Clara' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Anubis', hidden: true }));
  expect(useStore.getState().settings.coach).toBe('anubis');
  fireEvent.click(screen.getByRole('button', { name: 'Hear Odin', hidden: true }));
  expect(speech.sayNow).toHaveBeenLastCalledWith(expect.stringMatching(/^odin\/hello-\d$/));
  fireEvent.keyDown(screen.getByRole('button', { name: 'Close', hidden: true }), { key: 'h' });
  expect(key).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
  expect(screen.getByRole('button', { name: 'Coach: Anubis' })).toHaveFocus();
  removeEventListener('keydown', key);
});

it('says the line of the moment, and lets a quiet question pass without cutting it off', () => {
  const blunder = at('my-blunder');
  const view = render(<CoachSays moment={blunder}>1</CoachSays>);
  const said = line();
  expect(said).toMatch(/^clara\/my-blunder-\d$/);
  view.rerender(<CoachSays moment={blunder}>2</CoachSays>);
  expect(line()).toBe(said);
  view.rerender(<CoachSays moment={at('ask')}>3</CoachSays>);
  expect(line()).toBe(said);
  view.rerender(<CoachSays>4</CoachSays>);
  expect(line()).toBe(said);
  view.rerender(<CoachSays moment={null}>5</CoachSays>);
  expect(line()).toBeNull();
});

it('has a switch for the voice, which speaks at once', () => {
  render(<CoachSays moment={null}>Hello</CoachSays>);
  const button = screen.getByRole('button', { name: 'Voice' });
  expect(button).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(button);
  expect(useStore.getState().settings.speak).toBe(true);
  expect(button).toHaveAttribute('aria-pressed', 'true');
  expect(speech.sayNow).toHaveBeenCalledWith(expect.stringMatching(/^clara\/hello-\d$/));
  fireEvent.click(button);
  expect(speech.stopTalking).toHaveBeenCalled();
  expect(useStore.getState().settings.speak).toBe(false);
});
