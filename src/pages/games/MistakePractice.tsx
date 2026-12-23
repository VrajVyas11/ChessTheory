import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Board, playSound } from '@/board';
import { moveNumber, play } from '@/domain/chess';
import { mistakeTasks, useGames, type MistakeTask } from '@/games';
import { squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { Button, ButtonLink, Meter } from '@/ui';
import { ReviewBar } from './ReviewBar';
import { AnalysisControl, GameError, gameUrl, StartHere } from './shared';
import s from './review.module.css';

export default function MistakePractice() {
  const ready = useGames(st => st.ready);
  const all = useGames(st => st.games);
  const games = all.filter(g => !g.foreign);
  const reviews = useGames(st => st.reviews);
  const [params] = useSearchParams();
  if (!ready) return <p role="status">Loading positions…</p>;
  const gameId = params.get('game') ?? undefined;
  const ply = Number(params.get('ply')) || undefined;
  const queue = mistakeTasks(games, reviews, { gameId, ply, limit: 10 });
  if (!queue.length) {
    const ids = games.filter(g => !reviews[g.id] && (!gameId || g.id === gameId)).map(g => g.id);
    return <><GameError /><ReviewBar /><StartHere page="Your mistakes" title="Find the better move" photo="mistakes"
      action={ids.length ? <AnalysisControl ids={ids} primary /> : <ButtonLink to="/games" variant="primary">{games.length ? 'Your games' : 'Connect an account'}</ButtonLink>}>
      {!games.length ? 'Replay the positions you got wrong in your own games and find the better move. Connect Chess.com or Lichess to start.'
        : ids.length ? 'Review your games to find the positions worth replaying.' : 'There is nothing to replay here. Only mistakes with a clearly better move appear.'}
    </StartHere></>;
  }
  return <Session key={params.toString()} initial={queue} />;
}

function Session({ initial }: { initial: MistakeTask[] }) {
  // A background review must not change the order during an attempt.
  const [tasks] = useState(initial);
  const [index, setIndex] = useState(0);
  const [right, setRight] = useState(0);
  const task = tasks[index];
  if (!task) return <StartHere title="Practice complete" photo="done" action={<ButtonLink to="/insights" variant="primary">View insights</ButtonLink>}>
    You found {right} of {tasks.length} better moves on the first try.
  </StartHere>;
  return <Attempt key={index} task={task} index={index} total={tasks.length} next={correct => {
    if (correct) setRight(n => n + 1);
    setIndex(i => i + 1);
  }} />;
}

function Attempt({ task, index, total, next }: { task: MistakeTask; index: number; total: number; next: (right: boolean) => void }) {
  const coordinates = useStore(st => st.settings.coordinates);
  const game = useGames(st => st.games.find(g => g.id === task.gameId));
  const [attempt, setAttempt] = useState<ReturnType<typeof play>>(null);
  const [help, setHelp] = useState(false);
  const [first, setFirst] = useState(true);
  const solved = !!attempt && task.accepts.includes(attempt.uci);
  const hint = help && !attempt && squaresOf(task.better.uci);
  const choose = (uci: string) => {
    const result = play(task.fen, uci);
    if (!result) return;
    const good = task.accepts.includes(uci);
    if (!good) setFirst(false);
    setAttempt(result);
    playSound(good ? 'good' : 'bad');
  };
  return <div className={s.page}>
    <header className={s.head}>
      <h1>Your mistakes</h1><span>Position {index + 1} of {total}</span>
      <Link to={gameUrl(task.gameId,task.ply)}>Review game</Link>
    </header>
    <Board fen={attempt?.fen ?? task.fen} orientation={task.color} coordinates={coordinates} label="Practice board"
      movable={attempt ? null : task.color} onMove={choose} lastMove={squaresOf(attempt?.uci ?? '')}
      feedback={attempt ? { square: attempt.uci.slice(2,4), tone: solved ? 'good' : 'bad' } : null}
      shapes={hint ? { marks: [], arrows: [{ ...hint, tone: 'good' }] } : undefined} />
    <section className={s.coach}>
      <Meter label="Positions completed" parts={[{ value: (index + Number(solved)) / total, color: 'var(--secondary)' }]} />
      <p>{sideName(task.color)} to move{game && ' · vs ' + game.opponent.name}</p>
      <div role="status">
        <h2>{solved ? 'Correct · ' + attempt.san : attempt ? 'Look again after ' + attempt.san : 'Find the better move'}</h2>
        <p>You played {moveNumber(task.ply)}{task.played.san} in the game.</p>
        {(solved || help || attempt?.uci === task.played.uci) && <p>{task.why}</p>}
        {solved && attempt.uci !== task.better.uci && <p>{attempt.san} also works.</p>}
      </div>
      {solved ? <Button variant="primary" onClick={() => next(first && !help)}>{index + 1 === total ? 'See results' : 'Next position'}</Button>
        : attempt ? <Button variant="primary" onClick={() => setAttempt(null)}>Try again</Button>
        : !help && <Button onClick={() => setHelp(true)}>Show the better move</Button>}
    </section>
  </div>;
}
