import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

type Packed = [string, string, string, number, number[], string, number];
const { puzzles } = JSON.parse(readFileSync('src/puzzles/puzzles.json', 'utf8')) as { puzzles: Packed[] };
/** Two moves to find, no promotion. */
const easy = puzzles.find(([, , moves, rating]) => moves.split(' ').length === 4 && !/[qrbn]( |$)/.test(moves) && rating > 1100 && rating < 1300)!;

async function move(page: Page, fen: string, uci: string) {
  const box = (await page.getByLabel('Puzzle board').boundingBox())!;
  const grid = (await page.getByLabel('Puzzle board').locator('[role="grid"]').or(page.getByRole('grid', { name: 'Puzzle board' })).first().boundingBox()) ?? box;
  const flipped = fen.split(' ')[1] === 'w';   // the opponent moves first
  for (const square of [uci.slice(0, 2), uci.slice(2, 4)]) {
    const x = square.charCodeAt(0) - 97, y = 8 - Number(square[1]);
    await page.mouse.click(grid.x + ((flipped ? 7 - x : x) + 0.5) * grid.width / 8, grid.y + ((flipped ? 7 - y : y) + 0.5) * grid.height / 8);
  }
}

test('a puzzle is solved, counted once and remembered', async ({ page }) => {
  const [id, fen, moves] = easy;
  const uci = moves.split(' ');
  await page.goto(`/puzzles?id=${id}`);
  await expect(page.getByRole('heading', { name: /to move$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hint' })).toBeEnabled();
  await move(page, fen, uci[1]!);
  await expect(page.getByRole('heading', { name: 'Right, keep going' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hint' })).toBeEnabled();
  await move(page, fen, uci[3]!);
  await expect(page.getByRole('heading', { name: 'Solved' })).toBeVisible();
  await expect(page.getByText(/Your rating is now 12\d\d/)).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 of 1000')).toBeVisible();
  await expect(page.getByText('your rating stays the same')).toBeVisible();
});

test('a missed puzzle can be found again, and Rush runs and ends', async ({ page }) => {
  await page.goto('/puzzles');
  await page.getByRole('button', { name: 'Show solution' }).click();
  await expect(page.getByRole('heading', { name: 'The solution' })).toBeVisible();
  await page.getByRole('button', { name: 'Next puzzle' }).click();
  await page.getByRole('combobox', { name: /Theme/ }).click();
  await page.getByRole('option', { name: 'Ones you missed' }).click();
  await expect(page.getByText('You have tried this one before')).toBeVisible();
  await page.getByRole('radio', { name: 'Rush' }).click();
  await page.getByRole('button', { name: 'Start Rush' }).click();
  await expect(page.getByRole('timer')).toHaveText(/2:5\d/);
  await page.getByRole('button', { name: 'End now' }).click();
  await expect(page.getByRole('heading', { name: '0 solved' })).toBeVisible();
});
