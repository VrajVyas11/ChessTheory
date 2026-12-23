import { NavLink } from 'react-router';
import s from './learn.module.css';

/** Two ways to look at the same lines: by chapter, or as one list to search. */
export function LearnTabs() {
  return (
    <nav className={s.tabs} aria-label="Show">
      <NavLink to="/learn" end>Chapters</NavLink>
      <NavLink to="/lines">All lines</NavLink>
    </nav>
  );
}
