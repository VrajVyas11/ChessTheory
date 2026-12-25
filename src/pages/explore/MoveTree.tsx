import { ChevronDown, ChevronRight } from 'lucide-react';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { moveNumber } from '@/domain/chess';
import { childrenOf, pathTo } from '@/domain/tree';
import type { RepNode, Repertoire } from '@/domain/types';
import { MiniBoard } from '@/board';
import { LEVELS } from '@/domain/types';
import { useStore } from '@/store';
import { strength, nodeCardKey } from '@/train';
import { nextDecision } from './stats';
import { glyphs, squaresOf } from '@/shared';
import { cx } from '@/ui';
import { branches, plural } from './stats';
import s from './tree.module.css';

/** Small repertoires start fully open. */
const OPEN_UP_TO = 150;
/** A side line this short is shown whole, without a button to fold it. */
const SHORT = 4;
const NO_PATH: ReadonlySet<string> = new Set();

interface Shared {
  rep: Repertoire;
  chapters: ReadonlyMap<string, string>;
  folds: { chosen: ReadonlyMap<string, boolean>; byDefault: boolean };
}

/** The whole repertoire as text: the main line runs on, variations are indented and folded. */
export function MoveTree({ rep, current, onGo, plain }: { rep: Repertoire; current: string; onGo: (id: string) => void; /** Only the moves, without what belongs to learning them. */ plain?: boolean }) {
  const [hovered, setHovered] = useState<string>();
  const inspect = (target: EventTarget) => setHovered((target as Element).closest<HTMLElement>('[data-move], [data-fold]')?.dataset.move
    ?? (target as Element).closest<HTMLElement>('[data-fold]')?.dataset.fold);
  const shown = rep.nodes[hovered ?? current] ?? rep.nodes[current]!;
  const decision = nextDecision(rep, shown);
  const card = useStore(st => decision ? st.cards[nodeCardKey(rep, decision)] : undefined);
  const area = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(new Map());
  const byDefault = useMemo(() => Object.keys(rep.nodes).length <= OPEN_UP_TO, [rep]);
  const chapterList = rep.chapters;
  const shared = useMemo<Shared>(
    () => ({ rep, chapters: new Map(chapterList.map((c) => [c.nodeId, c.name])), folds: { chosen, byDefault } }), [rep, chapterList, chosen, byDefault]);
  const path = useMemo(() => new Set(pathTo(rep, current).map((n) => n.id)), [rep, current]);

  // One listener for every move keeps the rows cheap.
  const onClick = useCallback((e: MouseEvent) => {
    const data = (e.target as Element).closest<HTMLElement>('[data-move], [data-fold]')?.dataset;
    if (data?.move) onGo(data.move);
    else if (data?.fold) setChosen((m) => new Map(m).set(data.fold!, data.open !== 'true'));
  }, [onGo]);

  // Scrolls only this area, never the page.
  useLayoutEffect(() => {
    const box = area.current;
    if (!box) return;
    const el = box.querySelector('[aria-current]');
    if (!el) { box.scrollTop = 0; return; }
    const [a, b] = [box.getBoundingClientRect(), el.getBoundingClientRect()];
    if (b.top < a.top + 25 || b.bottom > a.bottom - 25) box.scrollTop += b.top - a.top - a.height / 2;
  }, [current, rep]);

  return (
    <nav className={s.tree} aria-label="All moves">
      {!plain && <div className={s.preview}>
        <MiniBoard fen={shown.fen} orientation={rep.color} lastMove={squaresOf(shown.uci)} />
        <div>
          <h3>Variations</h3>
          <span>{shown.san && moveNumber(shown.ply) + shown.san + ' · '}{LEVELS[shown.level - 1]!.name}</span>
          {decision && <span>{strength(card)}</span>}
        </div>
      </div>}
      <div ref={area} className={s.area} onClick={onClick}
        onMouseOver={e => inspect(e.target)} onMouseLeave={() => setHovered(undefined)}
        onFocus={e => inspect(e.target)} onBlur={() => setHovered(undefined)}>
        <Line shared={shared} start={rep.rootId} path={path} current={current} />
      </div>
    </nav>
  );
}

interface LineProps { shared: Shared; start: string; /** Empty unless the selected move is in this line. */ path: ReadonlySet<string>; current: string | null }

/** One line from `start` to its end, with the variations that leave it. */
const Line = memo(function Line({ shared, start, path, current }: LineProps) {
  const { rep } = shared;
  const out: ReactNode[] = [];
  const first = rep.nodes[start]!;
  let numbered = true;
  if (first.parentId !== null) {
    out.push(<Move key={start} shared={shared} node={first} numbered on={path.has(start)} current={start === current} />);
    numbered = false;
  }
  for (let node = first; node;) {
    const [main, ...others] = childrenOf(rep, node.id);
    if (!main) break;
    out.push(<Move key={main.id} shared={shared} node={main} numbered={numbered} on={path.has(main.id)} current={main.id === current} />);
    if (others.length) {
      out.push(
        <ul key={`${main.id}+`} className={s.block}>
          {others.map((o) => <Variation key={o.id} shared={shared} start={o.id} path={path.has(o.id) ? path : NO_PATH} current={path.has(o.id) ? current : null} />)}
        </ul>,
      );
    }
    numbered = others.length > 0;
    node = main;
  }
  return <>{out}</>;
});

const Variation = memo(function Variation({ shared, start, path, current }: LineProps) {
  const { rep, folds, chapters } = shared;
  const node = rep.nodes[start]!;
  const size = branches(rep).get(start)!;
  const holds = path.has(start);
  if (size.moves <= SHORT && size.lines === 1) return <li className={s.short}><Line shared={shared} start={start} path={path} current={current} /></li>;

  const open = holds || (folds.chosen.get(start) ?? folds.byDefault);
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <li>
      <button
        type="button" className={s.fold} data-fold={start} data-open={open} aria-expanded={open} disabled={holds}
        aria-label={`${open ? 'Fold' : 'Unfold'} ${moveNumber(node.ply)}${node.san}`} title={holds ? 'Open while the selected move is in here' : undefined}
      ><Icon size={13.5} /></button>
      {open
        ? <Line shared={shared} start={start} path={path} current={current} />
        : (
          <>
            <Move shared={shared} node={node} numbered on={false} current={false} plain />
            <span className={s.size}>{chapters.has(start) && <b>{chapters.get(start)}</b>}{size.lines > 1 ? plural(size.lines, 'line') : plural(size.moves, 'move')}</span>
          </>
        )}
    </li>
  );
});

function Move({ shared, node, numbered, on, current, plain }: { shared: Shared; node: RepNode; numbered: boolean; on: boolean; current: boolean; plain?: boolean }) {
  const chapter = plain ? undefined : shared.chapters.get(node.id);
  return (
    <>
      <button type="button" data-move={node.id} className={cx(s.move, on && s.on, current && s.current)} aria-current={current || undefined}>
        {(numbered || node.ply % 2 === 1) && <span className={s.number}>{moveNumber(node.ply)}</span>}{node.san}{glyphs(node)}
      </button>
      {chapter && <span className={s.chapter}>{chapter}</span>}
      {' '}
    </>
  );
}
