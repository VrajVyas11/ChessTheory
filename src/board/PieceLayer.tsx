import { memo, type CSSProperties } from 'react';
import type { Color, Square } from '@/domain/types';
import { PIECE_SRC, type PieceCode } from './pieces';
import { toXY } from './position';
import type { Track } from './track';
import s from './Board.module.css';

/** A piece shown on another square than the position says: it was dropped there, or waits there for a promotion choice. */
export interface Held { from: Square; to: Square }

interface Props { track: Track; orientation: Color; held: Held | null; lifted: Square | null }

export const PieceLayer = memo(function PieceLayer({ track, orientation, held, lifted }: Props) {
  const liftedPiece = lifted && track.placement.get(lifted);
  return (
    <div className={s.pieces} aria-hidden="true">
      {track.ghosts.map((g) => <Piece key={g.id} code={g.code} square={g.square} orientation={orientation} look={g.covered ? 'covered' : 'leaving'} />)}
      {liftedPiece && <Piece key="origin" code={liftedPiece} square={lifted} orientation={orientation} look="origin" />}
      {track.pieces.map((p) => (
        <Piece key={p.id} code={p.code} at={p.square} square={held?.from === p.square ? held.to : p.square} orientation={orientation}
          look={held?.to === p.square ? 'hidden' : held?.from === p.square || p.moved ? 'moved' : p.fresh ? 'fresh' : undefined} />
      ))}
    </div>
  );
});

type Look = 'covered' | 'leaving' | 'origin' | 'hidden' | 'moved' | 'fresh';

const Piece = memo(function Piece({ code, square, at, orientation, look }: {
  code: PieceCode; square: Square; at?: Square; orientation: Color; look?: Look;
}) {
  const { x, y } = toXY(square, orientation);
  const style = { '--x': `${x * 100}%`, '--y': `${y * 100}%` } as CSSProperties;
  return <img className={s.piece} src={PIECE_SRC[code]} alt="" draggable={false} decoding="sync" style={style} data-piece={at && code} data-at={at} data-shown={at && square} data-look={look} />;
});
