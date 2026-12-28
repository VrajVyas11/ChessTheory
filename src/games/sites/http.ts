import { SITE_NAME, type Site } from '../types';

/** An error whose message is written for the user. */
export class SiteError extends Error {}

export interface Ask {
  signal?: AbortSignal;
  /** Called when the site asks us to slow down, and with 0 once we carry on. */
  onWait?: (seconds: number) => void;
}

const lines: Partial<Record<Site, Promise<unknown>>> = {};
/** Both sites want one request at a time, so jobs for the same site queue up. */
export function inTurn<T>(site: Site, job: () => Promise<T>): Promise<T> {
  const next = (lines[site] ?? Promise.resolve()).then(job, job);
  lines[site] = next.catch(() => undefined);
  return next;
}

const TRIES = 4;
const WAIT_SECONDS = 60;

/** Null means the address does not exist. Sends no cookies and no page address. */
export async function get(site: Site, url: string, { signal, onWait }: Ask, accept = 'application/json'): Promise<Response | null> {
  const name = SITE_NAME[site];
  for (let attempt = 1; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { signal, headers: { Accept: accept }, credentials: 'omit', referrerPolicy: 'no-referrer' });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new SiteError(`${name} can't be reached. Check your connection, and turn off a VPN or ad blocker if you use one. Then try again.`);
    }
    if (res.ok) return res;
    if (res.status === 404 || res.status === 410) return null;
    if (res.status !== 429) throw new SiteError(`${name} isn't answering properly right now (error ${res.status}). Try again in a few minutes.`);
    if (attempt === TRIES) throw new SiteError(`${name} is still limiting requests. Try again in a few minutes.`);
    const seconds = Math.min(300, Number(res.headers.get('Retry-After')) || WAIT_SECONDS);
    onWait?.(seconds);
    await sleep(seconds * 1000, signal);
    onWait?.(0);
  }
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const stop = () => { clearTimeout(timer); reject(signal!.reason as Error); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** Accepts a pasted profile address, stray spaces and a leading @. */
export function cleanUsername(site: Site, typed: string): string {
  const name = typed.trim().replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop()!.replace(/^@/, '').trim();
  if (!name) throw new SiteError(`Type your ${SITE_NAME[site]} user name.`);
  if (!/^[\w-]{2,30}$/.test(name)) throw new SiteError(`"${name}" can't be a ${SITE_NAME[site]} user name. Names have only letters, digits, - and _.`);
  return name;
}
export const unknownPlayer = (site: Site, name: string): SiteError =>
  new SiteError(`There is no player called "${name}" on ${SITE_NAME[site]}. Check the spelling.`);
