import { Play, RotateCcw } from 'lucide-react';
import { useMemo } from 'react';
import { MiniBoard } from '@/board';
import { accuracyMoment, CoachSays } from '@/coaches';
import { moveNumber } from '@/domain/chess';
import type { Color } from '@/domain/types';
import { CLASSES, CLASS_NAME, classesOf, countClasses, decidedBy, fensOf, gameRatings, needsNewReview, phaseGrades, useGames, type Game, type GameReview, type MoveClass } from '@/games';
import { squaresOf } from '@/shared';
import { sideName } from '@/store';
import { Button } from '@/ui';
import { ClassIcon } from './ClassIcon';
import { Graph } from './Graph';
import { date, percent, playersOf, resultLine } from './shared';
import s from './summary.module.css';

const SIDES = ['white', 'black'] as const;
const PHASE = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' };

/** The first stage of a review: the whole game at a glance. */
export function Summary({ game, review, onStart, onJump, onStep }: {
  game: Game; review: GameReview; onStart: () => void; onJump: (ply: number) => void; onStep: (side: Color, cls: MoveClass) => void;
}) {
  const players = playersOf(game);
  const counts = useMemo(() => countClasses(review, game.ucis.length), [review, game]);
  const classes = useMemo(() => { const by = classesOf(review); return game.ucis.map((_, i) => by.get(i + 1)); }, [review, game]);
  const phases = useMemo(() => phaseGrades(review), [review]);
  const ratings = useMemo(() => gameRatings(game, review), [game, review]);
  const decided = useMemo(() => decidedBy(game, review), [game, review]);
  const fens = useMemo(() => fensOf(game), [game]);
  const accuracy: Record<Color, number | null> = {
    [game.color]: review.accuracy, [game.color === 'white' ? 'black' : 'white']: review.theirAccuracy ?? null,
  } as Record<Color, number | null>;
  const sides = SIDES.filter((c) => accuracy[c] !== null);
  const shown = CLASSES.filter((cls) => cls !== 'forced' || counts.white.forced || counts.black.forced);
  return <div className={s.page}>
    {needsNewReview(review) && <OldReview game={game} />}
    <div className={s.main}>
      <section className={s.card}>
        <div className={s.players}>
          {SIDES.map((color) => <div key={color} data-winner={players[color].won || undefined}>
            <span className={s.name}><strong>{players[color].name}</strong></span>
            <span className={s.rating}><i data-side={color} />{sideName(color)}{players[color].rating !== null && ` · ${players[color].rating}`}</span>
            {accuracy[color] !== null && <span className={s.accuracy}><b>{accuracy[color].toFixed(1)}</b>accuracy</span>}
          </div>)}
          <p className={s.score}><strong>{players.score}</strong><span>{resultLine(game)}</span></p>
        </div>
        <Graph evals={review.evals} classes={classes} at={undefined} onJump={onJump} tall />
        <div className={s.decided}>
          <div><CoachSays mood="finished" moment={game.foreign ? null : accuracyMoment(review.accuracy, `${game.id} summary`)} bubble={s.verdict}><h2>What decided it</h2><p>{decided.text}</p></CoachSays>
            <div className={s.buttons}><Button variant="primary" size="lg" onClick={onStart}><Play size={16} aria-hidden="true" />Start review</Button></div></div>
          {decided.ply && <button type="button" onClick={() => onJump(decided.ply!)}>
            <MiniBoard fen={fens[decided.ply]!} orientation={game.color} lastMove={squaresOf(game.ucis[decided.ply - 1]!)} label={`After ${moveNumber(decided.ply)}${game.sans[decided.ply - 1]}`} />
            <span>See {moveNumber(decided.ply)}{game.sans[decided.ply - 1]}</span>
          </button>}
        </div>
        <p className={s.meta}>{[game.opening?.name, game.playedAt ? date(game.playedAt) : null, `${Math.ceil(game.ucis.length / 2)} moves`].filter(Boolean).join(' · ')}</p>
      </section>
      <section className={s.card}>
        <table className={s.table}>
          <caption className="sr-only">Moves by class. Press a number to step through those moves.</caption>
          <thead><tr><th scope="col">Moves</th>{sides.map((c) => <th key={c} scope="col"><i data-side={c} /><span className="sr-only">{players[c].name}, </span>{sideName(c)}</th>)}</tr></thead>
          <tbody>{shown.map((cls) => <tr key={cls} data-cls={cls} style={{ '--cls': `var(--cls-${cls})` } as React.CSSProperties}>
            <th scope="row"><ClassIcon cls={cls} size={20} />{CLASS_NAME[cls]}</th>
            {sides.map((c) => <td key={c}>{counts[c][cls]
              ? <button type="button" onClick={() => onStep(c, cls)} aria-label={`${counts[c][cls]} ${CLASS_NAME[cls].toLowerCase()} by ${sideName(c)}, step through them`}>{counts[c][cls]}</button>
              : <span>0</span>}</td>)}
          </tr>)}</tbody>
          {sides.some((c) => ratings[c] !== null) && <tbody className={s.guess}>
            <tr title="A guess from the accuracy, the length of the game and the ratings of the players. One game says little, so take it lightly.">
              <th scope="row"><span>Game rating<small>guessed from this game</small></span></th>
              {sides.map((c) => <td key={c}>{ratings[c] !== null ? <b data-side={c}>{ratings[c]}</b> : <span aria-label="Too few moves">–</span>}</td>)}
            </tr>
          </tbody>}
          {!!phases.length && <tbody className={s.phases}>
            <tr><th scope="col">Phases</th>{sides.map((c) => <td key={c} />)}</tr>
            {phases.map((p) => <tr key={p.phase}><th scope="row">{PHASE[p.phase]}</th>
              {sides.map((c) => <td key={c}>{p.cls[c] ? <span className={s.grade} title={`${percent(p.accuracy[c]!)} accuracy, ${CLASS_NAME[p.cls[c]].toLowerCase()} on average`}><ClassIcon cls={p.cls[c]} size={20} label />{Math.round(p.accuracy[c]!)}</span> : <span aria-label="No moves">–</span>}</td>)}
            </tr>)}
          </tbody>}
        </table>
      </section>
    </div>
  </div>;
}

/** Reviews made before the classes existed still open. One press brings them up to date. */
export function OldReview({ game }: { game: Game }) {
  const analyse = useGames((st) => st.analyse);
  return <p className={s.old} role="note"><span>This review is from an older version. It has fewer classes and says nothing about the other side’s moves.</span>
    <Button size="sm" variant="primary" onClick={() => void analyse([game.id])}><RotateCcw size={13} aria-hidden="true" />Review again</Button></p>;
}
