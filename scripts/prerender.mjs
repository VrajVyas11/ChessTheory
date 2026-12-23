// Runs after `vite build`: writes an HTML file for each page with its own title and description, the sitemap and
// robots.txt. The address comes from SITE_URL, or on Vercel from the project's own domain.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist'), tool = join(root, 'node_modules', '.prerender');
const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const site = (process.env.SITE_URL || (domain ? `https://${domain}` : 'http://localhost:5181')).replace(/\/+$/, '');

await build({ root, logLevel: 'warn', build: { ssr: 'src/prerender.tsx', outDir: tool, emptyOutDir: true, copyPublicDir: false } });
const { draw, PATHS } = await import(pathToFileURL(join(tool, 'prerender.js')).href);

// The code and styles of a page that index.html does not load by itself. Without them a drawn page would first show unstyled.
const manifest = JSON.parse(readFileSync(join(dist, '.vite', 'manifest.json'), 'utf8'));
rmSync(join(dist, '.vite'), { recursive: true });
const FILES = { '/openings': 'openings/Openings', '/practice': 'practice/Practice', '/games': 'games/Games', '/puzzles': 'puzzles/Puzzles', '/explore': 'explore/Explore' };
function linksOf(path) {
  const source = FILES[path] ?? (path.startsWith('/openings/') && 'openings/OpeningPage');
  if (!source) return '';
  const seen = new Set(), js = [], css = new Set();
  const visit = (key) => {
    if (seen.has(key)) return;
    seen.add(key);
    const { file, css: own = [], imports = [] } = manifest[key];
    imports.forEach(visit);
    js.push(file);
    own.forEach((f) => css.add(f));
  };
  visit(`src/pages/${source}.tsx`);
  const links = [...[...css].map((f) => `<link rel="stylesheet" crossorigin href="/${f}">`), ...js.map((f) => `<link rel="modulepreload" crossorigin href="/${f}">`)];
  return links.filter((l) => !template.includes(l.match(/href="[^"]+"/)[0])).join('\n  ');
}

const put = (text, from, to) => {
  if (!text.includes(from)) throw new Error(`index.html has no ${from}`);
  return text.replace(from, () => to);
};
// Asking for the font early keeps the text from moving when it arrives.
const font = Object.entries(manifest).find(([key]) => key.endsWith('sora-latin-wght-normal.woff2'))[1].file;
const template = put(readFileSync(join(dist, 'index.html'), 'utf8'), '</title>', `</title>\n    <link rel="preload" as="font" type="font/woff2" crossorigin href="/${font}">`);
// Addresses for one thing of the visitor's own, such as a game. They start from the empty page, and search engines leave them out.
writeFileSync(join(dist, 'app.html'), put(template, '</head>', '  <meta name="robots" content="noindex" />\n  </head>'));

const listed = [];
for (const path of PATHS) {
  const { head, body, title, description, listed: inSearch } = await draw(path, site);
  let page = put(template, '</head>', `  ${linksOf(path)}\n  ${head}\n  </head>`);
  page = page.replace(/<title>.*?<\/title>/, () => `<title>${title}</title>`).replace(/(<meta name="description" content=")[^"]*/, (_, start) => start + description);
  if (inSearch) listed.push(path);
  if (body) page = put(page, '<div id="root"></div>', `<div id="root" data-drawn="${path}">${body}</div>`);
  const file = path === '/' ? join(dist, 'index.html') : join(dist, `${path.slice(1)}.html`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, page);
}
writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${listed.map((path) => `  <url><loc>${site}${path}</loc></url>`).join('\n')}
</urlset>
`);
writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${site}/sitemap.xml\n`);
rmSync(tool, { recursive: true, force: true });
console.log(`Made ${PATHS.length} pages for ${site}, ${listed.length} of them for search engines`);
