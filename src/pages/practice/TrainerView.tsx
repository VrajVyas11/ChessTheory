import { ArrowLeft, Cpu, History, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Board } from '@/board';
import type { Repertoire, Shapes } from '@/domain/types';
import { noteFor, ScoreSheet, squaresOf, Stepper, type LineName } from '@/shared';
import { useStore } from '@/store';
import type { Run } from '@/train';
import { Button, cx } from '@/ui';
import type { AfterSession } from './afterSession';
import { Coach } from './Coach';
import { lessonName, SessionLines } from './SessionLines';
import { Summary } from './Summary';
import { TryOut } from './TryOut';
import { useOpinion, type Opinion } from './useOpinion';
import { useReplay } from './useReplay';
import { fromMoveOne, useTrainer, type Trainer } from './useTrainer';
import { costsHint, useTryOut } from './useTryOut';
import s from './practice.module.css';

export interface SessionInfo {
  title: string;
  /** Names of the lines, by id. */
  names: Map<string, LineName>;
  back: { to: string; label: string };
  /** Works out what to suggest once the results are in. */
  after: () => AfterSession;
  /** Plans a new session at this address, even if it is the current one. */
  start: (to: string) => void;
}

export function TrainerView({ rep, runs, info }: { rep: Repertoire; runs: Run[]; info: SessionInfo }) {
  const t = useTrainer(rep, runs);
  const opinion = useOpinion(rep, t.miss, t.expected);
  const coordinates = useStore((st) => st.settings.coordinates);
  const { open, now: trying } = useTryOut(t);
  const replay = useReplay(rep, t, !!trying);
  const past = replay.now;
  /** The plan at the end of a line, while it is unfolded. */
  const [plan, setPlan] = useState<Shapes | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() === 'h' && t.ourTurn && !t.landing && !t.miss && !t.lineDone && !trying && !past && t.phase === 'recall') t.giveHint();
      if (e.key.toLowerCase() === 'l' && !e.repeat) replay.toggle();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [t, trying, past, replay]);

  // On a phone the panel may be scrolled down to its end. Whatever comes next starts at the top.
  const top = useRef<HTMLDivElement>(null);
  const free = !!trying;
  useEffect(() => {
    if (scrollY > 0 && (t.finished || (top.current && top.current.getBoundingClientRect().top < 0))) scrollTo({ top: 0 });
  }, [t.run, t.phase, t.lineDone, t.finished, free]);
  // The button is under the board there, so the board comes back into view when it has something to show.
  const replaying = !!past;
  useEffect(() => { if (replaying && scrollY > 0) scrollTo({ top: 0 }); }, [replaying]);

  if (t.finished) return <Summary rep={rep} t={t} info={info} />;

  const { line, guided } = t.run!;
  const over = t.lineDone && !t.landing;
  const name = info.names.get(line.id);
  const feedback = t.miss ? {
    square: t.miss.uci.slice(2, 4),
    tone: t.miss.verdict.kind === 'other-line' || t.miss.verdict.kind === 'alternative' ? 'good' as const : 'bad' as const,
  } : !t.ourTurn && !t.passing && t.node.uci && (fromMoveOne(t.run!) || t.at >= t.run!.startAt) ? { square: t.node.uci.slice(2, 4), tone: 'good' as const } : null;
  return (
    <div ref={top} className={cx(s.trainer, s.lesson)}>
      <Link to={info.back.to} className={s.leave}><ArrowLeft size={14} aria-hidden="true" />{info.back.label}</Link>
      <div className={s.boardCol}>
        {trying
          ? <Board fen={trying.fen} orientation={rep.color} coordinates={coordinates} lastMove={squaresOf(trying.last)} shapes={trying.shapes} movable="both" onMove={trying.play} label="Training board" />
          : past ? <Board fen={past.node.fen} orientation={rep.color} coordinates={coordinates} lastMove={squaresOf(past.node.uci)} movable={null} label="Training board" />
          : <Board
              fen={t.miss?.fen ?? t.node.fen} orientation={rep.color} coordinates={coordinates}
              lastMove={t.miss ? squaresOf(t.miss.uci) : squaresOf(t.node.uci)}
              shapes={plan ?? trainerShapes(rep, t, opinion)}
              movable={t.ourTurn && !t.miss && !t.lineDone ? rep.color : null}
              onMove={t.onMove}
              feedback={feedback}
              label="Training board"
            />}
      </div>
      <section className={s.panel} aria-label="Lesson">
        <header className={s.panelHead}>
          <SessionLines rep={rep} t={t} names={info.names} />
          <h1>{lessonName(rep, line, name) ?? info.title}</h1>
        </header>
        {trying ? <TryOut x={trying} color={rep.color} /> : <>
          <Stepper label="Steps for this line" at={t.phase === 'recall' && over ? 'done' : t.phase} done={doneSteps(t)} steps={[
            ...(guided ? [{ id: 'guide', label: 'See the moves', title: 'See the moves again', onSelect: () => t.go('guide') }] : []),
            { id: 'recall', label: 'Play it from memory', title: over ? 'Play it from memory again' : 'Skip to playing it from memory', onSelect: () => t.go('recall') },
            { id: 'done', label: 'Done' },
          ]} />
          <Coach rep={rep} t={t} names={info.names} opinion={opinion} onTry={open} onPlan={setPlan} />
          {t.at > 0 && <Played sans={line.sans.slice(0, t.at)} at={past?.at ?? t.at} firstPly={rep.nodes[line.nodeIds[0]!]!.ply} />}
          {/* After a wrong move the panel has a button of its own for this, which starts from that move. */}
          {!t.miss && <div className={s.tools}>
            {replay.shown && <Button variant="ghost" size="sm" className={s.lookBack} disabled={!replay.ready} title={`${past ? 'Back to the question' : 'Show the last moves'}. Shortcut: L`} onClick={replay.toggle}>{past ? <Undo2 size={13.5} aria-hidden="true" /> : <History size={13.5} aria-hidden="true" />}<span>{past ? 'Back to the question' : 'Show the last moves'}</span></Button>}
            <Button variant="ghost" size="sm" className={s.tryButton} onClick={() => open()}><Cpu size={13.5} aria-hidden="true" />Try other moves{costsHint(t) && <small>counts as a hint</small>}</Button>
          </div>}
        </>}
      </section>
    </div>
  );
}

