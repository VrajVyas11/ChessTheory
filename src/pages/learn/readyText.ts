import type { Line, RepNode, Repertoire } from '@/domain/types';
import { moveLabel } from '@/shared';
import { nodeCardKey, type Gap } from '@/train';

/** "72%". A little is never shown as nothing, nor almost everything as everything. */
export function percent(share: number): string {
  if (share > 0 && share < 0.01) return 'less than 1%';
  return `${share < 1 ? Math.min(99, Math.round(share * 100)) : 100}%`;
}

export const howOften = (share: number): string =>
  (share > 0.95 ? 'in every game' : share > 0.67 ? 'in most games' : `in about 1 in ${Math.round(1 / share)} games`);

/** The move that needs an answer. White has to know a first move before there is anything to answer. */
export const gapName = (node: RepNode): string => (node.parentId === null ? 'Your first move' : moveLabel(node));

export const gapLesson = ({ line }: Gap): string => `/train?mode=learn&chapter=${line.chapterId ?? 'all'}&line=${line.id}`;

/** Whether learning this line closes the gap. */
export const closes = (rep: Repertoire, line: Line | undefined, gap: Gap): boolean => {
  const key = nodeCardKey(rep, gap.node);
  return !!line?.decisions.some((d) => nodeCardKey(rep, rep.nodes[d]!) === key);
};
