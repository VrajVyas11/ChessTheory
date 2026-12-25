import { BookMarked, BookOpen, CalendarDays, ChartNoAxesColumn, Check, ChevronsUpDown, CircleHelp, Compass, Ellipsis, Grid2x2, Layers, Library, Moon, Network, PanelLeftClose, PanelLeftOpen, Puzzle, RotateCcw, Settings2, Sun, Swords, Target, TriangleAlert, Trophy, Zap, type LucideIcon } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { sectionOf } from '@/pages/practice/section';
import { NAME } from '@/site';
import { getLines, sideName, useActive, useStore } from '@/store';
import { flipTheme, isDark, themeOf } from '@/theme';
import { progressOf } from '@/train';
import { Dialog, cx, titleIfCut } from '@/ui';
import s from './app.module.css';

type Item = [label: string, to: string, icon: LucideIcon];
const TODAY: Item = ['Today', '/', CalendarDays];
const PHONE: Item[] = [TODAY, ['Learn', '/learn', BookOpen], ['Practice', '/practice', Swords], ['Games', '/games', Trophy]];
const TOOLS: Item[] = [['Library', '/library', Library], ['Settings', '/settings', Settings2]];
const GROUPS: { name: string; items: Item[] }[] = [
  { name: 'Learn', items: [['Openings', '/openings', BookMarked], ['Your repertoire', '/learn', Network], ['Explore', '/explore', Compass], ['Analysis board', '/board', Grid2x2]] },
  { name: 'Practice', items: [
    ['Review', '/train?mode=review&from=practice', RotateCcw], ['New lines', '/train?mode=learn&from=practice', Layers],
    ['Test me', '/test', CircleHelp], ['Practice game', '/spar', Swords], ['Punish mistakes', '/train?mode=punish&from=practice', Zap], ['Weak spots', '/train?mode=weak&from=practice', Target], ['Puzzles', '/puzzles', Puzzle],
  ] },
  { name: 'Your games', items: [
    ['Games', '/games', Trophy], ['Insights', '/insights', ChartNoAxesColumn], ['Your mistakes', '/games/practice', TriangleAlert],
  ] },
];

function usePreference<T,>(name: string, initial: T) {
  const key = 'chess-theory:' + name;
  const [value, setValue] = useState<T>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? initial; } catch { return initial; }
  });
  return [value, (next: T) => {
    setValue(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Still usable in private mode. */ }
  }] as const;
}

function DueCount() {
  const rep = useActive();
  const cards = useStore(st => st.cards);
  const due = useMemo(() => progressOf(rep, getLines(rep, 4).flatMap(line => line.decisions), cards).due, [rep, cards]);
  return due ? <span className={s.due} aria-label={due + ' due'}>{due}</span> : null;
}

function Sections({ close, compact }: { close?: () => void; compact?: boolean }) {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const selected = pathname === '/train'
    ? sectionOf(pathname, search) === '/practice' ? `/train?mode=${params.get('mode')}&from=practice` : sectionOf(pathname, search)
    : /^\/(learn\/|lines$|repertoire$)/.test(pathname) ? '/learn' : pathname === '/endgames' ? '/puzzles' : /^\/model(\/|$)/.test(pathname) ? '/openings' : pathname.startsWith('/games/') && pathname !== '/games/practice' ? '/games' : pathname;
  const item = ([label, to, Icon]: Item) => (
    <Link key={label} className={s.link} aria-current={selected === to ? 'page' : undefined} to={to} onClick={close} title={compact ? label : undefined} aria-label={label}>
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{label}</span>{label === 'Review' && <DueCount />}
    </Link>
  );
  return <>
    {!close && <div className={s.group}>{item(TODAY)}</div>}
    {GROUPS.map(({ name, items }) => (
      <div key={name} className={s.group}>
        <p className={s.label}>{name}</p>
        {items.map(item)}
      </div>
    ))}
    <div className={cx(s.group, s.tools)}>{TOOLS.map(item)}</div>
  </>;
}

