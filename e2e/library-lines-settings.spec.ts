import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { completeFirstLessonLine, lessonMovedOn, chooseRepertoire, repertoireMenu, trackErrors } from './helpers';

test.describe('Library, Lines and Settings', () => {
  test('switching repertoires clears the previous chapter, opening and lesson scope', async ({ page }) => {
    await page.goto('/openings');
    await page.getByRole('button', { name: 'Add the Italian Game' }).click();
    await page.getByRole('link', { name: 'Learn this line' }).click();
    await expect(page).toHaveURL(/chapter=/);
    await chooseRepertoire(page, "Pirc and King's Indian");
    await expect(page).toHaveURL(/\/learn$/);

    await page.goto('/lines');
    await page.getByRole('combobox', { name: 'Chapter' }).click();
    await page.getByRole('option', { name: /^Austrian Attack/ }).click();
    await chooseRepertoire(page, 'Italian Game');
    await expect(page.locator('[data-line]').first()).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Chapter' })).toHaveText('All chapters');

    await chooseRepertoire(page, "Pirc and King's Indian");
    await page.goto('/practice');
    await page.getByRole('radio', { name: /^Pirc/ }).click();
    await chooseRepertoire(page, 'Italian Game');
    await expect(page.getByRole('link', { name: 'Start a game' })).not.toHaveAttribute('href', /opening=/);
    await expect(page.getByRole('main').getByRole('link', { name: /^New lines/ })).toBeVisible();
  });
  test('Library: create White repertoire, import pasted PGN with variation/comments, switch, train as White, and export', async ({ page }) => {
    await page.goto('/library');
    await expect(page.getByRole('heading', { name: 'Library', level: 1 })).toBeVisible();

    // 1. Create a new White repertoire via dialog.
    await page.getByRole('button', { name: 'New repertoire' }).click();
    const newDialog = page.getByRole('dialog', { name: 'New repertoire' });
    await expect(newDialog).toBeVisible();
    await newDialog.getByLabel('Name').fill('Italian Starter');
    await newDialog.getByRole('radio', { name: 'White' }).click();
    await newDialog.getByLabel(/First moves/).fill('1. e4 e5 2. Nf3 Nc6');
    await newDialog.getByRole('button', { name: 'Create and open' }).click();
    await expect(page).toHaveURL(/\/explore/);
    await expect(repertoireMenu(page)).toHaveAccessibleName('Repertoire: Italian Starter');

    // 2. Back to Library: import a pasted PGN with a variation and comments.
    await page.goto('/library');
    const pgn = [
      '[Event "White Test PGN"]',
      '1. e4 {Take the centre.} 1... e5 (1... c5 2. Nf3 {Sicilian reply.}) 2. Nf3 {Develop with tempo.} 2... Nc6 3. Bc4',
    ].join('\n');

    await page.getByLabel('PGN text').fill(pgn);
    await page.getByRole('button', { name: 'Preview import' }).click();
    await expect(page.getByText('games found').or(page.getByText('game found'))).toBeVisible();

    await page.getByRole('radio', { name: 'White' }).click();
    await page.getByLabel('Repertoire name').fill('White Test PGN');
    await page.getByRole('button', { name: 'Import repertoire' }).click();
    await expect(page.getByRole('status')).toContainText('Imported');
    await expect(page.getByRole('status')).toContainText('White Test PGN');

    // 3. Verify it appears in the library, switch to it (already active after import, also verify via switcher).
    await expect(repertoireMenu(page)).toHaveAccessibleName('Repertoire: White Test PGN');
    await chooseRepertoire(page, 'Italian Starter');
    await chooseRepertoire(page, 'White Test PGN');

    // 4. Train the imported lines as White until the session summary appears.
    await page.goto('/train?mode=learn');
    let finished = false;
    for (let i = 0; i < 4 && !finished; i++) {
      await completeFirstLessonLine(page);
      finished = (await lessonMovedOn(page)) === 'results';
    }
    expect(finished).toBe(true);

    // 5. Export PGN and verify downloaded content includes our comments and variation.
    await page.goto('/library');
    await page.getByRole('button', { name: 'Export PGN for White Test PGN' }).click();
    const exportDialog = page.getByRole('dialog', { name: 'Export White Test PGN' });
    await expect(exportDialog).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await exportDialog.getByRole('button', { name: 'Download PGN' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pgn$/i);
    const pgnFile = await download.path();
    const content = fs.readFileSync(pgnFile!, 'utf8');
    expect(content).toContain('e4');
    expect(content).toContain('Take the centre.');
    expect(content).toContain('Sicilian reply.');
  });

  test('Lines: search, filter by chapter and status, and open a line in training', async ({ page }) => {
    await page.goto('/lines');
    await expect(page.getByRole('heading', { name: 'Your repertoire', level: 1 })).toBeVisible();
    const counter = page.getByRole('status').filter({ hasText: /lines$/ });
    const initialCount = await counter.textContent();

    // Search for a move sequence.
    const search = page.getByRole('searchbox', { name: 'Search lines' });
    await search.fill('Bg5');
    await expect(counter).not.toHaveText(initialCount!);
    const searchedCount = await counter.textContent();
    expect(searchedCount).toMatch(/^[1-9]\d* of \d+ lines/);
    await search.fill('');
    await expect(counter).toHaveText(initialCount!);

    const choose = async (list: string, option: string | RegExp) => {
      await page.getByRole('combobox', { name: list }).click();
      await page.getByRole('option', { name: option }).click();
      await expect(page.getByRole('listbox')).toHaveCount(0);
    };
    await choose('Chapter', /^Austrian Attack/);
    await expect(counter).not.toHaveText(initialCount!);

    await choose('Status', 'Saved lines');
    await expect(page.getByText('No saved lines yet')).toBeVisible();
    await choose('Status', 'Any state');
    await expect(page.getByText('No saved lines yet')).toBeHidden();

    // Every line on screen has a picture, and the first one opens in training.
    const rows = page.locator('[data-line]');
    expect(await rows.count()).toBeGreaterThan(0);
    expect(await rows.locator('svg[role="img"], [role="img"], svg[viewBox="0 0 8 8"]').count()).toBeGreaterThanOrEqual(await rows.count());
    await page.getByRole('link', { name: 'Train this line' }).first().click();
    await expect(page).toHaveURL(/\/train\?mode=line&line=/);
    await expect(page.getByRole('grid', { name: 'Training board' })).toBeVisible();
  });

  test('the line search hint fits on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/lines');
    const search = page.getByRole('searchbox', { name: 'Search lines' });
    await expect(search).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    expect(await search.evaluate((input: HTMLInputElement) => {
      const css = getComputedStyle(input);
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = [css.fontWeight, css.fontSize, css.fontFamily].join(' ');
      return ctx.measureText(input.placeholder).width + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight) <= input.clientWidth;
    })).toBe(true);
  });

  test('Settings: a theme can be switched, made, kept after a reload and restored from a backup', async ({ page }) => {
    const errors = trackErrors(page);
    const token = (name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name);
    await page.goto('/settings');
    await expect(page.getByRole('radio', { name: 'Warm paper' })).toBeChecked();
    expect(await token('--primary')).toBe('#b24d14');

    // The switch in the menu: dark, and still dark before the app has started again.
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
    await expect(page.getByRole('radio', { name: 'Midnight' })).toBeChecked();
    await page.route('**/src/main.tsx*', (route) => route.abort());
    await page.reload();
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
    await page.unroute('**/src/main.tsx*');
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Switch to light theme' }).click();
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
    expect(await token('--primary')).toBe('#b24d14');

    await page.getByRole('button', { name: 'Make your own' }).click();
    await page.getByLabel('Name', { exact: true }).fill('Ocean');
    await page.locator('label', { hasText: /^Main$/ }).click();
    await page.getByLabel('Code').fill('#1b6f8a');
    await expect.poll(() => token('--primary')).toBe('#1b6f8a');
    await page.getByRole('slider', { name: 'Hue' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => token('--primary')).not.toBe('#1b6f8a');
    const made = await token('--primary');
    await page.reload();
    await expect(page.getByRole('radio', { name: 'Ocean' })).toBeChecked();
    expect(await token('--primary')).toBe(made);

    await page.goto('/library');
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    const backup = (await (await downloading).path())!;
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Delete theme' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete theme' }).click();
    await expect.poll(() => token('--primary')).toBe('#b24d14');
    await page.goto('/library');
    await page.locator('#backup-file-input').setInputFiles(backup);
    await page.getByRole('dialog', { name: 'Restore backup' }).getByRole('button', { name: 'Replace current data' }).click();
    await expect.poll(() => token('--primary')).toBe(made);
    expect(errors.pageErrors).toEqual([]);
  });

  test('Settings: the board choice persists after reload; Library backup export and restore', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();

    await page.getByRole('radio', { name: 'Wood', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-board', 'wood');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-board', 'wood');
    await expect(page.getByRole('radio', { name: 'Wood', exact: true })).toHaveAttribute('aria-checked', 'true');

    // Download backup from Library.
    await page.goto('/library');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.json$/i);
    const backupPath = (await download.path())!;
    const backupJson = fs.readFileSync(backupPath, 'utf8');
    expect(backupJson).toContain('"wood"');

    // Change the board so restoring visibly changes state back.
    await page.goto('/settings');
    await page.getByRole('radio', { name: 'Green marble' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-board', 'green');

    // Restore backup from file.
    await page.goto('/library');
    await page.locator('#backup-file-input').setInputFiles(backupPath);
    const restoreDialog = page.getByRole('dialog', { name: 'Restore backup' });
    await expect(restoreDialog).toBeVisible();
    await restoreDialog.getByRole('button', { name: 'Replace current data' }).click();
    await expect(page.getByRole('status')).toContainText('Restored data from');
    await expect(page.locator('html')).toHaveAttribute('data-board', 'wood');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-board', 'wood');
  });
});
