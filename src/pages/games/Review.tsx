import { useParams, useSearchParams } from 'react-router';
import { useEffect } from 'react';
import type { Color } from '@/domain/types';
import { CLASSES, classesOf, needsNewReview, useGames, type Game, type GameReview, type MoveClass } from '@/games';
import { ButtonLink, Empty } from '@/ui';
import { Reviewing, ReviewBar } from './ReviewBar';
import { GameError } from './shared';
import { Study, type Steps } from './Study';
import { Summary } from './Summary';

/** One game: a progress screen while it is reviewed, then the summary, then move by move (`?ply=`). */
export default function Review() {
  const { id } = useParams();
  const ready = useGames(st => st.ready);
  const game = useGames(st => st.games.find(g => g.id === id));
  const review = useGames(st => st.reviews[id ?? '']);
  const busy = useGames(st => st.waiting.includes(id ?? ''));
  if (!ready) return <p role="status">Loading game…</p>;
  if (!game) return <Empty title="Game not found" action={<ButtonLink to="/games">Your games</ButtonLink>}>This game isn’t in the current library.</Empty>;
  return <>
    <GameError />
    {busy ? <Reviewing key={game.id} game={game} /> : <Stages key={game.id} game={game} review={review} />}
  </>;
}

function Stages({ game, review }: { game: Game; review?: GameReview }) {
  const [params, setParams] = useSearchParams();
  const last = game.ucis.length;
  const asked = Number(params.get('ply'));
  const at = params.has('ply') && Number.isInteger(asked) ? Math.max(0, Math.min(last, asked)) : null;
  const steps = readSteps(params.get('step'));
  const go = (ply: number | null, next: Steps | null = steps, replace = true) => {
    const to = new URLSearchParams();
    if (ply !== null) to.set('ply', String(ply));
    if (next && ply !== null) to.set('step', `${next.side}-${next.cls}`);
    setParams(to, { replace });
  };
  // The summary and the moves are two pages, so each starts at its top.
  const study = at !== null || !review;
  useEffect(() => { window.scrollTo?.(0, 0); }, [study]);
  if (!study) return <Summary game={game} review={review!} onStart={() => go(needsNewReview(review!) ? 0 : 1, null, false)} onJump={ply => go(ply, null, false)}
    onStep={(side, cls) => go([...classesOf(review!)].filter(([ply, c]) => c === cls && (ply % 2 === 1) === (side === 'white')).map(([ply]) => ply).sort((a, b) => a - b)[0] ?? 0, { side, cls }, false)} />;
  return <><ReviewBar /><Study game={game} review={review} at={at ?? 0} steps={review ? steps : null} onJump={ply => go(ply)} onSteps={next => go(at, next)} onSummary={() => go(null, null, false)} /></>;
}

function readSteps(text: string | null): Steps | null {
  const [side, cls] = (text ?? '').split('-');
  return (side === 'white' || side === 'black') && CLASSES.includes(cls as MoveClass) ? { side: side as Color, cls: cls as MoveClass } : null;
}
