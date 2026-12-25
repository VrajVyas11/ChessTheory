import { Volume2, VolumeX } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@/store';
import { cx, Dialog } from '@/ui';
import { CoachPicker } from './CoachPicker';
import type { Mood } from './moods';
import { coachOf } from './people';
import { Portrait } from './Portrait';
import { ReadAloud } from './ReadAloud';
import { sayNow, stopTalking, useReadAloud } from './speech';
import type { Coach } from './types';
import { anyLine, helloOf, lineFor, type Moment } from './voice';
import s from './coaches.module.css';

export const useCoach = (): Coach => coachOf(useStore((st) => st.settings.coach));

/**
 * The coach, and next to them what they say, in a speech bubble. Keep one of these on the page while its content changes:
 * then the coach stays where they are, changes the mood smoothly and can finish the sentence.
 */
export function CoachSays({ mood = 'calm', moment, small, className, bubble, actions, children }: {
  mood?: Mood;
  /** What the voice talks about. Null stops it, and without this prop it may finish what it was saying. */
  moment?: Moment | null;
  /** For a narrow panel. */
  small?: boolean;
  className?: string;
  /** A class for the inside of the bubble. Its colour is `--bubble`, set by `className`. */
  bubble?: string;
  /** Buttons that go with it, in a row under the coach and the bubble. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const coach = useCoach();
  const on = useStore((st) => st.settings.speak);
  const update = useStore((st) => st.updateSettings);
  const [held, setHeld] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const face = useRef<HTMLButtonElement>(null);

  const kept = held?.startsWith(`${coach.id}/`) ? held : null;
  const own = moment ? lineFor(coach.id, moment) : null;
  // A question that passes in silence doesn't cut off the praise for the move before it.
  const line = moment === undefined || (moment?.situation === 'ask' && !own) ? kept : own;
  if (line !== held) setHeld(line);
  useReadAloud(line);

  const toggle = () => {
    update({ speak: !on });
    if (on) stopTalking();
    // With a line at hand it is said because the voice is on now.
    else if (!line) void sayNow(moment ? anyLine(coach.id, moment) : helloOf(coach.id));
  };
  const close = () => { setOpen(false); face.current?.focus({ preventScroll: true }); };
  return (
    <div className={cx(s.speaker, className)}><div className={s.says} data-small={small || undefined}>
      <div className={s.who}>
        <button ref={face} type="button" className={s.face} aria-label={`Coach: ${coach.name}`} title="Change coach" onClick={() => setOpen(true)}>
          <Portrait id={coach.id} size={96} mood={mood} /><span>{coach.name}</span>
        </button>
        <button type="button" className={s.voice} aria-label="Voice" aria-pressed={!!on} title={on ? 'Turn the voice off' : 'Turn the voice on'} onClick={toggle}>
          {on ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
        </button>
      </div>
      <div className={s.bubble}><div className={cx(s.words, bubble)}>{children}</div></div>
      {actions && <div className={s.actions}>{actions}</div>}
    </div>
      {/* Outside the panel, whose text styles would reach in. Its keys are no shortcuts of the page behind it. */}
      {open && createPortal(<div onKeyDown={(e) => e.stopPropagation()}>
        <Dialog open title="Coach" onClose={close}><CoachPicker /><ReadAloud /></Dialog>
      </div>, document.body)}
    </div>
  );
}
