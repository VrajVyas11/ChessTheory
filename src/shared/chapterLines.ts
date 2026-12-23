import type { Line } from '@/domain/types';

/** Unassigned lines belong to the catch-all chapter used by courseChapters. */
export function chapterLines(lines: Line[]) {
  const groups = new Map<string, Line[]>();
  for (const line of lines) {
    const id = line.chapterId ?? 'all';
    const group = groups.get(id);
    if (group) group.push(line);
    else groups.set(id, [line]);
  }
  return groups;
}
