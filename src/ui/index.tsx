import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Tone } from '@/domain/types';
import s from './ui.module.css';

export { Select, type SelectOption } from './Select';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

type Variant = 'default' | 'primary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';
const look = (variant: Variant, size: Size, icon = false) =>
  cx(s.btn, variant !== 'default' && s[variant], size !== 'md' && s[size], icon && s.icon);

export function Button({ variant = 'default', size = 'md', className, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type="button" className={cx(look(variant, size), className)} {...rest} />;
}

/** Icon-only button. `label` is read by screen readers and shown as a tooltip. */
export function IconButton({ label, variant = 'ghost', size = 'md', className, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string; variant?: Variant; size?: Size }) {
  return <button type="button" aria-label={label} title={label} className={cx(look(variant, size, true), className)} {...rest} />;
}

export function ButtonLink({ variant = 'default', size = 'md', className, ...rest }:
  ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={cx(look(variant, size), className)} {...rest} />;
}

/** For text that may be cut off: shows all of it as a tooltip, but only when some is missing. */
export const titleIfCut = ({ currentTarget: box }: MouseEvent<HTMLElement>): void => {
  const cut = [box, ...box.querySelectorAll<HTMLElement>('span')].some((e) => e.scrollWidth > e.clientWidth && e.clientWidth > 0 && getComputedStyle(e).textOverflow === 'ellipsis');
  box.title = cut ? box.textContent ?? '' : '';
};

export function Card({ className, ...rest }: ComponentProps<'section'>) {
  return <section className={cx(s.card, className)} {...rest} />;
}

export function Badge({ tone, children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return <span className={cx(s.badge, tone && s[`t-${tone}`])} title={title}>{children}</span>;
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className={s.seg} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} title={o.title} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Progress bar. Each part is a share from 0 to 1. */
export function Meter({ label, parts }: { label: string; parts: { value: number; color: string }[] }) {
  const total = Math.round(parts.reduce((t, p) => t + p.value, 0) * 100);
  return (
    <div className={s.meter} role="progressbar" aria-label={label} aria-valuenow={total} aria-valuemin={0} aria-valuemax={100}>
      {parts.map((p, i) => <i key={i} style={{ width: `${p.value * 100}%`, background: p.color }} />)}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className={s.field}>{label}{children}{hint && <small>{hint}</small>}</label>;
}
export const inputClass = s.input!;

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className={s.empty}><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}

export function Dialog({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal?.();
    if (!open && d.open) d.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} className={s.dialog} aria-labelledby={id} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className={s.dialogHead}><h2 id={id}>{title}</h2><IconButton label="Close" onClick={onClose}><X size={16} /></IconButton></div>
      <div className={s.dialogBody}>{children}</div>
    </dialog>
  );
}
