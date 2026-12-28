/**
 * Counts visits with Google Analytics: where people come from and which pages help them. Nothing of the visitor's own work
 * is sent: no usernames, no games, no positions. Google's script only loads once it may, see `allowed`.
 */
import { useSyncExternalStore } from 'react';

/** The property on analytics.google.com. It is public, every visitor's browser sees it. Empty turns counting off. */
export const PROPERTY = 'G-Q133TD9FGM';
/** Only the real site counts, so neither development nor test copies end up in the numbers. */
const SITES = ['chess-theory.pages.dev', 'chesstheory.vercel.app'];
const KEY = 'chess-theory:visits';

type Choice = 'yes' | 'no' | null;
type Params = Record<string, string | number>;
type Google = Window & { dataLayer?: unknown[] } & Record<`ga-disable-${string}`, boolean>;

const listeners = new Set<() => void>();
let choice: Choice = read();
let loaded = false;

function read(): Choice {
  try { const kept = localStorage.getItem(KEY); return kept === 'yes' || kept === 'no' ? kept : null; } catch { return null; }
}

/** In Europe the law wants a yes before anything is stored. The time zone tells it without asking a server. */
export function mustAsk(zone = Intl.DateTimeFormat().resolvedOptions().timeZone): boolean {
  return !zone || /^(Europe\/|Atlantic\/(Azores|Canary|Faroe|Faeroe|Madeira|Reykjavik)|Asia\/(Nicosia|Famagusta)|Africa\/Ceuta|Arctic\/|America\/(Cayenne|Guadeloupe|Martinique)|Indian\/(Reunion|Mayotte)|UTC$|Etc\/)/.test(zone);
}
/** The browser's own "do not sell or share" switch counts as a no. */
const refused = () => (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

export const allowed = (): boolean => (choice ? choice === 'yes' : !mustAsk() && !refused());
export const counts = (): boolean => !!PROPERTY && SITES.includes(location.hostname);
/** Vercel's own counting only works where Vercel hosts the site. */
export const onVercel = (): boolean => location.hostname.endsWith('.vercel.app');
const open = (): boolean => counts() && !choice && mustAsk() && !refused();

const subscribe = (run: () => void) => { listeners.add(run); return () => { listeners.delete(run); }; };
export const useAllowed = (): boolean => useSyncExternalStore(subscribe, allowed, () => false);
/** Whether the visitor still has to be asked. */
export const useQuestion = (): boolean => useSyncExternalStore(subscribe, open, () => false);

export function choose(yes: boolean): void {
  choice = yes ? 'yes' : 'no';
  try { localStorage.setItem(KEY, choice); } catch { /* Then it counts for this visit. */ }
  if (PROPERTY) (window as unknown as Google)[`ga-disable-${PROPERTY}`] = !yes;
  if (!yes) forget();
  else if (counts()) visit(location.pathname);
  listeners.forEach((run) => run());
}

/** Removes Google's cookies from this browser. */
function forget(): void {
  for (const name of document.cookie.split('; ').map((c) => c.split('=')[0]!).filter((n) => /^_ga(_|$)/.test(n))) {
    for (const domain of ['', `; domain=${location.hostname}`, `; domain=.${location.hostname}`]) document.cookie = `${name}=; path=/; max-age=0${domain}`;
  }
}

/** The address without what belongs to the visitor: the ids of their games and chapters, and everything after the "?" except where they came from. */
export function publicAddress(pathname: string, search = ''): string {
  const path = pathname.replace(/^\/games\/(?!practice$).+/, '/games/review').replace(/^\/learn\/.+/, '/learn/chapter');
  const kept = [...new URLSearchParams(search)].filter(([name]) => /^(utm_\w+|gclid)$/.test(name));
  return `https://${location.hostname}${path}${kept.length ? `?${new URLSearchParams(kept)}` : ''}`;
}

function send(...args: unknown[]): void {
  const w = window as unknown as Google;
  w.dataLayer ??= [];
  // Google's script tells its own calls apart by their being `arguments`, not an array.
  (function (..._: unknown[]) { w.dataLayer!.push(arguments); })(...args); // eslint-disable-line prefer-rest-params
}

function load(): void {
  if (loaded) return;
  loaded = true;
  const europe = mustAsk() ? 'denied' : 'granted';
  // Europeans are asked about statistics only. Google keeps age group and interests to those who allow it in their account.
  send('consent', 'default', { analytics_storage: 'granted', ad_storage: europe, ad_user_data: europe, ad_personalization: europe });
  send('js', new Date());
  // This counts the first page. `send_page_view: false` doesn't stop it, so `visit` leaves that page to it.
  send('config', PROPERTY);
  document.head.append(Object.assign(document.createElement('script'), { async: true, crossOrigin: 'anonymous', src: `https://www.googletagmanager.com/gtag/js?id=${PROPERTY}` }));
}

/** A page was opened. */
export function visit(pathname: string): void {
  if (!counts() || !allowed()) return;
  const first = !loaded;
  // `set` so that what Google measures by itself, such as scrolling, uses the same address.
  const page = { page_location: publicAddress(pathname, first ? location.search : ''), page_title: document.title };
  send('set', page);
  if (first) load();
  else send('event', 'page_view', page);
}

/** Something that shows the app is useful, such as an opening that was added. Never with the visitor's own data. */
export function note(name: 'add_opening' | 'finish_session' | 'import_games', params: Params = {}): void {
  if (counts() && allowed() && loaded) send('event', name, params);
}
