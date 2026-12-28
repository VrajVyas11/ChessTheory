import { CATALOGUE } from '@/content';
import { numbered } from '@/pages/openings/groups';

/** The product's name. docs/DEVELOPMENT.md says where else it stands. */
export const NAME = 'Chess Theory';
/** The main address. The same app on another one, such as Vercel, names this as the original, so that search engines don't see two rivals. */
export const SITE = 'https://chess-theory.pages.dev';

export interface Head { title: string; description: string; /** Whether search engines should list the page. The rest show only the visitor's own work. */ listed: boolean }

/** The pages other than the start page and the openings. Those with `listed` are useful to somebody who has never been here. */
const TOOLS: Record<string, { title: string; description: string; listed?: boolean }> = {
  '/practice': { title: 'Practise chess openings: drills and practice games', listed: true,
    description: 'Drill your chess openings: review moves before you forget them, learn new lines, punish common mistakes and play practice games against Stockfish.' },
  '/puzzles': { title: '1,000 chess puzzles from real games', listed: true,
    description: 'Solve 1,000 chess puzzles from real games. Choose a theme and a difficulty, play rated puzzles near your level, or see how many you can solve in Rush.' },
  '/games': { title: 'Review your Chess.com and Lichess games', listed: true,
    description: 'Import your games from Chess.com or Lichess and review them with Stockfish. Every move gets a rating from brilliant to blunder, with an explanation.' },
  '/explore': { title: 'Chess opening explorer with Stockfish', listed: true,
    description: 'Explore chess openings on the board: play any move, read what it does, check it with Stockfish and see what people play in the Lichess database.' },
  '/board': { title: 'Chess analysis board: set up any position', listed: true,
    description: 'Set up any chess position by dragging pieces, or load a game from a PGN. Analyse it with Stockfish, try variations and play on from there.' },
  '/learn': { title: 'Chapters', description: 'The chapters of your opening, each with its plans and the lines to learn.' },
  '/lines': { title: 'All lines', description: 'Every line of your opening with a picture, search and filters.' },
  '/repertoire': { title: 'Your repertoire', description: 'Your whole opening as a tree: what you answer to each move, and how well you know it.' },
  '/test': { title: 'Test me', description: 'Random questions from the opening lines you have finished.' },
  '/train': { title: 'Training', description: 'Play the moves of your opening from memory.' },
  '/spar': { title: 'Practice game', description: 'Play your opening against the moves people choose most often, then play on against Stockfish.' },
  '/games/practice': { title: 'Your mistakes', description: 'Play the positions from your own games again where you went wrong.' },
  '/insights': { title: 'Insights', description: 'The patterns across your games and what to work on next.' },
  '/library': { title: 'Library', description: 'Create, import and back up your opening repertoires.' },
  '/endgames': { title: 'Chess endgames you need, against Stockfish', listed: true,
    description: 'Learn the chess endgames that decide games: king and pawn, rook, queen and basic checkmates. Read the idea, then play it out against Stockfish.' },
  '/model': { title: 'Master games by opening: guess the move', listed: true,
    description: 'Play through real master games in your opening and guess the moves of the winner. See how many you find and where the game was decided.' },
  '/privacy': { title: 'Privacy', description: 'What stays in your browser, what is counted, and how to switch counting off.' },
  '/settings': { title: 'Settings', description: 'Choose the theme, the board, the engine and how much you study in a session.' },
};
/** Pages for one thing of the visitor's own. */
const PARTS: Record<string, string> = { learn: 'Chapter', games: 'Game review', model: 'Guess the move' };

/** Every address that has a file of its own on the site. The build draws them, see scripts/prerender.mjs. */
export const PATHS = ['/', '/openings', ...CATALOGUE.map((o) => `/openings/${o.id}`), ...Object.keys(TOOLS)];

/** Openings people look for under another name than the one that reads well in the app's lists. */
const KNOWN_AS: Record<string, string> = {
  "Pirc and King's Indian": "Pirc Defense and King's Indian", 'Sicilian: Classical': 'Classical Sicilian', 'Sicilian: Accelerated Dragon': 'Accelerated Dragon',
  'Dutch Defence: Leningrad': 'Leningrad Dutch', 'Dutch Defence: Stonewall': 'Stonewall Dutch', "Queen's Gambit: Ragozin Defence": 'Ragozin Defense',
  'Caro-Kann: Classical': 'Caro-Kann Classical Variation', 'Open Games: 1...e5': '1.e4 e5 for Black',
};
/** The name as people type it: "French Defense Advance Variation", not "French: Advance Variation". */
export const searchName = (name: string): string => KNOWN_AS[name] ?? name.replace(/^French: /, 'French Defense ').replace(': ', ' ').replace(/([Dd])efence/g, '$1efense');

/** Search results cut titles off after about 60 characters, so long names get a shorter ending. */
function titled(name: string): string {
  const endings = ['theory, main lines and plans', 'theory and main lines', 'theory'];
  const all = endings.map((end) => `${searchName(name)}: ${end} | ${NAME}`);
  return all.find((title) => title.length <= 62) ?? all.at(-1)!;
}

/** The first sentences that fit in a search result. */
function brief(text: string, max = 158): string {
  const [first = '', ...rest] = text.split(/(?<=[.!?])\s+(?=[A-Z])/);
  let out = first;
  for (const sentence of rest) {
    if (`${out} ${sentence}`.length > max) break;
    out += ` ${sentence}`;
  }
  return out;
}

function about({ name, color, lines, moves, about: text, tagline }: (typeof CATALOGUE)[number]): string {
  const side = color === 'white' ? 'White' : 'Black';
  // Some are sets of answers rather than one opening, such as "Against 1.c4 and 1.Nf3".
  const lead = /^(\d|Against)/.test(name) ? `${searchName(name)}: ${lines} lines for ${side} with plans.` : `Learn the ${searchName(name)}${moves.length <= 6 ? ` (${numbered(moves)})` : ''} for ${side}: ${lines} lines with plans.`;
  const out = brief(`${lead} ${text}`);
  return out.length < 115 ? `${out} ${tagline}.` : out;
}

export function headOf(pathname: string): Head {
  const path = pathname.replace(/\/+$/, '') || '/';
  const [section = '', id = ''] = path.split('/').filter(Boolean);
  if (!section) {
    return { title: `${NAME}: learn chess openings and remember them`, listed: true,
      description: `Learn chess openings line by line and practise them until you know them. ${CATALOGUE.length} openings for White and Black with plans, main lines and common mistakes.` };
  }
  if (path === '/openings') {
    return { title: `Chess openings for White and Black | ${NAME}`, listed: true,
      description: `Choose from ${CATALOGUE.length} chess openings: Italian Game, Ruy Lopez, London System, Queen's Gambit, Sicilian, Caro-Kann, French, King's Indian and more.` };
  }
  const opening = CATALOGUE.find((o) => path === `/openings/${o.id}`);
  if (opening) {
    return { title: titled(opening.name), listed: true,
      description: about(opening) };
  }
  const tool = TOOLS[path];
  if (tool) return { title: `${tool.title} | ${NAME}`, description: tool.description, listed: !!tool.listed };
  const part = id && PARTS[section];
  return { title: part ? `${part} | ${NAME}` : `Page not found | ${NAME}`, listed: false, description: 'Learn, practise and review your chess openings.' };
}
