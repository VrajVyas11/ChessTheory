import { useEffect, useMemo, useReducer } from 'react';
import { analyseOnce } from '@/analysis';
import { playSound } from '@/board';
import { play, playLine, START_FEN, type Played } from '@/domain/chess';
import type { Color, Shapes } from '@/domain/types';
import { compareMoves, type ModelGame, type ModelResult, type Verdict } from '@/modelgames';
import { squaresOf } from '@/shared';

const REPLY_MS = 480, DEPTH = 14, ENGINE_MS = 15_000;
const NONE: Shapes = { arrows: [], marks: [] };
const sound = (p: Played) => playSound(p.san.includes('+') || p.san.includes('#') ? 'check' : p.san.includes('x') ? 'capture' : 'move');

/** One move to find, and what became of it. */
export interface Guess {
  /** Moves on the board before it. */
  at: number;
  /** 'found' is the move of the game, 'helped' the same after a hint, 'other' a move nobody could judge. */
  kind: 'found' | 'helped' | 'skipped' | 'other' | Verdict['kind'];
  tried?: Played;
  verdict?: Verdict;
}

interface State {
  /** Moves on the board. */
  at: number;
  /** 'reply' is the opponent's turn, 'checking' the engine's, 'told' shows the move of the game after another guess. */
  phase: 'play' | 'checking' | 'told' | 'reply' | 'over';
  hint: boolean;
  tried: Played | null;
  guesses: Guess[];
  engine: boolean;
  /** An earlier position, while the user looks back. */
  look: number | null;
}
type Action = { do: 'guess'; tried: Played; right: boolean } | { do: 'judged'; verdict: Verdict | null } | { do: 'hint' | 'skip' | 'continue' | 'reply' | 'engineOff' } | { do: 'look'; at: number };

export function resultOfGuesses(guesses: readonly Guess[], of: number): ModelResult {
  const count = (kind: Guess['kind']) => guesses.filter((g) => g.kind === kind).length;
  return { found: count('found'), good: count('good'), of };
}

const reducer = (length: number) => (s: State, a: Action): State => {
  const step = (now: State): State => ({ ...now, at: now.at + 1, tried: null, hint: false, look: null, phase: now.at + 1 >= length ? 'over' : now.phase === 'reply' ? 'play' : 'reply' });
  const note = (guess: Omit<Guess, 'at'>): Guess[] => [...s.guesses, { at: s.at, ...guess }];
  if (a.do === 'look') return { ...s, look: a.at >= s.at ? null : Math.max(0, a.at) };
  if (a.do === 'engineOff') return s.phase === 'checking' ? { ...s, engine: false, phase: 'told', guesses: note({ kind: 'other', tried: s.tried! }) } : { ...s, engine: false };
  if (a.do === 'judged' && s.phase === 'checking') return { ...s, phase: 'told', guesses: note({ kind: a.verdict?.kind ?? 'other', tried: s.tried!, verdict: a.verdict ?? undefined }) };
  if (a.do === 'continue' && s.phase === 'told') return step(s);
  if (a.do === 'reply' && s.phase === 'reply') return step(s);
  if (s.phase !== 'play' || s.look !== null) return s;
  if (a.do === 'hint') return { ...s, hint: true };
  if (a.do === 'skip') return step({ ...s, guesses: note({ kind: 'skipped' }) });
  if (a.do === 'guess') {
    if (a.right) return step({ ...s, guesses: note({ kind: s.hint ? 'helped' : 'found', tried: a.tried }) });
    return s.engine ? { ...s, tried: a.tried, phase: 'checking' } : { ...s, tried: a.tried, phase: 'told', guesses: note({ kind: 'other', tried: a.tried }) };
  }
  return s;
};

