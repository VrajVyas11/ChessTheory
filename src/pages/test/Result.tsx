import { ArrowRight } from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router';
import { Photo } from '@/art';
import { playSound } from '@/board';
import { moveLabel, PositionThumb, squaresOf } from '@/shared';
import { useStore } from '@/store';
import { Button, ButtonLink, cx, Meter } from '@/ui';
import { MainAction } from '../practice/MainAction';
import lesson from '../practice/practice.module.css';
import { missedRounds, scoreByGroup, type Answer, type Plan, type State } from './useTest';
import s from './test.module.css';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function headline({ plan, answers, marks }: State): string {
  const right = answers.filter((a) => a.right).length;
  if (plan.kind === 'positions') return `${right} of ${answers.length} right`;
  // Ended inside the first line: there is no line to count yet.
  if (!marks.length) return `${right} of ${count(answers.length, 'move')} right`;
  const clean = marks.filter(Boolean).length;
  return `${clean} of ${count(marks.length, 'line')} without a mistake`;
}

function remarks({ plan, answers, marks }: State): string {
  const total = plan.rounds.length;
  const missed = answers.filter((a) => !a.right).length;
  const what = plan.kind === 'lines' ? 'line' : 'question';
  return [
    marks.length < total && `You ended the test after ${marks.length} of ${count(total, what)}.`,
    plan.kind === 'lines' && marks.length > 0 && `You found ${answers.length - missed} of ${count(answers.length, 'move')}.`,
    !missed ? (plan.kind === 'positions' && 'You found every move.')
      : !plan.graded ? 'Look at the missed ones below once more.'
      : missed === 1 ? 'The one you missed comes back sooner in Review.' : `The ${missed} you missed come back sooner in Review.`,
  ].filter(Boolean).join(' ');
}

export function Result({ state, onPlan, onNew }: { state: State; onPlan: (plan: Plan) => void; onNew: () => void }) {
  const setActive = useStore((st) => st.setActive);
  useEffect(() => playSound('done'), []);
  const { answers } = state;
  const missed = answers.filter((a) => !a.right);
  const groups = scoreByGroup(answers);
  const several = new Set(answers.map((a) => a.rep.id)).size > 1;
  const weakest = groups[0]?.rep;
  // One weak chapter is trained by itself. With more of them the whole repertoire is.
  const weak = [...new Set(missed.filter((a) => a.rep === weakest).map((a) => state.plan.rounds[a.round]!.line.chapterId ?? 'all'))];
  const chapter = weak.length === 1 ? `&chapter=${encodeURIComponent(weak[0]!)}` : '';

  return (
    <div className={lesson.summary}>
      <section className={lesson.result}>
        <div>
          <h1>{headline(state)}</h1>
          <p>{remarks(state)}</p>
          <div className={s.actions}>
            {missed.length > 0 && <MainAction onClick={() => onPlan({ kind: 'positions', rounds: missedRounds(state), graded: false })}>Test the missed ones again<ArrowRight size={16} aria-hidden="true" /></MainAction>}
            {missed.length > 0 ? <Button size="lg" onClick={onNew}>New test</Button> : <MainAction onClick={onNew}>New test<ArrowRight size={16} aria-hidden="true" /></MainAction>}
          </div>
          <div className={s.quiet}>
            {missed.length > 0 && weakest && <ButtonLink variant="ghost" to={`/train?mode=weak&only=missed${chapter}&from=practice`} onClick={() => setActive(weakest.id)}>Train your weak spots</ButtonLink>}
            <ButtonLink variant="ghost" to="/practice">Back to Practice</ButtonLink>
          </div>
        </div>
        <div className={cx(lesson.resultPhoto, s.donePhoto)}><Photo name="done" eager /></div>
      </section>
      {missed.length > 0 && (
        <section>
          <h2>{missed.length === 1 ? 'The position you missed' : 'Positions you missed'}</h2>
          <ul className={lesson.cards}>{missed.map((a) => <li key={a.key}><Missed answer={a} onOpen={() => setActive(a.rep.id)} /></li>)}</ul>
        </section>
      )}
      {groups.length > 1 && (
        <section>
          <h2>By chapter</h2>
          <ul className={s.groups}>
            {groups.map((g) => (
              <li key={`${g.rep.id}|${g.group.id}`}>
                <span><strong>{g.group.name}</strong>{several && g.rep.name !== g.group.name && <small>{g.rep.name}</small>}</span>
                <Meter label={`${g.group.name}: ${g.right} of ${g.total} right`} parts={[{ value: g.right / g.total, color: 'var(--secondary)' }]} />
                <span>{g.right} of {g.total}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Missed({ answer: { rep, nodeId, expected, played }, onOpen }: { answer: Answer; onOpen: () => void }) {
  const at = rep.nodes[nodeId]!;
  const right = rep.nodes[expected]!;
  return (
    <Link to={`/explore?node=${nodeId}`} className={lesson.missed} onClick={onOpen}>
      <PositionThumb rep={rep} nodeId={nodeId} eager shapes={{ arrows: [{ ...squaresOf(right.uci)!, tone: 'good' }], marks: [] }} className={s.picture} />
      <span><strong>{moveLabel(right)}</strong>{at.san && <span>after {moveLabel(at)}</span>}<span>{played ? `You played ${played}` : "You didn't know it"}</span></span>
    </Link>
  );
}
