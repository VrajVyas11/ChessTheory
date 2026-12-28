import { useState } from 'react';
import { History, RefreshCw, X } from 'lucide-react';
import { Photo } from '@/art';
import { SITE_NAME, useGames, type Account, type Site } from '@/games';
import { Button, Dialog, Field, IconButton, Segmented, inputClass } from '@/ui';
import { note } from '@/visits';
import { countGames, when } from './shared';
import s from './games.module.css';

const AMOUNTS = [100, 300, 1000];

/** Brings in games from before the ones that are here. */
function Older({ accounts, onClose }: { accounts: Account[]; onClose: () => void }) {
  const add = useGames(st => st.addAccount);
  const sync = useGames(st => st.sync);
  const [who, setWho] = useState(0);
  const [amount, setAmount] = useState(AMOUNTS[0]!);
  const [none, setNone] = useState(false);
  const account = accounts[who] ?? accounts[0]!;
  const get = async () => {
    setNone(false);
    await add(account.site, account.username, account.games + amount);
    const { error, accounts: now } = useGames.getState();
    const more = now.find(a => a.site === account.site && a.username === account.username)?.games ?? 0;
    if (error || more > account.games) onClose(); else setNone(true);
  };
  return <Dialog open title="Get older games" onClose={onClose}>
    <div className={s.any}>
      {accounts.length > 1 && <Segmented label="Account" value={who} onChange={n => { setWho(n); setNone(false); }}
        options={accounts.map((a, i) => ({ value: i, label: `${a.username} · ${SITE_NAME[a.site]}` }))} />}
      <p>You have {countGames(account.games)} from {account.username} on {SITE_NAME[account.site]}. How many more do you want?</p>
      <Segmented label="How many older games" value={amount} onChange={setAmount} options={AMOUNTS.map(n => ({ value: n, label: `${n} more` }))} />
      {sync ? <p role="status">{countGames(sync.found)} found so far. You can close this, the import goes on.</p> : none && <p role="status">There are no older games. You have them all.</p>}
      <div className={s.inline}><Button variant="primary" disabled={!!sync} onClick={() => void get()}>{sync ? 'Importing…' : 'Get games'}</Button><Button onClick={onClose}>Close</Button></div>
    </div>
  </Dialog>;
}

export function Accounts() {
  const accounts = useGames(st => st.accounts);
  const sync = useGames(st => st.sync);
  const add = useGames(st => st.addAccount);
  const remove = useGames(st => st.removeAccount);
  const syncAll = useGames(st => st.syncAll);
  const [site, setSite] = useState<Site>('chesscom');
  const [username, setUsername] = useState('');
  const [show, setShow] = useState(false);
  const [disconnect, setDisconnect] = useState<Account>();
  const [older, setOlder] = useState(false);
  const [amount, setAmount] = useState(100);
  const connect = <form className={s.form} onSubmit={async e => {
    e.preventDefault();
    if (!username.trim() || sync) return;
    await add(site, username.trim(), amount);
    if (!useGames.getState().error) { note('import_games', { site }); setUsername(''); setShow(false); }
  }}>
    <h2>Connect an account</h2>
    <p>Enter your public username to import games. Only the username is sent to the site. No password is needed.</p>
    <Segmented<Site> label="Chess site" value={site} onChange={setSite}
      options={[{ value: 'chesscom', label: 'Chess.com' }, { value: 'lichess', label: 'Lichess' }]} />
    <Field label={SITE_NAME[site] + ' username'}>
      <input className={inputClass} required value={username} onChange={e => setUsername(e.target.value)}
        autoComplete="off" autoCapitalize="off" spellCheck={false} disabled={!!sync} />
    </Field>
    <Segmented label="How many games" value={amount} onChange={setAmount} options={AMOUNTS.map(n => ({ value: n, label: `Latest ${n}` }))} />
    <div className={s.inline}>
      <Button type="submit" variant="primary" disabled={!username.trim() || !!sync}>Import games</Button>
      {!!accounts.length && <Button onClick={() => setShow(false)}>Cancel</Button>}
    </div>
  </form>;
  const syncing = (a: Account) => sync?.site === a.site && sync.username === a.username;
  const status = sync && !accounts.some(syncing) && <p role="status">Syncing {sync.username} on {SITE_NAME[sync.site]} · {sync.found} games found</p>;
  if (!accounts.length) return <section className={s.welcome}>
    <div className={s.photo}><Photo name="game" eager /></div><div>{connect}{status}</div>
  </section>;
  return <>
    <section className={s.accountRow}>
      {accounts.map(a => <div className={s.account} key={a.site + a.username}>
        <div><strong>{a.username}</strong> · {SITE_NAME[a.site]}
          <p aria-live="polite">{countGames(a.games)}{syncing(a) ? ' · Checking now' : a.lastSync ? ' · Checked ' + when(a.lastSync) : ''}</p></div>
        <IconButton size="sm" disabled={!!sync} label={'Disconnect ' + a.username + ' from ' + SITE_NAME[a.site]} onClick={() => setDisconnect(a)}><X size={14} /></IconButton>
      </div>)}
      <div className={s.inline}>
        <Button onClick={() => void syncAll()} disabled={!!sync}><RefreshCw size={14} />Sync games</Button>
        <Button onClick={() => setOlder(true)} disabled={!!sync}><History size={14} />Older games</Button>
        {!show && <Button variant="ghost" onClick={() => setShow(true)}>Add account</Button>}
      </div>
    </section>
    {status}
    {show && connect}
    {older && <Older accounts={accounts} onClose={() => setOlder(false)} />}
    {disconnect && <Dialog open title={'Disconnect ' + disconnect.username + '?'} onClose={() => setDisconnect(undefined)}>
      <p>This removes the account, its imported games and their reviews from this browser. Games on {SITE_NAME[disconnect.site]} stay intact.</p>
      <div className={s.inline}><Button onClick={() => setDisconnect(undefined)}>Cancel</Button>
        <Button variant="danger" onClick={() => { void remove(disconnect.site, disconnect.username); setDisconnect(undefined); }}>Disconnect</Button></div>
    </Dialog>}
  </>;
}
