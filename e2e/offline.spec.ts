import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });
// Only the built site has the service worker.
test.skip(!process.env.BASE_URL, 'Needs the built site, see BASE_URL');

test('after one visit the app starts and teaches without a connection', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Learn chess openings, line by line' })).toBeVisible();
  const kept = () => page.evaluate(async () => {
    const names = await caches.keys();
    const used = await caches.open('chess-theory-used').then((c) => c.keys());
    return names.some((n) => n.startsWith('chess-theory-app-')) && used.some((r) => r.url.includes('/assets/book/'));
  });
  await expect.poll(kept, { timeout: 30_000 }).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Learn chess openings, line by line' })).toBeVisible();
  // Addresses without a file of their own, and pages that were never opened before.
  await page.goto('/train?mode=learn');
  await expect(page.getByRole('heading', { name: /^Play / })).toBeVisible({ timeout: 15_000 });
  await page.goto('/learn');
  await expect(page.getByRole('heading', { name: 'Pirc Defence', exact: true })).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'App and offline use' })).toBeVisible();
});
