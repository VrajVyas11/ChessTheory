import { useState } from 'react';
import { Link } from 'react-router';
import { answer, deleteAccount, login, logout, sync, useAccount } from '@/sync';
import { Button, cx, Dialog } from '@/ui';
import s from './settings.module.css';

/** Google's own mark, in the colours its rules ask for. */
const Google = () => (
  <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** The optional login that keeps several devices the same. */
export function Account() {
  const { status, email, phase, at, message } = useAccount();
  const [open, setOpen] = useState<'logout' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const close = () => { if (!busy) { setOpen(null); setProblem(null); } };

  /** Runs one of the dialog's buttons and keeps the dialog open when it didn't work. */
  const act = async (work: () => Promise<string | void>) => {
    setBusy(true);
    setProblem(null);
    const failed = await work().catch(() => 'That didn’t work. Check your connection and try again.');
    setBusy(false);
    if (failed) setProblem(failed); else setOpen(null);
  };

  const state = phase === 'busy' ? 'Syncing…'
    : phase === 'offline' ? 'No connection. Your progress is saved here and syncs by itself later.'
    : phase === 'failed' ? message
    : at ? `Syncs by itself. Last synced at ${time(at)}.` : 'Syncs by itself.';

  return (
    <section className={cx(s.section, s.account)} aria-labelledby="set-account-heading">
      <h2 id="set-account-heading">Sync across devices</h2>
      <div className={s.rows}>
        {status === 'in' ? <>
          <div className={s.row}>
            <div className={s.labelCol}>
              <strong className={s.email}>{email}</strong>
              <span aria-live="polite">{state}</span>
            </div>
            <div className={s.buttons}>
              {phase === 'failed' && <Button size="sm" onClick={() => { void sync(); }}>Try again</Button>}
              <Button size="sm" onClick={() => setOpen('logout')}>Log out</Button>
            </div>
          </div>
          <div className={s.row}>
            <div className={s.labelCol}>
              <strong>Delete account</strong>
              <span>Removes your login and everything stored for it. The progress on this device stays.</span>
            </div>
            <Button size="sm" variant="danger" onClick={() => setOpen('delete')}>Delete account</Button>
          </div>
        </> : (
          <div className={s.row}>
            <div className={s.labelCol}>
              <strong>Take your progress with you</strong>
              <span>Log in once on each device, and your progress, repertoires and settings stay the same everywhere, by themselves. You don’t need to: without a login everything works and stays in this browser. <Link to="/privacy">What is stored</Link></span>
              {message && <span role="status" className={s.notice}>{message}</span>}
            </div>
            <Button disabled={status !== 'out'} onClick={() => { void login(); }}><Google />{status === 'opening' ? 'Opening…' : 'Continue with Google'}</Button>
          </div>
        )}
      </div>

      <Dialog open={status === 'ask'} title="Whose progress is this?" onClose={() => { void act(async () => { await logout(false); }); }}>
        <div className={s.dialogBody}>
          <p className={s.warnMsg}>This browser holds progress that belongs to another account. You are now logged in as <strong>{email}</strong>.</p>
          {problem && <p role="alert" className={s.notice}>{problem}</p>}
          <div className={s.dialogActions}>
            <Button disabled={busy} onClick={() => { void act(() => answer(true)); }}>Add it to this account</Button>
            <Button variant="primary" disabled={busy} onClick={() => { void act(() => answer(false)); }}>Use only this account’s progress</Button>
          </div>
        </div>
      </Dialog>

      <Dialog open={open === 'logout'} title="Log out" onClose={close}>
        <div className={s.dialogBody}>
          <p className={s.warnMsg}>Your progress is safe in your account. Should it also stay on this device? Remove it if other people use this device.</p>
          {problem && <p role="alert" className={s.notice}>{problem}</p>}
          <div className={s.dialogActions}>
            <Button disabled={busy} onClick={() => { void act(async () => ((await logout(true)) ? undefined : 'Your latest progress couldn’t be sent, so nothing was removed. Try again when you are online.')); }}>Remove it and log out</Button>
            <Button variant="primary" disabled={busy} onClick={() => { void act(async () => { await logout(false); }); }}>Keep it and log out</Button>
          </div>
        </div>
      </Dialog>

      <Dialog open={open === 'delete'} title="Delete account" onClose={close}>
        <div className={s.dialogBody}>
          <p className={s.warnMsg}>This deletes your login and all progress stored in your account, for good. The progress on this device stays, and other devices keep what they have.</p>
          {problem && <p role="alert" className={s.notice}>{problem}</p>}
          <div className={s.dialogActions}>
            <Button disabled={busy} onClick={close}>Cancel</Button>
            <Button variant="danger" disabled={busy} onClick={() => { void act(deleteAccount); }}>Delete account</Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
