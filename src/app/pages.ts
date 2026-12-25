import { createElement, lazy, useState, type ComponentType, type FunctionComponent } from 'react';

type Page = FunctionComponent & { load: () => Promise<unknown> };

/** Each page is a file of its own, so that the first one shows quickly. Once its file is there, a page opens without waiting for anything. */
function page(file: () => Promise<{ default: ComponentType }>): Page {
  let ready: ComponentType | undefined;
  const load = () => file().then((m) => { ready = m.default; return m; });
  const Later = lazy(load);
  const Page = () => {
    // Whatever it began with stays, or the page would start over when its file arrives.
    const [Shown] = useState<{ it: ComponentType }>(() => ({ it: ready ?? Later }));
    return createElement(Shown.it);
  };
  return Object.assign(Page, { load });
}

export const Games = page(() => import('@/pages/games/Games'));
export const Review = page(() => import('@/pages/games/Review'));
export const MistakePractice = page(() => import('@/pages/games/MistakePractice'));
export const Insights = page(() => import('@/pages/insights/Insights'));
export const Learn = page(() => import('@/pages/learn/Learn'));
export const ChapterPage = page(() => import('@/pages/learn/ChapterPage'));
export const Practice = page(() => import('@/pages/practice/Practice'));
export const Train = page(() => import('@/pages/practice/Train'));
export const Spar = page(() => import('@/pages/practice/Spar'));
export const Endgames = page(() => import('@/pages/endgames/Endgames'));
export const ModelGames = page(() => import('@/pages/model/ModelGamesPage'));
export const ModelGame = page(() => import('@/pages/model/ModelGame'));
export const Puzzles = page(() => import('@/pages/puzzles/Puzzles'));
export const Explore = page(() => import('@/pages/explore/Explore'));
export const BoardPage = page(() => import('@/pages/board/BoardPage'));
export const Lines = page(() => import('@/pages/lines/Lines'));
export const MyRepertoire = page(() => import('@/pages/repertoire/Repertoire'));
export const Test = page(() => import('@/pages/test/Test'));
export const Openings = page(() => import('@/pages/openings/Openings'));
export const OpeningPage = page(() => import('@/pages/openings/OpeningPage'));
export const Library = page(() => import('@/pages/library/Library'));
export const Settings = page(() => import('@/pages/settings/Settings'));
export const Privacy = page(() => import('@/pages/privacy/Privacy'));

const ALL = [Games, Review, MistakePractice, Insights, Learn, ChapterPage, Practice, Train, Spar, Puzzles, Endgames, ModelGames, ModelGame, Explore, BoardPage, Lines, MyRepertoire, Test, Openings, OpeningPage, Library, Settings, Privacy];

/** The page that belongs to an address, for the ones that the build draws. */
export function loadPage(pathname: string): Promise<unknown> {
  const page = { '/openings': Openings, '/practice': Practice, '/endgames': Endgames, '/model': ModelGames, '/puzzles': Puzzles, '/games': Games, '/explore': Explore, '/board': BoardPage }[pathname];
  if (page) return page.load();
  return pathname.startsWith('/openings/') ? OpeningPage.load() : Promise.resolve();
}

/** Fetches the other pages while the browser has nothing to do, one after the other. */
export function preloadPages(): () => void {
  const wait = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 200));
  const left = [...ALL];
  let stopped = false;
  const next = () => {
    const it = left.shift();
    // A page that doesn't load now is tried again when it is opened.
    if (it && !stopped) it.load().catch(() => undefined).finally(() => wait(next));
  };
  wait(next);
  return () => { stopped = true; };
}
