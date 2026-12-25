import { useEffect, useState } from 'react';
import { install, isInstalled, useCanInstall, useOfflineReady } from '@/app/offline';
import { Button } from '@/ui';
import s from './settings.module.css';

/** How to keep the app on the device, and whether it works without a connection yet. */
export function InstallApp() {
  const can = useCanInstall();
  const ready = useOfflineReady();
  const [installed, setInstalled] = useState(false);
  useEffect(() => setInstalled(isInstalled()), [can]);
  return (
    <section className={s.section} aria-labelledby="set-install-heading">
      <h2 id="set-install-heading">App and offline use</h2>
      <div className={s.rows}>
        <div className={s.row}>
          <div className={s.labelCol}>
            <strong>Install Chess Theory</strong>
            <span>{installed ? 'It is installed on this device.' : can ? 'Opens in its own window, like any other app.' : 'Open the menu of your browser and choose Install, or Add to Home Screen on a phone.'}</span>
          </div>
          {can && !installed && <Button onClick={() => void install()}>Install</Button>}
        </div>
        <div className={s.row}>
          <div className={s.labelCol}>
            <strong>Without a connection</strong>
            <span>{ready ? 'Ready. The openings in your library, lessons, reviews and whatever you have opened before work offline.' : 'This gets ready in the background after your first visit. Reload the page to check again.'} Importing games and Lichess numbers need a connection.</span>
          </div>
        </div>
      </div>
    </section>
  );
}