/** The moves so far. The panel gives them less room when it has more to say; the last move stays in view then. */
function Played({ sans, at, firstPly }: { sans: string[]; /** The move on the board. */ at: number; firstPly: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(() => {
      const list = box.current?.firstElementChild;
      if (list) list.scrollTop = list.scrollHeight;
    });
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, []);
  return <div ref={box} className={s.score}><ScoreSheet sans={sans} firstPly={firstPly} at={at} showAhead /></div>;
}

/** Steps of the current line that get a tick. */
export function doneSteps(t: Pick<Trainer, 'phase' | 'lineDone' | 'landing'>): string[] {
  const over = t.lineDone && !t.landing;
  if (t.phase === 'guide') return over ? ['guide'] : [];
  return over ? ['guide', 'recall', 'done'] : ['guide'];
}

export function trainerShapes(rep: Repertoire, t: Trainer, opinion: Opinion | null = null): Shapes | undefined {
  if (t.miss) return opinion?.reply ? { arrows: [{ ...squaresOf(opinion.reply)!, tone: 'threat' }], marks: [] } : undefined;
  // Nothing is drawn until the opponent has replied and the piece has landed.
  if (t.landing) return undefined;
  if (t.lineDone) return noteFor(rep, t.node).shapes;
  if (!t.ourTurn || !t.expected) return undefined;
  const move = squaresOf(t.expected.uci)!;
  if (t.phase === 'guide' || t.hint === 2) return { arrows: [{ ...move, tone: 'good' }], marks: [] };
  return t.hint === 1 ? { arrows: [], marks: [{ square: move.from, tone: 'plan' }] } : undefined;
}
