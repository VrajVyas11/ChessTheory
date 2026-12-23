import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Board } from '@/board';
import type { Line, Repertoire, Shapes } from '@/domain/types';
import { moveLabel, squaresOf } from '@/shared';
import { useStore } from '@/store';
import { IconButton } from '@/ui';
import { useMoveShapes } from './useMoveShapes';
import s from './lines.module.css';

/** A line on a large board that can be stepped through. The left and right arrow keys work too. */
export function LinePreview({ rep, line, from = 0, title, start, card, children }: {
  rep: Repertoire;
  /** Without a line, the board shows `start`. */
  line: Line | null;
  /** Don't step back beyond this many moves. */
  from?: number;
  title: string;
  start?: { nodeId: string; shapes?: Shapes };
  /** Puts what is said about the line on a card of its own. */
  card?: boolean;
  children?: ReactNode;
}) {
  const coordinates = useStore((st) => st.settings.coordinates);
  const end = line?.nodeIds.length ?? 0;
  const [step, setStep] = useState({ id: line?.id, at: end });
  // Another line starts at its end, the position its picture shows.
  if (step.id !== line?.id) setStep({ id: line?.id, at: end });
  const at = step.id === line?.id ? Math.min(step.at, end) : end;
  const go = (n: number) => setStep({ id: line?.id, at: Math.max(from, Math.min(end, n)) });

  useEffect(() => {
    if (!line) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey) return;
      if ((e.target as HTMLElement).closest?.('input, textarea, select, [role=radiogroup], [role=grid]')) return;
      e.preventDefault();
      const by = e.key === 'ArrowLeft' ? -1 : 1;
      setStep((now) => ({ id: line.id, at: Math.max(from, Math.min(end, (now.id === line.id ? now.at : end) + by)) }));
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [line, end, from]);

  const node = rep.nodes[line ? line.nodeIds[at - 1] ?? rep.rootId : start?.nodeId ?? rep.rootId] ?? rep.nodes[rep.rootId]!;
  const own = useMoveShapes(rep, node);
  const shapes = (!line && start?.shapes) || own;
  const about = <>{children}{line && node.comment && <p className={s.remark}>{node.comment}</p>}</>;
  return (
    <div className={s.preview}>
      <Board coordinates={coordinates} fen={node.fen} orientation={rep.color} lastMove={squaresOf(node.uci)} movable={null}
        shapes={shapes} label={`Preview: ${title}`} />
      {line && (
        <div className={s.steps}>
          <IconButton size="sm" label="First move" disabled={at <= from} onClick={() => go(from)}><ChevronFirst size={16} /></IconButton>
          <IconButton size="sm" label="Previous move" disabled={at <= from} onClick={() => go(at - 1)}><ChevronLeft size={16} /></IconButton>
          <span>{node.san ? moveLabel(node) : 'Start'}</span>
          <IconButton size="sm" label="Next move" disabled={at >= end} onClick={() => go(at + 1)}><ChevronRight size={16} /></IconButton>
          <IconButton size="sm" label="Last move" disabled={at >= end} onClick={() => go(end)}><ChevronLast size={16} /></IconButton>
        </div>
      )}
      {card ? <div className={s.about}>{about}</div> : about}
    </div>
  );
}
