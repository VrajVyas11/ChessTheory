export interface Back { to: string; label: string }

/** Where a training session was started from, read off its address. The navigation marks that section, and leaving goes back to it. */
export function backFrom(params: URLSearchParams): Back {
  const chapter = params.get('chapter');
  const mode = params.get('mode');
  if (params.get('from') === 'practice') return { to: '/practice', label: 'Back to Practice' };
  if (params.get('from') === 'repertoire') return { to: `/repertoire${params.get('node') ? `?node=${params.get('node')}` : ''}`, label: 'Back to your repertoire' };
  if (params.get('from') === 'explore') return { to: `/explore?node=${params.get('line') ?? 'root'}`, label: 'Back to Explore' };
  if (chapter) return { to: `/learn/${chapter}`, label: 'Back to the chapter' };
  if (mode === 'line') return { to: '/lines', label: 'Back to all lines' };
  if (mode === 'learn') return { to: '/', label: 'Back to Today' };
  return { to: '/practice', label: 'Back to Practice' };
}

/** The main navigation entry a page belongs to. */
export function sectionOf(pathname: string, search: string): string {
  const at = pathname === '/train' ? backFrom(new URLSearchParams(search)).to : pathname;
  if (at === '/spar' || at === '/puzzles' || at === '/test' || at === '/endgames' || at === '/model' || at.startsWith('/model/')) return '/practice';
  if (at === '/lines' || at.startsWith('/repertoire')) return '/learn';
  return `/${at.split(/[/?]/)[1] ?? ''}`;
}
