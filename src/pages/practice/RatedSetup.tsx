import { useSearchParams } from 'react-router';
import { RATING_BANDS } from '@/analysis';
import { Board } from '@/board';
import { formatLine } from '@/domain/chess';
import type { OpeningInfo, RepNode, Repertoire } from '@/domain/types';
import type { Length, Opponent, Rating } from '@/ratings';
import { squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { Button, Segmented, Select } from '@/ui';
import { ModeSwitch } from './ModeSwitch';
import { RatingHistory } from './RatingHistory';
import { SHORT_MOVES } from './useRatedGame';
import s from './practice.module.css';
import r from './rated.module.css';

const STARTS = [600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200].map((value) => ({ value, label: String(value) }));
const LENGTH: Record<Length, string> = {
  short: `After move ${SHORT_MOVES} the game stops and Stockfish judges the position. Clearly better is a win, about level a draw, clearly worse a loss.`,
  full: 'You play until checkmate, a draw or until you resign.',
};

/** "rated 1000 to 1199", for the group whose games the opponent's opening moves come from. */
function peopleOf({ band }: Opponent): string {
  const next = RATING_BANDS[RATING_BANDS.indexOf(band) + 1];
  return !next ? `rated ${band} and higher` : band ? `rated ${band} to ${next - 1}` : `rated below ${next}`;
}

export function RatedSetup({ rep, name, opening, openings, trunk, held, start, onStart, length, onLength, foe, play }: {
  rep: Repertoire; name: string; opening: string | null; openings: OpeningInfo[]; trunk: RepNode[]; held: Rating | null;
  start: number; onStart: (rating: number) => void; length: Length; onLength: (length: Length) => void; foe: Opponent; play: () => void;
}) {
  const coordinates = useStore((st) => st.settings.coordinates);
  const [, setParams] = useSearchParams();
  const last = trunk.at(-1);
  return (
    <div className={`${s.trainer} ${r.stage}`}>
      <div className={r.top}><ModeSwitch mode="rated" opening={opening} /></div>
      <div className={`${s.boardCol} ${r.preview}`}>
        <Board fen={last?.fen ?? rep.nodes[rep.rootId]!.fen} coordinates={coordinates} orientation={rep.color} lastMove={last ? squaresOf(last.uci) : null} movable={null} label="Start of the rated game" />
      </div>
      <section className={`${s.panel} ${r.panel}`} aria-label="Rated game">
        <header className={s.match}><p>Rated game, you play {sideName(rep.color)}</p><h1>{name}</h1></header>
        <div className={r.body}>
          {openings.length > 1 && (
            <Select className={r.wide} label="Opening" showLabel value={opening ?? ''} onChange={(id) => setParams({ mode: 'rated', ...(id && { opening: id }) }, { replace: true })}
              options={[{ value: '', label: 'All openings' }, ...openings.map((o) => ({ value: o.id, label: o.name }))]} />
          )}
          {held ? (
            <div className={r.rating}>
              <p><strong>{held.rating}</strong> Your rating here, an estimate</p>
              <RatingHistory games={held.games} />
            </div>
          ) : (
            <div className={r.field}>
              <span>Your rating at the start</span>
              <Select label="Your rating at the start" value={start} options={STARTS} onChange={onStart} />
              <small>An estimate. Take your Lichess rating if you have one.</small>
            </div>
          )}
          <div className={r.field}>
            <span>Length</span>
            <Segmented<Length> label="Length" value={length} onChange={onLength} options={[{ value: 'short', label: 'Short' }, { value: 'full', label: 'Full' }]} />
            <small className={r.says}>{LENGTH[length]}</small>
          </div>
        </div>
        <div className={r.start}>
          <Button variant="primary" size="lg" onClick={play}>Start the game</Button>
          <ul className={r.rules}>
            {last && <li>The game starts after {formatLine(trunk.map((n) => n.san), trunk[0]!.ply)}.</li>}
            <li>Your opponent opens like people {peopleOf(foe)} on Lichess. Then Stockfish takes over, at about {foe.rating}.</li>
            <li>You may leave your repertoire. The result shows where.</li>
            <li>If you leave the page before the end, the game does not count.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
