import { ArrowLeft, ArrowRight, Check, ChevronDown } from 'lucide-react';
import { useMemo, useState, type SyntheticEvent } from 'react';
import { Link, useParams } from 'react-router';
import { courseChapters } from '@/domain/tree';
import { LEVELS, type Chapter, type Line } from '@/domain/types';
import { LevelPicker, LineMoves, lineNames, LineThumb, PositionThumb, ProgressRing, shapesFor, StrengthDot, SaveStar } from '@/shared';
import { getLines, useActive, useLevel, useStore } from '@/store';
import { progressOf } from '@/train';
import { ButtonLink, cx, Empty } from '@/ui';
import { LinePreview } from '../lines/LinePreview';
import { useWide } from '../lines/useWide';
import { ChapterStructures } from './ChapterStructures';
import { courseProgress } from './course';
import s from './learn.module.css';


export default function ChapterPage() {
  const { chapterId } = useParams();
  const rep = useActive();
  // Another chapter starts with nothing picked.
  return <Page key={`${rep.id}/${chapterId}`} chapterId={chapterId!} />;
}

function Page({ chapterId }: { chapterId: string }) {
  const rep = useActive();
  const level = useLevel(rep);
  const cards = useStore((st) => st.cards);
  const [picked, setPicked] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [unfolded, setUnfolded] = useState(false);
  const wide = useWide('(min-width: 900px)');
  const all = getLines(rep, level);
  const { openings } = useMemo(() => courseProgress(rep, all, cards), [rep, all, cards]);
  const names = lineNames(rep, all);
  const chapters = courseChapters(rep);
  const chapter = chapters.find((c) => c.id === chapterId);
  if (!chapter) return <Empty title="This chapter isn't in this repertoire" action={<ButtonLink to="/learn" variant="primary">See all chapters</ButtonLink>} />;

  const course = openings.flatMap((o) => o.chapters);
  const at = course.findIndex((c) => c.chapter.id === chapterId);
  const here = course[at];
  const lines = here?.lines ?? [];
  const due = progressOf(rep, lines.flatMap((l) => l.decisions), cards).due;
  const open = lines.find((l) => l.id === picked) ?? here?.next;
  const onBoard = lines.find((l) => l.id === hovered) ?? lines.find((l) => l.id === picked) ?? null;
  // Finished lines before the next one fold away, so that the next one stays in sight.
  const first = here?.next ? lines.indexOf(here.next) : 0;
  const fold = first > 2 && !unfolded && !lines.slice(0, first).some((l) => l.id === picked);

  // Without room for a board beside the lines, the open line brings its own.
  const board = (onBoard: Line | null) => (
    <LinePreview rep={rep} line={onBoard} from={onBoard ? names.get(onBoard.id)!.stem : 0} title={onBoard ? names.get(onBoard.id)!.full : chapter.name}
      start={{ nodeId: chapter.nodeId, shapes: chapter.shapes && shapesFor(rep.nodes[chapter.nodeId]!.fen, chapter.shapes) }}>
      {wide && <p className={s.caption}>{onBoard ? <strong>{names.get(onBoard.id)!.moves}</strong> : 'Where the chapter starts. Point at a line to see where it ends.'}</p>}
    </LinePreview>
  );

  const item = (line: Line, i: number) => {
    const name = names.get(line.id)!;
    const state = here!.states.get(line.id)!;
    const isOpen = line === open;
    return (
      <li key={line.id} data-line={line.id} className={cx(s.step, isOpen && s.stepOpen)} aria-current={line === here!.next ? 'step' : undefined}>
        <span className={cx(s.stepMark, state !== 'new' && s.stepTicked, line === here!.next && s.stepNext)}>{state === 'new' ? i + 1 : <Check size={13.5} strokeWidth={2.6} aria-label="Learned" />}</span>
        <div className={s.stepBody}>
          <button type="button" aria-expanded={isOpen} onClick={() => setPicked(line.id)}>
            <LineThumb rep={rep} line={line} eager={i < 6} />
            <span className={s.stepText}>
              <strong>{name.moves}</strong>
              <span><LineMoves rep={rep} line={line} name={name} /></span>
              <span className={s.stepMeta}><StrengthDot strength={state} />{level > 1 && <span>{LEVELS[line.level - 1]!.name}</span>}</span>
            </span>
          </button>
          {isOpen && line.decisions.length > 0 && (
            <div className={s.stepActions}>
              <ButtonLink variant="primary" size="lg" to={`/train?mode=${state === 'new' ? 'learn' : 'line'}&chapter=${chapterId}&line=${line.id}`}>
                {state === 'new' ? 'Start this line' : 'Play this line again'}<ArrowRight size={16} aria-hidden="true" />
              </ButtonLink>
              <SaveStar rep={rep} nodeId={line.id} name={name.full} />
            </div>
          )}
          {isOpen && !wide && <div className={s.stepBoard}>{board(line)}</div>}
        </div>
      </li>
    );
  };

  return (
    <div className={s.page}>
      <div className={s.chapter}>
        <div className={s.chapterMain}>
          <header className={s.chapterHead}>
          <Link to="/learn" className={s.back}><ArrowLeft size={14} aria-hidden="true" />All chapters</Link>
          <h1>{chapter.name}</h1>
          {chapter.summary && <p className={s.sub}>{chapter.summary}</p>}
          </header>
          <section className={s.chapterCard}>
          {chapter.plans.length > 0 && (
            // Once the lines have begun, the plans are for looking up.
            <details className={s.plans} open={wide && !here?.learned}>
              <summary>What to aim for<ChevronDown size={14} aria-hidden="true" /></summary>
              <ul>{chapter.plans.map((x) => <li key={x}>{x}</li>)}</ul>
            </details>
          )}
          <ChapterStructures rep={rep} chapter={chapter} lines={lines} />
          <div className={s.linesHead}>
            <h2>{here ? (here.learned ? <><ProgressRing value={here.learned / lines.length} size={18} />{here.learned === lines.length ? 'All lines learned' : `${here.learned} of ${lines.length} lines learned`}</> : lines.length === 1 ? '1 line' : `${lines.length} lines`) : 'Lines'}</h2>
            {/* Random questions from the finished lines. With all of them finished and nothing to review, the large button below does this. */}
            {here && here.learned > 0 && (here.next || due > 0) && <ButtonLink size="sm" to={`/test?chapter=${chapterId}`}>Test me on this chapter</ButtonLink>}
            <LevelPicker rep={rep} />
          </div>
          {here && !here.next && (
            <div className={s.stepActions}>
              {due > 0
                ? <ButtonLink variant={picked ? 'default' : 'primary'} size="lg" to={`/train?mode=review&chapter=${chapterId}`}>Review {due} {due === 1 ? 'move' : 'moves'}<ArrowRight size={16} aria-hidden="true" /></ButtonLink>
                : <ButtonLink variant={picked ? 'default' : 'primary'} size="lg" to={`/test?chapter=${chapterId}`}>Test yourself on this chapter<ArrowRight size={16} aria-hidden="true" /></ButtonLink>}
            </div>
          )}
          {here ? (
            <ol className={s.lines} aria-label="Lines in this chapter" onPointerOver={(e) => e.pointerType === 'mouse' && setHovered(lineAt(e))} onPointerLeave={() => setHovered(null)}
              onFocus={(e) => setHovered(lineAt(e))} onBlur={() => setHovered(null)}>
              {fold && (
                <li className={s.step}>
                  <span className={cx(s.stepMark, s.stepTicked)}><Check size={13.5} strokeWidth={2.6} aria-hidden="true" /></span>
                  <button type="button" className={s.unfold} onClick={() => setUnfolded(true)}>{first} lines learned. Show them<ChevronDown size={14} aria-hidden="true" /></button>
                </li>
              )}
              {lines.map((l, i) => (fold && i < first ? null : item(l, i)))}
            </ol>
          ) : <Empty title="No lines at this level">Choose a higher level to see this chapter's lines.</Empty>}
          </section>
        </div>
        {wide && <aside className={s.chapterBoard}>{board(onBoard)}</aside>}
      </div>
      {at >= 0 && (
        <nav className={s.around} aria-label="Other chapters">
          <Neighbour chapter={course[at - 1]?.chapter} label="Previous chapter" />
          <Neighbour chapter={course[at + 1]?.chapter} label="Next chapter" />
        </nav>
      )}
    </div>
  );
}

const lineAt = (e: SyntheticEvent) => (e.target as Element).closest<HTMLElement>('[data-line]')?.dataset.line ?? null;

function Neighbour({ chapter, label }: { chapter: Chapter | undefined; label: string }) {
  const rep = useActive();
  if (!chapter) return <span />;
  return (
    <Link to={`/learn/${chapter.id}`} className={s.neighbour}>
      <PositionThumb rep={rep} nodeId={chapter.nodeId} />
      <span><small>{label}</small><strong>{chapter.name}</strong></span>
    </Link>
  );
}
