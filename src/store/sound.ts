import { isValidFen } from '@/domain/chess';
import type { Level, Repertoire } from '@/domain/types';
import type { StudyCard } from '@/train';
import type { DayLog, SavedLine } from './db';

/** Checks for what comes from a backup file or from this browser's storage. Either can be damaged, and one bad record mustn't stop a page. */

export const isLevel = (x: unknown): x is Level => x === 1 || x === 2 || x === 3 || x === 4;

export const soundCard = (c: StudyCard | undefined): c is StudyCard => typeof c?.key === 'string' && typeof c.repId === 'string'
  && [c.due, c.right, c.wrong, c.stability, c.lastReview].every(Number.isFinite) && !!c.fsrs && Number.isFinite(new Date(c.fsrs.due).getTime());

export const soundDay = (d: DayLog | undefined): d is DayLog => typeof d?.day === 'string' && [d.reviews, d.right, d.learned].every(Number.isFinite);

export const soundSaved = (l: SavedLine | undefined): l is SavedLine =>
  !!l && [l.id, l.repId, l.nodeId].every((x) => typeof x === 'string') && (l.name === undefined || typeof l.name === 'string');

/** `positions` also checks every position, which takes too long for each start of the app. */
export function soundRepertoire(r: Repertoire, positions = true): boolean {
  if (!r || typeof r.id !== 'string' || !r.nodes?.[r.rootId] || !Array.isArray(r.chapters)
    || !Array.isArray(r.openings) || !['white', 'black'].includes(r.color)) return false;
  const visited = new Set<string>();
  const stack: [string, string | null][] = [[r.rootId, null]];
  while (stack.length) {
    const [id, parent] = stack.pop()!;
    const n = r.nodes[id];
    if (!n || visited.has(id) || n.id !== id || n.parentId !== parent || typeof n.fen !== 'string'
      || !Array.isArray(n.children) || !isLevel(n.level)) return false;
    if (positions && !isValidFen(n.fen)) return false;
    visited.add(id);
    stack.push(...n.children.map((child): [string, string | null] => [child, id]));
  }
  return visited.size === Object.keys(r.nodes).length && r.chapters.every((c) => !!c && !!r.nodes[c.nodeId]);
}
