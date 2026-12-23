import { ArrowRight, Check, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Board, MiniBoard, playSound } from '@/board';
import { playLine } from '@/domain/chess';
import { ideasOf, rushPuzzle, themeName, usePuzzles, type Puzzle } from '@/puzzles';
import { sideName, useStore } from '@/store';
import { Button, cx } from '@/ui';
import { useSolver } from './useSolver';
import lesson from '@/pages/practice/practice.module.css';
import s from './puzzles.module.css';

const SECONDS = 180, STRIKES = 3, PAUSE_MS = 650;
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/** Three minutes, three misses, and every puzzle a little harder. */
export function Rush({ puzzles, head }: { puzzles: Puzzle[]; head: ReactNode }) {
  const best = usePuzzles((st) => st.progress.bestRush);
  const [run, setRun] = useState<{ endsAt: number; puzzle: Puzzle; results: { puzzle: Puzzle; ok: boolean }[] } | null>(null);
  const [left, setLeft] = useState(SECONDS);
  const [ended, setEnded] = useState<{ record: boolean } | null>(null);
  const used = useRef(new Set<string>());
  const bestBefore = useRef(best);
  const results = run?.results ?? [];
  const solved = results.filter((r) => r.ok).length;
  const missed = results.filter((r) => !r.ok).map((r) => r.puzzle);
  const running = !!run && !ended;

  const start = () => {
    used.current = new Set();
    bestBefore.current = usePuzzles.getState().progress.bestRush;
    const puzzle = rushPuzzle(puzzles, 0, used.current)!;
    used.current.add(puzzle.id);
    setEnded(null);
    setLeft(SECONDS);
    setRun({ endsAt: Date.now() + SECONDS * 1000, puzzle, results: [] });
  };
  const end = useCallback((of: { puzzle: Puzzle; ok: boolean }[]) => {
    setEnded({ record: of.filter((r) => r.ok).length > bestBefore.current });
    playSound('done');
  }, []);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      const sec = Math.max(0, Math.ceil((run.endsAt - Date.now()) / 1000));
      setLeft(sec);
      if (!sec) end(run.results);
    }, 200);
    return () => clearInterval(t);
  }, [running, run, end]);

  // The result is counted at once; the next puzzle comes after a short look at it.
  const counted = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(counted.current), []);
  const first = (ok: boolean) => {
    if (!run || ended) return;
    const now = [...run.results, { puzzle: run.puzzle, ok }];
    setRun({ ...run, results: now });
    // Kept after every puzzle, so that leaving the page halfway loses nothing.
    usePuzzles.getState().finishRush(now.filter((r) => r.ok).length, now.filter((r) => !r.ok).map((r) => r.puzzle));
    counted.current = setTimeout(() => {
      const following = now.filter((r) => !r.ok).length < STRIKES ? rushPuzzle(puzzles, now.filter((r) => r.ok).length, used.current) : null;
      if (!following) return end(now);
      used.current.add(following.id);
      setRun((r) => r && { ...r, puzzle: following });
    }, PAUSE_MS);
  };
  useEffect(() => { if (ended) clearTimeout(counted.current); }, [ended]);

  const panel = (
    <section className={lesson.panel} aria-label="Rush">
      {head}
      {running ? (
        <div className={s.coach}>
          <p className="sr-only" role="status">{results.length ? `${results.at(-1)!.ok ? 'Solved' : 'Missed'}. ${solved} solved, ${missed.length} of ${STRIKES} misses.` : ''}</p>
          <p className={s.clock} role="timer" aria-label="Time left" data-low={left <= 20}>{clock(left)}</p>
          <div className={s.score}><p><strong>{solved}</strong> solved</p>
            <p className={s.strikes} aria-label={`${missed.length} of ${STRIKES} misses`}>{Array.from({ length: STRIKES }, (_, i) => <i key={i} data-on={i < missed.length}><X size={14} aria-hidden="true" /></i>)}</p></div>
          <h2 className={s.turn}><i data-side={run.puzzle.color} />{sideName(run.puzzle.color)} to move</h2>
          <p>This puzzle is rated {run.puzzle.rating}.{bestBefore.current > 0 && ` Your best Rush is ${bestBefore.current}.`}</p>
          {results.length > 0 && <Trail results={results} />}
          <Button variant="ghost" className={s.end} onClick={() => end(run.results)}>End now</Button>
        </div>
      ) : ended ? (
        <div className={cx(s.coach, s.result)}>
          <h2>{solved} solved</h2>
          <p>{ended.record && solved ? 'That is your best Rush so far.' : best ? `Your best is ${best}.` : 'Solve one to set your first best.'}</p>
          <div className={lesson.row}><Button variant="primary" size="lg" onClick={start}>Play again<ArrowRight size={16} aria-hidden="true" /></Button></div>
          {results.length > 0 && <Trail results={results} />}
          {missed.length > 0 && <>
            <h3>Go over the ones you missed</h3>
            <ul className={s.missed}>{missed.map((p) => (
              <li key={p.id}><Link to={`/puzzles?id=${p.id}`}><MiniBoard fen={playLine(p.fen, p.moves.slice(0, 1))[0]!.fen} orientation={p.color} />
                <span><strong>{themeName(ideasOf(p.themes)[0] ?? p.themes[0]!)}</strong>Rated {p.rating}</span></Link></li>
            ))}</ul>
          </>}
        </div>
      ) : (
        <div className={s.coach}>
          <h2>Solve as many as you can</h2>
          <p>You have 3 minutes. The puzzles start easy and get harder with every one you solve. The third miss ends the round.</p>
          <p>{best ? `Your best so far is ${best}.` : 'Rush doesn\'t change your rating.'}</p>
          <div className={lesson.row}><Button variant="primary" size="lg" onClick={start}>Start Rush<ArrowRight size={16} aria-hidden="true" /></Button></div>
        </div>
      )}
    </section>
  );
  return (
    <div className={lesson.trainer}>
      <div className={lesson.boardCol}>
        {running ? <RushBoard puzzle={run.puzzle} onFirst={first} /> : <StillBoard puzzle={run?.puzzle ?? puzzles[0]!} />}
      </div>
      {panel}
    </div>
  );
}

/** Every puzzle of the round, by its rating. */
function Trail({ results }: { results: { puzzle: Puzzle; ok: boolean }[] }) {
  return (
    <ol className={s.trail} aria-label="This round">
      {results.map(({ puzzle, ok }) => (
        <li key={puzzle.id} data-ok={ok} aria-label={`${ok ? 'Solved' : 'Missed'}, rated ${puzzle.rating}`}>
          {ok ? <Check size={13.5} aria-hidden="true" /> : <X size={13.5} aria-hidden="true" />}{puzzle.rating}
        </li>
      ))}
    </ol>
  );
}

function RushBoard({ puzzle, onFirst }: { puzzle: Puzzle; onFirst: (ok: boolean) => void }) {
  const coordinates = useStore((st) => st.settings.coordinates);
  const t = useSolver(puzzle, onFirst, true);
  return <Board fen={t.board.fen} orientation={puzzle.color} coordinates={coordinates} animationMs={t.at ? undefined : 0} lastMove={t.board.lastMove}
    movable={t.phase === 'play' ? puzzle.color : null} onMove={t.onMove} feedback={t.board.feedback} label="Puzzle board" />;
}

function StillBoard({ puzzle }: { puzzle: Puzzle }) {
  const coordinates = useStore((st) => st.settings.coordinates);
  return <Board fen={puzzle.fen} orientation={puzzle.color} coordinates={coordinates} label="Puzzle board" />;
}
