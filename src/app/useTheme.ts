import { useLayoutEffect } from 'react';
import { useStore } from '@/store';
import { applyTheme, themeOf } from '@/theme';

/** Shows the chosen theme on every page, and each change to it at once. */
export function useTheme() {
  const id = useStore((s) => s.settings.theme);
  const own = useStore((s) => s.settings.themes);
  const ready = useStore((s) => s.ready);
  useLayoutEffect(() => { if (ready) applyTheme(themeOf(id, own)); }, [id, own, ready]);
}