/** Which repertoire the whole app works on. */
function RepertoireMenu({ compact }: { compact: boolean }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const repertoires = useStore((st) => st.repertoires);
  const activeId = useStore((st) => st.activeId);
  const setActive = useStore((st) => st.setActive);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const active = repertoires[activeId];
  useLayoutEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const choose = (id: string) => {
    if (id !== activeId) {
      // Chapter, line and opening IDs only make sense in the previous repertoire.
      const params = new URLSearchParams(search);
      if (pathname.startsWith('/learn/')) void navigate('/learn', { replace: true });
      else if (pathname === '/train' && (params.has('chapter') || params.has('line') || params.has('opening'))) {
        const section = params.get('from') === 'explore' ? '/explore' : params.get('mode') === 'line' ? '/lines' : sectionOf(pathname, search);
        void navigate(section, { replace: true });
      } else if (pathname === '/spar' && (params.has('opening') || params.has('from'))) void navigate(params.get('mode') === 'rated' ? '/spar?mode=rated' : '/spar', { replace: true });
      setActive(id);
    }
    close();
  };
  return (
    <div ref={wrap} className={s.menu} onKeyDown={(event) => event.key === 'Escape' && open && close()}>
      <button type="button" ref={trigger} className={s.trigger} title={compact ? active?.name : undefined} onMouseEnter={compact ? undefined : titleIfCut} aria-label={`Repertoire: ${active?.name}`} aria-expanded={open}
        onClick={() => setOpen(!open)}>
        <i className={s.side} data-side={active?.color} /><span>{active?.name}</span><ChevronsUpDown size={14} aria-hidden="true" />
      </button>
      {open && <div className={s.pop}>
        {Object.values(repertoires).map((r) => (
          <button key={r.id} type="button" className={s.choice} aria-pressed={r.id === activeId} onClick={() => choose(r.id)}>
            <i className={s.side} data-side={r.color} /><span>{r.name}<small>{sideName(r.color)}</small></span>
            {r.id === activeId && <Check size={16} aria-hidden="true" />}
          </button>
        ))}
        <Link className={s.manage} to="/openings" onClick={() => setOpen(false)}>Add an opening</Link>
        <Link className={s.manage} to="/library" onClick={() => setOpen(false)}>Manage repertoires</Link>
      </div>}
    </div>
  );
}

/** Light or dark. Each side comes back with the theme last used there. */
function ThemeSwitch() {
  const settings = useStore((st) => st.settings);
  const update = useStore((st) => st.updateSettings);
  const dark = isDark(themeOf(settings.theme, settings.themes).page);
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme';
  return <button type="button" className={s.tool} title={label} aria-label={label} onClick={() => update(flipTheme(settings))}>
    {dark ? <Sun size={16} /> : <Moon size={16} />}
  </button>;
}

function Mark() {
  return <svg className={s.mark} viewBox="0 0 48 48" aria-hidden="true">
    <rect width="48" height="48" rx="14" fill="var(--primary-solid)" />
    <g transform="translate(5.2 3.6) scale(.8)">
      <path fill="var(--on-primary)" d="M7 39c1-7 6-11 12-15 4-3 7-6 7-11-4 6-9 7-13 8l-4 4-6-4 6-10 5-4 1-6 6 4c12 1 19 9 21 23-3-8-8-13-12-15 9 9 9 15 11 26H25c2-4 4-7 8-10-7 2-11 6-13 10H7Z" />
      <path fill="var(--primary-solid)" d="m12 13 6-3-2 4-4-1Z" />
      <path d="M7 45h37" stroke="var(--on-primary)" strokeWidth="3.6" strokeLinecap="round" />
    </g>
  </svg>;
}

export function Shell({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  const section = pathname === '/insights' ? '/games' : sectionOf(pathname, search);
  const [preference, setCompact] = usePreference<boolean | null>('compact', null);
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 1150px)').matches);
  const compact = preference ?? narrow;
  const [more, setMore] = useState(false);
  // Moves are played here. On a phone the room of the bar goes to the coach's buttons, and each of these pages has its own way out.
  const playing = pathname === '/train' || pathname === '/spar';
  const control = compact ? 'Expand sidebar' : 'Collapse sidebar';
  useLayoutEffect(() => {
    const media = matchMedia('(max-width: 1150px)');
    const change = () => setNarrow(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useLayoutEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [pathname]);

  const saveError = useStore(st => st.saveError);
  const damaged = useStore(st => st.damaged);
  return (
    <div className={cx(s.shell, compact && s.compact, playing && s.playing)}>
      <a className={s.skip} href="#main">Skip to content</a>
      <header className={s.rail}>
        <div className={s.brandRow}>
          <Link to="/" className={s.brand} aria-label={`${NAME}, home`}><Mark /><span>{NAME}</span></Link>
          <div>
            <ThemeSwitch />
            <button type="button" className={s.tool} data-rail title={control} aria-label={control} onClick={() => setCompact(!compact)}>
              {compact ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          </div>
        </div>
        <RepertoireMenu compact={compact} />
        <nav className={s.nav} aria-label="Main"><Sections compact={compact} /></nav>
        <nav className={s.phone} aria-label="Main">
          {PHONE.map(([label, to, Icon]) => <Link key={to} to={to} aria-current={section === to ? 'page' : undefined}>
            <Icon size={18} aria-hidden="true" />{label}
          </Link>)}
          <button type="button" aria-expanded={more} onClick={() => setMore(true)}><Ellipsis size={18} aria-hidden="true" />More</button>
        </nav>
        {more && <Dialog open title="More" onClose={() => setMore(false)}>
          <nav aria-label="More destinations" className={s.sheet}><Sections close={() => setMore(false)} /></nav>
        </Dialog>}
      </header>
      <main id="main" className={s.main} tabIndex={-1}>
        {saveError && (
          <p className={s.alert} role="alert">
            Changes aren't being saved in this browser ({saveError}). Download a backup from the Library so you don't lose work.
          </p>
        )}
        {damaged.length > 0 && (
          <p className={s.alert} role="alert">
            Can't be read any more in this browser and left out: {damaged.join(', ')}. If you have a backup, restore it in the Library.
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
