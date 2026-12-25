import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { MiniBoard } from '@/board';
import { play } from '@/domain/chess';
import { dailyPuzzle, dailyRun, loadPuzzles, usePuzzles, type Puzzle } from '@/puzzles';
import { squaresOf } from '@/shared';
import { dayKey, sideName } from '@/store';
import s from './daily-puzzle.module.css';

/** The puzzle of the day. The build can't know the day, so until the page runs there is only room for it. */
export function DailyPuzzle() {
  const [now, setNow] = useState<{ day: string; puzzle: Puzzle } | null>(null);
  const daily = usePuzzles((st) => st.progress.daily);
  useEffect(() => {
    let gone = false;
    const show = () => {
      const day = dayKey();
      // Without a connection the link still says what it is.
      loadPuzzles().then((all) => { if (!gone) setNow((old) => (old?.day === day ? old : { day, puzzle: dailyPuzzle(all, day) })); }, () => undefined);
    };
    show();
    // A page left open overnight shows the new day's puzzle when it is used again.
    addEventListener('focus', show);
    return () => { gone = true; removeEventListener('focus', show); };
  }, []);

  const start = now && play(now.puzzle.fen, now.puzzle.moves[0]!);
  const result = now && daily[now.day];
  const run = now ? dailyRun(daily, now.day) : 0;
  return (
    <Link to="/puzzles?daily=1" className={s.card}>
      <span className={s.board}>{start && <MiniBoard fen={start.fen} orientation={now.puzzle.color} lastMove={squaresOf(start.uci)} />}</span>
      <span className={s.text}>
        <strong>Daily puzzle</strong>
        <span className={s.state} data-result={result}>
          {!now ? 'One new puzzle every day' : result === 'solved' ? 'Solved today' : result ? 'Missed today. You can try again.' : <><i data-side={now.puzzle.color} />{sideName(now.puzzle.color)} to move</>}
        </span>
        <small>{run > 0 ? `${run} ${run === 1 ? 'day' : 'days'} in a row` : 'The first try counts'}</small>
      </span>
    </Link>
  );
}
