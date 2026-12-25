import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { EvalBar, type EngineLine } from '@/analysis';
import { formatScore, moveNumber, positionEnding } from '@/domain/chess';
import type { Color } from '@/domain/types';
import { IconButton } from '@/ui';
import { useKeys } from '../explore/useKeys';
import { standing } from '../games/say';
import { MainAction } from './MainAction';
import { LINES, type TryOut as Try } from './useTryOut';
import { unbroken } from './words';
import s from './practice.module.css';

const scoreOf = (l: EngineLine) => (l.mate === null ? formatScore(l.cp) : l.mate === 0 ? '#' : `${l.mate > 0 ? '+' : '−'}M${Math.abs(l.mate)}`);

/** The panel beside the free board: how the position stands, the engine's best moves and the way back. */
export function TryOut({ x, color }: { x: Try; color: Color }) {
  const top = x.engine.lines[0];
  const over = positionEnding(x.fen);
  const first = x.start.ply + 1;
  useKeys({
    ArrowLeft: () => (x.at ? x.go(x.at - 1) : false), ArrowRight: () => (x.at < x.moves.length ? x.go(x.at + 1) : false),
    Escape: x.close,
  });
  return (
    <div className={s.try}>
      <h2>Try it out</h2>
      <p role="status">{over ? (over === 'checkmate' ? 'Checkmate.' : `Draw by ${over}.`)
        : !x.moves.length ? 'Play any move, for either side. Nothing here is graded.'
        : top ? `${standing(top.cp, top.mate)}.${top.pv[0] ? unbroken(` The best reply is ${moveNumber(first + x.at)}${top.pv[0]}.`) : ''}` : x.engine.status === 'error' ? 'Stockfish stopped. Play another move to start it again.' : 'Stockfish is looking at it.'}</p>
      <MainAction onClick={x.close}>Back to the lesson</MainAction>
      <div className={s.tried}>
        <IconButton size="sm" label="Previous move" disabled={!x.at} onClick={() => x.go(x.at - 1)}><ChevronLeft size={18} /></IconButton>
        <IconButton size="sm" label="Next move" disabled={x.at === x.moves.length} onClick={() => x.go(x.at + 1)}><ChevronRight size={18} /></IconButton>
        {x.moves.length ? <ol aria-label="Moves tried">{x.moves.map((m, i) => (
          <li key={i}><button type="button" aria-current={i + 1 === x.at ? 'step' : undefined} onClick={() => x.go(i + 1)}>
            {((first + i) % 2 === 1 || !i) && <small>{moveNumber(first + i)}</small>}{m.san}
          </button></li>
        ))}</ol> : <span>No moves yet</span>}
      </div>
      {!over && <div className={s.engine}>
        <EvalBar cp={top?.cp ?? null} mate={top?.mate} orientation={color} />
        <ol aria-label="Best moves here">
          {Array.from({ length: LINES }, (_, i) => x.engine.lines[i]).map((l, i) => (
            <li key={i} onMouseEnter={() => x.point(l?.uci[0] ?? null)} onMouseLeave={() => x.point(null)}>
              {l?.pv.length ? <>
                <b data-side={l.cp >= 0 ? 'white' : 'black'}>{scoreOf(l)}</b>
                <span>{l.pv.slice(0, 8).map((san, k) => (
                  <button key={k} type="button" onClick={() => x.follow(l.uci.slice(0, k + 1))}>{((first + x.at + k) % 2 === 1 || !k) && <small>{moveNumber(first + x.at + k)}</small>}{san}</button>
                ))}</span>
              </> : x.engine.status === 'thinking' || x.engine.status === 'loading' ? <i /> : null}
            </li>
          ))}
        </ol>
      </div>}
      <Link className={s.quiet} to={`/explore?node=${x.start.id}${x.moves[0] ? `&try=${x.moves[0].uci}` : ''}`}>Open in Explore</Link>
    </div>
  );
}
