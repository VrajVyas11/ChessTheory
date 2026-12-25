import { ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { structureOf } from '@/domain/structure';
import type { Color, Line, Repertoire, Shapes } from '@/domain/types';
import { StructureGuide } from './StructureGuide';
import { stillNew, useLineEnd } from './useLineEnd';
import { unbroken } from './words';
import s from './practice.module.css';
import p from './structure.module.css';

type OnShapes = (shapes: Shapes | null) => void;

/** Who is better at the end of a line, and what to do from there. */
export function LineEnd({ rep, line, onShapes }: { rep: Repertoire; line: Line; /** Draws the plan on the board while it is unfolded. The same function each time. */ onShapes?: OnShapes }) {
  const end = useLineEnd(rep, line, true);
  if (!end) return null;
  const { fen, id } = rep.nodes[line.nodeIds.at(-1) ?? rep.rootId]!;
  return (
    <section className={s.end} aria-label="The final position">
      {end.verdict ? (
        <div>
          <h3>{end.verdict}{end.score && <b data-side={end.ahead} title="Score from White's side">{end.score}</b>}</h3>
          {end.meaning && <p>{end.meaning}</p>}
        </div>
      ) : end.thinking && <p>Stockfish is looking at the final position…</p>}
      {end.aims.length > 0 && (
        <div>
          <h3>{end.written ? 'What to aim for' : 'How it could go on'}</h3>
          <ul>{end.aims.map((x) => <li key={x}>{unbroken(x)}</li>)}</ul>
        </div>
      )}
      {!end.over && <Plan key={id} fen={fen} me={rep.color} said={end.written ? end.aims : []} onShapes={onShapes}>
        {line.nodeIds.length > 0 && <Link to={`/spar?from=${encodeURIComponent(id)}`}>Play on from here</Link>}
      </Plan>}
    </section>
  );
}

/** The plan that goes with the pawn structure: one idea at first, the rest when asked for. */
function Plan({ fen, me, said, onShapes, children }: { fen: string; me: Color; said: string[]; onShapes?: OnShapes; /** Stands beside the heading. */ children: ReactNode }) {
  const guide = useMemo(() => structureOf(fen, me), [fen, me]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Where the panel scrolls, the plan would unfold out of sight.
  useEffect(() => {
    const panel = open && box.current?.closest('[data-end]');
    if (panel && panel.scrollHeight > panel.clientHeight) panel.scrollTop += box.current!.getBoundingClientRect().top - panel.getBoundingClientRect().top;
  }, [open]);
  useEffect(() => {
    if (!open || !guide || !onShapes) return;
    onShapes(guide.shapes);
    return () => onShapes(null);
  }, [open, guide, onShapes]);
  if (!guide) return <div className={p.planHead}>{children}</div>;
  const head = <div className={p.planHead}><h3>Your plan from here</h3>{children}</div>;
  const tips = stillNew(guide.plans, said);
  if (!guide.name) return <div className={p.plan}>{head}<ul>{tips.slice(0, 2).map((x) => <li key={x.text}>{x.text}</li>)}</ul></div>;
  const drawn = guide.shapes.arrows.length + guide.shapes.marks.length > 0;
  return (
    <div ref={box} className={p.plan}>
      {head}
      <p><strong>{guide.name}.</strong> {tips[0]?.text ?? guide.about}</p>
      <details className={p.fold} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>Show the whole plan<ChevronDown size={14} aria-hidden="true" /></summary>
        {open && <StructureGuide guide={guide} tips={tips.slice(1)} me={me} now />}
        {open && onShapes && drawn && <p className={p.drawn}>The arrows and marks on the board show these pawn moves and squares.</p>}
      </details>
    </div>
  );
}
