import { useEffect, useState } from 'react';
import type { RepNode, Repertoire, Shapes } from '@/domain/types';
import { noteFor, shapesFor } from '@/shared';

/** Moving the mouse across a list shouldn't ask about every line on the way. */
const SETTLE_MS = 80;

const found = new Map<string, Shapes | null>();
const waiting = new Map<string, Set<() => void>>();
let worker: Worker | null = null;
function ask(key: string, fen: string, uci: string, done: () => void): () => void {
  if (!worker) {
    worker = new Worker(new URL('./explain.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ key: string; shapes: Shapes | null }>) => {
      found.set(data.key, data.shapes);
      waiting.get(data.key)?.forEach((tell) => tell());
      waiting.delete(data.key);
    };
  }
  const asked = waiting.get(key);
  if (asked) asked.add(done);
  else {
    waiting.set(key, new Set([done]));
    worker.postMessage({ key, fen, uci });
  }
  return () => waiting.get(key)?.delete(done);
}

/** The shapes of `noteFor(rep, node)`, worked out beside the page. Undefined until they are known. */
export function useMoveShapes(rep: Repertoire, node: RepNode): Shapes | undefined {
  const before = node.parentId === null ? undefined : rep.nodes[node.parentId]?.fen;
  // Written by hand, or nothing to work out.
  const ready = !before || !!node.shapes || typeof Worker === 'undefined';
  const key = `${before} ${node.uci}`;
  const [, setTold] = useState(0);
  useEffect(() => {
    if (ready || found.has(key)) return;
    let stop = () => {};
    const timer = setTimeout(() => { stop = ask(key, before, node.uci, () => setTold((n) => n + 1)); }, SETTLE_MS);
    return () => { clearTimeout(timer); stop(); };
  }, [ready, key, before, node.uci]);
  if (!ready) return found.has(key) ? shapesFor(node.fen, found.get(key) ?? { arrows: [], marks: [] }) : undefined;
  return node.shapes ? shapesFor(node.fen, node.shapes) : noteFor(rep, node).shapes;
}
