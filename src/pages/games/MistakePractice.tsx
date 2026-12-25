import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Board, playSound } from '@/board';
import { moveNumber, play } from '@/domain/chess';
import { CAUSE_NAME, filterGames, mistakeTasks, PIECE_NAME, readDrill, timesPlayed, useGames, type Drill, type MistakeTask } from '@/games';
import { squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { Button, ButtonLink, Meter } from '@/ui';
import { ReviewBar } from './ReviewBar';
import { AnalysisControl, GameError, gameUrl, keepFilter, readFilter, StartHere } from './shared';
import s from './review.module.css';

/** How many positions make one round. */
const ROUND = 10;
const positions = (n: number) => n + (n === 1 ? ' position' : ' positions');

function nameOf({ cause, piece, phase, after, position }: Drill): string | null {
  if (position) return 'A repeated mistake';
  if (cause === 'hung-piece' && piece) return `Left a ${PIECE_NAME[piece]} hanging`;
  if (cause) return CAUSE_NAME[cause];
  if (after) return 'Right after a capture';
  return phase ? phase[0]!.toUpperCase() + phase.slice(1) : null;
}

export default function MistakePractice() {
  const ready = useGames(st => st.ready);
  const all = useGames(st => st.games);
  const reviews = useGames(st => st.reviews);
  const [params] = useSearchParams();
  const gameId = params.get('game') ?? undefined;
  const ply = Number(params.get('ply')) || undefined;
  const drill = useMemo(() => readDrill(params), [params]);
  const games = useMemo(() => filterGames(all.filter(g => !g.foreign), readFilter(params)), [all, params]);
  const queue = useMemo(() => mistakeTasks(games, reviews, { ...drill, gameId, ply }), [games, reviews, drill, gameId, ply]);
  if (!ready) return <p role="status">Loading positions…</p>;
  if (!queue.length) {
    const ids = games.filter(g => !reviews[g.id] && (!gameId || g.id === gameId)).map(g => g.id);
    return <><GameError /><ReviewBar /><StartHere page="Your mistakes" title="Find the better move" photo="mistakes"
      action={ids.length ? <AnalysisControl ids={ids} primary /> : <ButtonLink to="/games" variant="primary">{all.some(g => !g.foreign) ? 'Your games' : 'Connect an account'}</ButtonLink>}>
      {!all.some(g => !g.foreign) ? 'Replay the positions you got wrong in your own games and find the better move. Connect Chess.com or Lichess to start.'
        : ids.length ? 'Review your games to find the positions worth replaying.' : 'There is nothing to replay here. Only mistakes with a clearly better move appear.'}
    </StartHere></>;
  }
  return <Session key={params.toString()} initial={queue} name={nameOf(drill)} back={keepFilter('/insights', params)} />;
}

interface Later { task: MistakeTask; missed: boolean }

function Session({ initial, name, back }: { initial: MistakeTask[]; name: string | null; back: string }) {
  // A background review must not change the order during an attempt.
  const [tasks, setTasks] = useState(() => initial.slice(0, ROUND));
  /** What the next rounds are made of: positions that did not fit in this one, then the missed ones. */
  const [later, setLater] = useState<Later[]>(() => initial.slice(ROUND).map(task => ({ task, missed: false })));
  const [round, setRound] = useState(1);
  const [index, setIndex] = useState(0);
  const [right, setRight] = useState(0);
  const task = tasks[index];
  if (!task) {
    const missed = later.filter(x => x.missed).length;
    const fresh = later.length - missed;
    const goOn = () => {
      setTasks(later.slice(0, ROUND).map(x => x.task));
      setLater(later.slice(ROUND));
      setRound(round + 1);
      setIndex(0);
      setRight(0);
    };
    return <StartHere title="Practice complete" photo="done" action={<div className={s.actions}>
      {!!later.length && <Button variant="primary" onClick={goOn}>{later.length > ROUND ? `Next ${positions(ROUND)}` : `Practise the ${later.length === 1 ? 'one' : later.length} left`}</Button>}
      <ButtonLink to={back} variant={later.length ? 'default' : 'primary'}>View insights</ButtonLink>
    </div>}>
      You found {right} of {tasks.length} better moves on the first try.
      <span className={s.left}>{!later.length ? 'Nothing is left to practise here.'
        : `Still left: ${[fresh && `${positions(fresh)} you haven’t tried`, missed && `${missed} you missed`].filter(Boolean).join(' and ')}.`}</span>
    </StartHere>;
  }
  return <Attempt key={`${round}-${index}`} task={task} index={index} total={tasks.length} name={name} next={correct => {
    if (correct) setRight(n => n + 1);
    else setLater(list => [...list, { task, missed: true }]);
    setIndex(i => i + 1);
  }} />;
}

function Attempt({ task, index, total, name, next }: { task: MistakeTask; index: number; total: number; name: string | null; next: (right: boolean) => void }) {
  const coordinates = useStore(st => st.settings.coordinates);
  const games = useGames(st => st.games);
  const game = games.find(g => g.id === task.gameId);
  const times = useMemo(() => timesPlayed(games.filter(g => !g.foreign && g.color === task.color), task.fen, task.played.uci), [games, task]);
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
      <h1>Your mistakes</h1><span>{name && name + ' · '}Position {index + 1} of {total}</span>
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
        <p>You played {moveNumber(task.ply)}{task.played.san} {times > 1 ? `here in ${times} games` : 'in the game'}.</p>
        {(solved || help || attempt?.uci === task.played.uci) && <p>{task.why}</p>}
        {solved && attempt.uci !== task.better.uci && <p>{attempt.san} also works.</p>}
      </div>
      {solved ? <Button variant="primary" onClick={() => next(first && !help)}>{index + 1 === total ? 'See results' : 'Next position'}</Button>
        : attempt ? <Button variant="primary" onClick={() => setAttempt(null)}>Try again</Button>
        : !help && <Button onClick={() => setHelp(true)}>Show the better move</Button>}
    </section>
  </div>;
}
