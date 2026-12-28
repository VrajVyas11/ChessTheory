import { ArrowRight, Check, ChevronRight, Pause, Play } from 'lucide-react';
import { lazy, Suspense, useMemo } from 'react';
import { Link } from 'react-router';
import { Photo } from '@/art';
import { Board, MiniBoard } from '@/board';
import { chapterOf, courseChapters, courseOpenings, describePath } from '@/domain/tree';
import type { Line, Repertoire } from '@/domain/types';
import { chapterLines, LevelPicker, noteFor, ProgressMeter, ScoreSheet, squaresOf } from '@/shared';
import { dayKey, getLines, streak, useActive, useLevel, useStore } from '@/store';
import { progressOf, type StudyCard } from '@/train';
import { ButtonLink, Empty, IconButton } from '@/ui';
import { AboutTheory } from './AboutTheory';
import { ReadyLine } from './ReadyLine';
import { DailyPuzzle } from './DailyPuzzle';
import { count, dateKey, session } from './session';
import { usePreview } from './usePreview';
import s from './today.module.css';

const FromGames = lazy(() => import('./FromGames'));

export default function Today() {
  const rep = useActive();
  const level = useLevel(rep);
  const cards = useStore(st => st.cards);
  const newcomer = useStore(st => !Object.keys(st.cards).length && !Object.keys(st.days).length);
  const { newPerSession, reviewsPerSession } = useStore(st => st.settings);
  const lines = getLines(rep, level);
  const plan = useMemo(() => session(rep, lines, cards, newPerSession, reviewsPerSession),
    [rep, lines, cards, newPerSession, reviewsPerSession]);
  const { now, steps, progress, next, learned } = plan;
  if (!lines.length) return (
    <Empty title={rep.name + ' has no moves yet'} action={<div className={s.row}>
      <ButtonLink to="/explore" variant="primary">Add moves on the board</ButtonLink>
      <ButtonLink to="/library">Import a PGN</ButtonLink>
    </div>}>Play your first line on the board, or bring in lines you already have.</Empty>
  );
  const line = now.run?.line ?? lines[0]!;
  const chapter = chapterOf(rep, line.id);
  const opening = rep.openings.find(o => o.id === chapter?.opening);
  const game = !now.run;
  return <>
    <div className={s.page}>
      <header className={s.row}><h1>{newcomer ? 'Learn chess openings, line by line' : 'Today’s session'}</h1><LevelPicker rep={rep} /></header>
      <section aria-label="Session steps">
        <div className={s.photo}>
          <Photo name={game ? 'game' : now.run?.guided ? 'hero' : 'review'} eager />
          <div className={s.focus}>
            <p>{game ? rep.name : opening?.name ?? rep.name} · {rep.color === 'white' ? 'White' : 'Black'}</p>
            <h2>{game ? now.title : chapter?.name ?? now.title}</h2>
            <span>{now.about ?? now.detail}</span>
            <ButtonLink to={now.url} size="lg" variant="primary">{now.action}<ArrowRight size={16} /></ButtonLink>
          </div>
        </div>
        <ol className={s.steps}>
          {steps.map((step, i) => {
            const current = step === now;
            const content = <>
              <span className={s.number}>{step.done ? <Check aria-label="Done" size={15} /> : i + 1}</span>
              <span className={s.diagram}><MiniBoard fen={step.node.fen} orientation={rep.color} lastMove={squaresOf(step.node.uci)} /></span>
              <span className={s.caption}>
                <strong>{step.run?.guided ? 'Learn a new line' : step.title}</strong>
                <span>{step.run?.guided
                  ? (step.done ? 'Next · ' : '') + step.title
                  : step.detail + (step.done && step.playable ? ' · Practised today' : '')}</span>
              </span>
            </>;
            return <li key={step.url} aria-current={current ? 'step' : undefined}>
              {current ? <div className={s.step}>{content}<span className={s.now}>Up next</span></div> : step.playable ? <Link className={s.step} to={step.url}>{content}<ChevronRight size={16} /></Link> :
                <div className={s.step} data-skip>{content}</div>}
            </li>;
          })}
        </ol>
      </section>
      <Preview key={line.id + now.url} rep={rep} line={line} start={now.run?.guided ? undefined : now.run?.startAt ?? 0} />
      <ReadyLine rep={rep} level={level} lines={lines} next={next} />
      <DailyPuzzle />
      <Suspense fallback={null}><FromGames /></Suspense>
      <Activity mastered={progress.mastered} />
      <div className={s.recaps}>
        <Positions title="Moves you missed" rep={rep} ids={plan.positions} cards={plan.weak} missed />
        <Positions title="Back tomorrow" rep={rep} ids={plan.positions} cards={plan.due} />
      </div>
      <section className={s.journey} aria-label="Study progress">
        <div className={s.row}>
          <h2>Chapter progress</h2>
          <div className={s.total}><h3>{learned} of {progress.total} positions learned</h3><ProgressMeter progress={progress} label="Positions learned" /></div>
        </div>
        <Journey rep={rep} lines={lines} next={next} />
      </section>
    </div>
    {newcomer && <AboutTheory />}
  </>;
}

