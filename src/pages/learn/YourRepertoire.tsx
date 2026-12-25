import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router';
import { LevelPicker } from '@/shared';
import { useActive } from '@/store';
import s from './your-repertoire.module.css';

/**
 * Three ways to look at the same lines: by chapter, as a tree, or as one list to search.
 * The heading, the tabs and the level belong to all three, so they stay where they are while the part below changes.
 */
export function YourRepertoire() {
  const rep = useActive();
  return (
    <div className={s.frame}>
      <header className={s.head}>
        <h1>Your repertoire</h1>
        {rep.nodes[rep.rootId]!.children.length > 0 && (
          <>
            <nav className={s.tabs} aria-label="Show">
              <NavLink to="/learn" end>Chapters</NavLink>
              <NavLink to="/repertoire">Tree</NavLink>
              <NavLink to="/lines">All lines</NavLink>
            </nav>
            <LevelPicker rep={rep} counts />
          </>
        )}
      </header>
      <Suspense fallback={<p className={s.loading} role="status">Loading…</p>}><Outlet /></Suspense>
    </div>
  );
}
