// Builds the site for Cloudflare Pages: `node scripts/cloudflare.mjs`, then `wrangler pages deploy --branch main`.
// The headers and addresses come from vercel.json, so both hosts follow the same rules.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = (process.env.SITE_URL || 'https://chess-theory.pages.dev').replace(/\/+$/, '');
execSync('npm run build', { cwd: root, stdio: 'inherit', env: { ...process.env, SITE_URL: site } });

const { headers, rewrites } = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
const rules = headers.map(({ source, headers: list }) => {
  const own = source !== '/(.*)';
  const lines = list.map(({ key, value }) => {
    const text = key === 'Access-Control-Allow-Origin' ? site : value;
    // Cloudflare lets every website read the files unless told otherwise. The mark takes its own header away first.
    return key === 'Access-Control-Allow-Origin' ? `  ! ${key}\n  ${key}: ${text}` : `${key === 'Cache-Control' ? `  ! ${key}\n` : ''}  ${key}: ${text}`;
  });
  return `${source.replace('(.*)', '*')}\n${own ? '' : '  ! Access-Control-Allow-Origin\n'}${lines.join('\n')}`;
});
// Every deployment also gets an address of its own, which search engines should leave out.
rules.push(`https://:version.${new URL(site).hostname}/*\n  X-Robots-Tag: noindex`);
const long = rules.join('\n').split('\n').find((line) => line.length > 2000);
if (long) throw new Error(`Cloudflare cuts headers off after 2,000 characters: ${long.slice(0, 60)}`);
writeFileSync(join(root, 'dist', '_headers'), `${rules.join('\n\n')}\n`);

// Addresses for one thing of the visitor's own start from the empty page. Those with a file of their own have no part after the slash.
const sections = /^\/:page\(([\w|]+)\)\/:rest\*$/.exec(rewrites[0].source)?.[1].split('|');
if (!sections || rewrites.length !== 1) throw new Error('The rewrites in vercel.json have changed. Bring this script up to date.');
writeFileSync(join(root, 'dist', '_redirects'), `${sections.map((name) => `/${name}/* /app 200`).join('\n')}\n`);
console.log(`Ready for Cloudflare Pages at ${site}`);
