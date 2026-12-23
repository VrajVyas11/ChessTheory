import { useEffect, useState } from 'react';
import type { Line, Repertoire } from '@/domain/types';

const STEP = 1500;
const REST = 4200;

/** Plays a line on a loop. Picking a move stops the loop there. */
export function usePreview(rep: Repertoire, line: Line, start?: number) {
  const [playing, setPlaying] = useState(() => start === undefined && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [at, setAt] = useState(start ?? (playing ? 0 : line.nodeIds.length));
  const end = line.nodeIds.length;
  const node = rep.nodes[line.nodeIds[Math.min(at, end) - 1] ?? rep.rootId] ?? rep.nodes[rep.rootId]!;

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setAt(at >= end ? 0 : at + 1), at >= end ? REST : at === 0 ? 700 : node.comment ? STEP * 2 : STEP);
    return () => clearTimeout(t);
  }, [at, end, playing, node.comment]);

  return { at, node, playing, toggle: () => setPlaying(!playing), pick: (i: number) => { setPlaying(false); setAt(i); } };
}
