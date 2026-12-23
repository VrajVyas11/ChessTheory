import { formatLine } from '@/domain/chess';
import { describePath, isOurTurn } from '@/domain/tree';
import type { Chapter, Line, Mistake, RepNode, Repertoire } from '@/domain/types';
import { getLines } from '@/store';

export interface Slip { node: RepNode; /** The moves that lead there. */ path: string; mistake: Mistake; better: string; /** What follows the wrong move. */ line: string }

/** The first line of a chapter: the moves people play most, down to where the line ends. */
export function mainLines(rep: Repertoire): Map<Chapter, Line> {
  const lines = getLines(rep, 4);
  return new Map(rep.chapters.flatMap((c) => {
    const main = lines.find((l) => l.chapterId === c.id);
    return main ? [[c, main] as const] : [];
  }));
}

/** The wrong moves the learner is most likely to play, the most common first. */
export function commonSlips(rep: Repertoire, most = 5): Slip[] {
  return Object.values(rep.nodes)
    .filter((n) => n.level <= 2 && n.children.length > 0 && isOurTurn(rep, n) && n.mistakes?.length)
    .flatMap((node) => node.mistakes!.slice(0, 1).map((mistake) => ({ node, mistake })))
    .sort((a, b) => b.mistake.games - a.mistake.games)
    .slice(0, most)
    .map(({ node, mistake }) => ({
      node, mistake, path: describePath(rep, node.id), better: rep.nodes[node.children[0]!]!.san, line: formatLine([mistake.san, ...mistake.line.slice(0, 3)], node.ply + 1),
    }));
}
