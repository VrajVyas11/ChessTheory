import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { loadPuzzles, nextPuzzle, themeName, usePuzzles, type Difficulty, type Puzzle, type PuzzleFilter } from '@/puzzles';
import { Button, Empty, Segmented, Select } from '@/ui';
import { useWide } from '../lines/useWide';
import { Rush } from './Rush';
import { SolvePuzzle } from './SolvePuzzle';
import lesson from '@/pages/practice/practice.module.css';
import s from './puzzles.module.css';

const LEVELS: { value: Difficulty; label: string }[] = [
  { value: 'match', label: 'My level' }, { value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' },
];
const ALL: PuzzleFilter = { theme: '', difficulty: 'match' };
/** An idea with only a few puzzles isn't worth choosing. */
const ENOUGH = 15;

export default function Puzzles() {
  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); loadPuzzles().then(setPuzzles, () => setFailed(true)); };
  useEffect(load, []);
  // Another tab may have solved some in the meantime.
  useEffect(() => {
    const refresh = () => void usePuzzles.getState().hydrate();
    addEventListener('focus', refresh);
    return () => removeEventListener('focus', refresh);
  }, []);
  if (failed) return <Empty title="The puzzles didn't load" action={<Button variant="primary" onClick={load}>Try again</Button>} />;
  if (!puzzles) return <p className={s.loading} role="status">Setting up the puzzles…</p>;
  return <Loaded puzzles={puzzles} />;
}

function Loaded({ puzzles }: { puzzles: Puzzle[] }) {
  const [params, setParams] = useSearchParams();
  const phone = useWide('(max-width: 600px)');
  const progress = usePuzzles((st) => st.progress);
  const [filter, setFilter] = useState(ALL);
  const asked = params.get('id');
  const rush = params.get('mode') === 'rush';
  const pick = (f: PuzzleFilter, last?: string) => nextPuzzle(puzzles, f, usePuzzles.getState().progress, last);
  // `turn` makes the same puzzle start over when it is the only one left.
  const [now, setNow] = useState(() => ({ puzzle: pick(ALL), turn: 0 }));
  const puzzle = puzzles.find((p) => p.id === asked) ?? now.puzzle;

  const next = (f = filter) => {
    setNow({ puzzle: pick(f, puzzle?.id), turn: now.turn + 1 });
    if (asked) setParams({}, { replace: true });
  };
  const change = (part: Partial<PuzzleFilter>) => { const f = { ...filter, ...part }; setFilter(f); next(f); };

  const themes = useMemo(() => {
    const count = new Map<string, number>();
    for (const id of puzzles.flatMap((p) => p.themes)) count.set(id, (count.get(id) ?? 0) + 1);
    const ideas = [...count].filter(([, n]) => n >= ENOUGH).map(([value]) => ({ value, label: themeName(value), group: 'Idea' }));
    return [{ value: '', label: 'All puzzles' }, { value: 'ours', label: 'From your openings' }, { value: 'missed', label: 'Ones you missed' }, ...ideas.sort((a, b) => a.label.localeCompare(b.label))];
  }, [puzzles]);
  const solved = Object.values(progress.done).filter((o) => o === 'solved').length;

  const title = (
    <div className={s.title}>
        <h1>Puzzles</h1>
        <Segmented label="Kind of puzzle" value={rush ? 'rush' : 'solve'} onChange={(m) => setParams(m === 'rush' ? { mode: 'rush' } : {})}
          options={[{ value: 'solve', label: 'Rated' }, { value: 'rush', label: 'Rush' }]} />
      </div>
  );
  // On a phone the panel is under the board, but what the page is and the way to Rush belong at the top.
  const top = phone && <header className={s.top}>{title}</header>;
  const head = (!phone || !rush) && (
    <header className={s.head}>
      {!phone && title}
      {!rush && <>
        <dl className={s.stats}>
          <div><dt>Rating</dt><dd>{progress.rating}</dd></div>
          <div><dt>In a row</dt><dd>{progress.streak}</dd></div>
          <div><dt>Solved</dt><dd>{solved}<small> of {puzzles.length}</small></dd></div>
        </dl>
        <div className={s.filters}>
          <Select label="Theme" value={filter.theme} options={themes} onChange={(theme) => change({ theme })} />
          <Select label="Difficulty" value={filter.difficulty} options={LEVELS} onChange={(difficulty) => change({ difficulty })} />
        </div>
      </>}
    </header>
  );
  if (rush) return <>{top}<Rush puzzles={puzzles} head={head} /></>;
  if (puzzle) return <>{top}<SolvePuzzle turn={`${puzzle.id}:${now.turn}`} puzzle={puzzle} head={head} onNext={() => next()} /></>;
  return <>{top}
    <section className={`${lesson.panel} ${s.none}`} aria-label="Puzzle">
      {head}
      <Empty title={filter.theme === 'missed' ? 'No missed puzzles here' : 'No puzzles match'} action={<Button variant="primary" onClick={() => change(ALL)}>Show all puzzles</Button>}>
        {filter.theme === 'missed' ? 'Puzzles you get wrong are kept here until you solve them.' : 'Choose another theme or difficulty.'}
      </Empty>
    </section>
  </>;
}
