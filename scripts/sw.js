// The service worker: keeps the app usable without a connection. scripts/prerender.mjs fills in the two constants and
// writes it to dist/sw.js. Pages come from the network while there is one, so nobody is stuck on an old version.
const BUILD = '__BUILD__';
const FILES = __FILES__;
const APP = 'chess-theory-app-';
/** What was used on this device: openings, puzzles, the small engine. The large engine keeps itself, see src/analysis/build.ts. */
const USED = 'chess-theory-used';
const MOST_USED = 80;
const PATIENCE = 4000;

const isFixed = (path) => path.startsWith('/assets/');
const isEngine = (path) => /^\/engine\/lite/.test(path);

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(APP + BUILD).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  // A tab that is still open may need the files of the build before this one.
  const builds = (await caches.keys()).filter((name) => name.startsWith(APP)).sort();
  await Promise.all(builds.slice(0, -2).map((name) => caches.delete(name)));
  await self.clients.claim();
})()));

async function keep(request, answer) {
  if (!answer.ok || answer.type !== 'basic') return;
  const cache = await caches.open(USED);
  await cache.put(request, answer);
  const all = await cache.keys();
  await Promise.all(all.slice(0, Math.max(0, all.length - MOST_USED)).map((old) => cache.delete(old)));
}

/** Files with a hash in their name never change. The engine is looked up again in the background. */
async function file(event, path) {
  const held = await caches.match(event.request, { ignoreVary: true });
  if (held && isFixed(path)) return held;
  const fetched = fetch(event.request).then((answer) => {
    event.waitUntil(keep(event.request, answer.clone()).catch(() => undefined));
    return answer;
  });
  if (!held) return fetched;
  event.waitUntil(fetched.catch(() => undefined));
  return held;
}

/** The empty page starts the app at any address. */
async function page(request) {
  // From this build: the one before it is still in the cache, and a slow connection must not bring an old version back.
  const offline = async () => (await (await caches.open(APP + BUILD)).match('/app')) ?? caches.match('/app');
  const slow = new Promise((done) => { setTimeout(done, PATIENCE); }).then(offline);
  const fresh = fetch(request);
  const first = await Promise.race([fresh, slow]).catch(offline);
  return first ?? fresh;
}

self.addEventListener('fetch', (event) => {
  const { pathname, origin } = new URL(event.request.url);
  if (event.request.method !== 'GET' || origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') return event.respondWith(page(event.request));
  if (isFixed(pathname) || isEngine(pathname)) return event.respondWith(file(event, pathname));
  if (FILES.includes(pathname)) event.respondWith(fetch(event.request).catch(async () => (await caches.match(pathname)) ?? Response.error()));
});

/** What the page had loaded before this worker was there, such as the first opening. */
self.addEventListener('message', (event) => {
  const paths = Array.isArray(event.data?.keep) ? event.data.keep.filter((p) => typeof p === 'string' && (isFixed(p) || isEngine(p))) : [];
  event.waitUntil(Promise.all(paths.map(async (path) => {
    if (await caches.match(path)) return;
    await keep(path, await fetch(path));
  })).catch(() => undefined));
});
