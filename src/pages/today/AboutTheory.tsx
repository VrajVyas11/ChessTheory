import { Link } from 'react-router';
import { CATALOGUE } from '@/content';
import s from './today.module.css';

const POPULAR = ['italian', 'ruy-lopez', 'london', 'queens-gambit', 'jobava-london', 'vienna', 'kings-gambit', 'scotch', 'english', 'catalan', 'caro-kann', 'french', 'najdorf', 'dragon', 'scandinavian', 'kings-indian', 'black-pirc-kid', 'slav', 'nimzo-indian', 'budapest'];

/** What this is about, for people who came here for the first time, often from a search. */
export function AboutTheory() {
  const openings = POPULAR.flatMap((id) => CATALOGUE.find((o) => o.id === id) ?? []);
  return (
    <div className={s.theory}>
      <section aria-labelledby="what-is-theory">
        <h2 id="what-is-theory">What is chess theory?</h2>
        <p>Chess theory is what players have found out about the best moves over the centuries. Most people mean opening theory: the known moves at the start of a game, the plans behind them and the mistakes to avoid. Endgame theory shows how positions with few pieces are won or held.</p>
        <h3>How much opening theory do you need?</h3>
        <p>Less than you may think. One opening for White and one answer each to 1.e4 and 1.d4 for Black is enough to start. Learn the plan first, then the moves people really play against you, and repeat them before you forget them.</p>
        <h3>How to learn it here</h3>
        <p>Choose from {CATALOGUE.length} openings and play each line on the board until you know it. Then test yourself, practise against Stockfish and see where your own Chess.com and Lichess games left theory. It is free, and you don’t need an account.</p>
      </section>
      <nav aria-labelledby="popular-openings">
        <h2 id="popular-openings">Popular chess openings</h2>
        <ul>{openings.map((o) => <li key={o.id}><Link to={`/openings/${o.id}`}>{o.name}</Link></li>)}</ul>
        <Link to="/openings">All {CATALOGUE.length} openings</Link>
      </nav>
    </div>
  );
}
