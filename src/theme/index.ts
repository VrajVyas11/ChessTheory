import { isHex } from './colour';
import { isDark, themeTokens, type ThemeColours, type Tokens } from './derive';

export * from './colour';
export * from './derive';

export interface Theme extends ThemeColours { id: string; name: string }

export const DEFAULT_THEME = 'paper';
export const THEMES: readonly Theme[] = [
  { id: DEFAULT_THEME, name: 'Warm paper', page: '#dad2c6', primary: '#b24d14', secondary: '#0f6e63' },
  { id: 'midnight', name: 'Midnight', page: '#141922', primary: '#3173d8', secondary: '#45b880' },
  { id: 'black', name: 'Black and white', page: '#000000', primary: '#ffffff', secondary: '#4fb8a4' },
  { id: 'slate', name: 'Slate', page: '#d2d8df', primary: '#2f5da8', secondary: '#8f4a1c' },
  { id: 'sage', name: 'Sage', page: '#d3dacb', primary: '#3f6b35', secondary: '#8c4630' },
  { id: 'rosewood', name: 'Rosewood', page: '#dfd1cd', primary: '#9b2f45', secondary: '#2c5f74' },
  { id: 'graphite', name: 'Graphite', page: '#1c1b19', primary: '#84b34f', secondary: '#e0a85a' },
  { id: 'forest', name: 'Forest', page: '#15201a', primary: '#d9a441', secondary: '#74c08f' },
  { id: 'espresso', name: 'Espresso', page: '#231a15', primary: '#e5803f', secondary: '#58b3a4' },
];

/** The chosen theme. One that is gone, or that this version doesn't know, gives the default. */
export const themeOf = (id: string, own: readonly Theme[]): Theme => own.find((t) => t.id === id) ?? THEMES.find((t) => t.id === id) ?? THEMES[0]!;

/** The first theme that is light, or dark: Warm paper, or Midnight in blue and green. */
export const basicTheme = (dark: boolean): Theme => THEMES.find((t) => isDark(t.page) === dark)!;

/** `lastTheme` is the last one used on the other side of the light/dark switch. */
export interface ThemeChoice { theme: string; lastTheme: string; themes: Theme[] }
/** Picks a theme and remembers the one it replaces if that is on the other side. */
export function pickTheme(now: ThemeChoice, id: string): Pick<ThemeChoice, 'theme' | 'lastTheme'> {
  const replaced = themeOf(now.theme, now.themes);
  return { theme: id, lastTheme: isDark(replaced.page) === isDark(themeOf(id, now.themes).page) ? now.lastTheme : replaced.id };
}
/** Goes from light to dark or back. */
export function flipTheme(now: ThemeChoice): Pick<ThemeChoice, 'theme' | 'lastTheme'> {
  const dark = isDark(themeOf(now.theme, now.themes).page);
  const last = themeOf(now.lastTheme, now.themes);
  return pickTheme(now, (isDark(last.page) !== dark ? last : basicTheme(!dark)).id);
}

/** Reads the user's own themes from storage or a backup, and leaves out what isn't one. */
export function readThemes(stored: unknown): Theme[] {
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((t: Partial<Theme> | null) => (t && typeof t.id === 'string' && t.id.startsWith('own-') && typeof t.name === 'string' && isHex(t.page) && isHex(t.primary) && isHex(t.secondary)
    ? [{ id: t.id, name: t.name, page: t.page, primary: t.primary, secondary: t.secondary }] : []));
}

/** index.html reads this before the first paint, so the page never shows another theme first. */
const KEY = 'chess-theory:theme';
const NAMES = Object.keys(themeTokens(THEMES[0]!));

export function applyTheme(theme: Theme): void {
  // tokens.css already has the default, so that one only takes the others away.
  const tokens: Tokens = theme.id === DEFAULT_THEME ? {} : themeTokens(theme);
  const { style } = document.documentElement;
  for (const name of NAMES) {
    if (tokens[name]) style.setProperty(name, tokens[name]);
    else style.removeProperty(name);
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tokens['--navbar-bg'] ?? '#ede8de');
  try {
    if (theme.id === DEFAULT_THEME) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(tokens));
  } catch { /* Without storage the theme comes a moment later. */ }
}
