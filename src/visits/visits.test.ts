// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://chesstheory.vercel.app/games/pgn:secret?fen=x&utm_source=reddit" }
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const zone = (timeZone: string) => vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);
const sent = () => ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? []).map((a) => Array.from(a));
const script = () => document.querySelector('script[src*="googletagmanager"]');
const start = async () => { vi.resetModules(); return import('./index'); };

beforeEach(() => { localStorage.clear(); document.head.innerHTML = ''; delete (window as unknown as { dataLayer?: unknown }).dataLayer; });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('counting visits', () => {
  it('never sends what belongs to the visitor', async () => {
    zone('Asia/Kolkata');
    const { publicAddress, visit } = await start();
    expect(publicAddress('/games/pgn:abc123')).toBe('https://chesstheory.vercel.app/games/review');
    expect(publicAddress('/learn/my-own-chapter')).toBe('https://chesstheory.vercel.app/learn/chapter');
    expect(publicAddress('/games/practice')).toBe('https://chesstheory.vercel.app/games/practice');
    expect(publicAddress('/openings/italian', '?fen=x&utm_source=reddit')).toBe('https://chesstheory.vercel.app/openings/italian?utm_source=reddit');
    visit(location.pathname);
    expect(JSON.stringify(sent())).not.toMatch(/secret|fen/);
    expect(sent()[0]).toEqual(['set', { page_location: 'https://chesstheory.vercel.app/games/review?utm_source=reddit', page_title: document.title }]);
  });

  it('counts every page once: Google the first one, the app the others', async () => {
    zone('Asia/Kolkata');
    const { visit } = await start();
    const views = () => sent().filter((c) => c[1] === 'page_view').map((c) => (c[2] as { page_location: string }).page_location);
    visit('/');
    expect([sent().filter((c) => c[0] === 'config').length, views()]).toEqual([1, []]);
    visit('/openings');
    visit('/openings/italian');
    expect([sent().filter((c) => c[0] === 'config').length, views()]).toEqual([1, ['https://chesstheory.vercel.app/openings', 'https://chesstheory.vercel.app/openings/italian']]);
  });

  it('loads nothing from Google in Europe before a yes, and nothing after a no', async () => {
    zone('Europe/Berlin');
    const { visit, choose, allowed } = await start();
    visit('/');
    expect([allowed(), script(), sent()]).toEqual([false, null, []]);
    choose(false);
    visit('/openings');
    expect([allowed(), script(), sent()]).toEqual([false, null, []]);
    choose(true);
    expect(script()).not.toBeNull();
    expect(sent()[0]).toEqual(['set', expect.anything()]);
    expect(sent().find((c) => c[0] === 'consent')![2]).toEqual({ analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  });

  it('stops and removes the cookies when it is switched off, also on the next visit', async () => {
    zone('Asia/Kolkata');
    const first = await start();
    first.visit('/');
    document.cookie = '_ga=1; path=/';
    document.cookie = '_ga_ABC=1; path=/';
    first.choose(false);
    const before = sent().length;
    first.visit('/openings');
    first.note('add_opening', { opening: 'italian' });
    expect(sent()).toHaveLength(before);
    expect(document.cookie).not.toContain('_ga');
    expect((window as unknown as Record<string, unknown>)[`ga-disable-${first.PROPERTY}`]).toBe(true);
    expect((await start()).allowed()).toBe(false);
  });

  it('takes the Global Privacy Control signal as a no', async () => {
    zone('America/New_York');
    vi.stubGlobal('navigator', { globalPrivacyControl: true });
    const { visit } = await start();
    visit('/');
    expect(script()).toBeNull();
  });

  it('asks in Europe and nowhere else', async () => {
    const { mustAsk } = await start();
    for (const z of ['Europe/Paris', 'Europe/London', 'Atlantic/Canary', 'Asia/Nicosia', 'UTC', '']) expect(mustAsk(z), z).toBe(true);
    for (const z of ['Asia/Kolkata', 'America/New_York', 'Australia/Sydney', 'Africa/Lagos']) expect(mustAsk(z), z).toBe(false);
  });
});
