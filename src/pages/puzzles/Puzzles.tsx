import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CATALOGUE, isShipped } from '@/content';
import { dailyPuzzle, dailyRun, loadOpeningPuzzles, loadPuzzles, nextPuzzle, openingPuzzleCount, openingTheme, themeName, usePuzzles, type Difficulty, type Puzzle } from '@/puzzles';
import { dayKey, useStore } from '@/store';
import { Button, Empty, Segmented, Select } from '@/ui';
import { useWide } from '../lines/useWide';
import { Rush } from './Rush';
import { SolvePuzzle } from './SolvePuzzle';
import lesson from '@/pages/practice/practice.module.css';
import s from './puzzles.module.css';

const LEVELS: { value: Difficulty; label: string }[] = [
  { value: 'match', label: 'My level' }, { value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' },
];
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

type Kind = 'solve' | 'rush' | 'daily';
const shortDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

function Loaded({ puzzles }: { puzzles: Puzzle[] }) {
  const [params, setParams] = useSearchParams();
  const phone = useWide('(max-width: 600px)');
  const progress = usePuzzles((st) => st.progress);
  const repertoires = useStore((st) => st.repertoires);
  const [difficulty, setDifficulty] = useState<Difficulty>('match');
  const asked = params.get('id');
  const kind: Kind = params.get('mode') === 'rush' ? 'rush' : params.has('daily') ? 'daily' : 'solve';

  const themes = useMemo(() => {
    const count = new Map<string, number>();
    for (const id of puzzles.flatMap((p) => p.themes)) count.set(id, (count.get(id) ?? 0) + 1);
    const ideas = [...count].filter(([, n]) => n >= ENOUGH).map(([value]) => ({ value, label: themeName(value), group: 'Idea' }));
    const openings = CATALOGUE.filter((o) => openingPuzzleCount(o.id)).map((o) => ({ value: openingTheme(o.id), label: o.name, group: repertoires[o.id] && isShipped(o.id) ? 'Your openings' : 'Other openings' }));
    const byName = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);
    return [
      { value: '', label: 'All puzzles' }, { value: 'ours', label: 'From your openings' }, { value: 'missed', label: 'Ones you missed' },
      ...openings.filter((o) => o.group === 'Your openings').sort(byName), ...ideas.sort(byName), ...openings.filter((o) => o.group === 'Other openings').sort(byName),
    ];
  }, [puzzles, repertoires]);

  // The address holds the theme, so that other pages can link to one.
  const opening = params.get('opening');
  const wanted = opening ? openingTheme(opening) : params.get('theme') ?? '';
  const theme = themes.some((o) => o.value === wanted) ? wanted : '';
  const ofOpening = !!opening && theme === openingTheme(opening);

  // The opening puzzles are another file. Besides an opening, only their misses need it.
  const known = useMemo(() => new Set(puzzles.map((p) => p.id)), [puzzles]);
  const [more, setMore] = useState<Puzzle[] | null>(null);
  const [failed, setFailed] = useState(false);
  const needed = ofOpening || (theme === 'missed' && Object.entries(progress.done).some(([id, o]) => o === 'failed' && !known.has(id)));
  const waiting = needed && !more;
  useEffect(() => { if (waiting && !failed) loadOpeningPuzzles().then(setMore, () => setFailed(true)); }, [waiting, failed]);

  const pick = (level = difficulty, last?: string) =>
    nextPuzzle(ofOpening ? more! : needed ? [...puzzles, ...more!] : puzzles, { theme, difficulty: level }, usePuzzles.getState().progress, last);
  // `turn` makes the same puzzle start over when it is the only one left.
  const [now, setNow] = useState(() => (waiting ? { puzzle: null, turn: 0, theme: null } : { puzzle: pick(), turn: 0, theme }));
  if (!waiting && now.theme !== theme) setNow({ puzzle: pick(), turn: now.turn + 1, theme });
  const puzzle = (asked && puzzles.find((p) => p.id === asked)) || now.puzzle;

  const go = (change: (to: URLSearchParams) => void, replace = true) => setParams((from) => { const to = new URLSearchParams(from); to.delete('id'); change(to); return to; }, { replace });
  const next = (level = difficulty) => {
    setNow({ puzzle: pick(level, puzzle?.id), turn: now.turn + 1, theme });
    if (asked) go(() => undefined);
  };
  const choose = (value: string) => go((to) => {
    to.delete('theme');
    to.delete('opening');
    const id = CATALOGUE.find((o) => openingTheme(o.id) === value)?.id;
    if (id) to.set('opening', id); else if (value) to.set('theme', value);
  });
  const showKind = (k: Kind) => go((to) => {
    to.delete('mode');
    to.delete('daily');
    if (k === 'rush') to.set('mode', 'rush');
    if (k === 'daily') to.set('daily', '1');
  }, false);

  const title = (
    <div className={s.title}>
        <h1>Puzzles</h1>
        <Segmented label="Kind of puzzle" value={kind} onChange={showKind}
          options={[{ value: 'solve', label: 'Rated' }, { value: 'rush', label: 'Rush' }, { value: 'daily', label: 'Daily' }]} />
      </div>
  );
  // On a phone the panel is under the board, but what the page is and the way to Rush belong at the top.
  const top = phone && <header className={s.top}>{title}</header>;
  if (kind === 'daily') return <>{top}<Daily puzzles={puzzles} title={!phone && title} onMore={() => showKind('solve')} /></>;

  const counted = ofOpening ? (more ?? []).filter((p) => p.openings?.includes(opening)) : puzzles;
  const solved = counted.filter((p) => progress.done[p.id] === 'solved').length;
  const head = (!phone || kind !== 'rush') && (
    <header className={s.head}>
      {!phone && title}
      {kind !== 'rush' && <>
        <dl className={s.stats}>
          <div><dt>Rating</dt><dd>{progress.rating}</dd></div>
          <div><dt>In a row</dt><dd>{progress.streak}</dd></div>
          <div><dt>Solved</dt><dd>{solved}<small> of {ofOpening ? openingPuzzleCount(opening) : puzzles.length}</small></dd></div>
        </dl>
        <div className={s.filters}>
          <Select label="Theme" value={theme} options={themes} onChange={choose} />
          <Select label="Difficulty" value={difficulty} options={LEVELS} onChange={(d) => { setDifficulty(d); if (!waiting) next(d); }} />
        </div>
      </>}
    </header>
  );
  if (kind === 'rush') return <>{top}<Rush puzzles={puzzles} head={head} /></>;
  if (waiting && failed) return <>{top}
    <section className={`${lesson.panel} ${s.none}`} aria-label="Puzzle">
      {head}
      <Empty title="These puzzles didn't load" action={<Button variant="primary" onClick={() => setFailed(false)}>Try again</Button>}>Check your connection.</Empty>
    </section>
  </>;
  if (waiting && !puzzle) return <p className={s.loading} role="status">Setting up the puzzles…</p>;
  if (puzzle) return <>{top}<SolvePuzzle turn={`${puzzle.id}:${now.turn}`} puzzle={puzzle} head={head} onNext={() => next()} /></>;
  return <>{top}
    <section className={`${lesson.panel} ${s.none}`} aria-label="Puzzle">
      {head}
      <Empty title={theme === 'missed' ? 'No missed puzzles here' : 'No puzzles match'} action={<Button variant="primary" onClick={() => { setDifficulty('match'); if (theme) choose(''); else next('match'); }}>Show all puzzles</Button>}>
        {theme === 'missed' ? 'Puzzles you get wrong are kept here until you solve them.' : 'Choose another theme or difficulty.'}
      </Empty>
    </section>
  </>;
}

