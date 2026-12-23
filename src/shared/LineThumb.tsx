import { startTransition, useEffect, useRef, useState } from 'react';
import { MiniBoard } from '@/board';
import type { Line, Repertoire, Shapes } from '@/domain/types';
import { cx } from '@/ui';
import { squaresOf } from './notes';
import s from './shared.module.css';

/** One observer for every picture on the page: a list can hold hundreds of them. */
const waiting = new Map<Element, () => void>();
let observer: IntersectionObserver | null = null;
function whenNear(el: Element, show: () => void): () => void {
  observer ??= new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      waiting.get(e.target)?.();
      waiting.delete(e.target);
      observer!.unobserve(e.target);
    }
  }, { rootMargin: '400px' });
  waiting.set(el, show);
  observer.observe(el);
  return () => {
    waiting.delete(el);
    observer!.unobserve(el);
  };
}

/** A small framed picture of a position. The board is drawn once it comes near the screen, without holding up scrolling; its space is kept until then. */
export function PositionThumb({ rep, nodeId, shapes, eager, label = '', className }: {
  rep: Repertoire; nodeId: string; shapes?: Shapes; eager?: boolean; label?: string; className?: string;
}) {
  const [near, setNear] = useState(eager || typeof IntersectionObserver === 'undefined');
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => (near || !box.current ? undefined : whenNear(box.current, () => startTransition(() => setNear(true)))), [near]);
  const node = rep.nodes[nodeId];
  return (
    <span ref={box} className={cx(s.thumb, className)} aria-hidden={label ? undefined : true}>
      {near && node && <MiniBoard fen={node.fen} orientation={rep.color} lastMove={squaresOf(node.uci)} shapes={shapes} label={label} />}
    </span>
  );
}

/** The final position of a line. Decorative unless it gets a label, because the line's name is always next to it. */
export function LineThumb({ line, ...rest }: { rep: Repertoire; line: Line; eager?: boolean; label?: string; className?: string }) {
  return <PositionThumb nodeId={line.id} {...rest} />;
}
