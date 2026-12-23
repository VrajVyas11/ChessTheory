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
import { headOf, NAME, PATHS } from './site';
import { useStore } from './store';

// The app asks the browser for these while it draws. The answers only matter once it runs.
globalThis.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The rest shows the visitor's own work, a board that needs the browser, or a form, which would lose what is typed before the app has started. Those files have no body. */
const drawn = (path: string) => path === '/practice' || path === '/' || path.startsWith('/openings');

export { PATHS };

/** `site` is the address the pages are served from, without a slash at the end. */
export async function draw(path: string, site: string): Promise<{ head: string; body: string; title: string; description: string; listed: boolean }> {
  const opening = CATALOGUE.find((o) => path === `/openings/${o.id}`);
  const { title, description, listed } = headOf(path);
  const bundled = await loadShipped(BUNDLED_ID);
  await Promise.all([loadPage(path), opening && loadShipped(opening.id)]);
  // On a server React reads the store as it was made.
  Object.assign(useStore.getInitialState(), { ready: true, activeId: BUNDLED_ID, repertoires: { [BUNDLED_ID]: bundled } });
  const body = !drawn(path) ? '' : renderToStaticMarkup(<StaticRouter location={path}><Screens /></StaticRouter>)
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
  const home = { '@type': 'WebSite', '@id': `${site}/#site`, name: NAME, url: `${site}/`, inLanguage: 'en', publisher: { '@type': 'Organization', name: NAME, url: `${site}/`, logo: `${site}/icon-512.png` } };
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
      '@type': 'LearningResource', name: opening.name, headline: title, description, url: site + path, image: `${site}/og/${opening.id}.jpg`, inLanguage: 'en',
      learningResourceType: 'Interactive lesson', teaches: `The ${opening.name} for ${opening.color === 'white' ? 'White' : 'Black'}`, isPartOf: { '@id': `${site}/#site` },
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
