import { expect, it, vi } from 'vitest';
import { keepEarly } from './early';

it('does again what was pressed and typed before the app had started', () => {
  const page = '<button aria-label="Add the Italian Game">Add</button><button aria-label="Add the Scotch">Add</button><input aria-label="Search openings">';
  const root = document.createElement('div');
  document.body.append(root);
  root.innerHTML = page;
  Object.assign(window, { pressedEarly: root.querySelectorAll('button')[1] });
  root.querySelector('input')!.value = 'sco';
  root.querySelector('input')!.focus();

  const redo = keepEarly(root);
  root.innerHTML = page;
  const pressed = vi.fn(), typed = vi.fn();
  root.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => pressed(b.getAttribute('aria-label'))));
  root.querySelector('input')!.addEventListener('input', (e) => typed((e.target as HTMLInputElement).value));
  redo();
  expect(pressed.mock.calls).toEqual([['Add the Scotch']]);
  expect(typed).toHaveBeenCalledWith('sco');
  expect(root.querySelector('input')).toHaveFocus();
});
