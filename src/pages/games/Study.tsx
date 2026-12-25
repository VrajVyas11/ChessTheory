import { ArrowLeft, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Eye, FlipVertical2, Pause, Play, RotateCcw, Share2, SkipForward, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EvalBar, useEngine } from '@/analysis';
import { Board, playSound } from '@/board';
import { CoachSays, moodFor, moveMoment, useCoach, type Moment, type Mood } from '@/coaches';
import { formatScore, moveNumber, play, playLine, turnOf, type Played } from '@/domain/chess';
import type { Color, Shapes } from '@/domain/types';
import { CAUSE_NAME, checkBook, classesOf, classOf, CLASS_NAME, fensOf, isKey, movesOf, needsNewReview, useGames, type Game, type GameReview, type MoveClass } from '@/games';
import { squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { Button, IconButton } from '@/ui';
import { useKeys } from '../explore/useKeys';
import { ClassIcon, classColor } from './ClassIcon';
import { EngineLines } from './EngineLines';
import { Graph } from './Graph';
import { MoveList } from './MoveList';
import { ReviewAgain } from './ReviewAgain';
import { PlayerStrip } from './PlayerStrip';
import { explanation, headline, standing, task } from './say';
import { Share } from './Share';
import { AnalysisControl, departure, playersOf } from './shared';
import { OldReview } from './Summary';
import { useEngineLimit } from './useEngineLimit';
import { useRetry } from './useRetry';
import { passed, useThreat } from './useThreat';
import s from './study.module.css';

export interface Steps { side: Color; cls: MoveClass }
const AUTO_MS = 1300;
/** Moves of the user's own, tried out from a position of the game, or the engine's better line. `at` of them are on the board. */
interface Free { base: number; moves: Played[]; at: number; title?: string }

const LINES_KEY = 'chess-theory:review-lines';
const linesWanted = () => { try { return localStorage.getItem(LINES_KEY) !== 'off'; } catch { return true; } };
const soundOf = (san: string) => (/[+#]/.test(san) ? 'check' : san.includes('x') ? 'capture' : 'move');

/** The second stage of a review: the game move by move. Also shows games that have no review yet. */
export function Study({ game, review, at, onJump, steps, onSteps, onSummary }: {
  game: Game; review?: GameReview; at: number; onJump: (ply: number) => void; steps: Steps | null; onSteps: (s: Steps | null) => void; onSummary: () => void;
}) {
  const coordinates = useStore((st) => st.settings.coordinates);
  const reps = useStore((st) => st.repertoires);
  const reviewing = useGames((st) => st.analysis.running);
  const fens = useMemo(() => fensOf(game), [game]);
  const last = game.ucis.length;
  const classes = useMemo(() => (review ? classesOf(review) : new Map<number, MoveClass>()), [review]);
  const moves = useMemo(() => new Map(review && movesOf(review).map((m) => [m.ply, m])), [review]);
  const book = useMemo(() => (game.foreign ? null : checkBook(game, Object.values(reps))), [game, reps]);
  const players = playersOf(game);
  const coach = useCoach();

  const [flipped, setFlipped] = useState(false);
  const [auto, setAuto] = useState(false);
  const [better, setBetter] = useState(false);
  const [free, setFree] = useState<Free | null>(null);
  const [lines, setLines] = useState(linesWanted);
  const [point, setPoint] = useState<string | null>(null);
  const [threatOn, setThreat] = useState(false);
  const [sharing, setSharing] = useState(false);
  const { retry, ...attempt } = useRetry();

  const orientation: Color = flipped ? (game.color === 'white' ? 'black' : 'white') : game.color;
  const current = moves.get(at);
  const cls = current && classOf(current);

  /* ---- Where the board is ---- */

  const reset = () => { setBetter(false); setFree(null); attempt.end(); setPoint(null); };
  const jump = (ply: number) => {
    const to = Math.max(0, Math.min(last, ply));
    reset();
    if (to === at) return;
    if (to === at + 1) playSound(soundOf(game.sans[to - 1]!));
    onJump(to);
  };
  const matching = steps ? [...classes].filter(([ply, c]) => c === steps.cls && (ply % 2 === 1) === (steps.side === 'white')).map(([ply]) => ply).sort((a, b) => a - b) : [];
  const nextKey = [...classes].filter(([ply, c]) => ply > at && isKey(c)).map(([ply]) => ply).sort((a, b) => a - b)[0];
  const next = () => {
    if (free) { setFree({ ...free, at: Math.min(free.moves.length, free.at + 1) }); return; }
    jump(steps ? matching.find((ply) => ply > at) ?? at : at + 1);
  };
  const atEnd = steps ? !matching.some((ply) => ply > at) : at === last;
  const back = () => {
    if (!free) jump(at - 1);
    else if (free.at > 1) setFree({ ...free, at: free.at - 1 });
    else setFree(null);
  };
  const stand = better ? at - 1 : at;
  const step = free?.moves[free.at - 1];
  const fen = retry ? retry.tried?.fen ?? retry.fen : step ? step.fen : fens[stand]!;
  const lastUci = retry ? retry.tried?.uci ?? game.ucis[retry.review.ply - 2] ?? '' : step ? step.uci : game.ucis[stand - 1] ?? '';
  const inGame = !free && !retry && !better;

  const tryMove = (uci: string) => {
    if (retry) { attempt.attempt(uci, game.ucis[retry.review.ply - 1]!); return; }
    if (inGame && game.ucis[at] === uci) { jump(at + 1); return; }
    const made = play(fen, uci);
    if (!made) return;
    playSound(soundOf(made.san));
    setAuto(false);
    setPoint(null);
    setFree((f) => (f ? { base: f.base, moves: [...f.moves.slice(0, f.at), made], at: f.at + 1 } : { base: stand, moves: [made], at: 1 }));
    setBetter(false);
  };
  const stepInto = (ucis: string[]) => {
    const played = playLine(fen, ucis);
    if (!played.length) return;
    setAuto(false);
    setPoint(null);
    playSound(soundOf(played.at(-1)!.san));
    setFree((f) => { const kept = f ? f.moves.slice(0, f.at) : []; return { base: f?.base ?? stand, moves: [...kept, ...played], at: kept.length + played.length }; });
    setBetter(false);
  };

  /** Puts the review's better line on the board. Its other moves stay ready for Next. */
  const playBest = (count: number) => {
    const moves = playLine(fens[at - 1]!, current!.best.line);
    if (!moves[count - 1]) return;
    setAuto(false);
    setPoint(null);
    playSound(soundOf(moves[count - 1]!.san));
    setFree({ base: at - 1, moves, at: count, title: `The line with ${moves[0]!.san}` });
    setBetter(false);
  };

  // The engine redraws this page several times a second, which must not start the wait over.
  const latest = useRef(jump);
  useEffect(() => { latest.current = jump; });
  useEffect(() => {
    if (!auto) return;
    if (at >= last || free || retry) { setAuto(false); return; }
    const t = setTimeout(() => latest.current(at + 1), AUTO_MS);
    return () => clearTimeout(t);
  }, [auto, at, last, free, retry]);

  const onControl = () => document.activeElement instanceof HTMLElement && !!document.activeElement.closest('button, a, [role=gridcell]');
  useKeys({
    ArrowLeft: back, ArrowRight: () => (free ? next() : jump(at + 1)), Home: () => jump(0), End: () => jump(last), f: () => setFlipped((x) => !x),
    ' ': () => { if (onControl()) return false; setAuto((x) => !x); },
    Escape: () => { if (!free && !retry && !better) return false; reset(); },
  });

  /* ---- Engine ---- */

  const limit = useEngineLimit();
  const engine = useEngine(fen, { enabled: (lines || !!free || !review) && !retry && !reviewing, seconds: limit.seconds, depth: limit.depth, multipv: limit.count });
  const top = engine.lines[0];
  const recorded = review && inGame || better ? { cp: review!.evals[stand]!, mate: review!.mates?.[stand] ?? null } : null;
  const live = top ? { cp: top.cp, mate: top.mate } : null;
  const score = retry ? { cp: retry.review.before, mate: null } : recorded ?? live;
  const { threat, state: threatState } = useThreat(fen, threatOn && !retry && !reviewing);
  const inCheck = useMemo(() => !passed(fen), [fen]);
  // The review looked at every move for a moment. This look is longer, so it may prefer something else.
  const prefers = better && engine.status === 'done' && top?.uci[0] && top.uci[0] !== current!.best.uci ? top.pv[0] : null;

  const text = useMemo(() => (current && review ? explanation(game, current, { before: review.mates?.[at - 1], after: review.mates?.[at] }, better, coach) : ''), [game, current, review, at, better, coach]);
  const asked = retry && !retry.shown ? task(game, retry.review, retry.fen, coach) : '';
  const mood: Mood = retry ? (retry.state === 'right' ? 'pleased' : retry.state === 'wrong' ? 'inaccuracy' : 'thinking') : free ? (live ? 'calm' : 'thinking') : moodFor(cls);
  const moment = ((): Moment | null | undefined => {
    // Moves that play by themselves go too fast to be talked about.
    if (auto || free || retry?.shown) return null;
    const key = `${game.id} ${at} ${retry?.tried?.uci ?? 'retry'}`;
    if (retry) return retry.state === 'checking' ? undefined : { situation: retry.state, key };
    return current && cls ? moveMoment({ game, m: current, cls, fens: () => fens }) : null;
  })();
  const hasBetter = !!current && current.best.uci !== game.ucis[at - 1];

  /* ---- Drawing ---- */

  // Arrows are only for the side to move, except the threat, which has a button of its own. The answer to a retry stays hidden until it is asked for.
  const arrow = retry ? (retry.shown && !retry.tried ? { uci: retry.review.best.uci, tone: 'good' as const } : null)
    : better ? { uci: current!.best.uci, tone: 'good' as const }
      : point ? { uci: point, tone: 'plan' as const }
        : free ? (top?.uci[0] ? { uci: top.uci[0], tone: 'plan' as const } : null)
          : current?.reply && cls && ['mistake', 'miss', 'blunder'].includes(cls) ? { uci: current.reply.uci, tone: 'threat' as const } : null;
  const shapes: Shapes = {
    arrows: [...(arrow ? [{ ...squaresOf(arrow.uci)!, tone: arrow.tone }] : []), ...(threat && threat.uci !== arrow?.uci ? [{ ...squaresOf(threat.uci)!, tone: 'threat' as const }] : [])],
    marks: [],
  };
  const badge = inGame && cls ? { square: game.ucis[at - 1]!.slice(2, 4), label: CLASS_NAME[cls], icon: <ClassIcon cls={cls} size="100%" /> } : null;
  const turn = turnOf(fen);
  const timeOf = (color: Color) => {
    const ply = stand % 2 === (color === 'white' ? 1 : 0) ? stand : stand - 1;
    return ply < 1 ? game.clock?.start ?? null : game.clocks[ply - 1] ?? null;
  };
  const strip = (color: Color) => <PlayerStrip color={color} name={players[color].name} rating={players[color].rating} fen={fen} time={timeOf(color)} toMove={turn === color} />;
  const other: Color = orientation === 'white' ? 'black' : 'white';
  const label = at ? `${moveNumber(at)}${game.sans[at - 1]}` : 'Start';

  // The main one is always the last, at the same place in the corner.
  const buttons = retry ? <>
    <Button variant="ghost" onClick={attempt.end}>Back to the game</Button>
    {retry.state !== 'right' && !retry.shown && <Button onClick={attempt.show}><Eye size={14} aria-hidden="true" />Show the move</Button>}
    {retry.state === 'wrong' && <Button variant="primary" onClick={attempt.again}>Try again</Button>}
    {retry.state === 'right' && <Button variant="primary" onClick={next} disabled={atEnd}>Next<ChevronRight size={15} aria-hidden="true" /></Button>}
  </> : free ? <>
    <Button variant="primary" onClick={reset}>Back to the game</Button>
  </> : current && cls ? <>
    {hasBetter && <Button aria-pressed={better} onClick={() => { setAuto(false); setBetter(!better); }}>{better ? `Back to ${game.sans[at - 1]}` : <><Eye size={14} aria-hidden="true" />{['book', 'excellent'].includes(cls) ? 'Engine’s move' : 'Better move'}</>}</Button>}
    {['inaccuracy', 'mistake', 'miss', 'blunder'].includes(cls) && <Button onClick={() => { setAuto(false); setBetter(false); attempt.begin(current, fens[at - 1]!); }}><RotateCcw size={13.5} aria-hidden="true" />Retry</Button>}
    <Button variant="primary" onClick={next} disabled={atEnd}>Next<ChevronRight size={15} aria-hidden="true" /></Button>
  </> : <>
    {!review && <AnalysisControl ids={[game.id]} primary />}
    {review && <Button variant="primary" onClick={next} disabled={atEnd}>Next<ChevronRight size={15} aria-hidden="true" /></Button>}
  </>;

  return <div className={s.page}>
    <header className={s.head}>
      {review ? <Button size="sm" variant="ghost" onClick={onSummary}><ArrowLeft size={14} aria-hidden="true" />Summary</Button> : null}
      <h1>{players.white.name} vs {players.black.name}</h1>
      {review && !needsNewReview(review) && <ReviewAgain game={game} review={review} />}
      {steps && <p className={s.steps}><ClassIcon cls={steps.cls} size={16} />{CLASS_NAME[steps.cls]}, {sideName(steps.side)} · {Math.max(1, matching.filter((ply) => ply <= at).length)} of {matching.length}
        <IconButton size="sm" label="Step through all moves again" onClick={() => onSteps(null)}><X size={13.5} /></IconButton></p>}
    </header>
    <div className={s.stage}>
      {strip(other)}
      <div className={s.board}>
        <aside><EvalBar cp={score?.cp ?? null} mate={score?.mate} orientation={orientation} /></aside>
        <Board fen={fen} orientation={orientation} coordinates={coordinates} lastMove={squaresOf(lastUci)} tint={inGame && cls ? classColor(cls) : undefined} badge={badge}
          movable={retry ? (retry.state === 'ask' ? turnOf(retry.fen) : null) : 'both'} onMove={tryMove} shapes={shapes} label="Game review board"
          feedback={retry?.tried && (retry.state === 'right' || retry.state === 'wrong') ? { square: retry.tried.uci.slice(2, 4), tone: retry.state === 'right' ? 'good' : 'bad' } : null} />
      </div>
      {strip(orientation)}
      <div className={s.transport}>
        <IconButton label="Starting position" disabled={!at && !free} onClick={() => jump(0)}><ChevronFirst /></IconButton>
        <IconButton label="Previous move" disabled={!at && !free} onClick={back}><ChevronLeft /></IconButton>
        <IconButton label={auto ? 'Pause' : 'Play the moves'} aria-pressed={auto} disabled={at === last || !!free || !!retry} onClick={() => setAuto(!auto)}>{auto ? <Pause size={17} /> : <Play size={17} />}</IconButton>
        <IconButton label="Next move" disabled={free ? free.at === free.moves.length : at === last} onClick={() => (free ? next() : jump(at + 1))}><ChevronRight /></IconButton>
        <IconButton label="Final position" disabled={at === last && !free} onClick={() => jump(last)}><ChevronLast /></IconButton>
        <span aria-hidden="true" />
        <IconButton label="Next key moment" disabled={!nextKey} onClick={() => jump(nextKey!)}><SkipForward size={16} /></IconButton>
        <IconButton label="Flip the board" onClick={() => setFlipped(!flipped)}><FlipVertical2 size={16} /></IconButton>
        <IconButton label="Share and open" onClick={() => setSharing(true)}><Share2 size={16} /></IconButton>
      </div>
    </div>

    <div className={s.panel}>
      {review && needsNewReview(review) && <OldReview game={game} />}
      <CoachSays className={s.says} mood={mood} moment={moment} bubble={s.card} actions={<div className={s.buttons}>{buttons}</div>}>
        {retry ? <>
        <div role="status"><h2>{retry.state === 'right' ? `${retry.tried!.san} is right` : retry.state === 'wrong' ? `${retry.tried!.san} is not it` : retry.state === 'checking' ? `Checking ${retry.tried!.san}` : 'Find a better move'}</h2>
          <p>{retry.state === 'right' ? `${retry.tried!.uci === retry.review.best.uci ? 'It is the engine’s first choice.' : 'It is about as strong as the engine’s first choice.'}${retry.shown ? '' : retry.misses ? ` Found on try ${retry.misses + 1}.` : ' Found on the first try.'}`
            : retry.state === 'wrong' ? (retry.tried!.uci === game.ucis[retry.review.ply - 1] ? 'That is the move from the game.' : 'There is something stronger here.')
              : retry.state === 'checking' ? 'The engine is looking at your move.'
                : retry.shown ? `The arrow shows ${retry.review.best.san}. Play it to go on.` : asked}</p></div>
      </> : free ? <>
        <h2>{free.title ?? 'Your own line'}</h2>
        <p className={s.line}>{free.moves.map((m, i) => <button key={i} type="button" aria-current={i + 1 === free.at ? 'step' : undefined} onClick={() => setFree({ ...free, at: i + 1 })}>
          {((free.base + i) % 2 === 0 || !i) && <small>{moveNumber(free.base + i + 1)}</small>}{m.san}</button>)}</p>
        <p>{live ? `${standing(live.cp, live.mate)}.${top!.pv[0] ? ` The engine would play ${top!.pv[0]}.` : ''}` : reviewing ? 'The engine is busy with a review.' : 'The engine is looking at it.'}</p>
      </> : current && cls ? <>
        <div className={s.title} style={{ '--cls': classColor(cls) } as React.CSSProperties}><ClassIcon cls={cls} size={31} /><h2>{headline(game.sans[at - 1]!, cls)}</h2><b title="Score after the move">{formatScore(current.after)}</b></div>
        <p>{text}{prefers ? ` A longer look now prefers ${prefers}.` : ''}</p>
        {better && <p className={s.line}>{current.best.line.map((san, i) => <button key={i} type="button" aria-label={`Play the line up to ${san}`} onClick={() => playBest(i + 1)}>{((at + i) % 2 === 1 || !i) && <small>{moveNumber(at + i)}</small>}{san}</button>)}</p>}
        {!better && current.causes[0] && current.causes[0] !== 'other' && <span className={s.cause}>{CAUSE_NAME[current.causes[0]]}</span>}
      </> : <>
        <h2>{at ? label : 'Starting position'}</h2>
        <p>{review ? (at ? `${standing(review.evals[at]!, review.mates?.[at])}.` : 'Press Next to go through the game, or play a move of your own on the board.')
          : 'This game has no review yet. You can already step through it and try moves of your own.'}</p>
      </>}
      </CoachSays>

      <section className={s.rest}>
        <EngineLines state={engine} limit={limit} firstPly={(free ? free.base + free.at : stand) + 1} on={(lines || !!free) && !retry} busy={reviewing} onPoint={setPoint} onStep={stepInto}
          onToggle={() => { setLines(!lines); try { localStorage.setItem(LINES_KEY, lines ? 'off' : 'on'); } catch { /* Only for this visit then. */ } }} />
        <div className={s.threat}>
          <Button size="sm" aria-pressed={threatOn} disabled={!!retry || reviewing || (inCheck && !threatOn)} onClick={() => setThreat(!threatOn)}>{threatOn ? 'Hide threat' : 'Show threat'}</Button>
          <span role="status">{threatState === 'thinking' ? 'Looking for it' : threatState === 'none' ? 'No threat in this position.' : threat ? `${sideName(turn === 'white' ? 'black' : 'white')} would play ${threat.san}, ${threat.mate ? `mate in ${Math.abs(threat.mate)}` : formatScore(threat.cp)}` : ''}</span>
        </div>
        {review && <Graph evals={review.evals} classes={game.ucis.map((_, i) => classes.get(i + 1))} at={stand} onJump={jump} />}
        {book?.left && <p className={s.book}><button type="button" onClick={() => jump(book.left!.ply)}>{departure(book)}</button>{book.left.ply === at && <> Your repertoire has {book.left.expected.join(' or ')}.</>}</p>}
        <MoveList sans={game.sans} classes={classes} at={at} jump={jump} />
      </section>
    </div>
    {sharing && <Share game={game} review={review} fen={fen} at={at} onClose={() => setSharing(false)} />}
  </div>;
}
