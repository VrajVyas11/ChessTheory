import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Square } from 'lucide-react';
import { Board } from '@/board';
import { CLASSES, fensOf, useGames, type Game, type LiveReview } from '@/games';
import { squaresOf } from '@/shared';
import { Button, Meter } from '@/ui';
import { ClassIcon } from './ClassIcon';
import { Graph } from './Graph';
import { gameUrl, percent, playersOf } from './shared';
import s from './progress.module.css';

const moves = (plies: number) => Math.max(1, Math.ceil(plies / 2));
export const whereIn = (live: LiveReview) => `Move ${moves(live.at)} of ${moves(live.plies)}`;
export function timeLeft(seconds: number | null): string {
  if (seconds === null) return 'Working out the time left';
  if (seconds < 4) return 'A few seconds left';
  if (seconds < 90) return `About ${Math.round(seconds)} seconds left`;
  return `About ${Math.round(seconds / 60)} minutes left`;
}
const STAGE: Record<LiveReview['stage'], string> = { scan: 'First look at every move', main: 'Looking deeper', check: 'Checking the key moments' };
const progressOf = (share: number) => [{ value: share, color: 'var(--secondary)' }];

/** One line with the same numbers as the big screen, for every other page. Shows nothing when no review runs. */
export function ReviewBar({ flat }: { /** Inside a card of its own. */ flat?: boolean }) {
  const { running, done, total, gameId } = useGames((st) => st.analysis);
  const live = useGames((st) => st.live);
  const stop = useGames((st) => st.stop);
  const opponent = useGames((st) => st.games.find((g) => g.id === gameId)?.opponent.name);
  if (!running) return null;
  const share = live?.share ?? 0;
  return <section className={s.bar} data-flat={flat || undefined} aria-label="Review in progress">
    <strong className={s.percent}>{percent(share * 100)}</strong>
    <div className={s.barText}>
      <span>{total > 1 ? `Game ${Math.min(total, done + 1)} of ${total}` : 'Reviewing'}{opponent && <> · <Link to={gameUrl(gameId!)}>vs {opponent}</Link></>}{live && ` · ${whereIn(live)}`}</span>
      <Meter key={gameId} label="Review progress" parts={progressOf(share)} />
      <small>{timeLeft(live?.secondsLeftAll ?? null)}</small>
    </div>
    <Button size="sm" onClick={stop}><Square size={12} aria-hidden="true" />Stop</Button>
  </section>;
}

/** The progress of one game inside its row in the list. */
export function RowProgress({ id }: { id: string }) {
  const place = useGames((st) => st.waiting.indexOf(id));
  const share = useGames((st) => (st.live?.gameId === id ? st.live.share : 0));
  if (place > 0) return <span>Waiting, {place === 1 ? 'next' : `${place} games before it`}</span>;
  return <><strong>{percent(share * 100)} reviewed</strong><Meter label="Review of this game" parts={progressOf(share)} /></>;
}

const SHOW_MS = 160;
/** The latest progress, at a pace the eye can follow. */
function useCalm(live: LiveReview | null): LiveReview | null {
  const [shown, setShown] = useState(live);
  const latest = useRef(live);
  latest.current = live;
  useEffect(() => {
    const t = setInterval(() => setShown(latest.current), SHOW_MS);
    return () => clearInterval(t);
  }, []);
  return shown;
}

/** The page of a game while it is being reviewed. */
export function Reviewing({ game }: { game: Game }) {
  const { done, total, gameId } = useGames((st) => st.analysis);
  const waiting = useGames((st) => st.waiting.indexOf(game.id));
  const stop = useGames((st) => st.stop);
  const live = useCalm(useGames((st) => (st.live?.gameId === game.id ? st.live : null)));
  const fens = useMemo(() => fensOf(game), [game]);
  const at = live?.at ?? 0;
  const counts = CLASSES.map((cls) => [cls, live?.classes.filter((c) => c === cls).length ?? 0] as const).filter(([, n]) => n);
  const queued = waiting > 0;
  const players = playersOf(game);
  return <div className={s.screen}>
    <div className={s.board}>
      <Board fen={fens[at]!} orientation={game.color} lastMove={squaresOf(game.ucis[at - 1] ?? '')} animationMs={0} label="Position being analysed" />
    </div>
    <section className={s.card}>
      <h1>{queued ? 'Waiting for its turn' : 'Reviewing the game'}</h1>
      <p>{players.white.name} vs {players.black.name}</p>
      {queued ? <p>{waiting === 1 ? 'One game is' : `${waiting} games are`} reviewed before this one. Game {Math.min(total, done + 1)} of {total} is running now{gameId ? '' : ' soon'}.</p> : <>
        <p className={s.big} role="status" aria-live="off">{percent((live?.share ?? 0) * 100)}</p>
        <Meter label="Review progress" parts={progressOf(live?.share ?? 0)} />
        <dl className={s.facts}>
          <div><dt>Position</dt><dd>{live ? whereIn(live) : `Move 1 of ${moves(game.ucis.length)}`}</dd></div>
          <div><dt>Game</dt><dd>{Math.min(total, done + 1)} of {total}</dd></div>
          <div><dt>Time</dt><dd>{live ? timeLeft(live.secondsLeft) : 'Starting the engine'}</dd></div>
          <div><dt>Step</dt><dd>{live ? STAGE[live.stage] : 'Getting ready'}</dd></div>
        </dl>
        <Graph evals={live?.evals ?? fens.map(() => null)} classes={live?.classes ?? []} at={at} tall />
        <ul className={s.counts} aria-label="Classes so far">{counts.map(([cls, n]) => <li key={cls}><ClassIcon cls={cls} size={18} label />{n}</li>)}</ul>
        <p className={s.note}>The classes can still change until the review is done. You can leave this page. The work goes on.</p>
      </>}
      <Button onClick={stop}><Square size={13} aria-hidden="true" />Stop</Button>
    </section>
  </div>;
}
