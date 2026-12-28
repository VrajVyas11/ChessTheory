import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { allowed, counts, onVercel, publicAddress, useAllowed } from './index';

/** Checked for every page, because Vercel's scripts stay loaded after the visitor switches counting off. */
export function checked<E extends { url: string }>(event: E): E | null {
  if (!allowed()) return null;
  const { pathname, search } = new URL(event.url);
  const url = publicAddress(pathname, search);
  return { ...event, url, ...('route' in event && { route: new URL(url).pathname }) };
}

/** Counts page views and measures how fast pages open, for Vercel's dashboard: without cookies and under the same choice as Google Analytics. */
export function VercelCount() {
  return useAllowed() && counts() && onVercel() ? <>
    <Analytics mode="production" beforeSend={checked} />
    <SpeedInsights scriptSrc="/_vercel/speed-insights/script.js" beforeSend={checked} />
  </> : null;
}
