import { useMemo } from 'react';
import { PIECE_SRC, type PieceCode } from '@/board';
import type { Color } from '@/domain/types';
import s from './study.module.css';

const START = { P: 8, N: 2, B: 2, R: 2, Q: 1 } as const;
const VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9 } as const;
type Kind = keyof typeof START;
const KINDS = Object.keys(START) as Kind[];
const NAME: Record<Kind, string> = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen' };

/** What `color` has taken so far, and how many points of material it is ahead. */
export function capturedBy(fen: string, color: Color): { taken: Kind[]; ahead: number } {
  const board = fen.split(' ', 1)[0]!;
  const count = (kind: Kind, white: boolean) => board.split(white ? kind : kind.toLowerCase()).length - 1;
  const mine = color === 'white';
  return {
    // A promoted piece can push a count above the start. Then nothing of that kind was taken.
    taken: KINDS.flatMap((k) => Array<Kind>(Math.max(0, START[k] - count(k, !mine))).fill(k)),
    ahead: KINDS.reduce((sum, k) => sum + VALUE[k] * (count(k, mine) - count(k, !mine)), 0),
  };
}

const clock = (seconds: number): string => {
  const [h, m, sec] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), Math.floor(seconds % 60)];
  return `${h ? `${h}:` : ''}${h ? String(m).padStart(2, '0') : m}:${String(sec).padStart(2, '0')}`;
};

export function PlayerStrip({ color, name, rating, fen, time, toMove }: { color: Color; name: string; rating: number | null; fen: string; time: number | null; toMove: boolean }) {
  const { taken, ahead } = useMemo(() => capturedBy(fen, color), [fen, color]);
  const enemy = color === 'white' ? 'b' : 'w';
  const words = KINDS.flatMap((k) => { const n = taken.filter((t) => t === k).length; return n ? [`${n} ${NAME[k]}${n > 1 ? 's' : ''}`] : []; });
  return <div className={s.strip} data-turn={toMove || undefined}>
    <i data-side={color} aria-hidden="true" />
    <strong>{name}</strong>{rating !== null && <span>{rating}</span>}
    <span className={s.taken} role="img" aria-label={words.length ? `Captured ${words.join(', ')}` : 'Nothing captured'}>
      {taken.map((k, i) => <img key={i} src={PIECE_SRC[`${enemy}${k}` as PieceCode]} alt="" data-next={k === taken[i - 1] || undefined} />)}
      {ahead > 0 && <b>+{ahead}</b>}
    </span>
    {time !== null && <time className={s.clock} aria-label={`Clock ${clock(time)}`}>{clock(time)}</time>}
  </div>;
}
