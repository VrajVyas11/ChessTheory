/**
 * Makes the HTML file of each page, for scripts/prerender.mjs: its title, description and share picture, and for the pages
 * that explain themselves without the visitor's own work also what they show. Those are the app's own pages as a newcomer
 * sees them, so what a search engine reads is what a visitor gets. The app takes over once it has started.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { loadPage } from './app/pages';
import { Screens } from './app/Screens';
import { BUNDLED_ID, CATALOGUE, loadShipped, type ShippedOpening } from './content';
import { Shell } from './app/Shell';
import { headOf, NAME, PATHS, searchName, SITE } from './site';
import { useStore } from './store';

// The app asks the browser for these while it draws. The answers only matter once it runs.
globalThis.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The rest shows the visitor's own work, a board that needs the browser, or a form, which would lose what is typed before the app has started. */
const drawn = (path: string) => ['/', '/practice', '/endgames', '/model'].includes(path) || path.startsWith('/openings');

/** What those pages are for, until the app has started. The others have no body. */
const INTROS: Record<string, { title: string; text: string[] }> = {
  '/puzzles': { title: 'Chess puzzles', text: [
    'A thousand positions from real games, each with one best move to find. Choose a theme such as forks, pins or mate, and a difficulty, or play rated puzzles that follow your level.',
    'In Rush you solve as many as you can before the time is up or three go wrong. A new daily puzzle waits every day.',
  ] },
  '/games': { title: 'Your games', text: [
    'Bring in your games from Chess.com or Lichess with your username, or paste a PGN. Stockfish goes through every move in your browser and rates it, from brilliant to blunder.',
    'Each mistake is explained, and you can play the position again to find the better move. Your games stay on your own device.',
  ] },
  '/explore': { title: 'Opening explorer', text: [
    'Play any move on the board and read what it does. See how often club players and masters choose it, how it scores, and what Stockfish thinks of it.',
    'You can add moves to your own repertoire from here, with notes and arrows.',
  ] },
  '/board': { title: 'Analysis board', text: [
    'Put any pieces on any squares, or load a game from a PGN. Stockfish says who is better, shows its best lines and what the other side threatens.',
    'Try moves for both sides, keep your variations, and play the position out against Stockfish at four strengths.',
  ] },
};
const intro = (path: string) => {
  const it = INTROS[path];
  return it && <Shell><div className="intro"><h1>{it.title}</h1>{it.text.map((p) => <p key={p}>{p}</p>)}</div></Shell>;
};

export { PATHS, SITE };

/** `site` is the address the pages are served from, without a slash at the end. */
export async function draw(path: string, site: string): Promise<{ head: string; body: string; title: string; description: string; listed: boolean }> {
  const opening = CATALOGUE.find((o) => path === `/openings/${o.id}`);
  const { title, description, listed } = headOf(path);
  const bundled = await loadShipped(BUNDLED_ID);
  await Promise.all([loadPage(path), opening && loadShipped(opening.id)]);
  // On a server React reads the store as it was made.
  Object.assign(useStore.getInitialState(), { ready: true, activeId: BUNDLED_ID, repertoires: { [BUNDLED_ID]: bundled } });
  const page = drawn(path) ? <Screens /> : intro(path);
  const body = !page ? '' : renderToStaticMarkup(<StaticRouter location={path}>{page}</StaticRouter>)
    // The security policy allows no styles in the markup. React sets them when it takes over.
    .replace(/ style="[^"]*"/g, '');
  const url = site + path;
  const image = `${site}/og/${opening?.id ?? 'home'}.jpg`;
  const head = [
    ...(listed ? [`<link rel="canonical" href="${url}" />`, '<meta name="robots" content="index, follow, max-image-preview:large" />'] : ['<meta name="robots" content="noindex" />']),
    ...Object.entries({
      'og:type': opening ? 'article' : 'website', 'og:site_name': NAME, 'og:locale': 'en', 'og:title': title, 'og:description': description, 'og:url': url,
      'og:image': image, 'og:image:width': '1200', 'og:image:height': '630', 'og:image:alt': opening ? `${opening.name} on the board` : NAME,
    }).map(([name, value]) => `<meta property="${name}" content="${escape(value)}" />`),
    '<meta name="twitter:card" content="summary_large_image" />',
    ...(listed ? [`<script type="application/ld+json">${JSON.stringify(facts(path, site, opening)).replace(/</g, '\\u003c')}</script>`] : []),
  ].join('\n    ');
  return { head, body, title: escape(title), description: escape(description), listed };
}

/** What the page is, in the words of schema.org. */
function facts(path: string, site: string, opening: ShippedOpening | undefined) {
  const home = { '@type': 'WebSite', '@id': `${site}/#site`, name: NAME, alternateName: ['ChessTheory', 'Chess Theory app'], url: `${site}/`, inLanguage: 'en', publisher: { '@type': 'Organization', name: NAME, url: `${site}/`, logo: `${site}/icon-512.png` } };
  const { title, description } = headOf(path);
  const crumbs = (...steps: [string, string][]) => ({
    '@type': 'BreadcrumbList', itemListElement: steps.map(([name, to], i) => ({ '@type': 'ListItem', position: i + 1, name, item: site + to })),
  });
  const graph: object[] = [home];
  if (path === '/') graph.push({
    '@type': 'WebApplication', name: NAME, url: `${site}/`, description, applicationCategory: 'EducationalApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript', isAccessibleForFree: true,
  });
  else if (opening) graph.push(
    {
      '@type': 'LearningResource', name: searchName(opening.name), ...(searchName(opening.name) !== opening.name && { alternateName: opening.name }), headline: title, description, url: site + path, image: `${site}/og/${opening.id}.jpg`, inLanguage: 'en',
      learningResourceType: 'Interactive lesson', teaches: `The ${searchName(opening.name)} for ${opening.color === 'white' ? 'White' : 'Black'}`, isPartOf: { '@id': `${site}/#site` },
    },
    crumbs(['Chess openings', '/openings'], [opening.name, path]),
  );
  else if (path !== '/openings') graph.push({ '@type': 'WebPage', name: title, description, url: site + path, inLanguage: 'en', isAccessibleForFree: true, isPartOf: { '@id': `${site}/#site` } });
  else graph.push({
    '@type': 'CollectionPage', name: title, description, url: site + path, isPartOf: { '@id': `${site}/#site` },
    mainEntity: { '@type': 'ItemList', numberOfItems: CATALOGUE.length, itemListElement: CATALOGUE.map((o, i) => ({ '@type': 'ListItem', position: i + 1, name: o.name, url: `${site}/openings/${o.id}` })) },
  });
  return { '@context': 'https://schema.org', '@graph': graph };
}
