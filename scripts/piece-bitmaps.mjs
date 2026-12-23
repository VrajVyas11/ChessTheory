// Draws the vector pieces of src/board/pieces.tsx into src/board/bitmaps, which the small boards use. Needs the dev server.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SIZE = 128;
const to = fileURLToPath(new URL('../src/board/bitmaps/', import.meta.url));
mkdirSync(to, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:5180/library');
  const drawn = await page.evaluate(async (size) => {
    const { PIECE_SRC } = await import('/src/board/pieces.tsx');
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const ctx = canvas.getContext('2d');
    const out = {};
    for (const [code, src] of Object.entries(PIECE_SRC)) {
      const image = Object.assign(new Image(size, size), { src });
      await image.decode();
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(image, 0, 0, size, size);
      out[code] = canvas.toDataURL('image/webp', 1).split(',')[1];
    }
    return out;
  }, SIZE);
  for (const [code, data] of Object.entries(drawn)) writeFileSync(`${to}${code}.webp`, Buffer.from(data, 'base64'));
} finally {
  await browser.close();
}
