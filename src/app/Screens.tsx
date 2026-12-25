import { Suspense } from 'react';
import { Route, Routes } from 'react-router';
import Today from '@/pages/today/Today';
import { YourRepertoire } from '@/pages/learn/YourRepertoire';
import { ButtonLink, Empty } from '@/ui';
import { ErrorBoundary } from './ErrorBoundary';
import { BoardPage, ChapterPage, Endgames, Explore, Games, Insights, Learn, Library, Lines, MistakePractice, ModelGame, ModelGames, MyRepertoire, OpeningPage, Openings, Practice, Privacy, Puzzles, Review, Settings, Spar, Test, Train } from './pages';
import { Shell } from './Shell';
import { useHead } from './useHead';
import s from './app.module.css';

/** Everything inside the router. The build draws some of these pages to files as well, see src/prerender.tsx. */
export function Screens() {
  useHead();
  return (
    <Shell>
      <ErrorBoundary>
        <Suspense fallback={<p className={s.loading} role="status">Loading…</p>}>
          <Routes>
            <Route path="/" element={<Today />} />
            <Route element={<YourRepertoire />}>
              <Route path="/learn" element={<Learn />} />
              <Route path="/repertoire" element={<MyRepertoire />} />
              <Route path="/lines" element={<Lines />} />
            </Route>
            <Route path="/learn/:chapterId" element={<ChapterPage />} />
            <Route path="/practice" element={<Practice />} />
            <Route path="/train" element={<Train />} />
            <Route path="/spar" element={<Spar />} />
            <Route path="/puzzles" element={<Puzzles />} />
            <Route path="/endgames" element={<Endgames />} />
            <Route path="/model" element={<ModelGames />} />
            <Route path="/model/:opening/:game" element={<ModelGame />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/board" element={<BoardPage />} />
            <Route path="/test" element={<Test />} />
            <Route path="/games" element={<Games />} />
            <Route path="/games/practice" element={<MistakePractice />} />
            <Route path="/games/:id" element={<Review />} />
            <Route path="/insights" element={<Insights />} />
            <Route path="/openings" element={<Openings />} />
            <Route path="/openings/:id" element={<OpeningPage />} />
            <Route path="/library" element={<Library />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="*" element={<Empty title="This page doesn't exist" action={<ButtonLink to="/" variant="primary">Go to Today</ButtonLink>} />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </Shell>
  );
}
