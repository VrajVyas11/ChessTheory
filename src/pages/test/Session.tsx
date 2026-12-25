import { ArrowRight, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Board } from '@/board';
import { START_FEN, positionKey } from '@/domain/chess';
import type { RepNode, Repertoire, Shapes } from '@/domain/types';
import { moveLabel, noteFor, ScoreSheet, shortChapter, squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { Button, cx, Meter } from '@/ui';
import { MainAction } from '../practice/MainAction';
import { useOpinion, type Opinion } from '../practice/useOpinion';
import lesson from '../practice/practice.module.css';
import { useTest, type Plan, type State, type TestRun } from './useTest';
import s from './test.module.css';

/** How long a right answer stays before the next question comes. */
export const NEXT_MS = 1900;
/** More questions than this are shown as one bar. */
const PIPS = 20;

export function Session({ plan, onEnd }: { plan: Plan; onEnd: (result: State) => void }) {
  const t = useTest(plan);
  const { rep, line } = t.current;
  const opinion = useOpinion(rep, t.stage === 'wrong' && t.miss?.verdict.kind !== 'alternative' ? t.miss : null, t.expected);
  const coordinates = useStore((st) => st.settings.coordinates);
  const board = useRef<HTMLDivElement>(null);
  const several = new Set(plan.rounds.map((r) => r.rep.id)).size > 1;

  const { finished } = t;
  const result = useRef<State>(t);
  useEffect(() => { result.current = t; });
  useEffect(() => { if (finished) onEnd(result.current); }, [finished, onEnd]);
  // On a phone the buttons are below the board, which may have been scrolled away by then.
  useEffect(() => {
    const box = board.current?.getBoundingClientRect();
    if (box && box.top < 0) board.current!.scrollIntoView?.({ block: 'start' });
  }, [t.round]);

  // The next move is played on the board, so that is where the keyboard goes.
  const goOn = () => {
    board.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
    if (t.stage === 'other') t.retry();
    else t.next();
  };

  const n = plan.rounds.length;
  const chapter = shortChapter(t.current.group.name);
  return (
    <div className={lesson.trainer}>
      <div ref={board} className={cx(lesson.boardCol, s.board)}>
        <Board
          fen={t.stage === 'other' ? t.miss!.fen : t.node.fen} orientation={rep.color} coordinates={coordinates}
          // A new question is a new position. Its pieces have nothing to do with the ones before.
          animationMs={t.at === t.current.from ? 0 : undefined}
          lastMove={squaresOf(t.stage === 'other' ? t.miss!.uci : t.node.uci)} shapes={shapesOf(t)} feedback={feedbackOf(t)}
          movable={t.open ? rep.color : null} onMove={t.onMove} label="Test board"
        />
      </div>
      <section className={lesson.panel} aria-label="Test">
        <header className={s.head}>
          <h1>{plan.kind === 'lines' ? 'Line' : 'Question'} {t.round + 1} of {n}</h1>
          <Button size="sm" onClick={t.end}><X size={14} aria-hidden="true" />End test</Button>
          <Progress marks={t.marks} at={t.round} total={n} />
          <p>{several && rep.name !== chapter ? `${rep.name}, ${chapter}` : chapter}</p>
        </header>
        <Say t={t} opinion={opinion} goOn={goOn} last={t.round + 1 === n} />
        {t.at > 0 && <div className={lesson.score}><ScoreSheet sans={line.sans.slice(0, t.at)} firstPly={rep.nodes[line.nodeIds[0]!]!.ply} at={t.at} /></div>}
      </section>
    </div>
  );
}

function Progress({ marks, at, total }: { marks: boolean[]; at: number; total: number }) {
  const right = marks.filter(Boolean).length;
  const wrong = marks.length - right;
  const says = `${marks.length} of ${total} done, ${right} right, ${wrong} wrong`;
  if (total > PIPS) {
    return <div className={s.bar}><Meter label={says} parts={[{ value: right / total, color: 'var(--secondary)' }, { value: wrong / total, color: 'var(--state-danger)' }]} /></div>;
  }
  return (
    <div className={s.pips} role="img" aria-label={says}>
      {Array.from({ length: total }, (_, i) => <i key={i} data-mark={marks[i] === undefined ? (i === at ? 'now' : undefined) : marks[i] ? 'right' : 'wrong'} />)}
    </div>
  );
}

function shapesOf(t: TestRun): Shapes | undefined {
  if (t.stage !== 'wrong' || !t.expected) return undefined;
  const right = { ...squaresOf(t.expected.uci)!, tone: 'good' as const };
  return { arrows: t.miss ? [{ ...squaresOf(t.miss.uci)!, tone: 'bad' }, right] : [right], marks: [] };
}

function feedbackOf(t: TestRun) {
  if (t.stage === 'other') return { square: t.miss!.uci.slice(2, 4), tone: 'good' as const };
  if (t.ourTurn || !t.node.uci || t.stage === 'wrong') return null;
  // After a wrong answer the right move is played for the learner, so it gets no tick.
  const before = t.current.line.nodeIds[t.at - 2] ?? t.current.rep.rootId;
  return t.answers.some((a) => a.nodeId === before && a.right) ? { square: t.node.uci.slice(2, 4), tone: 'good' as const } : null;
}

const other = (rep: Repertoire) => sideName(rep.color === 'white' ? 'black' : 'white');
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What is asked, and what came of it. */
function Say({ t, opinion, goOn, last }: { t: TestRun; opinion: Opinion | null; goOn: () => void; last: boolean }) {
  const { rep, line } = t.current;
  const lines = t.plan.kind === 'lines';
  const onward = last ? 'See your results' : lines ? 'Next line' : 'Next question';

  if (t.stage === 'other') {
    return (
      <Slot tone="soft" title={`${t.miss!.verdict.san} is right in another line`}>
        <p>It doesn't count against you. This question is about the other move you learned here.</p>
        <div className={cx(lesson.row, s.foot)}><MainAction onClick={goOn}>Try again</MainAction></div>
      </Slot>
    );
  }
  if (t.stage === 'wrong') {
    const v = t.miss?.verdict;
    const right = t.expected!;
    return (
      <Slot tone={v && 'bad'} title={!v ? `The move is ${moveLabel(right)}` : v.kind === 'alternative' ? `${v.san} is sound, but not your move` : `${v.san} isn't the move`}>
        <div className={s.text}>
          {v && <p className={v.kind === 'alternative' ? undefined : s.why}>{v.kind === 'alternative' ? 'Your repertoire plays something else here.' : opinion?.why ?? 'Checking with Stockfish…'}</p>}
          <Note rep={rep} node={right} named={!!v} />
        </div>
        <div className={cx(lesson.row, s.foot)}><MainAction onClick={goOn}>{lines ? 'Go on' : onward}<ArrowRight size={16} aria-hidden="true" /></MainAction></div>
      </Slot>
    );
  }
  if (t.stage === 'over') {
    const asked = line.decisions.length;
    return lines ? (
      <Slot tone={t.slips ? undefined : 'good'} title={t.slips ? 'Line finished' : 'Line finished without a mistake'}>
        <p>{t.slips ? `You found ${asked - t.slips} of ${count(asked, 'move')}.` : asked === 1 ? 'You found the move.' : `You found all ${asked} moves.`}</p>
        <Onward key={t.round} onClick={goOn} auto={!t.slips}>{onward}</Onward>
      </Slot>
    ) : (
      <Slot tone="good" title={`${moveLabel(t.node)} is right`}>
        <div className={s.text}><Note rep={rep} node={t.node} /></div>
        <Onward key={t.round} onClick={goOn} auto>{onward}</Onward>
      </Slot>
    );
  }
  if (!t.ourTurn) {
    const mine = t.at > t.current.from;
    return (
      <Slot tone="wait" title={mine ? `${other(rep)} is replying` : `Watch ${other(rep)}'s move`}>
        {mine && feedbackOf(t) && <p>{moveLabel(t.node)} is right.</p>}
      </Slot>
    );
  }
  const first = t.at === 0;
  return (
    <Slot title={!first ? `${other(rep)} played ${moveLabel(t.node)}` : `You have ${sideName(rep.color)}`}>
      <p>{first && positionKey(t.node.fen) === positionKey(START_FEN) ? 'What do you play first?' : 'What do you play?'}</p>
      <div className={lesson.row}><Button onClick={t.giveUp}>I don't know</Button></div>
    </Slot>
  );
}

function Slot({ title, tone, children }: { title: string; tone?: 'good' | 'bad' | 'soft' | 'wait'; children?: ReactNode }) {
  return (
    <div className={cx(lesson.coach, s.say)} data-tone={tone} role={tone === 'bad' || tone === 'soft' ? 'alert' : undefined}>
      <h2 aria-live="polite">{title}</h2>
      {children}
    </div>
  );
}

/** Why the right move is right. `named` puts the move in front, where the title doesn't say it. */
function Note({ rep, node, named }: { rep: Repertoire; node: RepNode; named?: boolean }) {
  const note = noteFor(rep, node);
  if (!named && !note.text && !note.points.length) return null;
  return (
    <div className={lesson.note}>
      <p>{named && <strong>{note.text ? `${moveLabel(node)} ` : `The move is ${moveLabel(node)}.`}</strong>}{note.text}</p>
      {note.points.length > 0 && <ul>{note.points.slice(0, 2).map((p) => <li key={p}>{p}</li>)}</ul>}
    </div>
  );
}

/** After a right answer the next question comes by itself, unless somebody wants to look a little longer. */
function Onward({ onClick, auto, children }: { onClick: () => void; auto: boolean; children: ReactNode }) {
  const [waiting, setWaiting] = useState(auto);
  const go = useRef(onClick);
  useEffect(() => { go.current = onClick; });
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => go.current(), NEXT_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return (
    <div className={cx(lesson.row, s.foot)}>
      <MainAction onClick={onClick}>{children}<ArrowRight size={16} aria-hidden="true" /></MainAction>
      {waiting && <Button size="lg" onClick={(e) => { e.currentTarget.parentElement?.querySelector('button')?.focus({ preventScroll: true }); setWaiting(false); }}>Pause</Button>}
      {waiting && <span className={s.timer} style={{ animationDuration: `${NEXT_MS}ms` }} aria-hidden="true" />}
    </div>
  );
}
