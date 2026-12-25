import { addLine, createRepertoire } from '@/domain/tree';
import type { RepNode, Repertoire } from '@/domain/types';
import { showMove } from './lesson';
import type { Coach } from './types';

/** A position with its real numbers, which a test compares with the opening itself. The words are only for this sample. */
export const SAMPLE = {
  moves: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Be2', 'Bg7', 'h4', 'c5'],
  title: 'About 5…c5 when White pushes 5.h4',
  comment: 'White is coming for your king, so hit the centre at once. Taking on c5 lets your queen out to a5, where she ties down a knight.',
  share: 0.269,
  slip: { san: 'O-O', games: 16142, share: 0.274, loss: 104, line: [] },
};

let made: { rep: Repertoire; node: RepNode } | null = null;
function position() {
  if (made) return made;
  const { rep, id } = addLine(createRepertoire({ id: 'sample', name: '', color: 'black', now: 0 }), 'root', SAMPLE.moves);
  const node = { ...rep.nodes[id]!, comment: SAMPLE.comment };
  const last = { ...rep.nodes[node.parentId!]!, share: SAMPLE.share, mistakes: [SAMPLE.slip] };
  made = { rep: { ...rep, nodes: { ...rep.nodes, [id]: node, [last.id]: last } }, node };
  return made;
}

/** What this coach says in a lesson, about the same move for all of them. */
export function sampleOf(coach: Coach): string {
  const { rep, node } = position();
  const { lines, reason } = showMove(coach, rep, node, 0);
  return [...lines, reason?.text].filter(Boolean).join(' ');
}
