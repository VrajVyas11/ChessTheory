import type { Repertoire } from '@/domain/types';
import { mean, tally, type Facts } from './facts';
import type { GamesReport } from './types';

export type OpeningRow = GamesReport['openings'][number];
export interface OpeningGroup { row: OpeningRow; list: Facts[]; repId: string | null }

/** A game belongs to a chapter once it got this far into the repertoire. */
const IN_CHAPTER = 4;

/** "Sicilian Defense: Najdorf Variation" and "Sicilian Defense Najdorf Variation" are both the Sicilian Defence. */
export function openingFamily(name: string): string {
  const head = name.split(/[:,]/)[0]!.trim();
  if (/\bSicilian Defen[cs]e/.test(head)) return 'Sicilian Defence';
  const upTo = /^(.*?\b(?:Defen[cs]e|Opening|Game|Attack|Gambit|System|Countergambit))\b/.exec(head);
  return (upTo?.[1] ?? head).replace(/Defense/g, 'Defence');
}

/** Groups games by the repertoire's openings where they followed it, else by the name the site gave. */
export function groupOpenings(list: readonly Facts[], repertoires: readonly Repertoire[]): OpeningGroup[] {
  const groups = new Map<string, { name: string; list: Facts[]; repId: string | null }>();
  for (const f of list) {
    const rep = repertoires.find((r) => r.id === f.book?.repId);
    const chapter = rep && f.book!.plies >= IN_CHAPTER ? rep.chapters.find((c) => c.id === f.book!.chapterId) : undefined;
    const own = chapter && rep!.openings.find((o) => o.id === chapter.opening);
    const name = own?.name ?? openingFamily(f.game.opening?.name ?? 'Unnamed opening');
    const key = `${f.game.color}|${name}`;
    const group = groups.get(key) ?? { name, list: [], repId: null };
    group.list.push(f);
    if (own) group.repId = rep!.id;
    groups.set(key, group);
  }
  return [...groups.values()].map(({ name, list: games, repId }) => {
    const losses = games.flatMap((f) => f.review?.moves.filter((m) => m.phase === 'opening').map((m) => m.loss) ?? []);
    return {
      list: games, repId,
      row: { ...tally(games), name, color: games[0]!.game.color, chapterId: commonest(games), averageLoss: losses.length ? round(mean(losses)) : null },
    };
  }).sort((a, b) => b.row.games - a.row.games || (a.row.name < b.row.name ? -1 : 1));
}

function commonest(list: Facts[]): string | null {
  const counts = new Map<string, number>();
  for (const f of list) if (f.book?.chapterId && f.book.plies >= IN_CHAPTER) counts.set(f.book.chapterId, (counts.get(f.book.chapterId) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const round = (n: number): number => Math.round(n * 10) / 10;
