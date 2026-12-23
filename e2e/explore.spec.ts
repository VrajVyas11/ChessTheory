import { expect, test } from '@playwright/test';
import { playMove } from './helpers';

test.describe('Explore, Engine and Opening Database', () => {
  test('Explore: navigate by keyboard and click, play a new move, save, and persist after reload', async ({ page }) => {
    await page.goto('/explore');
    await expect(page.getByRole('grid', { name: 'Analysis board' })).toBeVisible();

    // Step forward with toolbar click.
    await page.getByRole('button', { name: 'Next move (right arrow)' }).click();
    await expect(page).toHaveURL(/node=/);
    const nodeUrl1 = page.url();

    // Step forward with keyboard ArrowRight.
    await page.keyboard.press('ArrowRight');
    await expect(async () => {
      expect(page.url()).not.toBe(nodeUrl1);
    }).toPass({ timeout: 5_000 });

    // Step back with ArrowLeft and Home.
    await page.keyboard.press('ArrowLeft');
    await expect(async () => {
      expect(page.url()).toBe(nodeUrl1);
    }).toPass({ timeout: 5_000 });
    await page.getByRole('button', { name: 'First position (Home)' }).click();
    await expect(async () => {
      expect(page.url()).not.toContain('node=');
    }).toPass({ timeout: 5_000 });

    // Play an unusual opening move not in the repertoire (1. a4) and save it.
    await playMove(page, 'a2a4');
    const scratch = page.getByRole('region', { name: 'Moves not in your repertoire' });
    await expect(scratch).toBeVisible();
    await expect(scratch).toContainText('a4');

    await scratch.getByRole('button', { name: 'Save to repertoire' }).click();
    await expect(scratch).toBeHidden();
    await expect(page).toHaveURL(/node=/);
    const savedUrl = page.url();

    // Reload and verify the saved line is still in the repertoire.
    await page.reload();
    await expect(page.getByRole('grid', { name: 'Analysis board' })).toBeVisible();
    expect(page.url()).toBe(savedUrl);
    await page.getByRole('radio', { name: 'All variations' }).click();
    await expect(page.getByRole('navigation', { name: 'All moves' })).toContainText('a4');
  });

  test('Engine: turning Stockfish WASM on in Explore produces an evaluation', async ({ page }) => {
    await page.goto('/explore');
    const engineSwitch = page.getByRole('switch', { name: 'Engine analysis' });
    await expect(engineSwitch).toHaveAttribute('aria-checked', 'false');
    await engineSwitch.click();
    await expect(engineSwitch).toHaveAttribute('aria-checked', 'true');

    // Stockfish WASM worker may take up to 30 s to load and search.
    const pvList = page.getByRole('list', { name: 'Principal variations' });
    const firstPvButton = pvList.getByRole('button', { name: /evaluation [+\-M#0-9.]+/i }).first();
    await expect(firstPvButton).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Depth [1-9]\d*/)).toBeVisible({ timeout: 30_000 });
  });

  test('Database: mocked /api/explorer shows opening and move rows', async ({ page }) => {
    await page.route('**/api/explorer?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          white: 1200,
          draws: 300,
          black: 1000,
          opening: { eco: 'A00', name: 'Starting Position' },
          moves: [
            { uci: 'e2e4', san: 'e4', white: 600, draws: 150, black: 450 },
            { uci: 'd2d4', san: 'd4', white: 400, draws: 100, black: 350 },
            { uci: 'c2c4', san: 'c4', white: 200, draws: 50, black: 200 },
          ],
        }),
      });
    });

    await page.goto('/explore');
    const panel = page.getByRole('region', { name: 'Study panel' });
    await expect(panel).toContainText('2.5K games', { ignoreCase: true, timeout: 10_000 });
    for (const move of ['1.e4', '1.d4', '1.c4']) await expect(panel).toContainText(move);
  });
});
