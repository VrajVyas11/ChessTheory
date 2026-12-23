import { expect, test } from '@playwright/test';
import { liveHeaders } from './headers';

test('the site works under the headers of vercel.json', async ({ page }) => {
  test.setTimeout(90_000);
  const refused = await liveHeaders(page);
  await page.route('**/api/explorer?*', (route) => route.fulfill({ json: { white: 10, draws: 5, black: 5, moves: [] } }));

  const res = await page.goto('/explore');
  expect(res!.headers()['content-security-policy']).toContain("default-src 'none'");
  await page.getByRole('switch', { name: 'Engine analysis' }).click();
  await expect(page.getByText(/Depth [1-9]\d*/)).toBeVisible({ timeout: 30_000 });
  for (const route of ['/', '/learn', '/lines', '/puzzles', '/games', '/insights', '/library', '/settings']) {
    await page.goto(route);
    await expect(page.getByRole('main').getByRole('heading').first(), route).toBeVisible();
  }
  // The two sites games come from can be asked, others can't.
  const reach = (url: string) => page.evaluate((u) => new Promise<boolean>((done) => {
    document.addEventListener('securitypolicyviolation', () => done(false), { once: true });
    fetch(u, { mode: 'no-cors' }).then(() => done(true), () => setTimeout(() => done(true), 200));
  }), url);
  expect(refused).toEqual([]);
  await page.route(/lichess\.org|api\.chess\.com|evil\.example/, (route) => route.fulfill({ body: '' }));
  expect([await reach('https://lichess.org/api/user/x'), await reach('https://api.chess.com/pub/player/x'), await reach('https://evil.example/')]).toEqual([true, true, false]);
});
