import { useState } from 'react';
import { canRunFull, cancelDownload, downloadFull, removeFull, useFullEngine } from '@/analysis/build';
import { useStore } from '@/store';
import { Button, Meter, Segmented } from '@/ui';
import s from './settings.module.css';

const TIMES = [{ value: 10, label: '10 s' }, { value: 30, label: '30 s' }, { value: 60, label: '1 min' }, { value: 0, label: 'No limit' }];

/** How strong the engine is and how long it thinks. */
export function Engine() {
  const seconds = useStore((st) => st.settings.engineSeconds);
  const updateSettings = useStore((st) => st.updateSettings);
  const { status, share, error } = useFullEngine();
  const [possible] = useState(canRunFull);
  const percent = Math.floor(share * 100);

  return (
    <section className={s.section} aria-labelledby="set-engine-heading">
      <h2 id="set-engine-heading">Engine</h2>
      <div className={s.rows}>
        <div className={s.row}>
          <div className={s.labelCol}>
            <strong>Time per position</strong>
            <span>How long Stockfish thinks about the position on the board. It gets stronger the longer it thinks.</span>
          </div>
          <Segmented label="Time per position" value={seconds} onChange={(engineSeconds) => updateSettings({ engineSeconds })} options={TIMES} />
        </div>
        <div className={s.row}>
          <div className={s.labelCol}>
            <strong>Full-strength Stockfish 19</strong>
            <span>
              {!possible ? 'This browser can only run the standard version.'
                : status === 'ready' ? 'In use for analysis and game reviews. It is saved in this browser.'
                  : 'The version for desktop computers, with the large neural network. It is a 95 MB download, once. Until then you use the small version of Stockfish 19.'}
            </span>
            {error && <span role="alert">{error}</span>}
            {status === 'loading' && <Meter label="Download" parts={[{ value: share, color: 'var(--secondary-text)' }]} />}
          </div>
          {!possible ? null
            : status === 'ready' ? <Button size="sm" onClick={() => void removeFull()}>Remove</Button>
              : status === 'loading' ? <Button size="sm" onClick={cancelDownload}>Cancel · {percent}%</Button>
                : <Button size="sm" variant="primary" onClick={() => void downloadFull()}>{status === 'error' ? 'Try again' : 'Download'}</Button>}
        </div>
      </div>
    </section>
  );
}
