import { Volume2 } from 'lucide-react';
import { useStore } from '@/store';
import { COACHES, coachOf } from './people';
import { Portrait } from './Portrait';
import { SAMPLE, sampleOf } from './sample';
import { sayNow } from './speech';
import type { Coach } from './types';
import { helloOf } from './voice';
import s from './coaches.module.css';

const GROUPS: { title: string; coaches: Coach[] }[] = [
  { title: 'Coaches', coaches: COACHES.filter((c) => !c.myth) },
  { title: 'From mythology', coaches: COACHES.filter((c) => c.myth) },
];

/** All coaches, and how the chosen one would explain one and the same move. */
export function CoachPicker() {
  const chosen = coachOf(useStore((st) => st.settings.coach));
  const update = useStore((st) => st.updateSettings);
  return (
    <div className={s.picker}>
      <div className={s.groups} role="radiogroup" aria-label="Coach">
        {GROUPS.map(({ title, coaches }) => (
          <div key={title} className={s.group}>
            <h3>{title}</h3>
            <div className={s.choices}>
              {coaches.map((c) => (
                <div key={c.id} className={s.choice}>
                  <label>
                    <input type="radio" className="sr-only" name="coach" aria-label={c.name} aria-describedby={`coach-${c.id}`} checked={c === chosen} onChange={() => update({ coach: c.id })} />
                    <Portrait id={c.id} size={60} />
                    <strong>{c.name}{c.myth && <i>{c.myth}</i>}</strong>
                    <small id={`coach-${c.id}`}>{c.how}</small>
                  </label>
                  <button type="button" aria-label={`Hear ${c.name}`} onClick={() => void sayNow(helloOf(c.id))}><Volume2 size={13} aria-hidden="true" />Hear</button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className={s.sample}>
        <h3>{SAMPLE.title}</h3>
        {/* All of them take the same place, so that a longer text doesn't move the page. */}
        <div>{COACHES.map((c) => <p key={c.id} data-on={c === chosen || undefined} aria-hidden={c !== chosen}>{sampleOf(c)}</p>)}</div>
      </div>
    </div>
  );
}
