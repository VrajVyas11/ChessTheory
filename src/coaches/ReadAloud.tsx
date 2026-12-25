import { useStore } from '@/store';
import { stopTalking } from './speech';
import s from './coaches.module.css';

/** Switches the coaches' voices on and off. */
export function ReadAloud() {
  const on = useStore((st) => st.settings.speak);
  const update = useStore((st) => st.updateSettings);
  return (
    <label className={s.aloud}>
      <span><strong>Voice</strong><small>Your coach talks to you during lessons and reviews.</small></span>
      <input type="checkbox" checked={!!on} onChange={(e) => { if (!e.target.checked) stopTalking(); update({ speak: e.target.checked }); }} aria-label="Voice" />
      <b aria-hidden="true">{on ? 'On' : 'Off'}</b>
    </label>
  );
}
