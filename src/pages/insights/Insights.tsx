import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { MiniBoard } from '@/board';
import { playLine, START_FEN, turnOf } from '@/domain/chess';
import { filterGames, useGames, useReport, type GamesReport, type Pattern } from '@/games';
import { sideName } from '@/store';
import { ButtonLink, Meter } from '@/ui';
import { AnalysisControl, date, countGames, GameError, gameUrl, keepFilter, percent, useFilters } from '../games/shared';
import { ReviewBar } from '../games/ReviewBar';
import common from '../games/games.module.css';
import s from './insights.module.css';

export default function Insights() {
  const ready = useGames(st => st.ready);
  const all = useGames(st => st.games);
  const games = useMemo(() => all.filter(g => !g.foreign), [all]);
  const reviews = useGames(st => st.reviews);
  const { filter, fields } = useFilters();
  const [params] = useSearchParams();
  const report = useReport(filter);
  const pending = useMemo(() => filterGames(games, filter).filter(g => !reviews[g.id]).map(g => g.id), [games, reviews, filter]);
  if (!ready) return <p role="status">Loading insights…</p>;
  if (!games.length) return <Example />;
  const weaknesses = report.patterns.filter(p => p.kind === 'weakness');
  const strengths = report.patterns.filter(p => p.kind === 'strength');
  const colors = new Map(games.map(g => [g.id, g.color]));
  const patterns = (list: Pattern[]) => list.map(p => (
    <article className={s.pattern} key={p.id}>
      <div>
        <h3>{p.title}</h3>
        {p.tally && <p className={s.tally}>{p.tally}</p>}
        <p>{p.detail}</p>
        <p className={s.advice}>{p.advice}</p>
        {(p.drill || p.action) && <div className={s.actions}>
          {p.drill && <ButtonLink size="sm" to={keepFilter(p.drill, params)}>{p.count > 1 && p.examples.length > 1 ? 'Practise these positions' : 'Practise this position'}</ButtonLink>}
          {/* The button at the top of the page leads to all mistakes. Here their own drill takes its place. */}
          {p.action && !(p.drill && p.action.to === '/games/practice') && <Link to={p.action.to}>{p.action.label}</Link>}
        </div>}
      </div>
      {!!p.examples.length && <div className={s.examples}>
        {p.examples.slice(0,3).map(ex => <Link key={ex.gameId + ex.ply} to={gameUrl(ex.gameId,ex.ply)} aria-label={'Review ' + ex.played.san + ' in this game'}>
          <MiniBoard fen={ex.fen} orientation={colors.get(ex.gameId) ?? turnOf(ex.fen)}
            shapes={{ marks: [], arrows: [{ ...ex.played, tone: p.kind === 'strength' ? 'good' : 'bad' }] }} />
          <span>{ex.played.san}{ex.better && ' → ' + ex.better.san}</span>
        </Link>)}
      </div>}
    </article>
  ));
  return <div className={common.page}>
    <header className={common.head}><h1>Insights</h1><Link to="/games">Your games</Link></header>
    {fields}
    <GameError />
    <ReviewBar />
    {!report.games ? <p>No games match these filters.</p> : <>
      <div className={common.head}>
        <p>{countGames(report.games)} · {report.overall.wins} won · {report.overall.draws} drawn · {report.overall.losses} lost · {report.reviewed} reviewed</p>
        <AnalysisControl ids={pending} primary />
        {!pending.length && !!report.mistakes.length && <ButtonLink to="/games/practice" variant="primary">Practise mistakes</ButtonLink>}
      </div>
      {!report.reviewed && <p>Opening results are ready. Review games to see tactical errors and accuracy.</p>}
      {!!(report.repeats.length + weaknesses.length) && <section className={s.patterns}><h2>What to work on</h2>{patterns([...report.repeats, ...weaknesses])}</section>}
      {!!strengths.length && <section className={s.patterns}><h2>Strengths</h2>{patterns(strengths)}</section>}
      <Charts report={report} />
    </>}
  </div>;
}

function Charts({ report }: { report: GamesReport }) {
  const points = report.trend;
  const phases = Object.entries(report.byPhase).filter(([,p]) => p.moves);
  return <>
    {(!!phases.length || !!points.length) && <div className={s.charts}>
      {!!phases.length && <section><h2>Winning chances lost</h2><p>Average loss per move, by phase</p>
        {phases.map(([name, stat]) => <div key={name} className={s.phase}>
          <span>{name}</span><Meter label={name} parts={[{ value: stat.loss / 100, color: 'var(--chart-2)' }]} />
          <strong>{stat.loss.toFixed(1)}%</strong>
        </div>)}
      </section>}
      {!!points.length && <section><h2>Accuracy over time</h2><p>From oldest to newest · One bar per game</p>
        <div className={s.trend}>
          {points.map(p => <Link key={p.gameId} to={gameUrl(p.gameId)} title={date(p.playedAt) + ' · ' + percent(p.accuracy)}
            aria-label={date(p.playedAt) + ' accuracy ' + percent(p.accuracy)}>
            <i style={{ height: percent(p.accuracy) }} />
          </Link>)}
        </div>
        <div className={common.head}><span>{date(points[0]!.playedAt)}</span><span>Latest · {percent(points.at(-1)!.accuracy)}</span></div>
      </section>}
    </div>}
    {!!report.openings.length && <section className={s.openings}>
      <h2>Results by opening</h2>
      {report.openings.map((o,i) => <div key={i}>
        <div><strong>{o.name}</strong><p>{sideName(o.color)} · {countGames(o.games)}</p></div>
        <div>
          <Meter label={o.name + ' results'} parts={[{ value: o.wins/o.games, color:'var(--chart-1)' }, { value: o.draws/o.games, color:'var(--chart-3)' }, { value: o.losses/o.games, color:'var(--chart-2)' }]} />
          <span>{o.wins} won · {o.draws} drawn · {o.losses} lost</span>
        </div>
        {o.accuracy !== null && <span>{percent(o.accuracy)} accuracy</span>}
      </div>)}
    </section>}
  </>;
}

function Example() {
  const fen = playLine(START_FEN, ['e4','e5','Bc4','Nc6','Qh5']).at(-1)!.fen;
  return <div className={common.page}>
    <h1>Insights</h1>
    <section className={s.example}>
      <MiniBoard fen={fen} orientation="black" label="Example after 3.Qh5, Black to move" shapes={{ marks: [{ square: 'f7', tone: 'threat' }], arrows: [{ from: 'g7', to: 'g6', tone: 'good' }] }} />
      <div>
        <span>Example · Black to move</span>
        <h2>Spot a recurring threat</h2>
        <p>White’s queen and bishop both attack f7. Developing the knight with …Nf6 allows mate. Play …g6 to block the queen.</p>
        <p>Connect an account to find patterns like this in your games and replay the positions.</p>
        <ButtonLink to="/games" variant="primary">Connect an account</ButtonLink>
      </div>
    </section>
  </div>;
}
