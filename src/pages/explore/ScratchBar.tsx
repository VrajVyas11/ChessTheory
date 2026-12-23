import { moveNumber } from '@/domain/chess';
import { describePath } from '@/domain/tree';
import { moveLabel } from '@/shared';
import { Button, cx, Dialog } from '@/ui';
import type { Scratch } from './place';
import { plural } from './stats';
import type { Explorer } from './useExplorer';
import s from './explore.module.css';

/** Moves that are on the board but not in the repertoire. */
export function ScratchBar({ x, scratch }: { x: Explorer; scratch: Scratch }) {
  const { mistake, moves } = scratch;
  const away = !x.scratchMove;
  return (
    <section className={s.scratch} data-tone={mistake ? 'bad' : 'user'} aria-label="Moves not in your repertoire">
      <p className={s.scratchTitle}>
        {mistake
          ? <>Common mistake: {mistake.san} costs about {(mistake.loss / 100).toFixed(1)} pawns</>
          : <>{plural(moves.length, 'move')} not in your repertoire yet</>}
      </p>
      <p className={s.scratchMoves}>
        {away && <span className={s.dim}>{describePath(x.rep, scratch.baseId).split(' ').slice(-3).join(' ')} </span>}
        {moves.map((m, i) => (
          <button key={i} type="button" className={cx(s.move, !away && scratch.at === i + 1 && s.current)} onClick={() => x.seekScratch(i + 1)}>
            {(i === 0 || m.ply % 2 === 1) && moveNumber(m.ply)}{m.san}
          </button>
        ))}
      </p>
      <div className={s.row}>
        {!mistake && <Button size="sm" variant="primary" aria-label="Save to repertoire" onClick={() => x.save()}>{moves.length === 1 ? 'Add this move' : `Add these ${moves.length} moves`}</Button>}
        <Button size="sm" onClick={x.discard}>{mistake ? 'Close' : 'Back to my line'}</Button>
      </div>
    </section>
  );
}

/** Shown before saving a second answer to a position the repertoire already answers. */
export function SaveDialog({ x }: { x: Explorer }) {
  const clash = x.clashes?.[0];
  if (!clash) return null;
  const held = clash.held.map((n) => n.san).join(' and ');
  const label = moveLabel({ ply: clash.ply, san: clash.san } as Explorer['node']);
  return (
    <Dialog open title="You already have a move here" onClose={x.cancelSave}>
      <p>Your repertoire answers this position with <strong>{held}</strong>. Saving <strong>{label}</strong> gives you two answers to learn.</p>
      <p>Your main move comes first in the tree and in your lines. The other one stays as a second choice.</p>
      <div className={s.row}>
        <Button variant="primary" onClick={() => x.save('main')}>Make it my main move</Button>
        <Button onClick={() => x.save('both')}>Keep both</Button>
        <Button variant="ghost" onClick={x.cancelSave}>Cancel</Button>
      </div>
    </Dialog>
  );
}
