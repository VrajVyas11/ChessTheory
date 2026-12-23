import { Check, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { ShippedOpening } from '@/content';
import { useStore } from '@/store';
import { Button } from '@/ui';
import { note } from '@/visits';
import s from './openings.module.css';

/** Puts an opening in the library and goes to its chapters. */
export function AddButton({ opening: o, added, size }: { opening: ShippedOpening; added: boolean; size: 'sm' | 'lg' }) {
  const navigate = useNavigate();
  const addOpening = useStore((st) => st.addOpening);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const open = async () => {
    setState('busy');
    try {
      await addOpening(o.id);
      if (!added) note('add_opening', { opening: o.id });
      navigate('/learn');
    } catch {
      setState('failed');
    }
  };
  const large = size === 'lg';
  return <>
    <Button size={size} variant={added && !large ? 'default' : 'primary'} disabled={state === 'busy'} onClick={() => void open()}
      aria-label={added ? `Learn the ${o.name}` : `Add the ${o.name}`}>
      {added ? <><Check size={15} aria-hidden="true" />{large ? 'Go to its chapters' : 'Learn'}</>
        : <><Plus size={15} aria-hidden="true" />{state === 'busy' ? 'Adding…' : large ? 'Add and start learning' : 'Add'}</>}
    </Button>
    {state === 'failed' && <p className={s.error} role="alert">This opening didn’t load. Check your connection and try again.</p>}
  </>;
}
