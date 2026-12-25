import { expect, test } from '@playwright/test';
import { completeFirstLessonLine, expectNoHorizontalOverflow, lessonMovedOn, trackErrors } from './helpers';

test('a finished line can be found on the map and tested', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  await page.goto('/test');
  // Nothing is finished yet, so the page leads to a lesson instead of an empty test.
  await expect(page.getByRole('main').getByRole('link', { name: /learn/i }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Test me on/ })).toHaveCount(0);

  await page.goto('/train?mode=learn');
  await completeFirstLessonLine(page);
  await lessonMovedOn(page);

  await page.goto('/repertoire');
  await expect(page.getByRole('heading', { level: 1, name: 'Your repertoire' })).toBeVisible();
  await page.goto('/learn');
  await page.getByRole('navigation', { name: 'Show' }).getByRole('link', { name: 'Tree' }).click();
  await expect(page).toHaveURL(/\/repertoire$/);
  const map = page.getByRole('tree');
  await expect(map.getByRole('treeitem').first()).toBeVisible();
  await expect(page.getByText(/^1 of \d+ lines learned$/).first()).toBeVisible();
  await map.getByRole('treeitem').nth(1).click();
  await expect(page).toHaveURL(/\/repertoire\?node=/);
  await expectNoHorizontalOverflow(page, 'Your repertoire');

  await page.getByRole('link', { name: /^Test me on this/ }).click();
  await expect(page).toHaveURL(/\/test\?node=/);
  await page.getByRole('button', { name: /^Test me on/ }).click();
  await expect(page.getByText(/^Question 1 of \d+$/)).toBeVisible();
  await page.getByRole('button', { name: "I don't know" }).click();
  await expect(page.getByRole('heading', { name: /^The move is / })).toBeVisible();
  await page.getByRole('button', { name: 'End test' }).click();
  await expect(page.getByRole('button', { name: 'New test' })).toBeVisible();

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('other moves can be tried in the middle of a lesson', async ({ page }) => {
  await page.goto('/train?mode=learn');
  const question = page.getByRole('heading', { level: 2, name: /^Play 1/ });
  await expect(question).toBeVisible();
  const asked = await question.textContent();
  await page.getByRole('button', { name: 'Try other moves' }).click();
  await expect(page.getByRole('heading', { name: 'Try it out' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to the lesson' }).click();
  await expect(question).toHaveText(asked!);
  await page.getByRole('link', { name: 'Back to Today' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('nothing moves between the three views of a repertoire', async ({ page }) => {
  await page.goto('/learn');
  const tabs = page.getByRole('navigation', { name: 'Show' });
  const places = () => page.evaluate(() => {
    const head = document.querySelector('main h1')!.parentElement!;
    const next = head.nextElementSibling!.getBoundingClientRect();
    return [...[...head.children].map((e) => e.getBoundingClientRect()).flatMap((r) => [r.x, r.y, r.width]), next.x, next.y, next.width].map(Math.round);
  });
  await expect(page.getByRole('region', { name: 'You are here' })).toBeVisible();
  await page.waitForTimeout(300);
  const before = await places();
  for (const [name, there] of [['Tree', page.getByRole('tree')], ['All lines', page.getByPlaceholder('Search moves or names')], ['Chapters', page.getByRole('region', { name: 'You are here' })]] as const) {
    await tabs.getByRole('link', { name, exact: true }).click();
    await expect(there).toBeVisible();
    expect(await places()).toEqual(before);
  }
});

test('the tree shows every line, and can be zoomed, pulled along and seen whole', async ({ page }) => {
  await page.goto('/repertoire');
  const tree = page.getByRole('tree');
  const zoom = page.getByRole('group', { name: 'Zoom' });
  await expect(tree.getByRole('treeitem').first()).toBeVisible();
  await expect(tree.getByRole('button', { name: /^Show \d+ lines?$/ })).toHaveCount(0);

  const scrolled = () => tree.evaluate((e) => [e.scrollLeft, e.scrollTop]);
  const box = (await tree.boundingBox())!;
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 150, { steps: 4 });
  await page.mouse.up();
  expect(await scrolled()).toEqual([100, 150]);
  await expect(page).toHaveURL(/\/repertoire$/);

  await zoom.getByRole('button', { name: 'Larger' }).click();
  await expect(zoom).toContainText('120%');
  await page.getByRole('button', { name: 'Fill the window' }).click();
  await page.getByRole('button', { name: 'Whole tree' }).click();
  await expect.poll(() => tree.evaluate((e) => e.scrollHeight <= e.clientHeight + 2 && e.scrollWidth <= e.clientWidth + 2)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Fill the window' })).toBeVisible();
  await zoom.getByRole('button', { name: '%' }).click();
  await expect(zoom).toContainText('100%');
});
