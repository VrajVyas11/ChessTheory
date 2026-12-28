import { useEffect } from 'react';
import { BrowserRouter } from 'react-router';
import { setSoundEnabled } from '@/board';
import { useGames } from '@/games';
import { isNewcomer, useStore } from '@/store';
import { keepOffline } from './offline';
import { preloadPages } from './pages';
import { Screens } from './Screens';
import { resume } from '@/sync';
import { useBoardColour } from './useBoardColour';
import { useTheme } from './useTheme';
import { Question } from '@/visits/Question';
import { Button } from '@/ui';
import { VercelCount } from '@/visits/VercelCount';
import s from './app.module.css';

export function App() {
  const ready = useStore((st) => st.ready);
  const failed = useStore((st) => st.failed);
  const sound = useStore((st) => st.settings.sound);
  const noGames = useGames((st) => !st.games.length && !st.accounts.length);
  const newcomer = useStore(isNewcomer) && noGames;
  useBoardColour();
  useTheme();
  useEffect(() => { if (!useStore.getState().ready) void useStore.getState().hydrate(); }, []);
  useEffect(() => setSoundEnabled(sound), [sound]);
  useEffect(() => (ready ? preloadPages() : undefined), [ready]);
  useEffect(() => { if (ready) keepOffline(); }, [ready]);
  useEffect(() => { if (ready) void resume(); }, [ready]);
  useEffect(() => {
    // public/before-paint.js reads this: the ready-made pages in the files are for people who are new here.
    if (ready) try { localStorage.setItem('chess-theory:started', newcomer ? '' : '1'); } catch { /* Then the ready-made page shows for a moment. */ }
  }, [ready, newcomer]);

  if (!ready && failed) return (
    <div className={s.failed} role="alert">
      <h1>Chess Theory couldn't load</h1>
      <p>The first opening didn't arrive. Check your connection and try again. Nothing you saved is lost.</p>
      <Button variant="primary" size="lg" onClick={() => location.reload()}>Try again</Button>
    </div>
  );
  if (!ready) return <p className={s.loading} role="status">Setting up the board…</p>;
  return <BrowserRouter><Screens /><Question /><VercelCount /></BrowserRouter>;
}
