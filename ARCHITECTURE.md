# Chess Theory: how the code is organised

Chess opening trainer. React 19, TypeScript (strict), Vite, CSS Modules, Zustand, Dexie (IndexedDB).
Ships with openings for White and Black, listed in `src/content/catalogue.json`; any other opening can be made,
imported, edited and saved.

| Folder | What it holds | May import from |
| --- | --- | --- |
| `src/domain` | Types, chess rules, repertoire tree, move explainer. Pure TypeScript, no React | nothing else |
| `src/pgn` | PGN reading and writing | domain |
| `src/board` | The chessboard: pieces, drag, arrows, animation, sounds | domain, ui |
| `src/analysis` | Stockfish worker, Lichess clients, engine and database panels | domain, ui |
| `src/train` | Spaced repetition, lesson and drill logic, weak spots (`weak.ts`), the opponent's replies in practice games (`replies.ts`), and how ready an opening is (`ready.ts`) | domain |
| `src/games` | Games from Chess.com and Lichess: import (also of any PGN), engine review, move classes (`classes.ts` holds the rules, brilliant to blunder), causes of mistakes, patterns, which openings suit the player (`suggest.ts`). No components | domain, analysis, store, train |
| `src/puzzles` | The 1,000 puzzles, the puzzles of each opening, the daily one, choosing the next one, rating and progress. No components | domain, store (db only) |
| `src/endgames` | The 18 endgames, judging them, progress. No components | domain, analysis (types), store (db only) |
| `src/modelgames` | Master games of each opening to guess through, one file each, loaded when used. No components | domain, analysis (types), games, content, store (db only) |
| `src/ratings` | The rating of rated practice games, per opening. No components | domain, analysis, store (db only) |
| `src/coaches` | The coaches: portraits, moods, what they say about a move, and playing their recordings | domain, games, content, shared, store, ui |
| `src/sync` | The optional login and what keeps several devices the same: packing, merging, sending. No components | domain, content, store, games, puzzles, endgames, modelgames, ratings, train |
| `src/shared` | Pieces several pages use: line pictures, names, notes, the level switch | domain, board, store, train, ui |
| `src/art` | The photographs | nothing else |
| `src/store` | App state and IndexedDB persistence | domain, train, games, puzzles, theme |
| `src/content` | The shipped openings: the catalogue, and one generated file each, loaded when used | domain |
| `src/theme` | The themes: the ready-made ones, all colours worked out from three, applying the chosen one. No components | nothing else |
| `src/ui` | Buttons, cards, dialogs and other primitives | domain (types), theme |
| `src/pages` | One folder per screen | everything |
| `api` | The one server function: opening statistics, with the Lichess token. The dev server runs it too | nothing else |
| `src/app` | Shell, navigation, routes | everything |
| `src/site.ts` | The product's name, and the title and description of each page | content |
| `src/app/early.ts` | Repeats what a visitor pressed or typed on a page from the build before the app had started | nothing else |
| `src/dev` | Only runs in the dev server | everything |
| `src/prerender.tsx` | Makes the HTML file of each page at build time, run by `scripts/prerender.mjs`. Puzzles, Games and Explore get a short introduction there instead. Whatever `Shell`, `Today`, `Practice`, `Endgames`, `ModelGamesPage` and `pages/openings` do while drawing has to work without a browser; effects may use anything | everything |
| `tools/content` | Python pipeline that builds the shipped openings | n/a |
| `src/app/offline.ts`, `scripts/sw.js` | Keep the app working without a connection; `scripts/prerender.mjs` fills in the file list | n/a |
| `public/voice` | The coaches' recordings, `<coach>/<line id>.mp3`. A missing one is simply silent | n/a |
| `tools/puzzles` | Picks the puzzles from the Lichess puzzle database | n/a |
| `tools/games` | Picks the master games | n/a |
| `tools/voices` | Records the coaches. Only lines that changed are recorded again. Not in the repository | n/a |

## Rules

- Each folder exposes its public API from `index.ts(x)`; other folders import only from there (`domain` files are imported directly).
- Colours, radii and fonts come from `src/styles/tokens.css`. No hex values in component CSS. Those are the default theme; `src/theme` works out the same tokens for the others from three colours, so a new colour token has to be added in both places. For White and Black use `--side-white` and `--side-black`, and on photos `--on-dark`, because text and cards swap in a dark theme. Primary (burnt orange by default) for the main button and what is selected, secondary (deep teal by default) for progress, links and second buttons. Small text sits on a card (`--surf-0`), not on the bare page.
- Sizes in a CSS file are the desktop ones. Phones have larger text and touch targets: their values are in one `@media (max-width: 860px)` block at the end of the file, before the narrower ones. Icon sizes set in TSX are enlarged for phones in `src/styles/global.css`, so a new icon size needs a line there. No text on desktop is smaller than 11px (`.69rem`).
- No inline scripts, no `<style>` or `style=""` in markup: the policy in `vercel.json` blocks them. React's `style` prop is fine. Secrets are read in `api` only.
- Every dropdown is `Select` from `@/ui`, every round-ended control uses `--r-pill`.
- Tones carry meaning everywhere: `plan` idea, `good` right move, `bad` wrong move, `threat` opponent's idea, `user` hand-drawn.
- The app may be open in several tabs. Change what is stored inside a Dexie transaction, from the stored value and not from memory, and tell the other tabs (`src/store/tabs.ts`). Check what you read back (`src/store/sound.ts`): a damaged record is left out and must not stop a page.
- Repertoires are immutable. Edit them with the functions in `src/domain/tree.ts`.
- UI text: plain English, sentence case, short. Say what happened and what to do next. No exclamation marks.
- Accessible: every control has a name, works with the keyboard and shows focus. Respect reduced motion.
- Tests sit next to the code as `*.test.ts(x)`. Test behaviour, not implementation.

