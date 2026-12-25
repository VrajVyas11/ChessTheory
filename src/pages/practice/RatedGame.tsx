import { Flag } from 'lucide-react';
import { useState } from 'react';
import { Board } from '@/board';
import { CoachSays } from '@/coaches';
import type { RepNode, Repertoire } from '@/domain/types';
import type { Length, Opponent } from '@/ratings';
import { ScoreSheet, squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { Button, ButtonLink } from '@/ui';
import { ModeSwitch } from './ModeSwitch';
import { RatedResult } from './RatedResult';
import { SHORT_MOVES, useRatedGame, type RatedGameState } from './useRatedGame';
import s from './practice.module.css';
import r from './rated.module.css';

export function RatedGame({ rep, name, opening, trunk, foe, length, start, rating, again, change }: {
  rep: Repertoire; name: string; opening: string | null; trunk: RepNode[]; foe: Opponent; length: Length; start: number; rating: number; again: () => void; change: () => void;
}) {
  const coordinates = useStore((st) => st.settings.coordinates);
  const [before] = useState(rating);
  const [resigning, setResigning] = useState(false);
  const game = useRatedGame({ rep, opening, trunk, foe, length, start });
  const { moves, outcome, judging, ourTurn } = game;
  const last = moves.at(-1);
  return (
    <div className={`${s.trainer} ${r.stage}`}>
      <div className={r.top}>
        {outcome ? <ModeSwitch mode="rated" opening={opening} />
          : <p className={r.players}><span>You <strong>{before}</strong></span><span>Opponent about <strong>{foe.rating}</strong></span></p>}
      </div>
      <div className={s.boardCol}>
        <Board fen={game.fen} coordinates={coordinates} orientation={rep.color} lastMove={last ? squaresOf(last.uci) : null} onMove={game.onMove}
          movable={!outcome && !judging && ourTurn ? rep.color : null} label="Rated game" />
      </div>
      <section className={`${s.panel} ${r.panel}`} aria-label="Rated game">
        <header className={s.match}><p>Rated game, you play {sideName(rep.color)}</p><h1>{name}</h1></header>
        {outcome
          ? <RatedResult rep={rep} opening={opening} moves={moves} trail={game.trail} outcome={outcome} again={again} change={change} />
          : <div className={s.coach}><Status game={game} length={length} /></div>}
        {moves.length > 0 && <div className={`${s.score} ${r.sheet}`}><ScoreSheet sans={moves.map((m) => m.san)} firstPly={rep.nodes[rep.rootId]!.ply + 1} at={moves.length} /></div>}
        {!outcome && (
          <div className={`${s.row} ${r.tools}`}>
            {resigning ? <>
              <span>Resign and lose?</span>
              <Button variant="danger" size="sm" onClick={game.resign}>Yes</Button>
              <Button variant="ghost" size="sm" autoFocus onClick={() => setResigning(false)}>No</Button>
            </> : <Button className={r.resign} variant="ghost" size="sm" disabled={judging} onClick={() => setResigning(true)}><Flag size={13.5} />Resign</Button>}
          </div>
        )}
      </section>
    </div>
  );
}

function Status({ game: { stuck, judging, ourTurn, source, retry }, length }: { game: RatedGameState; length: Length }) {
  return (
    <>
      <CoachSays small mood={ourTurn && !stuck ? 'calm' : 'thinking'} bubble={s.says}>
        {stuck ? <div role="alert" className={s.says}><h2>Stockfish did not answer</h2>
          <p>{judging ? 'The position could not be judged.' : 'Your opponent has no move yet.'} Try again, or stop. If you stop, the game does not count.</p></div>
          : judging ? <><h2 aria-live="polite">Stockfish is judging the position</h2><p>Move {SHORT_MOVES} has been played, so the game stops here.</p></>
            : <><h2 aria-live="polite">{ourTurn ? 'Your move' : 'Your opponent is thinking'}</h2>
              <p>{length === 'short' ? `Stockfish judges the position after move ${SHORT_MOVES}.` : 'You play until checkmate, a draw or until you resign.'} If you leave the page before that, the game does not count.</p></>}
      </CoachSays>
      {stuck ? <div className={s.row}><Button variant="primary" size="lg" onClick={retry}>Try again</Button><ButtonLink size="lg" to="/practice">Stop</ButtonLink></div>
        : !judging && source === 'down' && <p>The Lichess statistics could not be reached. Your opponent plays from your repertoire instead, and then Stockfish plays.</p>}
    </>
  );
}
