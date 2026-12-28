import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { headOf, SITE } from '@/site';
import { visit } from '@/visits';

/** Keeps the title and what search engines read in step with the page. The first page has all of it in its file, see src/prerender.tsx. */
export function useHead() {
  const { pathname } = useLocation();
  useEffect(() => {
    const { title, description, listed } = headOf(pathname);
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', SITE + pathname);
    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = Object.assign(document.createElement('meta'), { name: 'robots' });
      document.head.append(robots);
    }
    robots.setAttribute('content', listed ? 'index, follow, max-image-preview:large' : 'noindex');
    visit(pathname);
  }, [pathname]);
}
