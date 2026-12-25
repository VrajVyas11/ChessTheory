import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink, Lightbulb } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Board } from '@/board';
import { CoachSays, type Moment, type Mood } from '@/coaches';
import { explainMove } from '@/domain/explain';
import { ideasOf, THEMES, themeName, usePuzzles, type Puzzle } from '@/puzzles';
import { ScoreSheet } from '@/shared';
import { sideName, useStore } from '@/store';
import { Button, IconButton } from '@/ui';
import { useSolver } from './useSolver';
import lesson from '@/pages/practice/practice.module.css';
import s from './puzzles.module.css';

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

interface Props {
  puzzle: Puzzle;
  /** Another value starts over, even with the same puzzle. */
  turn: string;
  head: React.ReactNode;
  onNext: () => void;
  nextLabel?: string;
  /** Also hears whether the first try went right. */
  onFirst?: (solved: boolean) => void;
  /** Offers another try after a miss. */
  onAgain?: () => void;
}

/** One rated puzzle: the board and what goes in the panel under its head. */
export function SolvePuzzle({ puzzle, turn, head, onNext, nextLabel = 'Next puzzle', onFirst, onAgain }: Props) {
  const finish = usePuzzles((st) => st.finish);
  const coordinates = useStore((st) => st.settings.coordinates);
  const fresh = () => ({ turn, change: null as number | null, again: !!usePuzzles.getState().progress.done[puzzle.id] });
  const [score, setScore] = useState(fresh);
  if (score.turn !== turn) setScore(fresh());
  const { change, again } = score;
  const t = useSolver(puzzle, (solved) => { const by = finish(puzzle, solved); setScore((x) => ({ ...x, change: by })); onFirst?.(solved); }, false, turn);
  const over = t.phase === 'over';
  const next = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const goOn = () => { board.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true }); onNext(); };

  useEffect(() => { if (over) next.current?.querySelector('button')?.focus({ preventScroll: true }); }, [over]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const on = (selector: string) => !!(e.target as HTMLElement).closest?.(selector);
      if (e.ctrlKey || e.metaKey || e.altKey || on('input, textarea, [role="combobox"], [role="listbox"]')) return;
      if (e.key.toLowerCase() === 'h' && !over) t.hint();
      if (over && !on('[role="grid"]') && e.key === 'ArrowLeft') t.look(t.at - 1);
      if (over && !on('[role="grid"]') && e.key === 'ArrowRight') t.look(t.at + 1);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [t, over]);

  const ideas = ideasOf(puzzle.themes);
  // What the first move to find does, in plain words.
  const why = useMemo(() => (over ? explainMove(t.line[0]!.fen, puzzle.moves[1]!) : null), [over, t.line, puzzle]);
  const wrong = t.phase === 'wrong';
  const mood: Mood = over ? (t.clean ? 'great' : 'calm') : wrong ? 'mistake' : t.at > 1 ? 'pleased' : 'thinking';
  const key = `${turn} ${puzzle.id} ${t.at}`;
  const moment: Moment | null | undefined = over ? (t.clean ? { situation: 'clean', key } : null)
    : wrong ? { situation: 'wrong', key } : t.hints === 1 ? { situation: 'hint', key } : t.at > 1 ? { situation: 'right', key } : undefined;
  const [no, side] = [Number(puzzle.fen.split(' ')[5]) || 1, puzzle.color === 'white' ? 0 : -1];

  return (
    <div className={lesson.trainer}>
      <div ref={board} className={lesson.boardCol}>
        <Board fen={t.board.fen} orientation={puzzle.color} coordinates={coordinates} animationMs={t.at ? undefined : 0} lastMove={t.board.lastMove} shapes={t.board.shapes}
          movable={t.phase === 'play' ? puzzle.color : null} onMove={t.onMove} feedback={t.board.feedback} label="Puzzle board" />
      </div>
      <section className={lesson.panel} aria-label="Puzzle">
        {head}
        <div className={s.coach} aria-live="polite">
          {!over ? <>
            <CoachSays small mood={mood} moment={moment} bubble={s.says}>
            <h2 className={s.turn} data-tone={wrong ? 'bad' : undefined}>
              <i data-side={puzzle.color} />{wrong ? 'That isn\'t it' : t.at > 1 ? 'Right, keep going' : `${sideName(puzzle.color)} to move`}
            </h2>
            <p>{wrong ? 'Look again and try another move.'
              : t.hints === 1 ? 'Move the marked piece.' : t.hints === 2 ? 'Play the move the arrow shows.'
                : t.at > 1 ? 'Your opponent has replied. Find the next move.' : 'Your opponent has just moved. Find the best answer.'}</p>
            </CoachSays>
            <div className={lesson.row}>
              <Button onClick={t.hint} disabled={t.phase !== 'play' || t.hints === 2}><Lightbulb size={16} aria-hidden="true" />{t.hints ? 'Show move' : 'Hint'}</Button>
              <Button variant="ghost" onClick={t.show}>Show solution</Button>
            </div>
            <p className={s.small}>{again ? 'You have tried this one before, so your rating stays the same.' : t.clean ? 'A hint counts as a miss.' : 'This one counts as a miss. Finish it anyway.'}</p>
          </> : <>
            <CoachSays small mood={mood} moment={moment} bubble={s.says}>
            <h2 data-tone={t.clean ? 'good' : undefined}>{t.clean ? 'Solved' : t.shown ? 'The solution' : 'Solved, with some help'}</h2>
            <p className={s.change}>{!!change && <><strong data-up={change > 0}>{signed(change)}</strong> Your rating is now {usePuzzles.getState().progress.rating}. </>}This puzzle is rated {puzzle.rating}.</p>
            </CoachSays>
            <dl className={s.ideas}>
              {ideas.slice(0, 2).map((id) => <div key={id}><dt>{themeName(id)}</dt><dd>{THEMES[id]?.tip}</dd></div>)}
            </dl>
            {why && why.points.length > 0 && <p><strong>{t.line[1]!.san}</strong>: {why.points.slice(0, 2).join(' ')}</p>}
            <div ref={next} className={lesson.row}>
              <Button variant="primary" size="lg" onClick={goOn}>{nextLabel}<ArrowRight size={16} aria-hidden="true" /></Button>
              {onAgain && !t.clean && <Button size="lg" onClick={onAgain}>Try again</Button>}
            </div>
            <a className={s.source} href={puzzle.game} target="_blank" rel="noreferrer">See the game on Lichess<ExternalLink size={13.5} aria-hidden="true" /></a>
          </>}
        </div>
        <div className={s.moves}>
          <ScoreSheet sans={t.line.map((p) => p.san)} firstPly={no * 2 + side} at={t.at} length={over ? undefined : t.at} showAhead={over} onPick={over ? t.look : undefined} />
          {over && <div className={s.steps}>
            <IconButton label="Previous move" onClick={() => t.look(t.at - 1)} disabled={t.at === 0}><ChevronLeft size={18} /></IconButton>
            <IconButton label="Next move" onClick={() => t.look(t.at + 1)} disabled={t.at === t.line.length}><ChevronRight size={18} /></IconButton>
          </div>}
        </div>
      </section>
    </div>
  );
}
