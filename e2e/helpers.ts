import { expect, type Locator, type Page } from '@playwright/test';
import { Chess } from 'chess.js';
import fs from 'node:fs';
import path from 'node:path';

interface PackedNode {
  id: string;
  p: number;
  s: string;
  u: string;
  f: string;
  l: number;
  m?: { san: string; games: number; share: number; loss: number; line: string[] }[];
}

interface PackedRepertoire {
  name: string;
  chapters: { id: string; opening: string; name: string; nodeId: string }[];
  nodes: PackedNode[];
}

const BUNDLED_PATH = path.resolve(process.cwd(), 'src/content/openings/black-pirc-kid.json');

export function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function readBundledRepertoire(): {
  raw: PackedRepertoire;
  byKey: Map<string, PackedNode>;
  childrenById: Map<string, PackedNode[]>;
} {
  const raw = JSON.parse(fs.readFileSync(BUNDLED_PATH, 'utf8')) as PackedRepertoire;
  const byKey = new Map<string, PackedNode>();
  const childrenById = new Map<string, PackedNode[]>();
  const rootId = 'root';
  const startFen = new Chess().fen();
  const list: { id: string; fen: string }[] = [{ id: rootId, fen: startFen }];
  childrenById.set(rootId, []);

  for (const n of raw.nodes) {
    const parent = list[n.p]!;
    childrenById.set(n.id, []);
    childrenById.get(parent.id)!.push(n);
    list.push({ id: n.id, fen: n.f });
    const k = positionKey(n.f);
    if (!byKey.has(k)) byKey.set(k, n);
  }
  return { raw, byKey, childrenById };
}

/** Plays a UCI move on a Board component by clicking or tapping source and destination squares. */
export async function playMove(
  page: Page,
  uci: string,
  opts?: { tap?: boolean; board?: Locator },
): Promise<void> {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promo = uci[4];
  const scope = opts?.board ?? page.locator('[role="grid"]').first();
  const fromCell = scope.locator(`[data-square="${from}"]`);
  const toCell = scope.locator(`[data-square="${to}"]`);

  await expect(fromCell).toBeVisible();
  if (opts?.tap) {
    await fromCell.tap();
    await toCell.tap();
  } else {
    await fromCell.click();
    await toCell.click();
  }

  if (promo) {
    const names: Record<string, string> = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };
    const btn = page.getByRole('button', { name: new RegExp(names[promo] ?? promo, 'i') });
    if (opts?.tap) await btn.tap();
    else await btn.click();
  }
}

/** Reads the ordered SAN moves currently rendered in the ScoreSheet (<ol aria-label="Moves">). */
export async function readScoreSheetMoves(page: Page): Promise<string[]> {
  const sheet = page.getByRole('list', { name: 'Moves' });
  await expect(sheet).toBeVisible();
  return sheet.evaluate((ol) => {
    const sans: string[] = [];
    for (const li of Array.from(ol.querySelectorAll('li'))) {
      // First child is the move number; remaining children are White/Black cells.
      for (const cell of Array.from(li.children).slice(1)) {
        const text = cell.textContent?.trim();
        if (text) sans.push(text);
      }
    }
    return sans;
  });
}

