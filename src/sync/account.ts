import type { GoTrueClient, User } from '@supabase/auth-js';
import Dexie from 'dexie';
import { create } from 'zustand';
import { useStore } from '@/store';
import { db } from '@/store/db';
import { tell } from '@/store/tabs';
import { PUBLIC_KEY, URL_BASE } from './config';
import { begin, exchange, forget, readState, type Item, type Remote } from './exchange';

/**
 * The optional login. Without one nothing here runs, and nothing is sent. The browser stays the place where everything is
 * saved: a sync only brings it together with the copy in the account, so the app works the same without a connection.
 */
interface AccountState {
  /** 'ask': this browser holds the progress of another account, see `answer`. */
  status: 'out' | 'opening' | 'ask' | 'in';
  email: string;
  phase: 'idle' | 'busy' | 'offline' | 'failed';
  /** When the last sync got through. */
  at: number | null;
  /** What went wrong, in words. */
  message: string | null;
}
export const useAccount = create<AccountState>()(() => ({ status: 'out', email: '', phase: 'idle', at: null, message: null }));
const show = useAccount.setState;

const LOGIN = 'chess-theory:login';
const WAIT = 4_000, LONGEST_WAIT = 30_000, LOOK_AGAIN = 60_000;
const PERSONAL = ['chess-theory:review', 'chess-theory.lichessToken'];

class ServerError extends Error { constructor(message: string, readonly code: string) { super(message); } }

let client: Promise<GoTrueClient> | null = null;
/** Only loaded for people who log in. */
const auth = (): Promise<GoTrueClient> => (client ??= import('@supabase/auth-js').then(({ AuthClient }) => new AuthClient({
  url: `${URL_BASE}/auth/v1`, headers: { apikey: PUBLIC_KEY }, storageKey: LOGIN, flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true,
})).catch((e: unknown) => { client = null; throw e; }));

const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
/** Whose login is kept here. Without a connection it can't be renewed, but it is still good. */
function keptUser(): User | null {
  try { return (JSON.parse(stored(LOGIN) ?? 'null') as { user?: User } | null)?.user ?? null; } catch { return null; }
}
const back = () => new URLSearchParams(location.search);
/** Coming back from Google, with a code or with what went wrong. */
const returning = () => location.pathname === '/settings' && !!stored(`${LOGIN}-code-verifier`) && (back().has('code') || back().has('error'));

async function call<T>(name: string, args: object = {}): Promise<T> {
  const { data } = await (await auth()).getSession();
  if (!data.session) throw keptUser() ? new TypeError('No connection') : new ServerError('You have been logged out. Log in again to keep syncing.', 'login');
  const answer = await fetch(`${URL_BASE}/rest/v1/rpc/${name}`, {
    method: 'POST', body: JSON.stringify(args), signal: AbortSignal.timeout(30_000),
    headers: { apikey: PUBLIC_KEY, Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
  });
  if (answer.ok) return (answer.status === 204 ? null : await answer.json()) as T;
  const { code } = await answer.json().catch(() => ({})) as { code?: string };
  if (answer.status === 401) throw new ServerError('You have been logged out. Log in again to keep syncing.', 'login');
  // The account was deleted on another device, but this login hasn't run out yet.
  if (code === '23503') throw new ServerError('This account has been deleted. Your progress is still on this device.', 'login');
  if (code === '54000') throw new ServerError('Your account is full, so new progress stays on this device.', 'full');
  throw new ServerError('Syncing isn’t available right now. Your progress is safe on this device and is sent later.', 'server');
}
const remote: Remote = {
  pull: (since) => call('sync_pull', { since }),
  push: (seen, items: Item[]) => call('sync_push', { seen, items }),
};

let running: Promise<boolean> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let waitingSince = 0, failures = 0;

/** Syncs now. False when it didn't get through. Several calls share one sync, and only one tab does it at a time. */
export function sync(): Promise<boolean> {
  return (running ??= run().finally(() => { running = null; }));
}
async function run(): Promise<boolean> {
  if (useAccount.getState().status !== 'in') return false;
  clearTimeout(timer);
  timer = undefined;
  if (!navigator.onLine) { show({ phase: 'offline' }); return false; }
  show({ phase: 'busy' });
  try {
    await (navigator.locks ? navigator.locks.request('chess-theory:sync', () => exchange(remote)) : exchange(remote));
    failures = 0;
    show({ phase: 'idle', at: Date.now(), message: null });
    return true;
  } catch (e) {
    if (e instanceof ServerError && e.code === 'login') { show({ status: 'out', phase: 'idle', message: e.message }); return false; }
    // A connection that broke off isn't worth a warning.
    const lost = e instanceof TypeError || (e instanceof DOMException && /Timeout|Abort/.test(e.name));
    show(lost ? { phase: 'offline' } : { phase: 'failed', message: e instanceof Error ? e.message : 'Syncing failed.' });
    failures++;
    later(Math.min(LONGEST_WAIT * 2 ** (failures - 1), 30 * 60_000));
    return false;
  }
}
function later(wait: number) {
  clearTimeout(timer);
  timer = setTimeout(() => { void sync(); }, wait);
}
/** Something was saved. Waits a little, so that a session of training isn't sent move by move. */
function changed() {
  if (useAccount.getState().status !== 'in' || failures) return;
  const now = Date.now();
  if (!timer) waitingSince = now;
  later(Math.max(0, Math.min(WAIT, waitingSince + LONGEST_WAIT - now)));
}

let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  const ours = /^idb:\/\/chess-theory\/(repertoires|cards|saved|days|kv|accounts|games)\//;
  Dexie.on('storagemutated', (parts) => {
    // The page in front does it. While a sync is running, what it writes itself doesn't count, but what the player does may.
    if (document.visibilityState === 'visible' && Object.keys(parts).some((part) => ours.test(part))) changed();
  });
  addEventListener('online', () => { failures = 0; void sync(); });
  /** Another device may have done something since. */
  const look = () => { if (document.visibilityState === 'visible' && !timer && Date.now() - (useAccount.getState().at ?? 0) >= LOOK_AGAIN) void sync(); };
  setInterval(look, LOOK_AGAIN / 4);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { if (timer && !failures) void sync(); }
    // Coming back often means coming from the other device, so this doesn't wait.
    else if (!running && Date.now() - (useAccount.getState().at ?? 0) > 5_000) void sync();
  });
}

