import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Photo, type PhotoName } from '@/art';
import { isMistake, reviewSeconds, useGames, type Game, type GameFilter, type GameReview, type MoveReview, type BookCheck } from '@/games';
import { moveNumber } from '@/domain/chess';
import { useStore } from '@/store';
import { Button, Segmented, Select } from '@/ui';
import s from './games.module.css';

export const gameUrl = (id: string, ply?: number) => '/games/' + encodeURIComponent(id) + (ply !== undefined ? '?ply=' + ply : '');
export const drillUrl = (id: string, ply: number) => '/games/practice?game=' + encodeURIComponent(id) + '&ply=' + ply;
export const countGames = (n: number) => n + (n === 1 ? ' game' : ' games');
export const percent = (n: number) => Math.round(n) + '%';
export const date = (time: number) => new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
/** The time for something that happened today, and the day for anything before. */
export const when = (time: number) => (new Date(time).toDateString() === new Date().toDateString()
  ? new Date(time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : date(time));
/** Brings in new games when the page opens, and when the user comes back to it after playing. */
export function useFreshGames() {
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') void useGames.getState().freshen(); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
}
export const mistake = (m: MoveReview) => isMistake(m.judgement);
export function biggest(review?: GameReview) {
  return review?.moves.filter(mistake).sort((a,b) => b.loss - a.loss)[0];
}
/** Both players by colour, whoever the game belongs to. */
export function playersOf(game: Game) {
  const over = game.ending !== 'unfinished';
  const me = { ...game.me, won: game.result === 'win' };
  const them = { ...game.opponent, won: game.result === 'loss' };
  const [white, black] = game.color === 'white' ? [me, them] : [them, me];
  return { white, black, score: !over ? '*' : game.result === 'draw' ? '½–½' : white.won ? '1–0' : '0–1' };
}
/** "White won by checkmate" */
export function resultLine(game: Game): string {
  const { white } = playersOf(game);
  if (game.ending === 'unfinished') return 'No result';
  if (game.result === 'draw') return game.ending === 'a draw' ? 'Draw' : `Draw by ${game.ending}`;
  return `${white.won ? 'White' : 'Black'} won ${game.ending === 'time' ? 'on time' : `by ${game.ending}`}`;
}
export function departure(book: BookCheck | null) {
  if (!book) return 'No repertoire for this side';
  if (!book.left) return 'Followed the repertoire';
  const { by, ply, played } = book.left;
  return (by === 'you' ? 'You left with ' : 'Opponent left with ') + moveNumber(ply) + played;
}

const choices = {
  site: { label: 'All sites', items: [['chesscom','Chess.com'], ['lichess','Lichess'], ['pgn','PGN']] },
  color: { label: 'Both sides', items: [['white','White'], ['black','Black']] },
  speed: { label: 'All speeds', items: [['bullet','Bullet'], ['blitz','Blitz'], ['rapid','Rapid'], ['classical','Classical'], ['daily','Daily']] },
  days: { label: 'All time', items: [['7','Last 7 days'], ['30','Last 30 days'], ['90','Last 90 days'], ['365','Last year']] },
  rated: { label: 'Rated or not', items: [['yes','Rated'], ['no','Not rated']] },
} as const;

/** Only for the list of games. Insights compares results itself. */
const more = {
  result: { label: 'All results', items: [['loss','Lost'], ['win','Won'], ['draw','Drawn']] },
  reviewed: { label: 'Any status', items: [['no','Not reviewed'], ['yes','Reviewed']] },
} as const;
const sorts = [['', 'Newest first'], ['oldest', 'Oldest first'], ['rating', 'Strongest opponent'], ['accuracy', 'Lowest accuracy'], ['longest', 'Longest games']] as const;
export type Sort = typeof sorts[number][0];

const readChoice = (params: URLSearchParams, key: keyof GameFilter): string | null => choices[key].items.map(([v]) => v as string).find(v => v === params.get(key)) ?? null;
export function readFilter(params: URLSearchParams): GameFilter {
  const read = (key: keyof GameFilter) => readChoice(params, key);
  const rated = read('rated');
  return { site: read('site'), color: read('color'), speed: read('speed'), days: Number(read('days')) || null, rated: rated && rated === 'yes' } as GameFilter;
}
/** An address inside the app with the filters that are set now. */
export function keepFilter(to: string, params: URLSearchParams): string {
  const [path, own] = to.split('?') as [string, string?];
  const next = new URLSearchParams(own);
  for (const key of Object.keys(choices) as (keyof GameFilter)[]) {
    const value = readChoice(params, key);
    if (value) next.set(key, value);
  }
  return next.size ? `${path}?${next}` : path;
}

export function useFilters(list = false) {
  const [params, change] = useSearchParams();
  const filter = useMemo(() => readFilter(params), [params]);
  const result = more.result.items.find(([v]) => v === params.get('result'))?.[0] ?? null;
  const reviewed = more.reviewed.items.find(([v]) => v === params.get('reviewed'))?.[0] ?? null;
  const sort: Sort = sorts.find(([v]) => v === params.get('sort'))?.[0] ?? '';
  const put = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    change(next, { replace: true });
  };
  const now: Record<string, string | null> = { ...Object.fromEntries((Object.keys(choices) as (keyof GameFilter)[]).map(key => [key, readChoice(params, key)])), result, reviewed };
  const shown = Object.entries(list ? { ...choices, ...more } : choices);
  const fields = shown.map(([key, choice]) => (
    <Select<string> key={key} label={choice.label} value={now[key] ?? ''}
      options={[{ value: '', label: choice.label }, ...choice.items.map(([value, label]) => ({ value, label }))]}
      onChange={value => put(key, value)} />
  ));
  return { filter, result, reviewed, sort,
    sorter: <Select<string> label="Order" value={sort} options={sorts.map(([value, label]) => ({ value, label }))} onChange={value => put('sort', value)} />,
    fields: <div className={s.filters}>{fields}
      {shown.some(([key]) => now[key]) && <Button size="sm" variant="ghost" onClick={() => change(sort ? { sort } : {})}>Clear filters</Button>}
    </div> };
}

