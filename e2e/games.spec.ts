import { expect, test, type Page } from '@playwright/test';
import { playMove, trackErrors } from './helpers';

const MOVES = '1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Nf3 Bg7 5. Be2 O-O 6. O-O Nxe4 7. Nxe4 d5 8. Ng3 Nc6 9. c3 e6 10. Bg5';
/** Byrne against Fischer, 1956. Long enough to be caught at work. */
const LONG = '1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5 6. Qb3 dxc4 7. Qxc4 c6 8. e4 Nbd7 9. Rd1 Nb6 10. Qc5 Bg4 11. Bg5 Na4 12. Qa3 Nxc3 13. bxc3 Nxe4 14. Bxe7 Qb6 15. Bc4 Nxc3 16. Bc5 Rfe8+ 17. Kf1 Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6 24. Qb4 Ra4 25. Qxb6 Nxd1 26. h3 Rxa2 27. Kh2 Nxf2 28. Re1 Rxe1 29. Qd8+ Bf8 30. Nxe1 Bd5 31. Nf3 Ne4 32. Qb8 b5 33. h4 h5 34. Ne5 Kg7 35. Kg1 Bc5+ 36. Kf1 Ng3+ 37. Ke1 Bb4+ 38. Kd1 Bb3+ 39. Kc1 Ne2+ 40. Kb1 Nc3+ 41. Kc1 Rc2#';
const pgn = `[Event "Live Chess"]\n[White "Rival"]\n[Black "Learner"]\n[Result "1-0"]\n[ECO "B08"]\n[ECOUrl "https://www.chess.com/openings/Pirc-Defense-Classical-Variation"]\n\n${MOVES} 1-0\n`;
const month = {
  games: [{
    url: 'https://www.chess.com/game/live/1', pgn, time_control: '600', end_time: Math.floor(Date.now() / 1000) - 3600, rated: true, rules: 'chess', time_class: 'rapid',
    white: { username: 'Rival', rating: 1210, result: 'win' }, black: { username: 'Learner', rating: 1195, result: 'resigned' },
  }],
};

/** Stands in for Chess.com, so the test never touches the real site. */
async function fakeChesscom(page: Page, played = month) {
  await page.route('https://api.chess.com/**', (route) => {
    const url = new URL(route.request().url()).pathname;
    const headers = { 'access-control-allow-origin': '*' };
    if (!url.startsWith('/pub/player/learner')) return route.fulfill({ status: 404, headers, json: {} });
    if (url.endsWith('/archives')) return route.fulfill({ headers, json: { archives: ['https://api.chess.com/pub/player/learner/games/2026/12'] } });
    if (url.includes('/games/')) return route.fulfill({ headers, json: played });
    return route.fulfill({ headers, json: { username: 'learner', url: 'https://www.chess.com/member/Learner' } });
  });
}

