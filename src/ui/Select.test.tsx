import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { Select } from './Select';

const options = [
  { value: 'a', label: 'All chapters' }, { value: 'c', label: 'Classical', group: 'Pirc' },
  { value: 'u', label: 'Austrian Attack', group: 'Pirc' }, { value: 'f', label: 'Four Pawns', group: "King's Indian" },
];

function setup() {
  const changed = vi.fn(), outer = vi.fn();
  function Page() {
    const [value, setValue] = useState('a');
    return <div onKeyDown={outer}><Select label="Chapter" value={value} options={options} onChange={(v) => { changed(v); setValue(v); }} /><button>Next</button></div>;
  }
  render(<Page />);
  return { changed, outer, box: screen.getByRole('combobox', { name: 'Chapter' }), user: userEvent.setup() };
}
const activeText = (box: HTMLElement) => document.getElementById(box.getAttribute('aria-activedescendant')!)?.textContent;

it('opens, groups the options, picks with the mouse and closes', async () => {
  const { box, user, changed } = setup();
  expect(screen.queryByRole('listbox')).toBeNull();
  await user.click(box);
  expect(screen.getAllByRole('option')).toHaveLength(4);
  expect(screen.getAllByText('Pirc')).toHaveLength(1);
  expect(screen.getByRole('option', { name: 'All chapters' })).toHaveAttribute('aria-selected', 'true');
  await user.click(screen.getByRole('option', { name: 'Four Pawns' }));
  expect(changed).toHaveBeenCalledExactlyOnceWith('f');
  expect(box).toHaveTextContent('Four Pawns');
  expect(screen.queryByRole('listbox')).toBeNull();
});

it('works from the keyboard and keeps its keys to itself', async () => {
  const { box, user, changed, outer } = setup();
  await user.tab();
  expect(box).toHaveFocus();
  await user.keyboard('{ArrowDown}');
  expect(activeText(box)).toBe('All chapters');
  await user.keyboard('{End}{ArrowDown}{ArrowUp}{Enter}');
  expect(changed).toHaveBeenLastCalledWith('u');
  await user.keyboard('fo');
  expect(activeText(box)).toBe('Four Pawns');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(changed).toHaveBeenCalledTimes(1);
  expect(outer).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'ArrowDown' }));
  expect(box).toHaveFocus();
});

it('closes when you click elsewhere or tab away', async () => {
  const { box, user, changed } = setup();
  await user.click(box);
  await user.click(document.body);
  expect(screen.queryByRole('listbox')).toBeNull();
  await user.click(box);
  await user.tab();
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
  expect(changed).not.toHaveBeenCalled();
});
