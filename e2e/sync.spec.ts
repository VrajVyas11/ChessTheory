import { expect, test, type Browser, type Page } from '@playwright/test';
import { completeFirstLessonLine } from './helpers';

/** The account server, with the rules of supabase/migrations. */
function server() {
  let rev = 0;
  const rows = new Map<string, { data: unknown; rev: number }>();
  const now = Math.floor(Date.now() / 1000);
  const token = [{ alg: 'HS256' }, { sub: 'u1', exp: now + 3600 }].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.c2ln';
  const session = { access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, user: { id: 'u1', email: 'me@example.com' } };
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const answer = (path: string, body: { since?: number; seen?: number; items?: [string, unknown][] }) => {
    if (path.endsWith('/token')) return session;
    if (path.endsWith('/sync_pull')) return { rev, items: [...rows].filter(([, r]) => r.rev > body.since!).map(([key, r]) => [key, r.data]) };
    if (body.seen !== rev) return { ok: false, rev };
    rev++;
    for (const [key, data] of body.items!) rows.set(key, { data, rev });
    return { ok: true, rev };
  };
  return async (page: Page) => page.context().route('https://*.supabase.co/**', async (route) => {
    const request = route.request(), url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    // Google, which sends the player straight back.
    if (url.pathname.endsWith('/authorize')) return route.fulfill({ status: 302, headers: { location: `${url.searchParams.get('redirect_to')}?code=11111111-1111-4111-8111-111111111111` } });
    return route.fulfill({ headers, json: answer(url.pathname, JSON.parse(request.postData() ?? '{}')) });
  });
}
const cards = (page: Page) => page.evaluate(() => new Promise<number>((done) => {
  const open = indexedDB.open('chess-theory');
  open.onsuccess = () => { const all = open.result.transaction('cards').objectStore('cards').count(); all.onsuccess = () => { open.result.close(); done(all.result); }; };
}));

test('two devices stay the same without anybody asking for it', async ({ browser }: { browser: Browser }) => {
  test.setTimeout(240_000);
  const connect = server();
  const device = async () => { const page = await (await browser.newContext()).newPage(); await connect(page); return page; };
  const pc = await device(), phone = await device();
  for (const page of [pc, phone]) {
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await expect(page.getByText(/Last synced at/)).toBeVisible({ timeout: 30_000 });
  }
  await expect(pc.getByRole('button', { name: /Sync/ })).toHaveCount(0);

  // The phone lies open next to it, and nobody touches it.
  await pc.goto('/train?mode=learn');
  await completeFirstLessonLine(pc);
  const learned = await cards(pc);
  expect(learned).toBeGreaterThan(0);
  await expect.poll(() => cards(phone), { timeout: 100_000 }).toBe(learned);

  // Closed soon after a change, and the other one is opened.
  await phone.getByRole('switch', { name: 'Board coordinates' }).or(phone.getByLabel('Board coordinates')).first().click();
  await phone.waitForTimeout(6_000);
  await phone.close();
  await pc.goto('/settings');
  await expect(pc.getByLabel('Board coordinates').first()).not.toBeChecked({ timeout: 15_000 });
});
