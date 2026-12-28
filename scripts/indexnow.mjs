// Tells Bing, DuckDuckGo, Yandex and others which pages are new or changed, instead of waiting for them to look: run
// `node scripts/indexnow.mjs` after a deployment. The key is public; the file with its name in public/ shows that the site is ours.
// Google doesn't take part. It reads the sitemap.
const site = 'https://chess-theory.pages.dev';
const key = '6f0eb39a5fc2ffafb5ffcb42dad3dbaf';
const sitemap = await (await fetch(`${site}/sitemap.xml`)).text();
const urlList = [...sitemap.matchAll(/<loc>([^<]+)/g)].map(([, url]) => url);
const held = await fetch(`${site}/${key}.txt`);
if (!held.ok || (await held.text()).trim() !== key) throw new Error('The key file isn’t online yet. Deploy first.');
const answer = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(site).host, key, keyLocation: `${site}/${key}.txt`, urlList }),
});
console.log(`${urlList.length} pages sent: ${answer.status} ${answer.statusText}`);
