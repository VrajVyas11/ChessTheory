import { useMemo } from 'react';
import { useGames, type Game } from '@/games';
import { Button, cx } from '@/ui';
import { countGames, ReviewDepth } from './shared';
import s from './games.module.css';

const RESULTS = [['loss', 'Losses'], ['win', 'Wins'], ['draw', 'Draws']] as const;

/** Shown while games are being ticked: whole groups at once, and the review of what is ticked. */
export function PickBar({ games, picked, onPick, onClose }: { /** The games in the list, filters included. */ games: Game[]; picked: ReadonlySet<string>; onPick: (ids: string[]) => void; onClose: () => void }) {
  const reviews = useGames(st => st.reviews);
  const waiting = useGames(st => st.waiting);
  const analyse = useGames(st => st.analyse);
  // In the order of the list, so the first one is reviewed first. Ticks on games that a filter hides still count.
  const ids = useMemo(() => {
    const listed = games.filter(g => picked.has(g.id)).map(g => g.id);
    return [...listed, ...[...picked].filter(id => !listed.includes(id))];
  }, [games, picked]);
  const open = games.filter(g => !reviews[g.id] && !waiting.includes(g.id));
  const groups = [['All', open] as const, ...RESULTS.map(([result, name]) => [name, open.filter(g => !g.foreign && g.result === result)] as const)];
  const again = ids.filter(id => reviews[id]).length;
  return <section className={s.pickBar} aria-label="Select games to review">
    <div className={cx(s.inline, s.groups)} role="group" aria-label="Select games without a review">
      <span className={s.wait}>Not reviewed yet</span>
      {groups.map(([name, list]) => <Button key={name} size="sm" disabled={!list.length}
        onClick={() => onPick([...new Set([...(name === 'All' ? [] : picked), ...list.map(g => g.id)])])}>{name} {list.length}</Button>)}
    </div>
    <div className={s.head}>
      <div className={s.inline}>
        <p role="status"><strong>{countGames(ids.length)} selected</strong>{!!again && `, ${again} of them again`}</p>
        <Button size="sm" variant="ghost" disabled={!picked.size} onClick={() => onPick([])}>Clear</Button>
      </div>
      <div className={cx(s.inline, s.go)}>
        <ReviewDepth ids={ids} />
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!ids.length} onClick={() => { void analyse(ids); onClose(); }}>
          {waiting.length ? 'Add' : 'Review'} {ids.length ? countGames(ids.length) : 'games'}
        </Button>
      </div>
    </div>
  </section>;
}
