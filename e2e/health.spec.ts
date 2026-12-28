import { expect, test } from '@playwright/test';
import { completeFirstLessonLine, lessonMovedOn, expectNoHorizontalOverflow, trackErrors } from './helpers';

const ROUTES = ['/', '/learn', '/practice', '/train?mode=learn', '/train?mode=review', '/train?mode=punish', '/train?mode=weak', '/spar', '/puzzles', '/puzzles?daily=1', '/puzzles?opening=italian', '/endgames', '/model', '/explore', '/board', '/lines', '/repertoire', '/test', '/games', '/games/practice', '/insights', '/openings', '/openings/italian', '/library', '/settings'];

test.describe('Phone layout @phone', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'Runs in the phone project');
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test('bottom navigation, no horizontal overflow on any route, and learn a line by tapping @phone', async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    await page.goto('/');

    // Bottom navigation items sit near the bottom edge on 390px viewport.
    const mainNav = page.getByRole('navigation', { name: 'Main' });
    for (const label of ['Today', 'Learn', 'Practice', 'Games']) {
      const link = mainNav.getByRole('link', { name: label });
      await expect(link).toBeVisible();
      // The ready-made page gives way to the app while it starts, so the link may be replaced once.
      await expect.poll(async () => { const box = await link.boundingBox(); return box ? box.y + box.height : 0; }, { message: `Bottom edge of ${label}` }).toBeGreaterThanOrEqual(800);
    }

    // Everything else is one tap away, in the More sheet.
    await mainNav.getByRole('button', { name: 'More' }).tap();
    const more = page.getByRole('dialog', { name: 'More' });
    for (const label of ['Your repertoire', 'Explore', 'Weak spots', 'Insights', 'Library', 'Settings']) await expect(more.getByRole('link', { name: label })).toBeVisible();
    await more.getByRole('link', { name: 'Your repertoire' }).tap();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(more).toBeHidden();

    // No horizontal overflow across all screens.
    for (const route of ROUTES) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
      await expectNoHorizontalOverflow(page, route);
    }

    // Tap through learning a line on Today -> Train.
    await page.goto('/');
    await page.getByRole('link', { name: 'Learn your first line' }).tap();
    await expect(page).toHaveURL(/\/train\?mode=learn/);
    await completeFirstLessonLine(page, { tap: true });
    await lessonMovedOn(page);

    expect(errors.consoleErrors, `Console errors: ${errors.consoleErrors.join('\n')}`).toEqual([]);
    expect(errors.pageErrors, `Page errors: ${errors.pageErrors.join('\n')}`).toEqual([]);
  });
});

test.describe('Side menu', () => {
  test('every link opens its page and marks itself as current', async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link', { name: 'Settings' })).toBeVisible();
    const links = await nav.getByRole('link').evaluateAll((all) => all.map((a) => ({ label: a.getAttribute('aria-label') ?? a.textContent!.trim(), to: a.getAttribute('href')! })));
    expect(links.map((l) => l.label)).toEqual(expect.arrayContaining(['Today', 'Openings', 'Your repertoire', 'Review', 'Practice game', 'Puzzles', 'Explore', 'Games', 'Insights', 'Your mistakes', 'Library', 'Settings']));
    for (const { label, to } of links) {
      const link = nav.getByRole('link', { name: label, exact: true });
      await link.click();
      expect(new URL(page.url()).pathname, label).toBe(to.split('?')[0]);
      await expect(link, label).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('main').getByRole('heading', { level: 1 }).or(page.getByRole('main').getByRole('heading', { level: 2 })).first(), label).toBeVisible();
    }
  });

  test('collapses to icons and stays that way after a reload', async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(page.getByRole('main')).toBeVisible();
    // The page that came with the file is swapped for the live one while this looks, so it may find nothing at first.
    let wide = 0;
    await expect.poll(async () => (wide = (await page.getByRole('main').boundingBox())?.width ?? 0)).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
    expect((await page.getByRole('main').boundingBox())!.width).toBeGreaterThan(wide);
    await expect(nav.getByRole('link', { name: 'Weak spots' })).toBeVisible();
  });
});

test.describe('Route health', () => {
  test('no console errors or page errors on any route', async ({ page }) => {
    test.setTimeout(90_000);
    const errors = trackErrors(page);
    await page.route('**/api/explorer?*', (route) => route.fulfill({ json: { white: 10, draws: 5, black: 5, moves: [] } }));

    for (const route of ROUTES) {
      await page.goto(route);
      await expect(page.getByRole('main').getByRole('heading').first(), route).toBeVisible();
    }

    expect(errors.consoleErrors, `Console errors:\n${errors.consoleErrors.join('\n')}`).toEqual([]);
    expect(errors.pageErrors, `Page errors:\n${errors.pageErrors.join('\n')}`).toEqual([]);
  });
});
