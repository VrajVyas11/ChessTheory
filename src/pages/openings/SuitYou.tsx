import { ChevronDown } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import type { Color } from '@/domain/types';
import { Button } from '@/ui';
import s from './SuitYou.module.css';

// Reading the games takes code and storage that the list of openings doesn't need.
const Panel = lazy(() => import('./SuitYouPanel'));

/** One line above the list. It looks into the games only when it is opened, so nothing on the page moves by itself. */
export function SuitYou({ color, onColor }: { /** The colour the page shows. */ color: Color; onColor: (color: Color) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <section className={s.suit} aria-labelledby="suit-you">
      <div className={s.bar}>
        <div>
          <h2 id="suit-you">Openings that suit you</h2>
          <p>From your games, or from three short questions.</p>
        </div>
        <Button aria-expanded={open} aria-label={open ? 'Hide suggestions' : 'Show suggestions'} onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Show'}<ChevronDown size={15} aria-hidden="true" className={open ? s.up : undefined} />
        </Button>
      </div>
      {open && <Suspense fallback={<p role="status" className={s.wait}>Looking at your games…</p>}><Panel color={color} onColor={onColor} /></Suspense>}
    </section>
  );
}
