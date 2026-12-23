import { Suspense } from 'react';
import { Route, Routes } from 'react-router';
import Today from '@/pages/today/Today';
import { ButtonLink, Empty } from '@/ui';
import { ErrorBoundary } from './ErrorBoundary';
import { ChapterPage, Explore, Games, Insights, Learn, Library, Lines, MistakePractice, OpeningPage, Openings, Practice, Privacy, Puzzles, Review, Settings, Spar, Train } from './pages';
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
            <Route path="/learn" element={<Learn />} />
            <Route path="/learn/:chapterId" element={<ChapterPage />} />
            <Route path="/practice" element={<Practice />} />
            <Route path="/train" element={<Train />} />
            <Route path="/spar" element={<Spar />} />
            <Route path="/puzzles" element={<Puzzles />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/lines" element={<Lines />} />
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
