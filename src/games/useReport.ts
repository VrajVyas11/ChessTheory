import { useMemo } from 'react';
import { useStore } from '@/store';
import { buildReport } from './report';
import { useGames } from './store';
import type { GameFilter, GamesReport } from './types';

/** The report on the stored games, rebuilt only when something in it changed. */
export function useReport({ site, color, speed, days, rated }: GameFilter): GamesReport {
  const games = useGames((s) => s.games);
  const reviews = useGames((s) => s.reviews);
  const repertoires = useStore((s) => s.repertoires);
  const activeId = useStore((s) => s.activeId);
  return useMemo(
    () => buildReport(games, reviews, Object.values(repertoires), { site, color, speed, days, rated }, { activeId }),
    [games, reviews, repertoires, activeId, site, color, speed, days, rated],
  );
}
