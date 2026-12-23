import { addLine, annotate, createRepertoire } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import { useStore } from '@/store';

/** Test data: a small Black repertoire with a transposition and a common mistake. */
export function smallRepertoire(): Repertoire {
  let rep = createRepertoire({ id: 'test', name: 'Test lines', color: 'black', now: 1 });
  for (const line of ['e4 d6 d4 Nf6 Nc3 g6 f4 Bg7', 'e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2 c6', 'd4 Nf6 c4 g6', 'd4 d6 e4']) {
    rep = addLine(rep, rep.rootId, line.split(' ')).rep;
  }
  const afterD4 = idOf(rep, 'e4 d6 d4');
  rep = { ...rep, nodes: { ...rep.nodes, [afterD4]: { ...rep.nodes[afterD4]!, mistakes: [{ san: 'e5', games: 900, share: 0.2, loss: 60, line: ['dxe5', 'dxe5', 'Qxd8+'] }] } } };
  return annotate(rep, idOf(rep, 'e4 d6'), { comment: 'The Pirc.', shapes: { arrows: [{ from: 'g8', to: 'f6', tone: 'plan' }], marks: [] } });
}

export function idOf(rep: Repertoire, line: string): string {
  const { id, added } = addLine(rep, rep.rootId, line.split(' '));
  if (added) throw new Error(`Not in the repertoire: ${line}`);
  return id;
}

export function loadStore(rep: Repertoire) {
  useStore.setState({ ready: true, repertoires: { [rep.id]: rep }, activeId: rep.id, undoStack: {}, saved: [], cards: {} });
}
export const stored = (id = 'test'): Repertoire => useStore.getState().repertoires[id]!;