/** Returns the FEN implied by a list of SAN moves (or a move string like "1. e4 d6"). */
export function fenFromMovesText(text: string | string[]): string {
  const chess = new Chess();
  const tokens = Array.isArray(text)
    ? text
    : text
        .replace(/\d+\.+\s*/g, ' ')
        .replace(/…/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
  for (const tok of tokens) {
    const cleaned = tok.replace(/[!?]+$/, '');
    if (!cleaned) continue;
    try {
      chess.move(cleaned);
    } catch {
      break;
    }
  }
  return chess.fen();
}

/** Picks a legal UCI move in `fen` that differs from `avoidUci`. */
export function pickDifferentLegalMove(fen: string, avoidUci?: string): string {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  const chosen = moves.find((m) => `${m.from}${m.to}${m.promotion ?? ''}` !== avoidUci);
  if (!chosen) throw new Error(`No alternative legal move in ${fen}`);
  return `${chosen.from}${chosen.to}${chosen.promotion ?? ''}`;
}

/** Reads the UCI of the single green ("good") arrow currently drawn on the board. */
export async function waitForGoodArrow(page: Page, timeout = 10_000): Promise<string> {
  const arrow = page.locator('[data-arrow][data-tone="good"]').first();
  await expect(arrow).toBeVisible({ timeout });
  const uci = await arrow.getAttribute('data-arrow');
  if (!uci || uci.length < 4) throw new Error(`Invalid arrow attribute: ${uci}`);
  return uci;
}

/** The lesson's one instruction: "Play 1…d6", "Your move", "You've seen all 6 moves" and so on. */
export const instruction = (page: Page) => page.getByRole('region', { name: 'Lesson' }).getByRole('heading', { level: 2 });

/** Follows the arrows to the end of step 1 and returns the moves played. */
export async function seeTheMoves(page: Page, opts?: { tap?: boolean }): Promise<string[]> {
  const played: string[] = [];
  while (true) {
    await expect(instruction(page)).toHaveText(/^(Play \d|You've seen)/, { timeout: 10_000 });
    const title = await instruction(page).textContent();
    if (title!.startsWith("You've seen")) return played;
    const uci = await waitForGoodArrow(page);
    played.push(uci);
    await playMove(page, uci, opts);
    await expect(instruction(page)).not.toHaveText(title!);
  }
}

/** Learns one line in all its steps, then uses the button that names what comes next. */
export async function completeFirstLessonLine(page: Page, opts?: { tap?: boolean; finish?: boolean }): Promise<string[]> {
  const press = (name: RegExp | string) => {
    const button = page.getByRole('button', { name });
    return opts?.tap ? button.tap() : button.click();
  };
  const moves = await seeTheMoves(page, opts);
  await press(/^Play it from memory$/);
  const played = page.getByRole('list', { name: 'Moves' }).locator('li > :not(:first-child):not(:empty)');
  for (const uci of moves) {
    await expect(instruction(page)).toHaveText('Your move', { timeout: 10_000 });
    const before = await played.count();
    await playMove(page, uci, opts);
    // The opponent may already have replied by the next browser poll.
    // After the last move a low panel gives the place of the moves to what is said about the line.
    await expect.poll(async () => (await played.count()) > before || (await instruction(page).textContent()) === 'You know this line', { timeout: 10_000 }).toBe(true);
  }
  await expect(instruction(page)).toHaveText('You know this line', { timeout: 10_000 });
  await press(opts?.finish ? /^(Finish for today|See your results)$/ : /^(Next line: |See your results)/);
  return moves;
}

/** The results page, or the first step of the next line. */
export async function lessonMovedOn(page: Page): Promise<'results' | 'next line'> {
  const results = page.getByRole('heading', { level: 1, name: /lines? learned$/ });
  const next = instruction(page).filter({ hasText: /^(Play \d|Watch|White is|Black is)/ });
  await expect(results.or(next)).toBeVisible();
  return (await results.isVisible()) ? 'results' : 'next line';
}

/** The repertoire menu at the top of the side menu. */
export const repertoireMenu = (page: Page) => page.getByRole('button', { name: /^Repertoire: / });

export async function chooseRepertoire(page: Page, name: string): Promise<void> {
  await repertoireMenu(page).click();
  await page.locator('header').getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(repertoireMenu(page)).toHaveAccessibleName(`Repertoire: ${name}`);
}

/** Collects console errors and uncaught page errors for a page. */
export function trackErrors(page: Page): { consoleErrors: string[]; pageErrors: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });
  return { consoleErrors, pageErrors };
}

/** Asserts that the page has no horizontal overflow. */
export async function expectNoHorizontalOverflow(page: Page, label?: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow${label ? ` on ${label}` : ''}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}
