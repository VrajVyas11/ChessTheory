import { memo, useCallback, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { ListChecks, Search, Trash2 } from 'lucide-react';
import { MiniBoard } from '@/board';
import { formatLine } from '@/domain/chess';
import { checkBook, countClasses, fensOf, filterGames, needsNewReview, SITE_NAME, useGames, type Game, type GameReview, type MoveClass } from '@/games';
import { squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { Button, ButtonLink, cx, IconButton, inputClass } from '@/ui';
import { Accounts } from './Accounts';
import { AnyGame } from './AnyGame';
import { ClassIcon } from './ClassIcon';
import { PickBar } from './Pick';
import { ReviewBar, RowProgress } from './ReviewBar';
import { AnalysisControl, biggest, countGames, date, departure, GameError, gameUrl, percent, playersOf, resultLine, useFilters, useFreshGames } from './shared';
import s from './games.module.css';

/** The classes worth showing in a row, where they happened at all. */
const SHOWN: MoveClass[] = ['brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'miss', 'blunder'];

const PAGE = 20;
const NONE: ReadonlySet<string> = new Set();

const GameRow = memo(function GameRow({ game, review, waiting, picked, onPick }: {
  game: Game; review?: GameReview; waiting: boolean; picked: boolean; /** Set while games are being selected. Then a row is a tick box, not a link. */ onPick?: (id: string, range: boolean) => void;
}) {
  const reps = useStore(st => st.repertoires);
  const remove = useGames(st => st.removeGame);
  const book = useMemo(() => (game.foreign ? null : checkBook(game, Object.values(reps))), [game, reps]);
  const key = biggest(review);
  const ply = key ? key.ply - 1 : game.ucis.length;
  const fen = useMemo(() => fensOf(game)[ply], [game, ply]);
  const counts = useMemo(() => review && countClasses(review, game.ucis.length)[game.color], [review, game]);
  const known = game.clock || game.site !== 'pgn' ? `${game.speed[0]!.toUpperCase()}${game.speed.slice(1)} · ` : '';
  const players = playersOf(game);
  const facts = <>
      {fen && <MiniBoard orientation={game.color} fen={fen} lastMove={squaresOf(game.ucis[ply-1] ?? '')} label={key ? 'Before the biggest mistake' : 'Final position'} />}
      <div className={s.opponent}>
        <strong>{game.foreign ? `${players.white.name} vs ${players.black.name}` : <>{game.opponent.name}{game.opponent.rating !== null && ' (' + game.opponent.rating + ')'}</>}</strong>
        <span>{game.foreign ? 'Other players' : sideName(game.color)} · {known}{SITE_NAME[game.site]}</span>
        <span>{game.playedAt ? date(game.playedAt) : 'No date'}</span>
      </div>
      <div className={s.opening}><strong>{game.opening?.name ?? (formatLine(game.sans.slice(0, 4)) || 'Starting position')}</strong>
        <span>{game.foreign ? `${Math.ceil(game.ucis.length / 2)} moves` : departure(book)}</span>
      </div>
      <div className={s.result} data-result={game.foreign ? undefined : game.result}>
        <strong>{game.foreign ? players.score : { win: 'Won', draw: 'Draw', loss: 'Lost' }[game.result]}</strong>
        <span>{game.foreign ? resultLine(game) : game.ending}</span>
      </div>
      <div className={s.accuracy}>
        {waiting ? <RowProgress id={game.id} /> : review && counts ? <>
          <strong>{percent(review.accuracy)} accuracy</strong>
          <span className={s.classes}>{SHOWN.filter(cls => counts[cls]).map(cls => <span key={cls}><ClassIcon cls={cls} size={14} label />{counts[cls]}</span>)}</span>
          {needsNewReview(review) && <span>Older review</span>}
        </> : <span>Not reviewed</span>}
      </div>
  </>;
  if (onPick) return <li className={s.row}>
    <label className={cx(s.tick, picked && s.ticked)}>
      <input type="checkbox" checked={picked} disabled={waiting} onChange={() => undefined} onClick={(e: MouseEvent) => onPick(game.id, e.shiftKey)}
        aria-label={`${game.foreign ? `${players.white.name} vs ${players.black.name}` : game.opponent.name}, ${game.playedAt ? date(game.playedAt) : 'no date'}`} />
      <div className={s.game}>{facts}</div>
    </label>
  </li>;
  return <li className={s.row}>
    <Link className={s.game} to={gameUrl(game.id)}>{facts}</Link>
    {game.foreign && <IconButton size="sm" label={`Remove ${players.white.name} vs ${players.black.name}`} onClick={() => void remove(game.id)}><Trash2 size={14} /></IconButton>}
  </li>;
});

export default function Games() {
  const games = useGames(st => st.games);
  const ready = useGames(st => st.ready);
  const reviews = useGames(st => st.reviews);
  const accounts = useGames(st => st.accounts);
  const waiting = useGames(st => st.waiting);
  const { filter, fields, result, reviewed, sort, sorter } = useFilters(true);
  const [any, setAny] = useState(false);
  useFreshGames();
  const [search, setSearch] = useState('');
  const [whose, setWhose] = useState<'all' | 'mine' | 'others'>('all');
  const foreign = games.some(g => g.foreign);
  const found = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return filterGames(games, filter).filter(g => {
      if (foreign && whose !== 'all' && !!g.foreign !== (whose === 'others')) return false;
      const text = `${g.opponent.name} ${g.foreign ? g.me.name : ''} ${g.opening?.name ?? ''} ${g.opening?.eco ?? ''}`.toLowerCase().replace(/['’]/g, '');
      return words.every(w => text.includes(w.replace(/['’]/g, '')));
    });
  }, [games, filter, search, foreign, whose]);
  const shown = useMemo(() => {
    // Someone else's game was neither won nor lost by the user.
    const list = found.filter(g => (!result || (!g.foreign && g.result === result)) && (!reviewed || !!reviews[g.id] === (reviewed === 'yes')));
    const rank: Record<string, (g: Game) => number> = {
      oldest: g => g.playedAt || Infinity, rating: g => -(g.opponent.rating ?? 0), accuracy: g => reviews[g.id]?.accuracy ?? Infinity, longest: g => -g.ucis.length,
    };
    const by = rank[sort];
    return by ? list.map(g => [by(g), g] as const).sort(([a], [b]) => (a === b ? 0 : a - b)).map(([, g]) => g) : list;
  }, [found, result, reviewed, reviews, sort]);
  const [limit, setLimit] = useState(PAGE);
  const ids = useMemo(() => shown.filter(g => !reviews[g.id]).map(g => g.id), [shown, reviews]);
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const last = useRef<{ id: string; shown: Game[] }>({ id: '', shown });
  last.current.shown = shown;
  const pick = useCallback((id: string, range: boolean) => {
    const { id: from, shown: list } = last.current;
    last.current.id = id;
    setPicked(old => {
      const next = new Set(old);
      const on = !next.has(id);
      const [a, b] = [list.findIndex(g => g.id === from), list.findIndex(g => g.id === id)];
      const these = range && a >= 0 && b >= 0 ? list.slice(Math.min(a, b), Math.max(a, b) + 1).map(g => g.id) : [id];
      these.forEach(x => (on ? next.add(x) : next.delete(x)));
      return next;
    });
  }, []);
  if (!ready) return <p role="status">Loading games…</p>;
  return <div className={s.page}>
    <header className={s.head}>
      <h1>Your games</h1>
      <div className={s.inline}>
        {games.some(g => !g.foreign) && <ButtonLink to="/insights">View insights</ButtonLink>}
        <Button variant={accounts.length ? 'primary' : 'default'} onClick={() => setAny(true)}>Review any game</Button>
      </div>
    </header>
    <GameError />
    <ReviewBar />
    <Accounts />
    {!!games.length ? <section className={s.card}>
      <div className={s.search}>
        <label><Search size={15} aria-hidden="true" /><input type="search" className={inputClass} aria-label="Search by opponent or opening" placeholder="Search by opponent or opening" value={search} onChange={e => { setSearch(e.target.value); setLimit(PAGE); }} /></label>
        {fields}
        {foreign && <div className={s.whose} role="group" aria-label="Whose games">{([['all', 'All games'], ['mine', 'Yours'], ['others', 'Other players']] as const).map(([v, name]) =>
          <Button key={v} size="sm" variant={whose === v ? 'default' : 'ghost'} aria-pressed={whose === v} onClick={() => setWhose(v)}>{name}</Button>)}</div>}
      </div>
      <div className={s.head}>
        <h2>{countGames(shown.length)}</h2>
        <div className={s.inline}>{sorter}
          {!picked && !!shown.length && <Button onClick={() => { last.current.id = ''; setPicked(NONE); }}><ListChecks size={15} aria-hidden="true" />Select games</Button>}
        </div>
      </div>
      {picked ? <PickBar games={shown} picked={picked} onPick={list => setPicked(new Set(list))} onClose={() => setPicked(null)} />
        : !!ids.length && <div className={s.batch}><AnalysisControl ids={ids} primary /></div>}
      {!shown.length ? <p>{search.trim() ? 'No games match this search and these filters.' : 'No games match these filters.'}</p> : <ul className={s.list}>
        {shown.slice(0, limit).map(game => <GameRow key={game.id} game={game} review={reviews[game.id]} waiting={waiting.includes(game.id)}
          picked={!!picked?.has(game.id)} onPick={picked ? pick : undefined} />)}
      </ul>}
      {limit < shown.length && <div><Button onClick={() => setLimit(limit + PAGE)}>Show more games</Button></div>}
    </section> : !!accounts.length && <p>No games imported yet. Sync to check for recent games.</p>}
    {any && <AnyGame onClose={() => setAny(false)} />}
  </div>;
}