const hasWork = async () => (await Promise.all([db.cards.count(), db.repertoires.count(), db.days.count(), db.saved.count(), db.accounts.count()])).some(Boolean);

/** Goes on with a login from before, or finishes one that has just been made. Does nothing for everybody else. */
export async function resume(): Promise<void> {
  if (useAccount.getState().status !== 'out' || !(stored(LOGIN) || returning())) return;
  const failed = returning() && !back().has('code');
  if (failed) {
    history.replaceState(history.state, '', location.pathname);
    show({ message: 'The login was cancelled. Nothing has changed.' });
    if (!stored(LOGIN)) return;
  }
  const fresh = returning();
  show({ status: 'opening' });
  try {
    const { data } = await (await auth()).getSession();
    const user = data.session?.user ?? keptUser();
    if (!user) { show({ status: 'out', message: fresh ? 'The login didn’t work. Try again.' : 'You have been logged out. Log in again to keep syncing.' }); return; }
    show({ email: user.email ?? '' });
    const state = await readState();
    if (state && state.user !== user.id && await hasWork()) { show({ status: 'ask' }); return; }
    if (state?.user !== user.id) await begin(user.id);
    open();
  } catch {
    // Without a connection the login library may not load. The login itself is still there.
    show({ status: 'out', message: fresh ? 'The login didn’t work. Check your connection and try again.' : null });
  }
}
function open() {
  show({ status: 'in', message: null });
  watch();
  void sync();
}

/** Leads to Google and back to Settings. */
export async function login(): Promise<void> {
  show({ status: 'opening', message: null });
  try {
    const { error } = await (await auth()).signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/settings`, queryParams: { prompt: 'select_account' } } });
    if (error) throw error;
  } catch {
    show({ status: 'out', message: 'The login page couldn’t be reached. Check your connection and try again.' });
  }
}
/** The way back from Google can lead to a page the browser had kept, which would still say that it is opening. */
if (typeof window !== 'undefined') window.addEventListener('pageshow', (e) => { if (e.persisted && useAccount.getState().status === 'opening') show({ status: 'out' }); });

/** What to do with the progress of another account in this browser: add it to this one, or put this one's in its place. */
export async function answer(add: boolean): Promise<void> {
  const { data } = await (await auth()).getSession();
  if (!data.session) { show({ status: 'out', message: 'You have been logged out. Log in again to keep syncing.' }); return; }
  if (!add) await clear();
  await begin(data.session.user.id);
  if (!add) await useStore.getState().hydrate();
  open();
}

async function clear() {
  await db.transaction('rw', db.tables, async () => { await Promise.all(db.tables.map((t) => t.clear())); });
  try { PERSONAL.forEach((key) => localStorage.removeItem(key)); } catch { /* Nothing was kept there either. */ }
}

/** Logs this browser out. False when `remove` was asked for but the latest progress couldn't be sent, so nothing was removed. */
export async function logout(remove: boolean): Promise<boolean> {
  await running;
  const sent = await sync();
  if (remove && !sent) return false;
  clearTimeout(timer);
  timer = undefined;
  await (await auth()).signOut({ scope: 'local' }).catch(() => undefined);
  try { localStorage.removeItem(LOGIN); } catch { /* It is gone already. */ }
  show({ status: 'out', email: '', phase: 'idle', at: null, message: null });
  if (remove) {
    await clear();
    tell({ kind: 'restored' });
    location.reload();
  }
  return true;
}

/** Deletes the account with everything in it. The progress in this browser stays. */
export async function deleteAccount(): Promise<void> {
  await running;
  await call('delete_account');
  clearTimeout(timer);
  timer = undefined;
  await forget();
  await (await auth()).signOut({ scope: 'local' }).catch(() => undefined);
  try { localStorage.removeItem(LOGIN); } catch { /* It is gone already. */ }
  show({ status: 'out', email: '', phase: 'idle', at: null, message: 'Your account and everything in it have been deleted. Your progress is still on this device.' });
}
