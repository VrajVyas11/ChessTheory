# Developer guide

**A fresh clone does not build.** The opening content is private and not in this repository, and the app needs it.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:5180. The app needs Node 22 or newer. If your terminal has an older version, the scripts look for a newer one installed with nvm and use it for that command only.

To see Lichess game statistics in Explore, copy `.env.example` to `.env.local` and add your Lichess token. Only `api/explorer.ts` reads it, on the server, so it never reaches the browser or the built files.

## Change it

- [ARCHITECTURE.md](../ARCHITECTURE.md) explains the modules and where things belong.
- `src/puzzles/puzzles.json` is generated too: `python tools/puzzles/pick.py <lichess_db_puzzle.csv.zst>` picks the puzzles from the [Lichess puzzle database](https://database.lichess.org/#puzzles), which is in the public domain (CC0). The first few megabytes of that file are enough.
- Colours, type and radii are in `src/styles/tokens.css`. They are the default theme: burnt orange (primary) for the main button and what is selected, deep teal (secondary) for progress, links and second buttons. The other themes are in `src/theme/index.ts`, three colours each, and `src/theme/derive.ts` works out the rest, also for the themes users make in Settings; the board choices are in `src/styles/boards.css`.
- The small piece pictures in lists (`src/board/bitmaps`) are made from `src/board/pieces.tsx` by `scripts/piece-bitmaps.mjs`. Run it again after changing a piece.
- The photographs are rendered from real positions. Edit the scenes in `tools/art/render.py`, then run it with Blender and convert the result with `tools/art/photos.py`.

## Test it

```
npm run typecheck
npm test
npm run test:e2e
```

The browser tests need Google Chrome.

## Engine

The engine is Stockfish 19, under GPL-3.0. `scripts/copy-engine.mjs` puts it into `public/engine` after every install, as separate files next to its licence. Visitors start with the small version (2 MB) on several processor cores. In Settings and in the engine panel they can download the full version (95 MB), which then stays in their browser. Several cores need the `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers in `vercel.json`; without them the engine runs on one core. `src/analysis/build.ts` makes these choices. The Settings page links to the source code. Update that link in `Settings.tsx` when you update the `stockfish` package.

## Put it online

The site is static files and one function that asks Lichess for opening statistics. It runs on Cloudflare Pages (chess-theory.pages.dev) and on Vercel (chesstheory.vercel.app). Each address keeps its own progress in the visitor's browser.

The openings are private and not on GitHub, so the site is deployed from the computer that has them (Node 24). Don't connect the GitHub repository to either host: a build from GitHub lacks the openings and fails.

### Cloudflare Pages

1. `npm i -g wrangler`, then `wrangler login`.
2. Once: `wrangler pages project create chess-theory --production-branch main`, then `wrangler pages secret put LICHESS_TOKEN --project-name chess-theory` and paste a Lichess token (see below).
3. `node scripts/cloudflare.mjs` builds the site and writes its headers and addresses from `vercel.json`.
4. `wrangler pages deploy --branch main` puts it online. Do steps 3 and 4 again after every change.

The function is `functions/api/explorer.ts`; it shares its code with `api/explorer.ts`. Everything here is on the free plan: files have no request limit, and the function stops for the day after 100,000 requests instead of costing money. Cloudflare takes files up to 25 MB. For another address set `SITE_URL` in step 3.

### Vercel

1. Make a token on [Lichess](https://lichess.org/account/oauth/token/create) without ticking any permission.
2. `npm i -g vercel`, `vercel login`, then `vercel` for a first test deployment.
3. `vercel env add LICHESS_TOKEN production` and paste the token. Mark it as sensitive.
4. `vercel --prod` puts the site online. Do this again after every change; pushing to GitHub doesn't update the site.
5. Wherever the app is served, its pages name one address as the original, so that search engines don't treat two copies as rivals: `SITE` in `src/site.ts`. When you use a domain of your own, change it there.
6. Add the site to [Google Search Console](https://search.google.com/search-console) and send it `sitemap.xml`.

`vercel.json` has the build settings and the security headers. Its headers for `/assets`, `/voice` and `/engine` keep other websites from loading those files and name the site's address, so change them with it. `.vercelignore` lists what is not uploaded.

Without a token everything works except the "Club" and "Strong" statistics in Explore.

If the app has to reach another website, add it to `connect-src` in `vercel.json`. `e2e/security.spec.ts` runs the app under those headers.

## The optional login

People can log in with Google to keep their devices the same (`src/sync`). The browser stays the place where everything is saved; a sync brings it together with a copy at [Supabase](https://supabase.com), so the app works the same without a login, without a connection, and when Supabase is down.

- `supabase/migrations` has the tables and the three functions the app may call. Run them in order in the project's SQL editor. Nobody can reach the tables directly, and the functions only touch the rows of whoever is logged in. Google also sends a name, a picture and, for a moment, a key of its own; triggers drop these before they are saved, so only the email address and Google's account number stay.
- `src/sync/config.ts` has the address and the publishable key. Both are public. A secret key never belongs in this project.
- At Supabase only Google is switched on under Authentication, and `/settings` of every address of the site is an allowed redirect. The Google client's only redirect is the callback address that Supabase shows.
- The free plan has 500 MB for the database and 5 GB of traffic a month. Each account is limited to 10 MB. A project nobody uses for a week is paused and has to be woken up in the dashboard.
- Changing what is stored: add it to `snapshot`, `tidy` and `write` in `pack.ts`, say in `merge.ts` what happens when two devices changed it, allow its kind in `sync_push`, and put it on the privacy page.
- Of a shipped opening only the player's own changes are sent, never the opening.

## The opening content is private

`src/content/openings`, `src/content/catalogue.json`, `src/domain/structureBook.ts`, `src/endgames/lessons.ts`, `src/coaches/lines`, `src/coaches/people.ts`, `src/modelgames/index.json`, `src/modelgames/data`, `src/puzzles/openings.json`, `src/puzzles/openingCounts.json`, `src/endgames/tablebase.json`, `public/voice`, `tools/voices` and `tools/content` are in `.gitignore` and never go to GitHub, not even with `git add -f`: the history would keep them. A fresh clone therefore doesn't build or pass its tests until these files are put in place. Keep a backup of them somewhere private. See [CONTENT-LICENSE.md](../CONTENT-LICENSE.md).

## Search engines

`npm run build` also makes an HTML file for every page (`scripts/prerender.mjs`), each with its own title, description and share picture, and writes a sitemap and `robots.txt`. The start page, the openings, Practice, Puzzles, Endgames, Master games, Games and Explore are offered to search engines; pages that only show a visitor's own work, such as Insights and Settings, are left out of search results. Titles and descriptions are in `src/site.ts`; `searchName` turns the names in the app into the ones people type, such as "French Defense Advance Variation". After a deployment `node scripts/indexnow.mjs` tells Bing, DuckDuckGo and others about the pages; Google reads the sitemap. After adding an opening run `node scripts/share-pictures.mjs` while the dev server is up: it draws the picture that shows when somebody shares a link.

To rename the product, change `NAME` in `src/site.ts`, `index.html`, `public/site.webmanifest` and `public/404.html`, then draw the share pictures again. Leave the names that start with `chess-theory` in the code alone: visitors' browsers keep their progress under them.

The pictures in the README are screenshots of the live site, in `docs/images`.

## Counting visits

`src/visits` counts visits with Google Analytics, only on the addresses in `SITES`, so development and test copies never count. `PROPERTY` is the ID of the property; it is public. A copy of the site on another address needs its own `PROPERTY` and `SITES`, or an empty `PROPERTY` to count nothing.

Vercel Web Analytics and Speed Insights count on the Vercel address too, under the same rules.

Nothing of the visitor's own work may be sent: `publicAddress` takes the IDs of games and chapters out of the address. Google's script only loads outside Europe or after a yes, see `mustAsk`. If you count something new, add it to the privacy page (`src/pages/privacy`) as well. In Analytics, "Page changes based on browser history events" has to stay off, because the app reports its pages itself.
