import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { FileUp } from 'lucide-react';
import type { Color } from '@/domain/types';
import { findGames, readPgnGames, RECENT, recentGames, SITE_NAME, useGames, type Game, type PgnChoice, type Site } from '@/games';
import { Button, Dialog, Field, inputClass, Segmented } from '@/ui';
import { countGames, date, gameUrl, resultLine } from './shared';
import s from './games.module.css';

type Way = 'paste' | 'player';
type Found = { kind: 'pgn'; games: PgnChoice[]; problems: string[] } | { kind: 'player'; site: Site; name: string; games: Game[]; more: boolean };
/** More than this would be hard to go through here, and take long to review. */
const MOST = 200;

/** Brings in a game by any players: from a PGN, a Lichess link, or a player's recent games. */
export function AnyGame({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [way, setWay] = useState<Way>('paste');
  const [text, setText] = useState('');
  const [site, setSite] = useState<Site>('chesscom');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [side, setSide] = useState<Color>('white');
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const file = useRef<HTMLInputElement>(null);
  const asking = useRef<AbortController | null>(null);
  useEffect(() => () => asking.current?.abort(), []);

  const show = (next: Found) => { setFound(next); setSide('white'); if (!found) setPicked(new Set(next.games.length ? [0] : [])); };
  const player = (from: Site, name: string, max: number) => run(async (ask) => ({ kind: 'player', site: from, ...(await recentGames(from, name, ask, max)) }));
  const run = async (job: (ask: { signal: AbortSignal; onWait: (n: number) => void }) => Promise<Found>) => {
    asking.current?.abort();
    const control = (asking.current = new AbortController());
    setBusy(true); setError(null); setNote('');
    try {
      const next = await job({ signal: control.signal, onWait: (n) => setNote(n ? `The site asked us to slow down. Carrying on in ${n} seconds.` : '') });
      if (control.signal.aborted) return;
      if (next.games.length) show(next);
      else setError(next.kind === 'pgn' ? next.problems.join(' ') : 'No games found.');
    } catch (e) {
      if (!control.signal.aborted) setError(e instanceof Error ? e.message : 'That did not work. Try again.');
    } finally {
      if (!control.signal.aborted) setBusy(false);
    }
  };
  const open = async () => {
    if (!found) return;
    const chosen = [...picked].sort((a, b) => a - b).map((i) => (found.kind === 'pgn' ? found.games[i]!.from(side) : found.games[i]!));
    const { addGames, analyse } = useGames.getState();
    setBusy(true);
    await addGames(chosen);
    const { reviews, games } = useGames.getState();
    const ids = chosen.map((g) => g.id).filter((id) => games.some((g) => g.id === id));
    if (!ids.length) { setBusy(false); setError(useGames.getState().error ?? 'The game could not be saved.'); return; }
    const fresh = ids.filter((id) => !reviews[id]);
    if (fresh.length) void analyse(fresh);
    onClose();
    void navigate(gameUrl(ids[0]!));
  };
  const toggle = (i: number) => setPicked((now) => { const next = new Set(now); if (!next.delete(i)) next.add(i); return next; });

  const single = found?.kind === 'pgn' && found.games.length === 1 ? found.games[0]! : null;
  const rows: { title: ReactNode; detail: string }[] = !found ? [] : found.kind === 'pgn'
    ? found.games.slice(0, MOST).map((g) => ({ title: `${g.white} vs ${g.black}`, detail: [g.result === '*' ? 'No result' : g.result, g.date, `${g.moves} moves`].filter(Boolean).join(' · ') }))
    : found.games.map((g) => ({ title: `vs ${g.opponent.name}${g.opponent.rating ? ` (${g.opponent.rating})` : ''}`, detail: [resultLine(g), g.opening?.name, date(g.playedAt)].filter(Boolean).join(' · ') }));

  return <Dialog open title="Review any game" onClose={onClose}>
    {!found ? <>
      <Segmented<Way> label="Where is the game" value={way} onChange={(v) => { setWay(v); setError(null); }}
        options={[{ value: 'paste', label: 'PGN or link' }, { value: 'player', label: 'A player’s games' }]} />
      {way === 'paste' ? <form className={s.any} onSubmit={(e) => { e.preventDefault(); void run(async (ask) => ({ kind: 'pgn', ...(await findGames(text, ask)) })); }}>
        <Field label="PGN or Lichess link" hint="One game or several, by any players.">
          <textarea className={inputClass} rows={7} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder="1. e4 e5 2. Nf3 Nc6 …" autoFocus />
        </Field>
        <input ref={file} type="file" accept=".pgn,.txt,text/plain,application/x-chess-pgn" hidden aria-label="PGN file" onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = '';
          if (chosen) void run(async () => ({ kind: 'pgn', ...readPgnGames(await chosen.text()) }));
        }} />
        <div className={s.inline}>
          <Button type="submit" variant="primary" disabled={!text.trim() || busy}>{busy ? 'Reading' : 'Continue'}</Button>
          <Button onClick={() => file.current?.click()} disabled={busy}><FileUp size={14} aria-hidden="true" />Upload a .pgn file</Button>
        </div>
      </form> : <form className={s.any} onSubmit={(e) => { e.preventDefault(); void player(site, username, RECENT); }}>
        <Segmented<Site> label="Chess site" value={site} onChange={setSite} options={[{ value: 'chesscom', label: 'Chess.com' }, { value: 'lichess', label: 'Lichess' }]} />
        <Field label={`${SITE_NAME[site]} username`} hint="Anyone’s public games. The account is not connected.">
          <input className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </Field>
        <div className={s.inline}><Button type="submit" variant="primary" disabled={!username.trim() || busy}>{busy ? 'Looking for games' : 'Find games'}</Button></div>
      </form>}
    </> : <>
      {single ? <p><strong>{rows[0]!.title}</strong><br />{rows[0]!.detail}</p> : <>
        <p>{found.kind === 'player' ? `The latest games of ${found.name}` : countGames(found.games.length)}. Pick the ones to review.</p>
        <ul className={s.pick}>{rows.map((r, i) => <li key={i}><label><input type="checkbox" checked={picked.has(i)} onChange={() => toggle(i)} /><span><strong>{r.title}</strong><small>{r.detail}</small></span></label></li>)}</ul>
        {found.kind === 'player' && found.more && found.games.length < MOST && <div><Button size="sm" disabled={busy} onClick={() => void player(found.site, found.name, found.games.length + 2 * RECENT)}>{busy ? 'Looking for games' : 'Show more games'}</Button></div>}
        {found.kind === 'pgn' && found.games.length > MOST && <p>Only the first {MOST} games are listed.</p>}
      </>}
      {found.kind === 'pgn' && <div className={s.any}><span id="any-side">Look from the side of</span>
        <Segmented<Color> label="Look from the side of" value={side} onChange={setSide} options={[{ value: 'white', label: single?.white ?? 'White' }, { value: 'black', label: single?.black ?? 'Black' }]} /></div>}
      {found.kind === 'pgn' && !!found.problems.length && <p className={s.wait}>{found.problems.slice(0, 3).join(' ')}{found.problems.length > 3 && ` And ${found.problems.length - 3} more notes.`}</p>}
      <div className={s.inline}>
        <Button variant="primary" disabled={!picked.size || busy} onClick={() => void open()}>{picked.size > 1 ? `Review ${picked.size} games` : 'Review this game'}</Button>
        <Button onClick={() => { setFound(null); setError(null); }}>Back</Button>
      </div>
    </>}
    {note && <p role="status">{note}</p>}
    {error && <p className={s.error} role="alert">{error}</p>}
    {error && way === 'paste' && /chess\.com/i.test(text) && !found && <div><Button size="sm" onClick={() => { setWay('player'); setSite('chesscom'); setError(null); }}>Find it by username</Button></div>}
  </Dialog>;
}
