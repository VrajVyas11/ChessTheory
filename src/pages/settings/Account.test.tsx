import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import * as account from '@/sync';
import { Account } from './Account';

vi.mock('@/sync', async (original) => ({ ...(await original<typeof account>()), login: vi.fn(async () => undefined), logout: vi.fn(async () => true), sync: vi.fn(), answer: vi.fn(async () => undefined), deleteAccount: vi.fn(async () => undefined) }));
const show = (state: Partial<ReturnType<typeof account.useAccount.getState>>) => {
  account.useAccount.setState({ status: 'out', email: '', phase: 'idle', at: null, message: null, ...state });
  render(<MemoryRouter><Account /></MemoryRouter>);
};
const press = (name: string) => fireEvent.click(screen.getAllByRole('button', { name, hidden: true }).at(-1)!);
beforeEach(() => { vi.clearAllMocks(); });

it('offers the login without asking for it', () => {
  show({});
  expect(screen.getByText(/You don’t need to/)).toBeInTheDocument();
  press('Continue with Google');
  expect(account.login).toHaveBeenCalledOnce();
});

it('keeps the progress when logging out, unless it is told to remove it', async () => {
  show({ status: 'in', email: 'a@b.c' });
  press('Log out');
  press('Keep it and log out');
  await waitFor(() => expect(account.logout).toHaveBeenCalledWith(false));
});

it('says so when the progress couldn’t be sent, and removes nothing', async () => {
  vi.mocked(account.logout).mockResolvedValue(false);
  show({ status: 'in', email: 'a@b.c' });
  press('Log out');
  press('Remove it and log out');
  expect(await screen.findByRole('alert', { hidden: true })).toHaveTextContent('nothing was removed');
});

it('asks before it deletes the account', async () => {
  show({ status: 'in', email: 'a@b.c' });
  press('Delete account');
  expect(account.deleteAccount).not.toHaveBeenCalled();
  press('Delete account');
  await waitFor(() => expect(account.deleteAccount).toHaveBeenCalledOnce());
});

it('asks what to do with the progress of another account', async () => {
  show({ status: 'ask', email: 'a@b.c' });
  press('Add it to this account');
  await waitFor(() => expect(account.answer).toHaveBeenCalledWith(true));
});
