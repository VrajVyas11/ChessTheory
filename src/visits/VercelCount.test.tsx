// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://chesstheory.vercel.app/games/pgn:secret?fen=x" }
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const zone = (timeZone: string) => vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);
const scripts = () => ['insights', 'speed-insights'].filter((x) => document.querySelector(`script[src="/_vercel/${x}/script.js"]`)).length;
// Google's script is not under test here, and jsdom would warn about loading it.
const start = async () => { vi.resetModules(); return { ...(await import('./index')), ...(await import('./VercelCount')) }; };

beforeEach(() => { localStorage.clear(); document.head.innerHTML = ''; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('loads from the site itself and hides what belongs to the visitor', async () => {
  zone('Asia/Kolkata');
  const { VercelCount, checked } = await start();
  render(<VercelCount />);
  expect(scripts()).toBe(2);
  expect(checked({ type: 'pageview', url: location.href })).toEqual({ type: 'pageview', url: 'https://chesstheory.vercel.app/games/review' });
  expect(checked({ type: 'vital', url: location.href, route: location.pathname })).toEqual({ type: 'vital', url: 'https://chesstheory.vercel.app/games/review', route: '/games/review' });
});

it('waits for a yes in Europe and sends nothing more after a no', async () => {
  zone('Europe/Berlin');
  const { VercelCount, checked, choose } = await start();
  render(<VercelCount />);
  expect(scripts()).toBe(0);
  act(() => choose(true));
  expect(scripts()).toBe(2);
  act(() => choose(false));
  expect(checked({ type: 'pageview', url: 'https://chesstheory.vercel.app/' })).toBeNull();
});
