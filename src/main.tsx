import { StrictMode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { keepEarly } from './app/early';
import { loadPage } from './app/pages';
import { isShipped, loadShipped } from './content';
import { useStore } from './store';
import './styles/global.css';

const root = document.getElementById('root')!;
const start = () => {
  createRoot(root).render(<StrictMode><App /></StrictMode>);
  delete root.dataset.drawn;
};

if (import.meta.env.DEV) {
  // The settings are read when the files load, so they only count after a reload.
  void import('./dev/oldData').then((m) => m.bringOldData()).then((moved) => (moved ? location.reload() : start()), (e: unknown) => { console.error(e); start(); });
} else if (root.dataset.drawn === undefined) start();
else {
  // The build has already drawn this page into the file. It stays until the app can show the same page at once.
  const { pathname } = location;
  const opening = pathname.split('/')[2] ?? '';
  void Promise.allSettled([useStore.getState().hydrate(), loadPage(pathname), isShipped(opening) ? loadShipped(opening) : null]).then(() => {
    const redo = keepEarly(root);
    flushSync(start);
    redo();
  });
}