function Preview({ rep, line, start }: { rep: Repertoire; line: Line; start?: number }) {
  const coordinates = useStore(st => st.settings.coordinates);
  const p = usePreview(rep, line, start);
  const note = noteFor(rep, p.node);
  const hidden = start !== undefined && !p.playing;
  const moves = hidden ? line.sans.slice(0, p.at) : line.sans;
  return (
    <section className={s.preview}>
      <Board coordinates={coordinates} fen={p.node.fen} orientation={rep.color} lastMove={squaresOf(p.node.uci)} movable={null}
        shapes={!hidden && p.node.comment ? note.shapes : undefined} animationMs={180} label="Preview of your next line" />
      <div className={s.notation}>
      <div className={s.player}>
        <IconButton size="sm" label={p.playing ? 'Pause preview' : 'Play preview'} onClick={p.toggle}>{p.playing ? <Pause size={14} /> : <Play size={14} />}</IconButton>
        <div className={s.moves}>{moves.length ? <ScoreSheet sans={moves} firstPly={rep.nodes[line.nodeIds[0]!]!.ply} at={p.at} showAhead onPick={p.pick} /> : 'Starting position'}</div>
      </div>
      {!hidden && <p className={s.remark}>{p.node.comment ?? (p.at ? note.points[0] ?? note.title : p.playing ? 'Starting position' : 'Play the preview to follow the line.')}</p>}
      </div>
    </section>
  );
}

function Activity({ mastered }: { mastered: number }) {
  const days = useStore(st => st.days);
  const today = days[dayKey()];
  const run = streak(days);
  const dates = Array.from({ length: 30 }, (_, i) => dateKey(i - 29));
  const active = dates.filter(d => days[d]?.reviews).length;
  if (!active && !mastered) return null;
  const peak = Math.max(...dates.map(d => days[d]?.reviews ?? 0), 1);
  return <section className={s.activity} aria-label="Activity">
    {run > 0 && <span><strong>{run}</strong> day streak</span>}
    {mastered > 0 && <span><strong>{mastered}</strong> mastered</span>}
    {!!today?.reviews && <span>{count(today.reviews, 'move')} today · {Math.round(today.right / today.reviews * 100)}% right</span>}
    <div className={s.bars} role="img" aria-label={active + ' active days in the last 30 days'}>
      {dates.map(d => <i key={d} title={d + ' · ' + count(days[d]?.reviews ?? 0, 'move')} style={{ height: ((days[d]?.reviews ?? 0) / peak * 100) + '%' }} data-on={!!days[d]?.reviews} />)}
      <span>Last 30 days</span>
    </div>
  </section>;
}

function Positions({ title, rep, ids, cards, missed }: { title: string; rep: Repertoire; ids: Map<string, string>; cards: StudyCard[]; missed?: boolean }) {
  if (!cards.length) return null;
  return <section>
    <h2>{title} · {cards.length}</h2>
    <div className={s.positions}>
      {cards.slice(0, 4).map(c => {
        const node = rep.nodes[ids.get(c.key)!]!;
        return <Link key={c.key} to={'/explore?node=' + node.id} title={describePath(rep, node.id)}>
          <MiniBoard fen={node.fen} orientation={rep.color} lastMove={squaresOf(node.uci)} />
          <strong>{describePath(rep, node.id).split(' ').slice(-2).join(' ') || 'Start'}</strong>
          {missed && <span>{c.wrong} {c.wrong === 1 ? 'miss' : 'misses'}</span>}
        </Link>;
      })}
    </div>
  </section>;
}

function Journey({ rep, lines, next }: { rep: Repertoire; lines: Line[]; next?: Line }) {
  const cards = useStore(st => st.cards);
  const byChapter = chapterLines(lines);
  const chapters = courseChapters(rep);
  return <div className={s.openings}>
    {courseOpenings(rep).map(o => {
      const group = chapters.filter(c => byChapter.has(c.id) && (c.opening === o.id || (!o.id && !rep.openings.some(x => x.id === c.opening))));
      if (!group.length) return null;
      return <div key={o.id}>
        <h3>{o.name}</h3>
        <ol className={s.path}>{group.map(c => {
          const section = byChapter.get(c.id)!;
          const p = progressOf(rep, section.flatMap(l => l.decisions), cards);
          const current = next && (next.chapterId ?? 'all') === c.id;
          const node = rep.nodes[c.nodeId]!;
          return <li key={c.id}>
            <Link to={'/learn/' + c.id} aria-current={current ? 'step' : undefined}>
              <span className={s.diagram}><MiniBoard fen={node.fen} orientation={rep.color} lastMove={squaresOf(node.uci)} /></span>
              <span className={s.caption}>
                {current && <span className={s.here}>You are here</span>}
                <strong>{c.name}</strong>
                <ProgressMeter progress={p} label={c.name} />
                <span>{count(section.length, 'line')} · {p.total - p.new} of {p.total} learned</span>
              </span>
            </Link>
          </li>;
        })}</ol>
      </div>;
    })}
  </div>;
}