/** The day's puzzle. The first try counts for the day; after that it can be played again. */
function Daily({ puzzles, title, onMore }: { puzzles: Puzzle[]; title: React.ReactNode; onMore: () => void }) {
  const daily = usePuzzles((st) => st.progress.daily);
  // The day stays the same while the page is open, even past midnight in the middle of a puzzle.
  const [day] = useState(() => dayKey());
  const [turn, setTurn] = useState(0);
  const puzzle = useMemo(() => dailyPuzzle(puzzles, day), [puzzles, day]);
  const today = daily[day];
  const head = (
    <header className={s.head}>
      {title}
      <dl className={s.stats}>
        <div><dt>Puzzle of the day</dt><dd>{shortDay(day)}</dd></div>
        <div><dt>Days in a row</dt><dd>{dailyRun(daily, day)}</dd></div>
        <div><dt>Today</dt><dd>{today === 'solved' ? 'Solved' : today ? 'Missed' : 'Open'}</dd></div>
      </dl>
    </header>
  );
  return <SolvePuzzle turn={`${puzzle.id}:${day}:${turn}`} puzzle={puzzle} head={head} nextLabel="More puzzles" onNext={onMore}
    onFirst={(solved) => usePuzzles.getState().finishDaily(day, solved)} onAgain={() => setTurn(turn + 1)} />;
}
