import { useSyncExternalStore } from 'react';

/** The browser's own offer to install the site. Not in the types, because only some browsers have it. */
interface InstallEvent extends Event { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }

let offer: InstallEvent | null = null;
let ready = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((run) => run());
const subscribe = (run: () => void) => { listeners.add(run); return () => { listeners.delete(run); }; };

if (typeof window !== 'undefined') {
  // It comes once, early on, so it is held here until somebody opens Settings.
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as InstallEvent; tell(); });
  addEventListener('appinstalled', () => { offer = null; tell(); });
}

/** Whether the browser can install the site right now, and whether the app starts without a connection. */
export const useCanInstall = (): boolean => useSyncExternalStore(subscribe, () => !!offer, () => false);
export const useOfflineReady = (): boolean => useSyncExternalStore(subscribe, () => ready, () => false);
export const isInstalled = (): boolean => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export async function install(): Promise<void> {
  const held = offer;
  if (!held) return;
  // An offer can only be used once.
  offer = null;
  await held.prompt().catch(() => undefined);
  tell();
}

let begun = false;
/** Starts the service worker (scripts/sw.js), which only the built site has. Without it everything works, but only online. */
export function keepOffline(): void {
  if (begun || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  begun = true;
  const start = async () => {
    await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    const worker = (await navigator.serviceWorker.ready).active;
    // Files that arrived before the worker did, such as the opening on the screen.
    const used = performance.getEntriesByType('resource').map((e) => new URL(e.name)).filter((u) => u.origin === location.origin).map((u) => u.pathname);
    worker?.postMessage({ keep: [...new Set(used)] });
    ready = true;
    tell();
  };
  // The page itself comes first.
  const later = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 2000));
  later(() => { start().catch(() => undefined); });
}
