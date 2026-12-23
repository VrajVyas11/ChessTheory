import { X } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { Board } from '@/board';
import type { Repertoire, Shapes } from '@/domain/types';
import { noteFor, ScoreSheet, squaresOf, Stepper, type LineName } from '@/shared';
import { useStore } from '@/store';
import type { Run } from '@/train';
import { IconButton } from '@/ui';
import type { AfterSession } from './afterSession';
import { Coach } from './Coach';
import { lessonName, SessionLines } from './SessionLines';
import { Summary } from './Summary';
import { useOpinion, type Opinion } from './useOpinion';
import { useTrainer, type Trainer } from './useTrainer';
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
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, select')) return;
      if (e.key.toLowerCase() === 'h' && t.ourTurn && !t.landing && !t.miss && !t.lineDone && t.phase === 'recall') t.giveHint();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [t]);

  if (t.finished) return <Summary rep={rep} t={t} info={info} />;

  const { line, guided } = t.run!;
  const over = t.lineDone && !t.landing;
  const name = info.names.get(line.id);
  const feedback = t.miss ? {
    square: t.miss.uci.slice(2, 4),
    tone: t.miss.verdict.kind === 'other-line' || t.miss.verdict.kind === 'alternative' ? 'good' as const : 'bad' as const,
  } : !t.ourTurn && t.node.uci && t.at >= t.run!.startAt ? { square: t.node.uci.slice(2, 4), tone: 'good' as const } : null;
  return (
    <div className={s.trainer}>
      <div className={s.boardCol}>
        <Board
          fen={t.miss?.fen ?? t.node.fen} orientation={rep.color} coordinates={coordinates}
          lastMove={t.miss ? squaresOf(t.miss.uci) : squaresOf(t.node.uci)}
          shapes={trainerShapes(rep, t, opinion)}
          movable={t.ourTurn && !t.miss && !t.lineDone ? rep.color : null}
          onMove={t.onMove}
          feedback={feedback}
          label="Training board"
        />
      </div>
      <section className={s.panel} aria-label="Lesson">
        <header className={s.panelHead}>
          <SessionLines rep={rep} t={t} names={info.names} />
          {/* On the last step "Finish for today" does the same. */}
          {!(over && t.phase === 'recall') && <IconButton size="sm" label="End session" onClick={() => (t.completed.length ? t.finish() : navigate(info.back.to))}><X size={16} /></IconButton>}
          <h1>{lessonName(rep, line, name) ?? info.title}</h1>
        </header>
        <Stepper label="Steps for this line" at={t.phase === 'recall' && over ? 'done' : t.phase} done={doneSteps(t)} steps={[
          ...(guided ? [{ id: 'guide', label: 'See the moves', title: 'See the moves again', onSelect: () => t.go('guide') }] : []),
          { id: 'recall', label: 'Play it from memory', title: over ? 'Play it from memory again' : 'Skip to playing it from memory', onSelect: () => t.go('recall') },
          { id: 'done', label: 'Done' },
        ]} />
        <Coach rep={rep} t={t} names={info.names} opinion={opinion} />
        {t.at > 0 && <div className={s.score}><ScoreSheet sans={line.sans.slice(0, t.at)} firstPly={rep.nodes[line.nodeIds[0]!]!.ply} at={t.at} /></div>}
      </section>
    </div>
  );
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
