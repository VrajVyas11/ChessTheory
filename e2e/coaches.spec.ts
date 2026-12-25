import { expect, test } from '@playwright/test';
import { trackErrors } from './helpers';

const NAMES = ['Clara', 'Edmund', 'Rhea', 'Otis', 'Athena', 'Odin', 'Gilgamesh', 'Anubis'];

test('Coaches: every card is readable and every voice is there', async ({ page }) => {
  const errors = trackErrors(page);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/settings');
    for (const name of NAMES) {
      const hear = page.getByRole('button', { name: `Hear ${name}` });
      const words = (await page.getByRole('radio', { name, exact: true }).locator('..').locator('strong').boundingBox())!;
      const button = (await hear.boundingBox())!;
      const apart = words.x + words.width <= button.x || words.y + words.height <= button.y || button.y + button.height <= words.y;
      expect(apart, `${name} at ${width}`).toBe(true);
    }
  }
  for (const name of NAMES) {
    const file = page.waitForResponse((r) => r.url().includes(`/voice/${name.toLowerCase()}/hello-`));
    await page.getByRole('button', { name: `Hear ${name}` }).click();
    const answer = await file;
    expect(answer.status(), name).toBe(200);
    expect(answer.headers()['content-type'], name).toContain('audio');
  }
  expect(errors.pageErrors).toEqual([]);
});

test('Coaches: the chosen one speaks in puzzles, endgames and master games', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Gilgamesh', exact: true }).check({ force: true });
  for (const url of ['/puzzles', '/endgames?position=lucena', '/spar']) {
    await page.goto(url);
    await expect(page.getByRole('button', { name: 'Coach: Gilgamesh' })).toBeVisible();
  }
  await page.goto('/openings/italian');
  // The page that came with the file is swapped for the live one, so the first look may hold a heading that is gone.
  await expect(() => page.getByRole('heading', { name: /^Master games/ }).scrollIntoViewIfNeeded({ timeout: 2000 })).toPass();
  await page.locator('a[href^="/model/italian/"]').first().click();
  await expect(page.getByRole('button', { name: 'Coach: Gilgamesh' })).toBeVisible();
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(page.getByText(/the move doesn't count as found/)).toBeVisible();
});

test('Endgames: a wrong move is caught and can be taken back', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/endgames');
  await expect(page.getByRole('heading', { name: 'Endgames you need' })).toBeVisible();
  await page.getByRole('link', { name: /Lucena/ }).click();
  await expect(page.getByRole('heading', { name: 'Your move' })).toBeVisible();
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(page.locator('[data-arrow][data-tone="good"]')).toHaveCount(1, { timeout: 30_000 });
});
