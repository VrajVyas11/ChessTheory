# Chess Theory

Build, learn and drill a chess opening repertoire. It ships with 74 openings, 35 for White and 39 for Black, from the Italian Game and the London System to the Najdorf and the Nimzo-Indian. You can add any other opening yourself.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:5180. The app needs Node 22 or newer. If your terminal has an older version, the scripts look for a newer one installed with nvm and use it for that command only.

To see Lichess game statistics in Explore, copy `.env.example` to `.env.local` and add your Lichess token. Only `api/explorer.ts` reads it, on the server, so it never reaches the browser or the built files.

## Put it online

The site runs on Vercel: static files, and one function (`api/explorer.ts`) that asks Lichess for opening statistics.

The openings are private and not on GitHub, so the site is deployed from the computer that has them, with the Vercel CLI (Node 24):

1. Make a new token on [Lichess](https://lichess.org/account/oauth/token/create) without ticking any permission.
2. `npm i -g vercel`, `vercel login`, then `vercel` for a first test deployment. If it offers to connect the GitHub repository, say no: a build from GitHub lacks the openings and fails.
3. `vercel env add LICHESS_TOKEN production` and paste the token. Mark it as sensitive.
4. `vercel --prod` puts the site online. Do this again after every change; pushing to GitHub doesn't update the site.
5. In Firewall add a rate limit rule: path starts with `/api/` or `/assets/book/`, 60 requests in 60 seconds per IP address. The second path holds the openings and puzzles.
6. When you use a domain of your own, add `SITE_URL` (for example `https://example.com`) for Production, so that search engines get the right address. Without it the build takes the project's domain from Vercel.
7. Add the site to [Google Search Console](https://search.google.com/search-console) and send it `sitemap.xml`.

`vercel.json` has the build settings and the security headers, `.vercelignore` what is not uploaded.

Without a token everything works except the "Club" and "Strong" statistics in Explore.

If the app has to reach another website, add it to `connect-src` in `vercel.json`. `e2e/security.spec.ts` runs the app under those headers.

## The opening content is private

`src/content/openings`, `src/content/catalogue.json` and `tools/content` are in `.gitignore` and never go to GitHub, not even with `git add -f`: the history would keep them. A fresh clone therefore doesn't build or pass its tests until these files are put in place. Keep a backup of them somewhere private. See `CONTENT-LICENSE.md`.

A browser needs an opening to show it, so somebody with the skill can still copy what they open. The firewall rule above slows that down.

## Search engines

`npm run build` also makes an HTML file for every page (`scripts/prerender.mjs`), each with its own title, description and share picture, and writes a sitemap and `robots.txt`. The start page, the openings, Practice, Puzzles, Games and Explore are offered to search engines; pages that only show a visitor's own work, such as Insights and Settings, are left out of search results. Titles and descriptions are in `src/site.ts`. After adding an opening run `node scripts/share-pictures.mjs` while the dev server is up: it draws the picture that shows when somebody shares a link.

To rename the product, change `NAME` in `src/site.ts`, `index.html`, `public/site.webmanifest` and `public/404.html`, then draw the share pictures again. Leave the names that start with `chess-theory` in the code alone: visitors' browsers keep their progress under them.

## What it does

- **Openings** lists the openings that ship with the app. Add the ones you play; each has chapters, plans and lines, and is loaded only when you use it.
- **Today** starts your next session: moves that are due, or the next new line.
- **Learn** explains each chapter's plans, then teaches its lines step by step: see the moves, play them from memory, go on to the next line. Its All lines view lists every line with a picture, search and filters.
- **Practice** has reviews, new lines, practice games, punishing common mistakes, and your weak spots.
- **Puzzles** has 1,000 puzzles from real games, about 200 of them from the openings of the shipped repertoire. Rated puzzles stay near your level and name the idea behind each one. Rush gives you three minutes and three misses.
- **Explore** is for browsing and editing. Play a move to add it, write notes, and check the engine or the Lichess database.
- **Game review** rates every move of both players, from brilliant to blunder, explains it, and lets you retry it. It works for your own games and, through **Review any game** on the Games page, for any PGN, Lichess link or player.
- **Your games** imports your public games from Chess.com and Lichess by username (no password or token). Filter and sort them, tick the ones you want or take all losses at once, and choose a fast or a thorough review. The app reviews them with Stockfish in the browser, and shows where you left your repertoire. **Insights** finds patterns across the games and says what to work on. **Your mistakes** gives you the positions to play again.
- **Library** creates, imports (PGN), exports and backs up repertoires. Of a shipped opening, or a copy of one, only what the user added leaves the app (`src/domain/own.ts`).

The level switch (Beginner, Club, Intermediate, Advanced) decides how many of the lines you see. Reviews are scheduled with FSRS. Everything is stored in this browser, so export a backup before clearing its data.

## Change it

- `ARCHITECTURE.md` explains the modules and where things belong.
- The openings in `src/content` are generated, from `tools/content` (Python with the `chess` and `zstandard` packages). First count what people play, in game files from [Lichess](https://database.lichess.org) (the first few hundred megabytes of a month are enough) and the [Lichess Elite Database](https://database.nikonoel.fr):

```
python samples.py <club.pgn.zst> <elite.zip> [<elite.zip> ...]
```

To add or change an opening, edit the files in `openings/` (the `variations*.py` files hold extra chapters for them): its chapters, plans, notes and the moves you want it to play. The builder adds what opponents play, checks your moves with Stockfish and prints a `CHECK` line for each one that looks wrong:

```
python build_openings.py <stockfish.exe> [id ...]
```

Its searches are short. `deepen.py` finds the moves that turn out worse later in their line and searches those positions again, much longer. Run it after a build, then build again:

```
python deepen.py <stockfish.exe>
```

The Pirc and King's Indian is made by an older pair of scripts. Edit `seeds.py` (Black's moves) or `notes.py` (chapters, plans, notes), then run:

```
python build_tree.py <stockfish.exe>
python publish.py <combined.pgn>
```

Scores are cached in `tools/content/.cache`, so only changed positions cost time. Every line goes on to at least move 9, however rare its moves are.

To cover every White move of another PGN as well, run `python extras.py <reference.pgn>` before `build_tree.py`, and repeat both until it reports none missing.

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

## Licences

The logo is original artwork. The typeface is Sora, supplied by Fontsource under the SIL Open Font License.

The photographs in `src/art/photos` and the marble boards are made from "Chess Set" by Riley Queen (Poly Haven, CC0).

The engine is Stockfish 19, under GPL-3.0. `scripts/copy-engine.mjs` puts it into `public/engine` after every install, as separate files next to its licence. Visitors start with the small version (2 MB) on several processor cores. In Settings they can download the full version (95 MB), which then stays in their browser. Several cores need the `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers in `vercel.json`; without them the engine runs on one core. `src/analysis/build.ts` makes these choices. The Settings page links to the source code. Update that link in `Settings.tsx` when you update the `stockfish` package.