/** Plays through a game: the opponent's moves come by themselves, the winner's are guessed. */
export function useGuessing(game: ModelGame, color: Color) {
  const line = useMemo(() => playLine(START_FEN, game.moves), [game]);
  const [s, send] = useReducer(reducer(line.length), { at: game.start, phase: 'play', hint: false, tried: null, guesses: [], engine: true, look: null });
  const { at, phase, tried, look, engine } = s;
  const fenAt = (n: number) => (n ? line[n - 1]!.fen : START_FEN);
  const real = line[at];

  useEffect(() => {
    if (phase !== 'reply') return;
    const t = setTimeout(() => { sound(line[at]!); send({ do: 'reply' }); }, REPLY_MS);
    return () => clearTimeout(t);
  }, [phase, at, line]);

  // The move of the game is looked at while the user still thinks, so that the answer comes at once.
  useEffect(() => {
    if (phase !== 'play' || !engine) return;
    const control = new AbortController();
    analyseOnce(line[at]!.fen, { depth: DEPTH, multipv: 1, signal: control.signal })
      .catch(() => { if (!control.signal.aborted) send({ do: 'engineOff' }); });
    return () => control.abort();
  }, [phase, at, line, engine]);

  useEffect(() => {
    if (phase !== 'checking' || !tried) return;
    const control = new AbortController();
    const off = () => { if (!control.signal.aborted) { send({ do: 'engineOff' }); control.abort(); } };
    const t = setTimeout(off, ENGINE_MS);
    const ask = async (fen: string) => ({ fen, line: (await analyseOnce(fen, { depth: DEPTH, multipv: 1, signal: control.signal }))[0]! });
    void (async () => {
      const [ours, theirs] = [await ask(tried.fen), await ask(line[at]!.fen)];
      if (control.signal.aborted) return;
      const verdict = compareMoves(at > 1 ? line[at - 2]!.fen : START_FEN, ours, theirs);
      playSound(verdict.kind === 'good' ? 'good' : 'bad');
      send({ do: 'judged', verdict });
    })().catch(off);
    return () => { clearTimeout(t); control.abort(); };
  }, [phase, tried, at, line]);

  const guess = (uci: string) => {
    if (phase !== 'play' || look !== null) return;
    const made = play(fenAt(at), uci);
    if (!made) return;
    const right = made.uci === real!.uci;
    if (right) playSound('good'); else if (!engine) playSound('bad');
    send({ do: 'guess', tried: made, right });
  };

  const shown = look ?? at;
  const last = phase === 'checking' && look === null ? tried : line[shown - 1];
  const next = real && squaresOf(real.uci)!;
  const shapes: Shapes = look !== null || !next ? NONE
    : phase === 'told' ? { marks: [], arrows: [{ ...next, tone: 'good' }, ...(tried ? [{ ...squaresOf(tried.uci)!, tone: 'user' as const }] : [])] }
      : phase === 'play' && s.hint ? { arrows: [], marks: [{ square: next.from, tone: 'good' }] } : NONE;
  const latest = s.guesses[s.guesses.length - 1];
  return {
    at, phase, tried, guesses: s.guesses, engine, hinted: s.hint, lookingBack: look !== null, id: game.id, line, real, latest, shown,
    /** Moves of the winner from the start of the guessing on. */
    of: Math.ceil((line.length - game.start) / 2),
    board: {
      fen: phase === 'checking' && look === null ? tried!.fen : fenAt(shown), lastMove: last ? squaresOf(last.uci) : null, shapes,
      movable: phase === 'play' && look === null ? color : null,
      feedback: look === null && phase === 'reply' && (latest?.kind === 'found' || latest?.kind === 'helped') ? { square: line[at - 1]!.uci.slice(2, 4), tone: 'good' as const } : null,
    },
    guess,
    hint: () => send({ do: 'hint' }),
    skip: () => { if (phase === 'play' && look === null) sound(real!); send({ do: 'skip' }); },
    goOn: () => { sound(real!); send({ do: 'continue' }); },
    look: (n: number) => send({ do: 'look', at: n }),
  };
}
