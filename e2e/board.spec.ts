import { expect, test, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, playMove, trackErrors } from './helpers';

const open = async (page: Page, query = '') => {
  await page.goto(`/board${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Analysis board' })).toBeVisible();
};
const at = (page: Page) => page.locator('[data-position]');
const load = async (page: Page, text: string) => {
  await page.getByRole('button', { name: 'Load PGN' }).click();
  await page.getByLabel(/^Paste the PGN/).fill(text);
  await page.getByRole('button', { name: 'Put it on the board' }).click();
};
const board = (page: Page) => page.getByRole('grid', { name: 'Board to set up' });
const setUp = (page: Page) => page.getByRole('radio', { name: 'Set up position' }).click();
const analyse = (page: Page) => page.getByRole('button', { name: 'Analyse this position' });
const piece = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const square = (page: Page, name: string) => board(page).locator(`[data-square="${name}"]`);
const middle = async (it: ReturnType<typeof piece>) => { const b = (await it.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
const drag = async (page: Page, from: ReturnType<typeof piece>, to: readonly [number, number]) => {
  await page.mouse.move(...await middle(from));
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 6 });
  await page.mouse.up();
};

test('set up any position: drag, press, remove, and see what is wrong with it', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await setUp(page);

  // Any piece goes anywhere, against all rules, and off the board.
  await drag(page, square(page, 'a1'), await middle(square(page, 'd5')));
  await expect(at(page)).toHaveAttribute('data-position', 'rnbqkbnr/pppppppp/8/3R4/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1');
  await drag(page, square(page, 'd8'), [5, 5]);
  await expect(at(page)).toHaveAttribute('data-position', 'rnb1kbnr/pppppppp/8/3R4/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1');

  await page.getByRole('button', { name: 'Clear board' }).click();
  await expect(page.getByText('White needs a king.')).toBeVisible();
  await expect(analyse(page)).toBeDisabled();

  // From the box: by dragging, and by choosing a piece and painting squares with it.
  await drag(page, piece(page, 'white king'), await middle(square(page, 'e1')));
  await drag(page, piece(page, 'black king'), await middle(square(page, 'e8')));
  await piece(page, 'white pawn').click();
  await square(page, 'a2').click();
  await page.mouse.move(...await middle(square(page, 'c4')));
  await page.mouse.down();
  await page.mouse.move(...await middle(square(page, 'e4')), { steps: 8 });
  await page.mouse.up();
  await expect(at(page)).toHaveAttribute('data-position', '4k3/8/8/8/2PPP3/8/P7/4K3 w - - 0 1');
  await square(page, 'd4').click(); // the same piece again takes it away
  await piece(page, 'Remove pieces').click();
  await square(page, 'a2').click();
  await piece(page, 'Remove pieces').click();
  await square(page, 'c4').click({ button: 'right' });
  await expect(at(page)).toHaveAttribute('data-position', '4k3/8/8/8/4P3/8/8/4K3 w - - 0 1');

  // Press a piece, then where it goes.
  await square(page, 'e4').click();
  await square(page, 'e6').click();
  await page.getByRole('radio', { name: 'Black' }).click();
  await expect(at(page)).toHaveAttribute('data-position', '4k3/8/4P3/8/8/8/8/4K3 b - - 0 1');
  await piece(page, 'white rook').click();
  await square(page, 'e7').click();
  await square(page, 'h1').click();
  await expect(page.getByLabel('White short')).toBeChecked();
  await page.getByLabel('White short').uncheck();
  await expect(at(page)).toHaveAttribute('data-position', '4k3/4R3/4P3/8/8/8/8/4K2R b - - 0 1');
  await page.getByRole('radio', { name: 'White', exact: true }).click();
  await expect(page.getByText("Black is in check, so it has to be Black's move.")).toBeVisible();
  await page.getByRole('radio', { name: 'Black', exact: true }).click();

  // With the keyboard only.
  await square(page, 'e7').focus();
  await page.keyboard.press('Delete');
  await expect(at(page)).toHaveAttribute('data-position', '4k3/8/4P3/8/8/8/8/4K2R b - - 0 1');
  await analyse(page).click();
  await expect(page.getByRole('heading', { name: /White/ })).toBeVisible({ timeout: 30_000 });
  expect(errors.pageErrors).toEqual([]);
});

test('analyse: both sides, variations, the threat, a pasted game, and all of it after a reload', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  await open(page, `?fen=${encodeURIComponent('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 5 4')}`);
  await expect(page).toHaveURL(/\/board$/);
  await page.getByRole('button', { name: 'Show threat' }).click();
  await expect(page.getByText('If Black did nothing, White would play Qxf7#.')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-arrow="h5f7"][data-tone="threat"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Hide threat' }).click();

  const moves = page.getByRole('navigation', { name: 'All moves' });
  await playMove(page, 'a7a6');
  await playMove(page, 'h5f7');
  await expect(page.getByRole('heading', { name: 'Checkmate. White won' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await playMove(page, 'f6h5');
  await expect(moves.getByRole('button')).toHaveText([/a6/, /Nxh5/, /Qxf7#/]);
  await page.reload();
  await expect(moves.locator('[aria-current]')).toHaveText(/Nxh5/);
  await expect(page.getByRole('heading', { name: 'Black is winning' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Delete this move' }).click();
  await expect(moves).not.toContainText('Nxh5');
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(moves).toContainText('Nxh5');

  // Setting up starts from what is on the board, and an unchanged position keeps its moves.
  await setUp(page);
  await expect(at(page)).toHaveAttribute('data-position', /^r1bqkb1r\/pppp1ppp\/2n5\/4p2n/);
  await analyse(page).click();
  await expect(moves).toContainText('Qxf7#');
  await load(page, 'no such thing');
  await expect(page.getByRole('alert')).toContainText('There are no moves in this text');
  await page.getByRole('button', { name: 'Close' }).click();
  await load(page, '[Event "Test"]\n\n1. e4 e5 (1... c5) 2. Nf3 Nc6 *');
  await expect(moves).toContainText('Nc6');
  await page.getByRole('button', { name: 'End of the line (End)' }).click();
  await expect(moves.locator('[aria-current]')).toHaveText(/Nc6/);
  expect(errors.pageErrors).toEqual([]);
});

test('play a position out against Stockfish and go back to analysing', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  await setUp(page);
  await load(page, '4k3/8/8/8/8/8/4P3/4K2R w K - 0 1');
  await setUp(page);
  await page.getByRole('button', { name: 'Play against Stockfish' }).click();
  await page.getByRole('radio', { name: 'Easy' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your move' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Engine analysis' })).toHaveCount(0);
  const moves = page.getByRole('navigation', { name: 'All moves' }).getByRole('button');
  await playMove(page, 'e1g1');
  await expect(moves).toHaveCount(2, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Your move' })).toBeVisible();
  await playMove(page, 'f1f7');
  await page.keyboard.press('ArrowLeft'); // going back doesn't make Stockfish move again
  await page.getByRole('button', { name: 'Stop and analyse' }).click();
  await expect(page.getByRole('heading', { name: /White/ })).toBeVisible({ timeout: 30_000 });
});

test('set up a position with a finger @phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Runs in the phone project');
  await open(page);
  await expectNoHorizontalOverflow(page, 'analysis board');
  await page.getByRole('radio', { name: 'Set up position' }).tap();
  await expectNoHorizontalOverflow(page, 'setting up');
  await page.getByRole('button', { name: 'Clear board' }).tap();
  for (const [name, to] of [['white king', 'g1'], ['black king', 'g8'], ['white queen', 'd1']] as const) {
    await piece(page, name).tap();
    await square(page, to).tap();
  }
  await piece(page, 'white queen').tap();
  await square(page, 'd1').tap();
  await square(page, 'd4').tap();
  await expect(at(page)).toHaveAttribute('data-position', '6k1/8/8/8/3Q4/8/8/6K1 w - - 0 1');

  // A finger that drags carries the piece instead of moving the page.
  const touch = await page.context().newCDPSession(page);
  const [from, to] = [await middle(square(page, 'd4')), await middle(square(page, 'd7'))];
  const send = (type: string, p?: readonly [number, number]) => touch.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
  await send('touchStart', from);
  for (let i = 1; i <= 6; i++) await send('touchMove', [from[0], from[1] + ((to[1] - from[1]) * i) / 6]);
  await send('touchEnd');
  await expect(at(page)).toHaveAttribute('data-position', '6k1/3Q4/8/8/8/8/8/6K1 w - - 0 1');
});
