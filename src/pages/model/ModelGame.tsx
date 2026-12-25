import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, ExternalLink, Lightbulb, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { Board } from '@/board';
import { CoachSays, type Moment, type Mood } from '@/coaches';
import { CATALOGUE, type ShippedOpening } from '@/content';
import { moveNumber } from '@/domain/chess';
import { explainMove } from '@/domain/explain';
import { gameKey, loadModelGames, resultOf, useModelGames, type ModelGame as Game } from '@/modelgames';
import { ScoreSheet } from '@/shared';
import { sideName, useStore } from '@/store';
import { Button, ButtonLink, cx, Empty, IconButton } from '@/ui';
import { resultOfGuesses, useGuessing, type Guess } from './useGuessing';
import lesson from '@/pages/practice/practice.module.css';
import s from './model.module.css';

const PIECES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Guess the move: a master game, played through on the winner's side. */
export default function ModelGame() {
  const { opening: id, game: gameId } = useParams();
  const opening = CATALOGUE.find((o) => o.id === id);
  const [games, setGames] = useState<{ of: string; list: Game[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => { void useModelGames.getState().hydrate(); }, []);
  useEffect(() => {
    if (!id || failed) return;
    let gone = false;
    loadModelGames(id).then((list) => { if (!gone) setGames({ of: id, list }); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [id, failed]);

  if (failed) return <Empty title="The game didn't load" action={<Button variant="primary" onClick={() => setFailed(false)}>Try again</Button>}>Check your connection.</Empty>;
  if (opening && games?.of !== id) return <p className={s.loading} role="status">Loading the game…</p>;
  const at = games?.list.findIndex((g) => g.id === gameId) ?? -1;
  if (!opening || !games || at < 0) return <Empty title="This game doesn't exist" action={<ButtonLink to="/model" variant="primary">See all master games</ButtonLink>} />;
  const next = games.list.length > 1 ? games.list[(at + 1) % games.list.length] : undefined;
  return <Play key={`${opening.id}/${gameId}/${turn}`} opening={opening} game={games.list[at]!} next={next} replay={() => setTurn((n) => n + 1)} />;
}

function Play({ opening, game, next, replay }: { opening: ShippedOpening; game: Game; next?: Game; replay: () => void }) {
  const { color } = opening;
  const coordinates = useStore((st) => st.settings.coordinates);
  const t = useGuessing(game, color);
  const [winner, loser] = color === 'white' ? [game.white, game.black] : [game.black, game.white];
  const board = useRef<HTMLDivElement>(null);
  const over = t.phase === 'over';
  const back = t.lookingBack && !over;
  const result = useMemo(() => resultOfGuesses(t.guesses, t.of), [t.guesses, t.of]);
  const key = gameKey(opening.id, game.id);
  const best = useModelGames((st) => st.best[key]);
  useEffect(() => { if (over) useModelGames.getState().finish(key, result); }, [over, key, result]);
  const { mood, moment } = feelings(t, `${opening.id}/${game.id}`, back, result.of ? result.found / result.of : 0);
  const goOn = () => { board.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true }); t.goOn(); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const on = (selector: string) => !!(e.target as HTMLElement).closest?.(selector);
      if (e.ctrlKey || e.metaKey || e.altKey || on('input, textarea, [role="combobox"], [role="listbox"]')) return;
      if (e.key.toLowerCase() === 'h') t.hint();
      if (!on('[role="grid"]') && e.key === 'ArrowLeft') t.look(t.shown - 1);
      if (!on('[role="grid"]') && e.key === 'ArrowRight') t.look(t.shown + 1);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const label = (n: number) => `${moveNumber(n)}${t.line[n - 1]!.san}`;
  const tally = `${result.found} of ${t.guesses.length} found so far.`;
  return (
    <div className={lesson.trainer}>
      <div ref={board} className={lesson.boardCol}>
        <Board {...t.board} orientation={color} coordinates={coordinates} onMove={t.guess} label="Master game" />
      </div>
      <section className={lesson.panel} aria-label="Guess the move">
        <header className={lesson.match}>
          <p>{[opening.name, game.event, game.year].filter(Boolean).join(' · ')}</p>
          <h1>{game.white} v {game.black}</h1>
        </header>
        <div className={cx(lesson.coach, s.coach)} data-end={over || undefined} aria-live="polite">
          <CoachSays small mood={mood} moment={moment} bubble={lesson.says}>
            {over ? <FinishWords result={result} best={best} winner={winner} loser={loser} color={color} />
              : back ? <><h2>{t.shown ? `After ${label(t.shown)}` : 'The start of the game'}</h2><p>You are looking at an earlier position.</p></>
                : t.phase === 'checking' ? <><h2>You played {t.tried!.san}</h2><p>Stockfish compares it with the move of the game.</p></>
                  : t.phase === 'told' ? <ToldWords t={t} guess={t.latest!} winner={winner} />
                    : <AskWords t={t} color={color} winner={winner} tally={tally} />}
          </CoachSays>
          {over ? <Finish t={t} opening={opening} next={next} replay={replay} />
            : back ? <Button variant="primary" onClick={() => t.look(t.at)}>Back to the game</Button>
              : t.phase === 'told' ? <Button variant="primary" size="lg" autoFocus onClick={goOn}>Go on<ArrowRight size={16} aria-hidden="true" /></Button>
                : t.phase !== 'checking' && <Ask t={t} />}
        </div>
        <div className={cx(lesson.score, s.sheet)}>
          <ScoreSheet sans={t.line.slice(0, t.at).map((p) => p.san)} at={t.shown} showAhead onPick={t.look} />
          <div className={s.steps}>
            <IconButton label="Previous move" onClick={() => t.look(t.shown - 1)} disabled={t.shown === 0}><ChevronLeft size={18} /></IconButton>
            <IconButton label="Next move" onClick={() => t.look(t.shown + 1)} disabled={t.shown === t.at}><ChevronRight size={18} /></IconButton>
          </div>
        </div>
        <div className={`${lesson.row} ${lesson.gameTools}`}>
          <ButtonLink variant="ghost" size="sm" to={`/openings/${opening.id}`}><ArrowLeft size={13.5} />Back to the opening</ButtonLink>
          <IconButton size="sm" label="Start over" onClick={replay} disabled={t.guesses.length === 0}><RotateCcw size={13.5} /></IconButton>
        </div>
      </section>
    </div>
  );
}

type Guessing = ReturnType<typeof useGuessing>;

function AskWords({ t, color, winner, tally }: { t: Guessing; color: ShippedOpening['color']; winner: string; tally: string }) {
  const { latest } = t;
  const played = latest && (latest.kind === 'found' || latest.kind === 'helped');
  const reply = t.phase === 'reply';
  const piece = t.real && PIECES[t.real.move.piece];
  return <>
    <h2 className={s.turn}><i data-side={color} />{reply && played ? 'That was the move' : reply ? 'The game goes on' : `${sideName(color)} to move`}</h2>
    <p>{t.hinted && t.real ? `Move the ${piece} on ${t.real.uci.slice(0, 2)}. With a hint, the move doesn't count as found.`
      : latest ? tally : `Find the moves of ${winner}. The other side plays by itself.`}</p>
  </>;
}

function Ask({ t }: { t: Guessing }) {
  const reply = t.phase === 'reply';
  return <>
    <div className={lesson.row}>
      <Button onClick={t.hint} disabled={reply || t.hinted} title="Shortcut: H"><Lightbulb size={16} aria-hidden="true" />Hint</Button>
      <Button variant="ghost" onClick={t.skip} disabled={reply}>Skip this move</Button>
    </div>
    {!t.engine && <p className={s.small}>Stockfish isn't available, so only the exact moves of the game count.</p>}
  </>;
}

const MOODS: Partial<Record<Guess['kind'], Mood>> = { found: 'great', helped: 'pleased', good: 'pleased', weaker: 'inaccuracy', bad: 'mistake' };
/** How the coach takes it, and what the voice talks about. */
function feelings(t: Guessing, id: string, back: boolean, share: number): { mood: Mood; moment?: Moment | null } {
  const key = `${id} ${t.guesses.length} ${t.phase}`;
  if (t.phase === 'over') return { mood: 'finished', moment: { situation: share === 1 ? 'clean' : share >= .5 ? 'accuracy-high' : share >= .25 ? 'accuracy-middle' : 'misses', key } };
  if (back) return { mood: 'book' };
  if (t.phase === 'checking') return { mood: 'thinking' };
  if (t.phase === 'play') return { mood: 'thinking', moment: t.hinted ? { situation: 'hint', key } : t.guesses.length ? undefined : { situation: 'start', key } };
  const kind = t.latest?.kind;
  const mood = (kind && MOODS[kind]) ?? 'calm';
  if (t.phase === 'told') return { mood, moment: kind === 'weaker' || kind === 'bad' ? { situation: 'wrong', key } : kind === 'good' ? { situation: 'my-excellent', key } : null };
  return { mood, moment: kind === 'found' ? { situation: 'right', key } : undefined };
}

const pawnsOf = (guess: Guess): string => (guess.verdict?.pawns ? `about ${guess.verdict.pawns.toFixed(1)} pawns` : '');
const VERDICT: Record<string, string> = { good: 'is as good', weaker: 'is a little weaker', bad: 'is clearly weaker', material: 'loses material', mate: 'allows mate', other: 'was not the move' };
const verdictOf = (g: Guess): string => VERDICT[g.verdict?.why ?? g.kind] ?? VERDICT.other!;

function ToldWords({ t, guess, winner }: { t: Guessing; guess: Guess; winner: string }) {
  const fen = t.board.fen;
  // The first sentence is enough here: what the move does.
  const why = useMemo(() => explainMove(fen, t.real!.uci)?.points[0]?.match(/^.*?\.(?= |$)/)?.[0], [fen, t.real]);
  const cost = guess.kind === 'good' ? '' : pawnsOf(guess);
  return <>
    <h2 data-tone={guess.kind}>{guess.tried!.san} {verdictOf(guess)}</h2>
    {cost && <p>It costs {cost}.</p>}
    <p>{winner} played <strong>{moveNumber(guess.at + 1)}{t.real!.san}</strong>. {why}</p>
    {guess.kind === 'other' && <p className={s.small}>Stockfish isn't available, so your move can't be compared.</p>}
  </>;
}

function FinishWords({ result, best, winner, loser, color }: { result: ReturnType<typeof resultOfGuesses>; best?: { found: number; of: number }; winner: string; loser: string; color: ShippedOpening['color'] }) {
  const others = result.good === 1 ? 'Another move of yours was as good.' : result.good > 1 ? `${result.good} of your other moves were as good.` : '';
  return <>
    <h2>You found {result.found} of {result.of} moves</h2>
    <p>{others} {winner} won against {loser}, {resultOf(color)}.{best && best.found > result.found && ` Your best is ${best.found} of ${best.of}.`}</p>
  </>;
}

function Finish({ t, opening, next, replay }: { t: Guessing; opening: ShippedOpening; next?: Game; replay: () => void }) {
  const primary = useRef<HTMLDivElement>(null);
  useEffect(() => { primary.current?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true }); }, []);
  const costly = t.guesses.filter((g) => g.kind === 'weaker' || g.kind === 'bad').sort((a, b) => b.verdict!.loss - a.verdict!.loss).slice(0, 3);
  return <>
    <div ref={primary} className={lesson.row}>
      {next && <ButtonLink variant="primary" to={`/model/${opening.id}/${next.id}`}>Next game<ArrowRight size={16} aria-hidden="true" /></ButtonLink>}
      <Button variant={next ? 'default' : 'primary'} onClick={replay}><RotateCcw size={15} aria-hidden="true" />Replay</Button>
    </div>
    {costly.length > 0 && <div className={s.moments}>
      <h3>What cost you most</h3>
      <ul>{costly.map((g) => <li key={g.at}><button type="button" onClick={() => t.look(g.at)}>
        <strong>{moveNumber(g.at + 1)}{t.line[g.at]!.san}</strong><span>{g.tried!.san} {verdictOf(g)}{pawnsOf(g) && `, ${pawnsOf(g)}`}</span>
      </button></li>)}</ul>
    </div>}
    <SourceLink id={t.id} />
  </>;
}

const SourceLink = ({ id }: { id: string }) => (
  <a className={s.source} href={`https://lichess.org/import/master/${id}/white`} target="_blank" rel="noreferrer">See the game on Lichess<ExternalLink size={13.5} aria-hidden="true" /></a>
);
