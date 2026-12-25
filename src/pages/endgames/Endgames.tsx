import { ArrowRight, Check } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { MiniBoard } from '@/board';
import { ENDGAMES, useEndgames } from '@/endgames';
import { ButtonLink } from '@/ui';
import { PlayEndgame } from './PlayEndgame';
import s from './endgames.module.css';

const GROUPS = [...new Set(ENDGAMES.map((e) => e.group))];
const urlOf = (id: string) => `/endgames?position=${id}`;

export default function Endgames() {
  const [params] = useSearchParams();
  // Another tab may have solved some in the meantime.
  useEffect(() => {
    const refresh = () => void useEndgames.getState().hydrate();
    refresh();
    addEventListener('focus', refresh);
    return () => removeEventListener('focus', refresh);
  }, []);
  const at = ENDGAMES.findIndex((e) => e.id === params.get('position'));
  const endgame = ENDGAMES[at];
  if (!endgame) return <List />;
  const next = ENDGAMES[at + 1];
  return <PlayEndgame key={endgame.id} endgame={endgame} next={next && urlOf(next.id)} />;
}

function List() {
  const { solved } = useEndgames((st) => st.progress);
  const done = ENDGAMES.filter((e) => solved.includes(e.id)).length;
  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Endgames you need</h1>
          <p>Read the idea, then play the position against Stockfish. {done} of {ENDGAMES.length} solved.</p>
        </div>
        <ButtonLink to="/puzzles?theme=endgame">Endgame puzzles<ArrowRight size={15} aria-hidden="true" /></ButtonLink>
      </header>
      {GROUPS.map((group) => (
        <section key={group} className={s.group}>
          <h2>{group}</h2>
          <ul className={s.cards}>
            {ENDGAMES.filter((e) => e.group === group).map((e) => (
              <li key={e.id}><Link to={urlOf(e.id)} className={s.card}>
                <span className={s.board}><MiniBoard fen={e.fen} orientation={e.color} /></span>
                <span className={s.text}>
                  <strong>{e.name}</strong>
                  <span>{e.color === 'white' ? 'White' : 'Black'} to move and {e.goal}</span>
                  <span className={s.state} data-done={solved.includes(e.id)}>{solved.includes(e.id) ? <><Check size={14} aria-hidden="true" />Solved</> : 'Not solved yet'}</span>
                </span>
              </Link></li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
