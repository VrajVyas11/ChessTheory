import { memo, useLayoutEffect, useRef } from 'react';
import { CLASS_NAME, isKey, type MoveClass } from '@/games';
import { ClassIcon, classColor } from './ClassIcon';
import s from './study.module.css';

/** The game in two columns, with the class of every reviewed move. */
export const MoveList = memo(function MoveList({ sans, classes, at, jump }: { sans: string[]; classes: Map<number, MoveClass>; at: number; jump: (ply: number) => void }) {
  const area = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const list = area.current;
    const row = list?.querySelector<HTMLElement>('[aria-current]')?.closest('li');
    if (list) list.scrollTop = row ? row.offsetTop - list.clientHeight / 2 + row.offsetHeight / 2 : 0;
  }, [at]);
  return <ol ref={area} className={s.moves} aria-label="Moves">
    {Array.from({ length: Math.ceil(sans.length / 2) }, (_, r) => <li key={r}>
      <span>{r + 1}</span>
      {[r * 2 + 1, r * 2 + 2].map((ply) => {
        const san = sans[ply - 1];
        const cls = classes.get(ply);
        const loud = isKey(cls) || cls === 'inaccuracy';
        return san ? <button key={ply} type="button" aria-current={at === ply ? 'step' : undefined} data-cls={cls} onClick={() => jump(ply)}
          title={cls && CLASS_NAME[cls]} style={cls && loud ? { color: classColor(cls) } : undefined}>
          {cls && (loud ? <ClassIcon cls={cls} size={14} /> : <i style={{ background: classColor(cls) }} aria-hidden="true" />)}
          {san}{cls && <span className="sr-only">, {CLASS_NAME[cls].toLowerCase()}</span>}
        </button> : <span key={ply} />;
      })}
    </li>)}
  </ol>;
});
