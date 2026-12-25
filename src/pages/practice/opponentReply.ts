import { analyseOnce, engineMove, queryDatabase } from '@/analysis';
import { destinations, isPromotion, play, type Played } from '@/domain/chess';
import type { RepNode, Repertoire } from '@/domain/types';
import { drawMove, ENOUGH_GAMES, sourceOf, type Opponent } from '@/ratings';
import { pickReply } from '@/train';

const PEOPLE_MS = 4000;
const ENGINE_MS = 25_000;

/** Where the opponent's opening moves come from. It only goes on: once there are too few games, or no answer, nobody is asked again. */
export type Source = 'people' | 'few' | 'down';

interface Question {
  rep: Repertoire;
  fen: string;
  /** The repertoire's replies here, empty outside it. */
  book: RepNode[];
  /** Keeps to those replies, so that the game gets to the opening. */
  steer: boolean;
  foe: Opponent;
  source: Source;
  signal: AbortSignal;
}

/** Rejects when an answer takes too long, so that a game never waits for ever. */
export function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('No answer in time')), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** The opponent's move: what people of its rating play, then Stockfish. Rejects only when Stockfish doesn't answer. */
export async function opponentReply({ rep, fen, book, steer, foe, source, signal }: Question): Promise<{ move: Played; source: Source }> {
  if (source === 'people') {
    // Without this the request would go on after the game has stopped waiting for it.
    const stop = new AbortController();
    const abort = () => stop.abort();
    signal.addEventListener('abort', abort, { once: true });
    try {
      const db = await within(PEOPLE_MS, queryDatabase(fen, sourceOf(foe), stop.signal));
      const enough = db.total >= ENOUGH_GAMES;
      const chosen = enough ? drawMove(steer ? db.moves.filter((m) => book.some((n) => n.uci === m.uci)) : db.moves) : null;
      const move = chosen && play(fen, chosen.uci);
      if (move) return { move, source };
      if (!enough) source = 'few';
    } catch {
      stop.abort();
      source = 'down';
    } finally {
      signal.removeEventListener('abort', abort);
    }
  }
  if (book.length && (steer || source === 'down')) {
    const reply = pickReply(rep, book[0]!.parentId!, (n) => book.includes(n));
    const move = reply && play(fen, reply.uci);
    if (move) return { move, source };
  }
  const uci = Math.random() < foe.slips ? anyMove(fen) : await within(ENGINE_MS, engineMove(fen, foe));
  const move = uci && play(fen, uci);
  if (!move) throw new Error('Stockfish gave no move');
  return { move, source };
}

function anyMove(fen: string): string | null {
  const all = [...destinations(fen)].flatMap(([from, list]) => list.map((to) => ({ from, to })));
  const m = all[Math.floor(Math.random() * all.length)];
  return m ? `${m.from}${m.to}${isPromotion(fen, m.from, m.to) ? 'q' : ''}` : null;
}

/** Stockfish's score for the side with this colour, in centipawns. */
export async function judgePosition(fen: string, white: boolean, signal: AbortSignal): Promise<number> {
  const [best] = await within(ENGINE_MS, analyseOnce(fen, { depth: 16, multipv: 1, signal }));
  if (!best) throw new Error('Stockfish gave no score');
  return white ? best.cp : -best.cp;
}
