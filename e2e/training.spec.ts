import { expect, test } from '@playwright/test';
import {
  completeFirstLessonLine,
  expectNoHorizontalOverflow,
  instruction,
  seeTheMoves,
  fenFromMovesText,
  pickDifferentLegalMove,
  playMove,
  positionKey,
  readBundledRepertoire,
  readScoreSheetMoves,
  waitForGoodArrow,
} from './helpers';

test.describe('Training, Practice and Spar', () => {
  test('Today -> learn the first line and progress persists after reload', async ({ page }) => {
    // It plays a whole line, which takes a while on a busy computer.
    test.setTimeout(90_000);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const learnLink = page.getByRole('link', { name: 'Learn your first line' });
    await expect(learnLink).toBeVisible();
    const learnedHeading = page.getByRole('heading', { name: /positions learned/i });
    const initialText = await learnedHeading.textContent();
    expect(initialText).toMatch(/^0 of \d+ positions learned/);

    await learnLink.click();
    await expect(page).toHaveURL(/\/train\?mode=learn/);
    // A default session queues several new lines; the results page names the way back.
    await completeFirstLessonLine(page, { finish: true });
    await expect(page.getByRole('heading', { level: 1, name: '1 line learned' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to Today' }).click();
    await expect(page).toHaveURL(/\/$/);

    const updatedText = await learnedHeading.textContent();
    expect(updatedText).not.toBe(initialText);
    expect(updatedText).toMatch(/^[1-9]\d* of \d+ positions learned/);

    await page.reload();
    await expect(learnedHeading).toHaveText(updatedText!);
  });

  test('Wrong move in recall shows explanation, Hint reveals the right move, and user can continue', async ({ page }) => {
    await page.goto('/train?mode=learn');
    const played = await seeTheMoves(page);
    await page.getByRole('button', { name: /^Play it from memory$/ }).click();
    await expect(instruction(page)).toHaveText('Your move', { timeout: 10_000 });

    // Play a wrong move at the first recall decision.
    const expectedUci = played[0]!;
    const movesBefore = await readScoreSheetMoves(page);
    const fen = fenFromMovesText(movesBefore);
    const wrongUci = pickDifferentLegalMove(fen, expectedUci);
    await playMove(page, wrongUci);

    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(/isn't the move|is good, but not in this line/);

    // Hint button in recall returns with a piece hint, then "Show the move" draws the right move arrow.
    await alert.getByRole('button', { name: 'Give me a hint' }).click();
    await expect(page.getByText(/Move the .+ from /)).toBeVisible();

    await page.getByRole('button', { name: 'Show me the move' }).click();
    const revealedArrow = await waitForGoodArrow(page);
    expect(revealedArrow).toBe(expectedUci);

    // User can play the revealed move and continue.
    await playMove(page, expectedUci);
    await expect(async () => {
      const movesAfter = await readScoreSheetMoves(page);
      expect(movesAfter.length).toBeGreaterThan(movesBefore.length);
    }).toPass({ timeout: 10_000 });
  });

  test('Nothing hints at our next move until the opponent has replied', async ({ page }) => {
    await page.goto('/train?mode=learn');
    for (let i = 0; i < 3; i++) {
      await expect(instruction(page)).toHaveText(/^Play \d/, { timeout: 10_000 });
      const before = (await readScoreSheetMoves(page)).length;
      await playMove(page, await waitForGoodArrow(page));
      const seen = await page.evaluate(async () => {
        const early: string[] = [];
        const at = () => document.querySelectorAll('ol[aria-label="Moves"] [aria-current]').length && [...document.querySelectorAll('ol[aria-label="Moves"] li > :not(:first-child)')].filter((c) => c.textContent).length;
        const start = at();
        const until = performance.now() + 1500;
        while (performance.now() < until && at() === start) {
          const arrow = document.querySelector('[data-arrow]')?.getAttribute('data-arrow');
          const title = document.querySelector('section[aria-label="Lesson"] h2')?.textContent ?? '';
          if (arrow) early.push(arrow);
          if (title.startsWith('Play ')) early.push(title);
          await new Promise(requestAnimationFrame);
        }
        return { early, replied: at() !== start };
      });
      expect(seen).toEqual({ early: [], replied: true });
      expect((await readScoreSheetMoves(page)).length).toBe(before + 2);
    }
  });

  test('A wrong move while seeing the moves is explained and can be tried again', async ({ page }) => {
    await page.goto('/train?mode=learn');
    const right = await waitForGoodArrow(page);
    const fen = fenFromMovesText(await readScoreSheetMoves(page));
    await playMove(page, pickDifferentLegalMove(fen, right));
    const alert = page.getByRole('alert');
    await expect(alert).toContainText(/isn't the move|is good, but not in this line/);
    await alert.getByRole('button', { name: 'Try again' }).click();
    expect(await waitForGoodArrow(page)).toBe(right);
  });

  test('Practice modes including Review and Spar opponent reply', async ({ page }) => {
    const { raw, byKey, childrenById } = readBundledRepertoire();

    await page.goto('/practice');
    await expect(page.getByRole('heading', { name: 'Practice', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Start a game' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: /^New lines/ })).toBeVisible();
    // Modes with nothing to do say so and aren't links.
    await expect(page.getByText('Nothing to review yet. Learn a line first.')).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: /^Review/ })).toHaveCount(0);
    // Weak spots has places where many players go wrong, also before anything was missed. Each says why it is asked.
    await page.getByRole('main').getByRole('link', { name: /^Weak spots.*10 moves/ }).click();
    await expect(page.getByText(/^You haven't learned this move yet\. \d+% of club players go wrong here\.$/)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/^Line 1 of \d+$/)).toBeVisible();
    await page.getByRole('link', { name: 'Back to Practice' }).click();

    // Check Spar (Practice game): opponent answers after our move.
    await page.getByRole('link', { name: 'Start a game' }).click();
    await expect(page).toHaveURL(/\/spar/);
    await expect(page.getByRole('grid', { name: 'Practice game' })).toBeVisible({ timeout: 10_000 });

    // White makes the first move automatically.
    await expect(page.getByRole('heading', { name: 'Your move' })).toBeVisible({ timeout: 10_000 });
    const firstMoves = await readScoreSheetMoves(page);
    expect(firstMoves.length).toBeGreaterThanOrEqual(1);

    // Look up our expected Black reply dynamically from bundled repertoire JSON.
    const fenAfterWhite = fenFromMovesText(firstMoves);
    const whiteNode = byKey.get(positionKey(fenAfterWhite));
    const replyCandidates = whiteNode ? (childrenById.get(whiteNode.id) ?? []) : [];
    expect(replyCandidates.length, `No reply found in ${raw.name} after "${firstMoves.join(' ')}"`).toBeGreaterThan(0);
    const ourReply = replyCandidates[0]!;

    await playMove(page, ourReply.u);

    // Wait for White's second move to appear in the ScoreSheet (or end of repertoire).
    await expect(async () => {
      const updatedMoves = await readScoreSheetMoves(page);
      const ended = await page.getByText('End of your repertoire').isVisible();
      expect(ended || updatedMoves.length > firstMoves.length + 1).toBe(true);
    }).toPass({ timeout: 10_000 });
  });

  test('Punish mistakes loads opponent mistakes from the bundled repertoire', async ({ page }) => {
    await page.goto('/practice');
    await page.getByRole('radio', { name: 'Advanced' }).click();
    await page.getByRole('main').getByRole('link', { name: /^Punish mistakes/ }).click();
    await expect(page).toHaveURL(/\/train\?mode=punish/);
    await expect(page.getByRole('grid', { name: 'Training board' })).toBeVisible();
    const lines = page.getByRole('list', { name: 'Lines in this session' });
    for (const [width, height] of [[1366, 768], [1536, 864], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await lines.getByRole('listitem').last().hover();
      await expectNoHorizontalOverflow(page, 'Punish mistakes');
      const counter = await page.getByText(/^Line \d+ of \d+$/).boundingBox();
      expect(counter).not.toBeNull();
      const back = page.getByRole('link', { name: 'Back to Practice' });
      await expect(back).toBeVisible();
      expect((await back.boundingBox())!.y).toBeLessThan(counter!.y);
    }
  });
});
