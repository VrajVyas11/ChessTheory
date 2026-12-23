import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import s from './ui.module.css';

export interface SelectOption<T extends string | number> { value: T; label: string; /** Options with the same group follow each other under its name. */ group?: string }

interface Props<T extends string | number> {
  label: string;
  /** Also prints the label above the button. Screen readers always get it. */
  showLabel?: boolean;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  size?: 'sm' | 'md';
}

const GAP = 8;
/** Without it the list is still placed right, only not above an open dialog's edge. */
const POPOVER = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype ? 'manual' as const : undefined;

/** The app's dropdown. Works like the browser's own: arrows, Home, End, typing a name, Enter, Escape and Tab. */
export function Select<T extends string | number>({ label, showLabel, value, options, onChange, className, size = 'md' }: Props<T>) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const [open, setOpen] = useState(false);
  const chosen = Math.max(0, options.findIndex((o) => o.value === value));
  const [active, setActive] = useState(chosen);

  const show = (at = chosen) => { setActive(at); setOpen(true); };
  const pick = (at: number) => {
    setOpen(false);
    const next = options[at];
    if (next && next.value !== value) onChange(next.value);
  };

  // The list lies above everything, dialogs included, and keeps clear of the screen's edges.
  useLayoutEffect(() => {
    const menu = list.current, from = button.current;
    if (!open || !menu || !from) return;
    if (POPOVER) menu.showPopover();
    const place = () => {
      const box = from.getBoundingClientRect();
      const below = innerHeight - box.bottom - GAP * 2, above = box.top - GAP * 2;
      const up = below < Math.min(menu.scrollHeight, 220) && above > below;
      menu.style.minWidth = `${box.width}px`;
      menu.style.setProperty('--room', `${up ? above : below}px`);
      menu.style.zIndex = '70';
      menu.style.left = `${Math.max(GAP, Math.min(box.left, document.documentElement.clientWidth - menu.offsetWidth - GAP))}px`;
      menu.style.top = up ? `${box.top - menu.offsetHeight - GAP}px` : `${box.bottom + GAP}px`;
    };
    place();
    const outside = (e: Event) => { if (!menu.contains(e.target as Node) && !from.contains(e.target as Node)) setOpen(false); };
    const moved = (e: Event) => { if (!menu.contains(e.target as Node)) place(); };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector('[data-active]')?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey) return;
    const last = options.length - 1;
    const step: Record<string, number> = { ArrowDown: Math.min(last, active + 1), ArrowUp: Math.max(0, active - 1), Home: 0, End: last };
    const typing = e.key.length === 1 && (e.key !== ' ' || !!typed.current.text && e.timeStamp - typed.current.at < 600);
    if (e.key in step) {
      if (open) setActive(step[e.key]!);
      else show(e.key === 'Home' || e.key === 'End' ? step[e.key] : chosen);
    } else if (typing) {
      const text = (e.timeStamp - typed.current.at < 600 ? typed.current.text : '') + e.key.toLowerCase();
      typed.current = { text, at: e.timeStamp };
      const at = options.findIndex((o) => o.label.toLowerCase().startsWith(text));
      if (at >= 0) show(at);
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (open) pick(active); else show();
    } else if (e.key === 'Escape' && open) setOpen(false);
    else {
      if (e.key === 'Tab') setOpen(false);
      return;
    }
    // Keys used here must not also move the board or close a dialog.
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className={`${s.select} ${className ?? ''}`} data-size={size}>
      {showLabel && <span className={s.selectLabel} aria-hidden="true">{label}</span>}
      <button ref={button} type="button" role="combobox" className={s.selectButton} aria-label={label} aria-haspopup="listbox" aria-expanded={open}
        aria-controls={open ? id : undefined} aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKeyDown}>
        <span>{options[chosen]?.label}</span><ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div ref={list} id={id} role="listbox" aria-label={label} popover={POPOVER} className={s.selectList}>
          {options.map((o, i) => (
            <div key={o.value} role="presentation">
              {o.group && o.group !== options[i - 1]?.group && <p className={s.selectGroup} role="presentation">{o.group}</p>}
              <div role="option" id={`${id}-${i}`} aria-selected={i === chosen} data-active={i === active || undefined} className={s.option}
                onPointerMove={() => i !== active && setActive(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(i)}>
                <span>{o.label}</span>{i === chosen && <Check size={14} aria-hidden="true" />}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
