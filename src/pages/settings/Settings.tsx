import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Board } from '@/board';
import { CoachPicker, ReadAloud } from '@/coaches';
import { setPersonalToken } from '@/analysis';
import type { Repertoire } from '@/domain/types';
import { sideName, useActive, useStore, type Settings as AppSettings } from '@/store';
import { Button, Dialog, IconButton, inputClass, Segmented } from '@/ui';
import { choose, useAllowed } from '@/visits';
import { useAccount } from '@/sync';
import { Account } from './Account';
import { Engine } from './Engine';
import { InstallApp } from './InstallApp';
import { Themes } from './Themes';
import s from './settings.module.css';

const TOKEN_STORAGE_KEY = 'chess-theory.lichessToken';

function readStoredToken(): string {
  try {
    return typeof localStorage !== 'undefined' ? (localStorage.getItem(TOKEN_STORAGE_KEY) ?? '') : '';
  } catch {
    return '';
  }
}

export default function Settings() {
  const active = useActive();
  const counted = useAllowed();
  const synced = useAccount((st) => st.status === 'in');
  const settings = useStore((st) => st.settings);
  const updateSettings = useStore((st) => st.updateSettings);
  const repertoires = useStore((st) => st.repertoires);
  const cards = useStore((st) => st.cards);
  const resetProgress = useStore((st) => st.resetProgress);

  const [token, setToken] = useState<string>(() => readStoredToken());
  const [showToken, setShowToken] = useState(false);
  const [resetTarget, setResetTarget] = useState<Repertoire | null>(null);

  const lastFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const isOpen = !!resetTarget;
    if (wasOpenRef.current && !isOpen) {
      const target = lastFocusRef.current;
      lastFocusRef.current = null;
      if (target && target.isConnected) {
        requestAnimationFrame(() => target.focus());
      }
    }
    wasOpenRef.current = isOpen;
  }, [resetTarget]);

  const handleTokenChange = (value: string) => {
    setToken(value);
    const trimmed = value.trim();
    setPersonalToken(trimmed || null);
  };

  const handleClearToken = () => {
    setToken('');
    setPersonalToken(null);
  };

  const repList = Object.values(repertoires);
  const cardCountFor = (repId: string) => Object.values(cards).filter((c) => c.repId === repId).length;
  const resetCardCount = resetTarget ? cardCountFor(resetTarget.id) : 0;

  return (
    <div className={s.page}>
      <header className={s.head}>
        <h1>Settings</h1>
        <p>{synced ? 'Changes apply right away and sync with your account.' : 'Changes apply right away and stay in this browser.'}</p>
      </header>

      <aside className={s.preview}>
        <Board label="Board preview" fen={active.nodes[active.rootId]!.fen} orientation={active.color} coordinates={settings.coordinates} />
        <p>{active.name} · {sideName(active.color)}</p>
      </aside>

      <Account />

      <Themes />

      <section className={s.section} aria-labelledby="set-appearance-heading">
        <h2 id="set-appearance-heading">Display and sound</h2>
        <div className={s.rows}>
          <div className={s.row}>
            <div className={s.labelCol}>
              <strong>Board</strong>
              <span>Colour of the squares on every board.</span>
            </div>
            <Segmented<AppSettings['board']>
              label="Board"
              value={settings.board}
              onChange={(board) => updateSettings({ board })}
              options={[
                { value: 'teal', label: 'Teal marble' },
                { value: 'green', label: 'Green marble' },
                { value: 'wood', label: 'Wood' },
              ]}
            />
          </div>

          <div className={s.row}>
            <div className={s.labelCol}>
              <strong>Sound</strong>
              <span>Play move, capture, check and feedback sounds.</span>
            </div>
            <label className={s.toggle}>
              <input
                type="checkbox"
                checked={settings.sound}
                onChange={(e) => updateSettings({ sound: e.target.checked })}
                aria-label="Sound"
              />
              {settings.sound ? 'On' : 'Off'}
            </label>
          </div>

          <div className={s.row}>
            <div className={s.labelCol}>
              <strong>Board coordinates</strong>
              <span>Show files and ranks along the edge of the board.</span>
            </div>
            <label className={s.toggle}>
              <input
                type="checkbox"
                checked={settings.coordinates}
                onChange={(e) => updateSettings({ coordinates: e.target.checked })}
                aria-label="Board coordinates"
              />
              {settings.coordinates ? 'On' : 'Off'}
            </label>
          </div>
        </div>
      </section>

      <section className={s.section} aria-labelledby="set-coach-heading">
        <h2 id="set-coach-heading">Coach</h2>
        <p className={s.about}>Choose who explains things in lessons, practice and game review. The facts stay the same, each coach puts them differently. The first four are made up, the other four come from old myths.</p>
        <CoachPicker />
        <ReadAloud />
      </section>

      <section className={s.section} aria-labelledby="set-practice-heading">
        <h2 id="set-practice-heading">Practice</h2>
        <div className={s.rows}>
          <div className={s.row}>
            <div className={s.labelCol}>
              <label htmlFor="set-new-lines"><strong>New lines per session</strong></label>
              <span>Introduce 1 to 10 lines at a time.</span>
            </div>
            <div className={s.rangeWrap}>
              <input
                id="set-new-lines"
                type="range"
                min={1}
                max={10}
                step={1}
                value={settings.newPerSession}
                onChange={(e) => updateSettings({ newPerSession: Number(e.target.value) })}
              />
              <output htmlFor="set-new-lines" className={s.rangeVal}>{settings.newPerSession}</output>
            </div>
          </div>

          <div className={s.row}>
            <div className={s.labelCol}>
              <label htmlFor="set-reviews"><strong>Moves per review session</strong></label>
              <span>Review 5 to 40 moves at a time.</span>
            </div>
            <div className={s.rangeWrap}>
              <input
                id="set-reviews"
                type="range"
                min={5}
                max={40}
                step={1}
                value={settings.reviewsPerSession}
                onChange={(e) => updateSettings({ reviewsPerSession: Number(e.target.value) })}
              />
              <output htmlFor="set-reviews" className={s.rangeVal}>{settings.reviewsPerSession}</output>
            </div>
          </div>

          <div className={s.row}>
            <div className={s.labelCol}>
              <strong>Start every line from move 1</strong>
              <span>Switch it off to begin reviews, weak spots and mistakes just before the move they ask for. New lines always start at move 1.</span>
            </div>
            <label className={s.toggle}>
              <input
                type="checkbox"
                checked={settings.fromMoveOne}
                onChange={(e) => updateSettings({ fromMoveOne: e.target.checked })}
                aria-label="Start every line from move 1"
              />
              {settings.fromMoveOne ? 'On' : 'Off'}
            </label>
          </div>
        </div>
      </section>

      <Engine />

      <InstallApp />

      <section className={s.section} aria-labelledby="set-lichess-heading">
        <h2 id="set-lichess-heading">Lichess opening data</h2>
        <div className={s.rows}>
          <div className={s.rowStack}>
            <div className={s.labelCol}>
              <label htmlFor="set-lichess-token"><strong>Personal Lichess token</strong></label>
              <span>You only need one if the opening statistics stop loading. It needs no permissions, stays in this browser and goes only to Lichess.</span>
            </div>
            <div className={s.tokenRow}>
              <input
                id="set-lichess-token"
                type={showToken ? 'text' : 'password'}
                className={inputClass}
                value={token}
                onChange={(e) => handleTokenChange(e.target.value)}
                placeholder="lip_…"
                autoComplete="off"
                spellCheck={false}
              />
              <IconButton
                label={showToken ? 'Hide token' : 'Show token'}
                onClick={() => setShowToken((v) => !v)}
              >
                {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
              </IconButton>
              {token && (
                <Button size="sm" onClick={handleClearToken}>Clear</Button>
              )}
            </div>
            <div className={s.tokenMeta}>
              <a
                href="https://lichess.org/account/oauth/token/create"
                target="_blank"
                rel="noreferrer"
              >
                Create a token on Lichess
              </a>
              <span>{token.trim() ? 'Token saved in this browser.' : 'No personal token set.'}</span>
            </div>
          </div>
        </div>
      </section>

      <section className={s.section} aria-labelledby="set-privacy-heading">
        <h2 id="set-privacy-heading">Privacy</h2>
        <div className={s.rows}>
          <div className={s.row}>
            <div className={s.labelCol}>
              <strong>Count my visits</strong>
              <span>Google Analytics shows us how people find the app. Your games and progress are never sent. <Link to="/privacy">Read more</Link></span>
            </div>
            <label className={s.toggle}>
              <input type="checkbox" checked={counted} onChange={(e) => choose(e.target.checked)} aria-label="Count my visits" />
              {counted ? 'On' : 'Off'}
            </label>
          </div>
        </div>
      </section>

      <section className={s.section} aria-labelledby="set-progress-heading">
        <h2 id="set-progress-heading">Reset progress</h2>
        <div className={s.rows}>
          {repList.map((rep) => {
            const count = cardCountFor(rep.id);
            return (
              <div key={rep.id} className={s.row}>
                <div className={s.labelCol}>
                  <strong>{rep.name}</strong>
                  <span>
                    {sideName(rep.color)} · {count} studied {count === 1 ? 'position' : 'positions'}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={count === 0}
                  onClick={() => {
                    lastFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                    setResetTarget(rep);
                  }}
                >
                  Reset progress
                </Button>
              </div>
            );
          })}
        </div>
      </section>

      <section className={s.section} aria-labelledby="set-credits-heading">
        <h2 id="set-credits-heading">Credits</h2>
        <ul className={s.credits}>
          <li>
            <strong>Stockfish</strong>
            <span>Chess engine, <a href="/engine/COPYING.txt" target="_blank" rel="noreferrer">GPL-3.0</a>, <a href="https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2" target="_blank" rel="noreferrer">source code</a></span>
          </li>
          <li>
            <strong>Lichess</strong>
            <span>Opening statistics, game explorer, puzzles and endgame tables</span>
          </li>
          <li>
            <strong>Colin M.L. Burnett</strong>
            <span>Chess piece set</span>
          </li>
          <li>
            <strong>Kokoro and Qwen3-TTS</strong>
            <span>Made the voices of the coaches, <a href="https://www.apache.org/licenses/LICENSE-2.0" target="_blank" rel="noreferrer">Apache 2.0</a></span>
          </li>
        </ul>
      </section>

      <Dialog
        open={!!resetTarget}
        title="Reset progress"
        onClose={() => setResetTarget(null)}
      >
        {resetTarget && (
          <div className={s.dialogBody}>
            <p className={s.warnMsg}>
              This clears all {resetCardCount} studied {resetCardCount === 1 ? 'position' : 'positions'} for <strong>{resetTarget.name}</strong>. The repertoire moves and notes stay intact.
            </p>
            <div className={s.dialogActions}>
              <Button onClick={() => setResetTarget(null)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  void resetProgress(resetTarget.id);
                  setResetTarget(null);
                }}
              >
                Reset progress
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
