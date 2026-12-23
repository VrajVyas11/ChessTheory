// Draws the pictures that show up when a link is shared (public/og) and the app icons. Needs the dev server.
// Run it after adding an opening, or after changing a name: node scripts/share-pictures.mjs [id ...] [icons]
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const only = process.argv.slice(2);
const openings = JSON.parse(readFileSync(at('src/content/catalogue.json'), 'utf8'));
const jobs = [{ id: 'home', from: 'italian', name: 'Learn chess openings and remember them', moves: '', text: `${openings.length} openings for White and Black` },
  ...openings.map((o) => ({ id: o.id, from: o.id, name: o.name, moves: o.moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}.${m}`)).join(' '), text: o.tagline }))].filter((j) => !only.length || only.includes(j.id));
mkdirSync(at('public/og'), { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, colorScheme: 'light' });
  await Promise.all(Array.from({ length: 4 }, async () => {
    const page = await context.newPage();
    for (let job; (job = jobs.shift());) {
      await page.goto(`http://localhost:5180/openings/${job.from}`);
      await page.locator('main article header svg').first().waitFor();
      await page.evaluate(({ name, moves, text }) => {
        const board = document.querySelector('main article header svg[role=img]').cloneNode(true);
        const mark = document.querySelector('header a[href="/"]').cloneNode(true);
        const make = (tag, content, style) => Object.assign(document.createElement(tag), { textContent: content, style: `margin:0;max-width:none;animation:none;${style}` });
        const words = make('div', '', 'display:grid;align-content:center;gap:20px;min-width:0');
        mark.style = 'position:absolute;right:56px;bottom:44px;display:flex;align-items:center;gap:14px;font-size:30px;font-weight:600;color:var(--text-0);text-decoration:none';
        const icon = mark.querySelector('svg');
        icon.style = 'width:48px;height:48px';
        words.append(make('h1', name, `font-size:${name.length > 28 ? 52 : 64}px;line-height:1.12`), make('p', moves, 'font-size:27px;font-weight:500;line-height:1.35'), make('p', text, 'font-size:27px;line-height:1.35;color:var(--text-2)'));
        const card = make('div', '', 'position:fixed;inset:0;z-index:99;display:grid;grid-template-columns:510px 1fr;align-items:center;gap:52px;padding:60px 56px;background:var(--bg-base)');
        board.style = 'width:510px;height:510px;border-radius:18px;box-shadow:0 12px 40px rgba(36,30,23,.25)';
        card.append(board, words, mark);
        document.body.replaceChildren(card);
      }, job);
      await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.querySelectorAll('image')].map((x) => Object.assign(new Image(), { src: x.getAttribute('href') }).decode())]));
      await page.screenshot({ path: at(`public/og/${job.id}.jpg`), type: 'jpeg', quality: 82 });
    }
    await page.close();
  }));
  const icon = readFileSync(at('public/favicon.svg'), 'utf8');
  const page = await context.newPage();
  for (const size of only.length && !only.includes('icons') ? [] : [180, 192, 512]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>body{margin:0;background:#b24d14}svg{display:block;width:100vw;height:100vh}</style>${icon}`);
    await page.screenshot({ path: at(`public/icon-${size}.png`) });
  }
} finally {
  await browser.close();
}
