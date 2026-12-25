import { ArrowRight, Lightbulb, RotateCcw, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { analyseOnce } from '@/analysis';
import { Board, playSound } from '@/board';
import { CoachSays, type Moment, type Mood } from '@/coaches';
import { play, turnOf, type Played } from '@/domain/chess';
import { judgeEnding, judgeScore, useEndgames, type Endgame, type Verdict } from '@/endgames';
import { ScoreSheet, squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { Button, ButtonLink } from '@/ui';
import lesson from '@/pages/practice/practice.module.css';
import s from './endgames.module.css';

/** Full strength. The engine's one look at the position gives both its reply and the score that judges the learner's move. */
const SEARCH = { depth: 22, multipv: 1 };
const REPLY_MS = 300;

/** One position, played out against Stockfish until the goal is reached or lost. */
export function PlayEndgame({ endgame: e, next }: { endgame: Endgame; next?: string }) {
  const coordinates = useStore((st) => st.settings.coordinates);
  const [moves, setMoves] = useState<Played[]>([]);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [hint, setHint] = useState<{ fen: string; uci: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const after = useRef<HTMLDivElement>(null);

  const last = moves.at(-1);
  const fen = last?.fen ?? e.fen;
  const ourTurn = turnOf(fen) === e.color;
  const ending = useMemo(() => judgeEnding(e, [e.fen, ...moves.map((m) => m.fen)]), [e, moves]);
  const result = ending ?? verdict;

  const push = (p: Played) => {
    playSound(p.san.includes('+') || p.san.includes('#') ? 'check' : p.san.includes('x') ? 'capture' : 'move');
    setHint(null);
    setMoves((m) => [...m, p]);
  };
  const backTo = (length: number) => { setMoves(moves.slice(0, length)); setVerdict(null); setHint(null); setFailed(false); };
  /** To before the learner's last move, whether or not it was answered. */
  const takeBack = () => backTo(Math.max(0, moves.length - (moves.length % 2 ? 1 : 2)));

  useEffect(() => {
    if (ourTurn || result || failed || !last) return;
    const stop = new AbortController();
    const wait = new Promise((r) => { setTimeout(r, REPLY_MS); });
    Promise.all([analyseOnce(fen, { ...SEARCH, signal: stop.signal }), wait]).then(([[line]]) => {
      if (stop.signal.aborted) return;
      const reply = line && play(fen, line.uci[0] ?? '');
      if (!reply) return setFailed(true);
      const says = judgeScore(e, fen, line, last.san, (moves.length + 1) / 2);
      if (says) setVerdict(says); else push(reply);
    }).catch(() => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
  }, [fen, ourTurn, result, failed, e]); // eslint-disable-line

  useEffect(() => {
    if (!result) return;
    if (result.solved) useEndgames.getState().finish(e.id);
    playSound(result.solved ? 'good' : 'bad');
    after.current?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true });
  }, [result, e.id]);

  const help = () => {
    analyseOnce(fen, SEARCH).then(([line]) => { if (line?.uci[0]) setHint({ fen, uci: line.uci[0] }); }, () => setFailed(true));
  };
  const hinted = hint?.fen === fen ? squaresOf(hint.uci) : null;

  const key = `${e.id} ${moves.length}`;
  const mood: Mood = result ? (result.solved ? 'finished' : 'blunder') : ourTurn && !failed ? 'calm' : 'thinking';
  const moment: Moment | undefined = result ? { situation: !result.solved ? 'wrong' : e.goal === 'win' ? 'won' : 'drawn', key }
    : hinted ? { situation: 'hint', key } : undefined;

  return (
    <div className={lesson.trainer}>
      <div className={lesson.boardCol}>
        <Board fen={fen} orientation={e.color} coordinates={coordinates} lastMove={last ? squaresOf(last.uci) : null} label="Endgame board"
          movable={ourTurn && !result ? e.color : null} onMove={(uci) => { const p = play(fen, uci); if (p) push(p); }}
          shapes={hinted ? { arrows: [{ ...hinted, tone: 'good' }], marks: [] } : moves.length ? undefined : e.shapes} />
      </div>
      <section className={lesson.panel} aria-label="Endgame">
        <header className={lesson.match}>
          <p><Link to="/endgames" className={s.back}>All endgames</Link></p>
          <h1>{e.name}</h1>
          <p>You play {sideName(e.color)}. {e.goal === 'win' ? 'Win this position.' : 'Hold the draw.'}</p>
        </header>
        <div className={`${lesson.coach} ${s.coach}`} aria-live="polite" data-tone={result && !result.solved ? 'bad' : undefined}>
          <CoachSays small mood={mood} moment={moment} bubble={lesson.says}>
            {result ? <><h2 data-solved={result.solved || undefined}>{result.title}</h2><p>{result.text}</p></>
              : failed ? <><h2>Stockfish didn’t answer</h2><p>The engine could not be reached. Your moves are still here.</p></>
                : <><h2>{ourTurn ? 'Your move' : 'Stockfish is thinking'}</h2><p>{e.idea}</p></>}
          </CoachSays>
          {result ? (
            <div ref={after} className={lesson.row}>
              {result.solved ? <>
                {next ? <ButtonLink to={next} variant="primary">Next endgame<ArrowRight size={16} aria-hidden="true" /></ButtonLink>
                  : <ButtonLink to="/endgames" variant="primary">All endgames</ButtonLink>}
                <Button onClick={() => backTo(0)}>Play again</Button>
              </> : <>
                <Button variant="primary" onClick={takeBack}><Undo2 size={16} aria-hidden="true" />Take back</Button>
                <Button onClick={() => backTo(0)}>Start again</Button>
              </>}
            </div>
          ) : failed && <Button variant="primary" onClick={() => setFailed(false)}>Try again</Button>}
        </div>
        <div className={`${lesson.score} ${s.sheet}`}><ScoreSheet sans={moves.map((m) => m.san)} firstPly={e.color === 'white' ? 1 : 2} at={moves.length} /></div>
        <div className={`${lesson.row} ${s.tools}`}>
          <Button variant="ghost" size="sm" onClick={help} disabled={!ourTurn || !!result}><Lightbulb size={13.5} aria-hidden="true" />Hint</Button>
          <Button variant="ghost" size="sm" onClick={takeBack} disabled={!moves.length || !!result}><Undo2 size={13.5} aria-hidden="true" />Take back</Button>
          <Button variant="ghost" size="sm" onClick={() => backTo(0)} disabled={!moves.length || !!result}><RotateCcw size={13.5} aria-hidden="true" />Restart</Button>
        </div>
      </section>
    </div>
  );
}
