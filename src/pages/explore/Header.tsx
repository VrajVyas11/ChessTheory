import { useLayoutEffect, useRef } from 'react';
import { chapterOf, pathTo } from '@/domain/tree';
import { moveNumber } from '@/domain/chess';
import { SaveStar } from '@/shared';
import { ButtonLink, titleIfCut } from '@/ui';
import type { Explorer } from './useExplorer';
import s from './explore.module.css';

export function Header({ x }: { x: Explorer }) {
  const { rep, node, scratch, scratchMove } = x;
  const name = chapterOf(rep, node.id)?.name ?? rep.name;
  const path = pathTo(rep, node.id);
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = strip.current;
    const here = box?.querySelector<HTMLElement>('[aria-current]');
    if (box && here) box.scrollLeft = here.offsetLeft + here.offsetWidth - box.clientWidth + 8;
  }, [x.fen]);
  return (
    <header className={s.head}>
      <h1 onMouseEnter={titleIfCut}>{name}</h1>
      {!!(path.length || scratchMove) && <div className={s.trail} ref={strip} role="group" aria-label="Move path">
        <button type="button" onClick={() => x.go(rep.rootId)} aria-current={!path.length && !scratchMove || undefined}>Start</button>
        {path.map(n => <button key={n.id} type="button" onClick={() => x.go(n.id)} aria-current={n.id === node.id && !scratchMove || undefined}>
          {moveNumber(n.ply)}{n.san}
        </button>)}
        {scratchMove && scratch?.moves.map((m,i) => <button key={i} type="button" onClick={() => x.seekScratch(i + 1)} aria-current={i + 1 === scratch.at || undefined}>
          {moveNumber(m.ply)}{m.san}
        </button>)}
      </div>}
      {node.parentId !== null && !scratchMove && <>
        <SaveStar rep={rep} nodeId={node.id} name={path.slice(-4).map(n => n.san).join(' ')} />
        <ButtonLink variant="primary" to={`/train?mode=line&line=${node.id}&from=explore`} size="sm">Train from here</ButtonLink>
      </>}
    </header>
  );
}
