import { ArrowRight } from 'lucide-react';
import { Photo } from '@/art';
import type { Repertoire } from '@/domain/types';
import { LineThumb, PositionThumb } from '@/shared';
import { ButtonLink } from '@/ui';
import type { Nothing } from './nothing';
import type { Back } from './section';
import s from './practice.module.css';

/** The page of a practice mode that has nothing to play right now. */
export function NothingToDo({ rep, about: { title, why, next, photo, picture }, back }: { rep: Repertoire; about: Nothing; back: Back }) {
  return (
    <div className={`${s.summary} ${s.nothing}`}>
      <section className={s.result}>
        <div>
          <h1>{title}</h1>
          <p>{why}</p>
          <div className={s.next}>
            {picture ? <PositionThumb rep={rep} nodeId={picture} eager /> : next.line && <LineThumb rep={rep} line={next.line} eager />}
            <ButtonLink to={next.to} variant="primary" size="lg"><span>{next.label}</span><ArrowRight size={16} aria-hidden="true" /></ButtonLink>
          </div>
          {back.to !== next.to && <ButtonLink variant="ghost" to={back.to}>{back.label}</ButtonLink>}
        </div>
        <div className={s.resultPhoto}><Photo name={photo} eager /></div>
      </section>
    </div>
  );
}
