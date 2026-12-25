import { ArrowRight } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { Link } from 'react-router';
import { Photo, type PhotoName } from '@/art';
import { LineMoves, lineNames, LineThumb, PositionThumb, ProgressRing, shortChapter } from '@/shared';
import { getLines, useActive, useLevel, useStore } from '@/store';
import { ButtonLink, cx, Empty } from '@/ui';
import { courseProgress, type ChapterProgress } from './course';
import { Readiness } from './Readiness';
import s from './learn.module.css';

const PHOTOS: Record<string, PhotoName> = { pirc: 'pirc', kid: 'kings-indian', flank: 'flank' };

export default function Learn() {
  const rep = useActive();
  const level = useLevel(rep);
  const cards = useStore((st) => st.cards);
  const lines = getLines(rep, level);
  const { openings, here } = useMemo(() => courseProgress(rep, lines, cards), [rep, lines, cards]);
  const names = lineNames(rep, lines);

  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);

  if (!lines.length) {
    return <Empty title="Nothing to learn yet" action={<ButtonLink to="/explore" variant="primary">Add moves on the board</ButtonLink>}>Lines you add or import show up here as chapters.</Empty>;
  }

  const row = (c: ChapterProgress) => {
    const now = c === here;
    const done = c.learned === c.lines.length;
    return (
      <li key={c.chapter.id} className={cx(s.stop, now && s.stopNow)} aria-current={now ? 'step' : undefined}>
        <ProgressRing className={s.stopRing} value={c.learned / c.lines.length} size={22} />
        <Link to={`/learn/${c.chapter.id}`}>
          <PositionThumb rep={rep} nodeId={c.chapter.nodeId} eager={c.number < 7} />
          <span className={s.stopText}>
            <strong>{c.chapter.name}{now && <em>You are here</em>}</strong>
            {c.chapter.summary && <span className={s.stopSummary}>{c.chapter.summary}</span>}
            <span>{done ? (c.lines.length === 1 ? '1 line learned' : `All ${c.lines.length} lines learned`) : c.learned ? `${c.learned} of ${c.lines.length} lines learned` : c.lines.length === 1 ? '1 line' : `${c.lines.length} lines`}</span>
          </span>
        </Link>
      </li>
    );
  };

  return (
    <div className={s.page}>
      <div className={s.start}>
        {here?.next ? (
          <section className={s.here} aria-label="You are here">
            <LineThumb rep={rep} line={here.next} eager className={s.hereBoard} />
            <div>
              <p className={s.sub}>{here.learned ? `You have learned ${here.learned} of ${here.lines.length} lines in this chapter. Next:` : `Chapter ${here.number}. Your next line:`}</p>
              <h2>{names.get(here.next.id)!.full}</h2>
              <p className={s.hereMoves}><LineMoves rep={rep} line={here.next} name={names.get(here.next.id)!} whole /></p>
              <ButtonLink to={`/train?mode=learn&chapter=${here.chapter.id}`} variant="primary" size="lg">Learn this line<ArrowRight size={16} aria-hidden="true" /></ButtonLink>
            </div>
            <div className={s.herePhoto}><Photo name="learn" eager /></div>
          </section>
        ) : (
          <section className={s.here}>
            <div>
              <h2>You have learned every line at this level</h2>
              <p className={s.sub}>Keep them fresh with reviews, or choose a higher level for more.</p>
              <ButtonLink to="/practice" variant="primary" size="lg">Go to Practice<ArrowRight size={16} aria-hidden="true" /></ButtonLink>
            </div>
          </section>
        )}
        <Readiness rep={rep} level={level} lines={lines} next={here?.next} />
      </div>
      {openings.map(({ opening: o, chapters, lines: total, learned }, i) => (
        <section key={o.id} id={o.id || 'own'} className={s.opening}>
          <div className={s.openingHead}>
            {PHOTOS[o.id] && <div className={s.photo}><Photo name={PHOTOS[o.id]!} eager={i === 0} /></div>}
            <div>
              <h2>{o.name}</h2>
              {o.about && <p className={s.sub}>{o.about}</p>}
              <p className={s.count}>{learned} of {total} {total === 1 ? 'line' : 'lines'} learned</p>
            </div>
          </div>
          <ol className={s.path} aria-label={`Chapters: ${shortChapter(o.name)}`}>{chapters.map(row)}</ol>
        </section>
      ))}
    </div>
  );
}