## Module contracts

### `@/board`
```tsx
interface BoardProps {
  fen: string;
  orientation?: Color;                 // default 'white'
  lastMove?: { from: Square; to: Square } | null;
  shapes?: Shapes;                     // drawn by the app
  userShapes?: Shapes;                 // drawn by hand; controlled
  onUserShapesChange?: (s: Shapes) => void; // right-drag = arrow, right-click = mark; omit to disable drawing
  movable?: Color | 'both' | null;     // null = view only
  onMove?: (uci: string) => void;      // legal moves only; promotion already chosen
  feedback?: { square: Square; tone: 'good' | 'bad' } | null; // small badge in the square's corner
  coordinates?: boolean;               // default true
  animationMs?: number;                // default 180
  label?: string;                      // accessible name
}
export function Board(props: BoardProps): JSX.Element;       // fills its container's width, always square
export function MiniBoard(props: { fen: string; orientation?: Color; shapes?: Shapes; lastMove?: ...; label?: string }): JSX.Element; // static, cheap
export function playSound(kind: 'move' | 'capture' | 'check' | 'good' | 'bad' | 'done'): void; // synthesised with WebAudio
export function setSoundEnabled(on: boolean): void;
```

### `@/pgn`
```ts
interface PgnGame { headers: Record<string, string>; startFen: string; intro?: string; root: PgnMove[]; result: string }
interface PgnMove { san: string; uci: string; comment?: string; shapes?: Shapes; nags?: number[]; children: PgnMove[] } // children[0] = main line
interface PgnProblem { game: number; line: number; message: string }  // human-readable
function parsePgn(text: string): { games: PgnGame[]; problems: PgnProblem[] };  // never throws; keeps everything legal
function gamesToRepertoire(games: PgnGame[], meta: { id: string; name: string; color: Color }): Repertoire; // merges games sharing a start position
function guessColor(games: PgnGame[]): Color; // the side with exactly one move per position is the repertoire side
function writePgn(rep: Repertoire, opts?: { fromNodeId?: string; maxLevel?: Level; event?: string }): string; // round-trips through parsePgn
function linePgn(rep: Repertoire, nodeId: string): string; // one line without variations
```

### `@/domain/explain`
```ts
interface Explanation { headline: string; points: string[]; shapes: Shapes }
function explainMove(fenBefore: string, move: string): Explanation | null; // facts read off the position, never guesses
```

### `@/analysis`
```tsx
interface EngineLine { multipv: number; cp: number; mate: number | null; depth: number; pv: string[]; uci: string[] } // cp/mate from White's side; pv in SAN
type EngineState = { status: 'off' | 'loading' | 'thinking' | 'done' | 'error'; depth: number; lines: EngineLine[]; error?: string };
function useEngine(fen: string, opts: { enabled: boolean; seconds?: number; depth?: number; multipv?: number }): EngineState; // stops at `depth` when given, else after `seconds`
function analyseOnce(fen: string, opts?: { depth?: number; multipv?: number; signal?: AbortSignal }): Promise<EngineLine[]>;
function engineMove(fen: string, opts: { skill: number; depth?: number }): Promise<string | null>; // UCI; skill 0-20
function EnginePanel(props: { fen: string; onPlay?: (uci: string) => void; onShapes?: (s: Shapes) => void }): JSX.Element;
function EvalBar(props: { cp: number | null; mate?: number | null; orientation?: Color }): JSX.Element; // vertical, fills its container's height

interface DbMove { san: string; uci: string; games: number; share: number; white: number; draws: number; black: number } // last three are shares 0-1
interface DbResult { total: number; moves: DbMove[]; opening?: { eco: string; name: string } }
type DbSource = 'masters' | 'club' | 'strong'; // club = Lichess 1200-1999, strong = 2200+
function queryDatabase(fen: string, source: DbSource, signal?: AbortSignal): Promise<DbResult>;
function DatabasePanel(props: { fen: string; known?: string[]; onPlay?: (uci: string) => void }): JSX.Element; // known = UCI moves already in the repertoire
function setPersonalToken(token: string | null): void; // optional, stored in localStorage; otherwise the dev-server proxy adds the token
```