test('Your games: import, review with the engine, see the mistake and replay it', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  await fakeChesscom(page);

  await page.goto('/games');
  await page.getByLabel('Chess.com username').fill('Learner');
  await page.getByRole('button', { name: 'Import games' }).click();
  const row = page.getByRole('link', { name: /Rival/ });
  await expect(row).toContainText('Lost');
  await expect(row).toContainText('You left with 6…Nxe4');

  await row.click();
  await page.getByRole('button', { name: 'Review game' }).click();
  // The page of the game shows how far the review is.
  await expect(page.getByRole('heading', { name: 'Reviewing the game' })).toBeVisible();
  await expect(page.getByText(/^Move \d+ of 10$/)).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Review progress' })).toBeVisible();

  // Stage one: the summary, with classes for both sides.
  await expect(page.getByRole('button', { name: 'Start review' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/^\d+\.\d\s*accuracy$/)).toHaveCount(2);
  await expect(page.getByRole('row', { name: /^Game rating/ }).getByRole('cell')).toHaveText([/^\d{3,4}$/, /^\d{3,4}$/]);
  await expect(page.getByRole('row', { name: /^Book/ })).toBeVisible();
  await page.getByRole('button', { name: /(mistake|blunder|miss) by Black, step through them/ }).first().click();

  // Stage two: the move with its badge, an explanation that keeps the answer to itself, and a retry.
  await expect(page.getByRole('heading', { level: 2, name: /^Nxe4 is a (mistake|blunder|miss)$/ })).toBeVisible();
  const board = page.getByRole('grid', { name: 'Game review board' });
  await expect(page.getByRole('img', { name: /^(Mistake|Blunder|Miss)$/ })).toBeVisible();
  await expect(page.locator('[data-arrow][data-tone="good"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('heading', { name: 'Find a better move' })).toBeVisible();
  await expect(page.locator('[data-arrow]')).toHaveCount(0);
  await playMove(page, 'f6e4', { board });
  await expect(page.getByRole('heading', { name: 'Nxe4 is not it' })).toBeVisible();
  await expect(page.locator('[data-arrow]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('button', { name: 'Show the move' }).click();
  const better = await page.locator('[data-arrow][data-tone="good"]').first().getAttribute('data-arrow');
  await playMove(page, better!, { board });
  await expect(page.getByRole('heading', { name: /is right$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Back to the game' }).click();

  // Any move can be tried, and one press leads back.
  await page.getByRole('button', { name: 'Starting position' }).click();
  await expect(page.getByRole('heading', { name: 'Starting position' })).toBeVisible();
  await playMove(page, 'a2a4', { board });
  await expect(page.getByRole('heading', { name: 'Your own line' })).toBeVisible();
  await expect(page.getByText(/The engine would play/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Back to the game' }).click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('list', { name: 'Moves' }).locator('[aria-current]')).toHaveText(/^e4/);
  await page.getByRole('button', { name: 'Summary' }).click();
  await page.getByRole('button', { name: 'Start review' }).click();
  // The button to go on never moves, whichever buttons stand beside it.
  const on = page.getByRole('button', { name: /^Next$/ });
  const places = new Set<string>();
  for (let i = 0; i < 8; i++) {
    const box = (await on.boundingBox())!;
    places.add(`${Math.round(box.x)} ${Math.round(box.y)} ${Math.round(box.width)}`);
    await on.click();
  }
  expect([...places]).toHaveLength(1);
  await page.getByRole('button', { name: 'Summary' }).click();
  await expect(page.getByRole('button', { name: 'Start review' })).toBeVisible();

  // Everything is still there after a reload, and the other pages use it.
  await page.goto('/insights');
  await expect(page.getByText(/^1 game · 0 won/)).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'From your games' })).toBeVisible();
  await page.goto('/games/practice');
  await expect(page.getByRole('heading', { name: 'Find the better move' })).toBeVisible();
  expect(errors.pageErrors).toEqual([]);
});

test('Your games: an unknown player gets a clear message', async ({ page }) => {
  await fakeChesscom(page);
  await page.goto('/games');
  await page.getByLabel('Chess.com username').fill('Nobody123');
  await page.getByRole('button', { name: 'Import games' }).click();
  await expect(page.getByRole('alert')).toContainText('There is no player called "Nobody123" on Chess.com');
});

const OTHERS = `[Event "Club evening"]\n[White "Anna"]\n[Black "Boris"]\n[Result "0-1"]\n\n1. f3 e5 2. a3 d5 3. g4 Qh4# 0-1\n`;

test('Review any game: paste the PGN of a game between other people', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  await page.goto('/games');
  await page.getByRole('button', { name: 'Review any game' }).click();
  const dialog = page.getByRole('dialog', { name: 'Review any game' });

  // A single Chess.com link can't be opened. The dialog says so and offers another way.
  await dialog.getByLabel('PGN or Lichess link').fill('https://www.chess.com/game/live/123456789');
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Copy the PGN');
  await expect(dialog.getByRole('button', { name: 'Find it by username' })).toBeVisible();

  await dialog.getByLabel('PGN or Lichess link').fill(OTHERS);
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog.getByText('Anna vs Boris')).toBeVisible();
  await dialog.getByRole('radio', { name: 'Boris' }).click();
  await dialog.getByRole('button', { name: 'Review this game' }).click();
  await expect(page.getByRole('button', { name: 'Start review' })).toBeVisible({ timeout: 50_000 });
  await expect(page.getByText('Black won by checkmate')).toBeVisible();
  await page.getByRole('button', { name: /by White, step through them/ }).last().click();
  await expect(page.getByRole('heading', { level: 2, name: /^g4 is a (blunder|mistake)$/ })).toBeVisible();

  // It is in the list, marked, and stays out of everything about the user.
  await page.goto('/games');
  await expect(page.getByRole('link', { name: /Anna vs Boris/ })).toContainText('Other players');
  await page.goto('/insights');
  await expect(page.getByRole('link', { name: 'Connect an account' })).toBeVisible();
  await page.goto('/games/practice');
  await expect(page.getByText(/Connect Chess.com or Lichess to start/)).toBeVisible();
  expect(errors.pageErrors).toEqual([]);
});

test('A review goes on while you look around, stops when asked, and carries on after a reload', async ({ page }) => {
  test.setTimeout(120_000);
  await fakeChesscom(page, { games: [{ ...month.games[0]!, pgn: pgn.replace(MOVES, LONG) }] });
  await page.goto('/games');
  await page.getByLabel('Chess.com username').fill('Learner');
  await page.getByRole('button', { name: 'Import games' }).click();
  await page.getByRole('button', { name: 'Review game' }).click();
  const bar = page.getByRole('region', { name: 'Review in progress' });
  await expect(bar).toContainText(/Move \d+ of 41/);
  await expect(page.getByRole('link', { name: /Rival/ }).getByRole('progressbar')).toBeVisible();
  await page.getByRole('link', { name: 'Insights', exact: true }).click();
  await expect(bar).toBeVisible();

  await bar.getByRole('button', { name: 'Stop' }).click();
  await expect(bar).toHaveCount(0);
  await page.getByRole('button', { name: 'Review game' }).click();
  await expect(bar).toContainText(/Move \d+ of 41/);
  await page.reload();
  await expect(bar).toBeVisible({ timeout: 10_000 });
  await expect(bar).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByText(/1 reviewed/)).toBeVisible();
});

test('a game is reviewed with the full engine too', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  // Engines started by the page. The threads an engine starts by itself don't count.
  const engines: string[] = [];
  await page.exposeFunction('engineStarts', (file: string) => { engines.push(file.split('#')[0]!); });
  await page.addInitScript(() => {
    const Original = window.Worker;
    window.Worker = class extends Original {
      constructor(file: string | URL, options?: WorkerOptions) {
        super(file, options);
        (window as unknown as { engineStarts: (file: string) => void }).engineStarts(String(file));
      }
    };
  });
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Download' }).click();
  await expect(page.getByText(/In use for analysis/)).toBeVisible({ timeout: 60_000 });

  await fakeChesscom(page, { games: [{ ...month.games[0]!, pgn: pgn.replace(MOVES, LONG) }] });
  await page.goto('/games');
  await page.getByLabel('Chess.com username').fill('Learner');
  await page.getByRole('button', { name: 'Import games' }).click();
  await page.getByRole('button', { name: 'Review game' }).click();
  const bar = page.getByRole('region', { name: 'Review in progress' });
  await expect(bar).toContainText(/Move ([5-9]|\d\d) of 41/, { timeout: 40_000 });

  // A review that was cut off carries on, with the same engine.
  await page.reload();
  await expect(bar).toBeVisible({ timeout: 10_000 });
  await expect(bar).toHaveCount(0, { timeout: 120_000 });
  await expect(page.getByRole('link', { name: /Rival/ })).toContainText(/\d+% accuracy/);
  // One before the reload and one after it, because each takes a lot of memory.
  expect(engines).toEqual(['/engine/full.js', '/engine/full.js']);
  expect(errors.pageErrors).toEqual([]);
});
