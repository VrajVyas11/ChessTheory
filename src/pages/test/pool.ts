import { chapterOf, courseChapters, courseOpenings } from '@/domain/tree';
import type { Chapter, Line, Repertoire } from '@/domain/types';
import { getLines } from '@/store';
import { learnedLines, nodeCardKey, type Cards } from '@/train';

/** What to test: everything, or one repertoire, or an opening, a chapter or a branch of it. */
export interface Scope { rep?: string; opening?: string; chapter?: string; node?: string }

export interface Group { id: string; name: string }

/** A position in which the learner has found the move before. */
export interface Place {
  /** The same position reached by another move order has the same key. */
  key: string;
  rep: Repertoire;
  /** The finished or begun lines that go through it. */
  lines: Line[];
  lineIds: Set<string>;
  /** The position as it stands in each of those lines. */
  nodeIds: string[];
  /** The chapter to name with it. */
  group: Group;
  /** The learner's first move of a line, or a position before the chapter or branch that is tested. Dull to ask again and again. */
  early: boolean;
}

export interface Finished { rep: Repertoire; line: Line; group: Group }

export interface Pool { lines: Finished[]; places: Place[] }

const LEVELS = [1, 2, 3, 4] as const;

const touched = (cards: Cards) => new Set(Object.values(cards).map((c) => c.repId));

function inScope(rep: Repertoire, scope: Scope): (l: Line) => boolean {
  const openings = new Map(courseChapters(rep).map((c) => [c.id, c.opening]));
  const known = new Set(rep.openings.map((o) => o.id));
  return (l) => {
    const id = l.chapterId ?? 'all';
    if (scope.node && !l.nodeIds.includes(scope.node) && scope.node !== rep.rootId) return false;
    if (scope.chapter) return id === scope.chapter;
    // Chapters of an opening the repertoire doesn't list are shown together under "".
    const opening = openings.get(id) ?? '';
    return scope.opening === undefined || (known.has(opening) ? opening : '') === scope.opening;
  };
}

/** The finished lines in a scope. Cheap for repertoires nobody has begun, so pages can call it to show a number. */
export function finishedLines(reps: Repertoire[], cards: Cards, scope: Scope = {}): { rep: Repertoire; line: Line }[] {
  const begun = touched(cards);
  return reps.filter((r) => begun.has(r.id) && (!scope.rep || r.id === scope.rep)).flatMap((rep) => {
    const mine = inScope(rep, scope);
    return learnedLines(rep, LEVELS.map((l) => getLines(rep, l)), cards).filter(mine).map((line) => ({ rep, line }));
  });
}

/**
 * The chapter to name for a position: the deepest one it is in, if lines of that chapter go through it. Before the chapters
 * part ways there is no such chapter, and the position belongs to the first moves of the opening.
 */
function groupOf(rep: Repertoire, chapters: Map<string, Chapter>, place: Place): Group {
  const ids = new Set(place.lines.map((l) => l.chapterId ?? 'all'));
  const deepest = chapterOf(rep, place.nodeIds[0]!)?.id;
  const id = deepest && ids.has(deepest) ? deepest : ids.size === 1 ? [...ids][0]! : null;
  return id === null ? { id: 'start', name: 'First moves' } : { id, name: chapters.get(id)?.name ?? rep.name };
}

/** Everything that can be asked. Each position is in it once. */
export function poolOf(reps: Repertoire[], cards: Cards, scope: Scope = {}): Pool {
  const lines: Finished[] = [];
  const places = new Map<string, Place>();
  const begun = touched(cards);
  for (const rep of reps) {
    if (!begun.has(rep.id) || (scope.rep && rep.id !== scope.rep)) continue;
    const own: Place[] = [];
    const chapters = new Map(courseChapters(rep).map((c) => [c.id, c]));
    const mine = inScope(rep, scope);
    const keys = new Map<string, string>();
    const keyOf = (id: string) => keys.get(id) ?? keys.set(id, nodeCardKey(rep, rep.nodes[id]!)).get(id)!;
    const finished = learnedLines(rep, LEVELS.map((l) => getLines(rep, l)), cards).filter(mine);
    for (const line of finished) {
      const c = chapters.get(line.chapterId ?? 'all');
      lines.push({ rep, line, group: { id: c?.id ?? 'all', name: c?.name ?? rep.name } });
    }
    const start = scope.node ?? (scope.chapter ? chapters.get(scope.chapter)?.nodeId : undefined) ?? rep.rootId;
    const add = (line: Line) => {
      const from = start === rep.rootId ? 0 : line.nodeIds.indexOf(start) + 1;
      line.decisions.forEach((id, nth) => {
        const key = keyOf(id);
        if (!cards[key]) return;
        const early = nth === 0 || line.nodeIds.indexOf(id) + 1 < from;
        const held = places.get(key);
        if (!held) {
          const place: Place = { key, rep, lines: [line], lineIds: new Set([line.id]), nodeIds: [id], group: { id: 'all', name: rep.name }, early };
          places.set(key, place);
          own.push(place);
        } else if (!held.lineIds.has(line.id)) {
          held.lineIds.add(line.id);
          held.lines.push(line);
          held.nodeIds.push(id);
          held.early &&= early;
        }
      });
    };
    // Finished lines first, so that a question comes from one of them where it can.
    finished.forEach(add);
    for (const level of LEVELS) getLines(rep, level).filter(mine).forEach(add);
    for (const place of own) place.group = groupOf(rep, chapters, place);
  }
  return { lines, places: [...places.values()] };
}

export interface Part { scope: Scope; name: string; lines: number; group?: string }

/** The openings and chapters of a repertoire that have a finished line, for choosing one. */
export function partsOf(rep: Repertoire, cards: Cards): Part[] {
  const finished = finishedLines([rep], cards).map((f) => f.line);
  const chapters = courseChapters(rep);
  const openings = courseOpenings(rep);
  return openings.flatMap((o) => {
    const mine = chapters.filter((c) => (openings.some((x) => x.id && x.id === c.opening) ? c.opening : '') === o.id)
      .map((c): Part => ({ scope: { rep: rep.id, chapter: c.id }, name: c.name, group: o.name, lines: finished.filter((l) => (l.chapterId ?? 'all') === c.id).length }))
      .filter((c) => c.lines);
    const all: Part[] = openings.length > 1 && mine.length > 1
      ? [{ scope: { rep: rep.id, opening: o.id }, name: `All of ${o.name}`, group: o.name, lines: mine.reduce((n, c) => n + c.lines, 0) }] : [];
    return [...all, ...mine];
  });
}

/** True for a scope that still exists. A chapter may have been deleted since it was chosen. */
export function exists(reps: Record<string, Repertoire>, scope: Scope): boolean {
  if (!scope.rep) return true;
  const rep = reps[scope.rep];
  return !!rep && (!scope.node || !!rep.nodes[scope.node]) && (!scope.chapter || courseChapters(rep).some((c) => c.id === scope.chapter))
    && (scope.opening === undefined || courseOpenings(rep).some((o) => o.id === scope.opening));
}