/** Reviewing everything at once can take hours, so it starts with a few. */
const BATCHES = [10, 25, 50, 100];
function duration(seconds: number): string {
  if (seconds < 55) return `${Math.max(5, Math.round(seconds / 5) * 5)} seconds`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return minutes === 1 ? '1 minute' : `${minutes} minutes`;
  const hours = Math.round(minutes / 30) / 2;
  return `${hours} hours`;
}

/** How deep to look, and how long these games will take. */
export function ReviewDepth({ ids }: { ids: string[] }) {
  const games = useGames(st => st.games);
  const depth = useStore(st => st.settings.reviewDepth);
  const update = useStore(st => st.updateSettings);
  const time = useMemo(() => { const want = new Set(ids); return duration(reviewSeconds(games.filter(g => want.has(g.id)), depth === 'fast')); }, [games, ids, depth]);
  return <>
    <Segmented label="Depth of the review" value={depth} onChange={reviewDepth => update({ reviewDepth })} options={[
      { value: 'fast', label: 'Fast', title: 'Finds blunders and most mistakes' }, { value: 'deep', label: 'Thorough', title: 'Looks deeper, takes about three times as long' },
    ]} />
    {!!ids.length && <span className={s.wait}>About {time}</span>}
  </>;
}

/** Starts a review. While one runs, `ReviewBar` shows how far it is and can stop it, and more games join the queue. */
export function AnalysisControl({ ids, primary = false }: { /** In the order they should be reviewed. */ ids: string[]; primary?: boolean }) {
  const waiting = useGames(st => st.waiting);
  const analyse = useGames(st => st.analyse);
  const [size, setSize] = useState(BATCHES[0]!);
  const left = useMemo(() => ids.filter(id => !waiting.includes(id)), [ids, waiting]);
  const batch = useMemo(() => (size ? left.slice(0, size) : left), [left, size]);
  if (!left.length) return null;
  const sizes = BATCHES.filter(n => n < left.length);
  const name = waiting.length ? 'Add' : 'Review';
  return <div className={s.inline}>
    <ReviewDepth ids={batch} />
    {!!sizes.length && <Select label="How many games" value={size && size < left.length ? size : 0} onChange={setSize}
      options={[...sizes.map(n => ({ value: n, label: `First ${n}` })), { value: 0, label: `All ${left.length}` }]} />}
    <Button variant={primary ? 'primary' : 'default'} onClick={() => void analyse(batch)}>{batch.length === 1 ? `${name} game` : `${name} ${batch.length} games`}</Button>
  </div>;
}

export function GameError() {
  const error = useGames(st => st.error);
  return error ? <p className={s.error} role="alert">{error}</p> : null;
}

/** A page with nothing to show yet: what it is for and the one thing to do next. */
export function StartHere({ page, title, photo, action, children }: { /** The page's own heading above the card, if it has one. */ page?: string; title: string; photo: PhotoName; action: ReactNode; children: ReactNode }) {
  const Title = page ? 'h2' : 'h1';
  const card = <section className={s.welcome}>
    <div className={s.photo}><Photo name={photo} eager /></div>
    <div className={s.form}><Title>{title}</Title><p>{children}</p>{action}</div>
  </section>;
  return page ? <div className={s.page}><h1>{page}</h1>{card}</div> : card;
}
