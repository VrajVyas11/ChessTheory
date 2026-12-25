import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useGames, type Game, type GameReview } from '@/games';
import { useStore } from '@/store';
import { Button, Dialog } from '@/ui';
import { ReviewDepth } from './shared';
import s from './study.module.css';

/** Reviews a game that has a review already, for a deeper look or after changing the engine. */
export function ReviewAgain({ game, review }: { game: Game; review: GameReview }) {
  const [open, setOpen] = useState(false);
  const analyse = useGames((st) => st.analyse);
  const busy = useGames((st) => st.analysis.running);
  const deep = useStore((st) => st.settings.reviewDepth) === 'deep';
  return <>
    <Button size="sm" variant="ghost" className={s.again} title={`Reviewed to about depth ${review.depth}`} onClick={() => setOpen(true)}><RotateCcw size={13} aria-hidden="true" /><span>Review again</span></Button>
    <Dialog open={open} title="Review this game again" onClose={() => setOpen(false)}>
      <div className={s.share}>
        <p>{review.fast ? 'The last review was a fast one' : 'The last review'}{review.fast ? `, to about depth ${review.depth}.` : ` went to about depth ${review.depth}.`} {deep ? 'Thorough looks longer at every move and longest at the key moments.' : 'Fast finds blunders and most mistakes. Thorough looks longer at every move.'} The old review stays until the new one is done.</p>
        <div className={s.buttons}><ReviewDepth ids={[game.id]} /></div>
        <Button variant="primary" onClick={() => { setOpen(false); void analyse([game.id]); }}>{busy ? 'Add to the queue' : 'Review again'}</Button>
      </div>
    </Dialog>
  </>;
}
