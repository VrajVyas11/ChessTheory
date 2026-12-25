import { useEffect, useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { MiniBoard } from '@/board';
import type { ShippedOpening } from '@/content';
import { gameKey, modelGamesOf, resultOf, useModelGames } from '@/modelgames';
import { squaresOf } from '@/shared';
import s from './ModelGames.module.css';

/** Master games to play through in an opening, with the best result so far. */
export function ModelGames({ opening: o, title = 'Master games', hint = 'Real master games. You play the winner’s moves.', action }: { opening: ShippedOpening; title?: string; hint?: string; /** Goes next to the title. */ action?: ReactNode }) {
  const id = useId();
  const best = useModelGames((st) => st.best);
  useEffect(() => { if (!useModelGames.getState().ready) void useModelGames.getState().hydrate(); }, []);
  const games = modelGamesOf(o.id);
  if (!games.length) return null;
  return (
    <section className={s.group} aria-labelledby={id}>
      <header>
        <div>
          <h2 id={id}>{title}</h2>
          <p>{hint}</p>
        </div>
        {action}
      </header>
      <ul className={s.games}>
        {games.map((g) => {
          const done = best[gameKey(o.id, g.id)];
          return <li key={g.id}><Link to={`/model/${o.id}/${g.id}`}>
            <span className={s.board}><MiniBoard fen={g.fen} orientation={o.color} lastMove={squaresOf(g.last)} /></span>
            <span className={s.text}>
              <strong>{g.white} v {g.black}</strong>
              <span>{g.year} · {resultOf(o.color)}</span>
              {g.variation && <span>{g.variation}</span>}
              <span data-done={!!done || undefined}>{done ? `Best: ${done.found} of ${done.of} moves` : 'Not played yet'}</span>
            </span>
          </Link></li>;
        })}
      </ul>
    </section>
  );
}
