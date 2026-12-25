import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Photo } from '@/art';
import { playSound } from '@/board';
import type { Repertoire } from '@/domain/types';
import { LineCard, LineThumb, moveLabel, PositionThumb, squaresOf, StrengthDot } from '@/shared';
import { useStore } from '@/store';
import { lineStrength } from '@/train';
import { ButtonLink } from '@/ui';
import { note } from '@/visits';
import { MainAction } from './MainAction';
import type { SessionInfo } from './TrainerView';
import type { Trainer } from './useTrainer';
import test from '../test/test.module.css';
import s from './practice.module.css';

/** What was learned, what to look at again, and one button for what comes next. */
export function Summary({ rep, t, info }: { rep: Repertoire; t: Trainer; info: SessionInfo }) {
  const cards = useStore((st) => st.cards);
  const [next] = useState(info.after);
  useEffect(() => playSound('done'), []);
  const lines = [...new Map(t.queue.map((r) => [r.line.id, r.line])).values()].filter((l) => t.completed.includes(l.id));
  const learned = t.queue.some((r) => r.guided);
  const finished = lines.length;
  useEffect(() => { if (finished) note('finish_session', { lines: finished, kind: learned ? 'learn' : 'review' }); }, [finished, learned]);
  const total = t.score.right + t.score.wrong;
  const missed = t.score.missed.flatMap((id) => rep.nodes[id] ?? []);
  const moves = `${total} ${total === 1 ? 'move' : 'moves'}`;
  return (
    <div className={s.summary}>
      <section className={s.result}>
        <div>
          <h1>{!lines.length ? 'Session ended' : `${lines.length} ${lines.length === 1 ? 'line' : 'lines'} ${learned ? 'learned' : 'reviewed'}`}</h1>
          {total > 0 && <p>{t.score.right === total ? (total === 1 ? 'You found the move without help.' : `You found all ${moves} without help.`) : `You found ${t.score.right} of ${moves} without help. The ${total - t.score.right === 1 ? 'other one comes' : 'others come'} back sooner.`}</p>}
          <div className={s.next}>
            {next.line && <LineThumb rep={rep} line={next.line} eager />}
            <MainAction onClick={() => info.start(next.to)}><span>{next.label}</span><ArrowRight size={16} aria-hidden="true" /></MainAction>
          </div>
          <div className={test.quiet}>
            {learned && lines.length > 0 && <ButtonLink variant="ghost" to="/test">Test me on what I've learned</ButtonLink>}
            <ButtonLink variant="ghost" to={info.back.to}>{info.back.label}</ButtonLink>
          </div>
        </div>
        <div className={s.resultPhoto}><Photo name="done" eager /></div>
      </section>
      {missed.length > 0 && (
        <section>
          <h2>Moves to look at again</h2>
          <ul className={s.cards}>
            {missed.map((n) => {
              // The line that was trained decides which move was asked for.
              const line = t.queue.find((r) => r.line.decisions.includes(n.id))?.line;
              const right = rep.nodes[line?.nodeIds[line.nodeIds.indexOf(n.id) + 1] ?? n.children[0] ?? ''];
              return (
                <li key={n.id}>
                  <Link to={`/explore?node=${n.id}`} className={s.missed}>
                    <PositionThumb rep={rep} nodeId={n.id} eager shapes={right ? { arrows: [{ ...squaresOf(right.uci)!, tone: 'good' }], marks: [] } : undefined} />
                    <span><strong>{right && moveLabel(right)}</strong>{n.san && <span>after {moveLabel(n)}</span>}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {lines.length > 0 && (
        <section>
          <h2>{learned ? 'Lines you learned' : 'Lines you played'}</h2>
          <ul className={s.cards}>
            {lines.map((l) => (
              <li key={l.id}>
                <LineCard rep={rep} line={l} name={info.names.get(l.id)!} eager><StrengthDot strength={lineStrength(rep, l, cards)} /></LineCard>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
