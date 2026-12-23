import { expect, test } from '@playwright/test';
import { liveHeaders } from './headers';

test('the full engine is downloaded once, analyses, survives a reload and can be removed', async ({ page }) => {
  test.setTimeout(150_000);
  const refused = await liveHeaders(page);
  const workers: string[] = [];
  page.on('worker', (w) => workers.push(new URL(w.url()).pathname));
  const parts: string[] = [];
  page.on('request', (r) => { if (r.url().endsWith('.bin')) parts.push(r.url()); });
  const analyse = async () => {
    await page.goto('/explore');
    await page.getByRole('switch', { name: 'Engine analysis' }).click();
    await expect(page.getByText(/Depth \d\d/)).toBeVisible({ timeout: 45_000 });
  };

  await page.route('**/api/explorer?*', (route) => route.fulfill({ json: { white: 10, draws: 5, black: 5, moves: [] } }));
  await analyse();
  expect(new Set(workers)).toEqual(new Set(['/engine/lite.js']));

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Download' }).click();
  await expect(page.getByText(/In use for analysis/)).toBeVisible({ timeout: 45_000 });
  const loaded = parts.length;
  expect(loaded).toBeGreaterThan(3);

  workers.length = 0;
  await analyse();
  expect(new Set(workers)).toEqual(new Set(['/engine/full.js']));
  expect(parts).toHaveLength(loaded);

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: 'Download' })).toBeVisible();
  expect(refused).toEqual([]);
});

test('says so when the engine cannot be downloaded, and works on a retry', async ({ page }) => {
  await page.route('**/api/explorer?*', (route) => route.fulfill({ json: { white: 10, draws: 5, black: 5, moves: [] } }));
  await page.context().route('**/engine/*.wasm', (route) => route.abort());
  await page.goto('/explore');
  await page.getByRole('switch', { name: 'Engine analysis' }).click();
  await expect(page.getByRole('alert')).toContainText('The engine', { timeout: 30_000 });
  await page.context().unroute('**/engine/*.wasm');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText(/Depth \d+/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /^Download · 95 MB/ })).toBeVisible();
});
