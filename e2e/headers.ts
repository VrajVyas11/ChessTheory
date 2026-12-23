import type { Page } from '@playwright/test';
import fs from 'node:fs';

const { headers } = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] };
const live = Object.fromEntries(headers[0]!.headers.map((h) => [h.key.toLowerCase(), h.value]));
// Vite's dev server puts its own scripts and styles in the page, which the built site doesn't have.
const dev = { ...live, 'content-security-policy': live['content-security-policy']!.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'").replace("style-src 'self'", "style-src 'self' 'unsafe-inline'").replace("connect-src 'self'", "connect-src 'self' ws:") };

/** Serves pages and workers with the headers of the live site. Returns what the browser refused because of them. */
export async function liveHeaders(page: Page): Promise<string[]> {
  const refused: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy|Refused to|Cross-Origin/i.test(m.text())) refused.push(m.text()); });
  const built = !!process.env.BASE_URL; // The built site, which gets the live headers unchanged.
  await page.route((url) => url.port === (built ? '5181' : '5180'), async (route) => {
    const request = route.request();
    // The large parts of the engine need no headers of their own.
    if (request.resourceType() !== 'document' && !/\/engine\/.*\.(js|wasm)|worker/.test(request.url())) return route.fallback();
    const response = await route.fetch();
    return route.fulfill({ response, headers: { ...response.headers(), ...(built ? live : dev) } });
  });
  return refused;
}
