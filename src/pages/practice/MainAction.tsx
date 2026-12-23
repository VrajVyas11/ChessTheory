import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/ui';
import s from './practice.module.css';

/** The one button that moves the lesson on. Enter presses it, also when the focus is nowhere in particular. */
export function MainAction({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const button = box.current?.querySelector('button');
    button?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || e.target !== document.body) return;
      e.preventDefault();
      button?.click();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  return <span ref={box} className={s.main}><Button variant="primary" size="lg" onClick={onClick}>{children}</Button></span>;
}
