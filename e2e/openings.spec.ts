import { expect, test } from '@playwright/test';
import { completeFirstLessonLine, lessonMovedOn, repertoireMenu, trackErrors } from './helpers';

test.describe('Openings', () => {
  test('a newcomer chooses an opening, learns its first line, comes back to it and removes it again', async ({ page }) => {
    // It plays a whole line, which takes a while on a busy computer.
    test.setTimeout(90_000);
    const errors = trackErrors(page);
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Openings' }).click();
    await expect(page.getByRole('heading', { name: 'Openings', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(35);
    await page.getByRole('button', { name: 'Add the Italian Game' }).click();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(repertoireMenu(page)).toHaveAccessibleName('Repertoire: Italian Game');
    await expect(page.getByRole('link', { name: /Two Knights: 3\.\.\.Nf6/ })).toBeVisible();

    await page.getByRole('link', { name: 'Learn this line' }).click();
    await completeFirstLessonLine(page);
    await lessonMovedOn(page);

    await page.goto('/');
    const nextLesson = page.getByRole('region', { name: 'Session steps' }).getByRole('link', { name: /Learn a new line/ });
    await expect(nextLesson).toContainText('Next · ');
    await expect(nextLesson).not.toContainText('Practised today');

    await page.goto('/openings');
    await expect(repertoireMenu(page)).toHaveAccessibleName('Repertoire: Italian Game');
    await expect(page.getByRole('button', { name: 'Learn the Italian Game' })).toBeVisible();
    await page.getByRole('radio', { name: /Black/ }).click();
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(39);

    await page.goto('/library');
    await page.getByRole('button', { name: 'Delete Italian Game' }).click();
    await page.getByRole('dialog', { name: 'Delete repertoire' }).getByRole('button', { name: 'Delete repertoire' }).click();
    await expect(repertoireMenu(page)).toHaveAccessibleName("Repertoire: Pirc and King's Indian");
    await page.reload();
    await expect(page.getByRole('button', { name: 'Rename Italian Game' })).toHaveCount(0);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('an opening has a page of its own that opens from its address', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/openings/caro-kann');
    await expect(page.getByRole('heading', { name: 'Caro-Kann Defence', level: 1 })).toBeVisible();
    await expect(page).toHaveTitle(/^Caro-Kann Defence/);
    await expect(page.getByRole('heading', { name: 'Variations and plans' })).toBeVisible();
    await page.getByRole('link', { name: 'All openings' }).click();
    await expect(page).toHaveTitle(/^Chess openings/);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Puzzles' }).click();
    await expect(page).toHaveTitle('1,000 chess puzzles from real games | Chess Theory');
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /^index/);
    await page.goto('/openings/no-such-opening');
    await expect(page.getByText('This opening doesn’t exist')).toBeVisible();
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('a button pressed before the app has started still works', async ({ page }) => {
    test.skip(!process.env.BASE_URL, 'Only the built site shows pages before the app has started');
    let start = () => {};
    const started = new Promise<void>((resolve) => { start = resolve; });
    await page.route('**/assets/*.js', async (route) => { await started; await route.continue(); });
    await page.goto('/openings', { waitUntil: 'commit' });
    await page.getByRole('button', { name: 'Add the Italian Game' }).click();
    start();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(repertoireMenu(page)).toHaveAccessibleName('Repertoire: Italian Game');
  });
});
