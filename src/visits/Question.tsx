import { Link } from 'react-router';
import { Button } from '@/ui';
import { choose, useQuestion } from './index';
import s from './visits.module.css';

/** Asks visitors from Europe whether their visit may be counted. Both answers are equally easy. */
export function Question() {
  if (!useQuestion()) return null;
  return (
    <section className={s.question} aria-label="Visitor statistics">
      <p>May we count your visit with Google and Vercel Analytics? They show us how people find Chess Theory. <Link to="/privacy">What is counted</Link></p>
      <div><Button size="sm" onClick={() => choose(false)}>No</Button><Button size="sm" onClick={() => choose(true)}>Yes</Button></div>
    </section>
  );
}
