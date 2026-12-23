import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyTheme, basicTheme, CHARTS, contrast, flipTheme, fromHsv, isDark, isHex, MEANING, mix, pickTheme, randomColours, readThemes, THEMES, themeOf, themeTokens, toHex, toHsv, toLch, type ThemeColours } from '.';

const css = ['src/styles/tokens.css', 'src/games/classes.css'].map((f) => readFileSync(f, 'utf8')).join('\n');
const inCss = Object.fromEntries([...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name!, value!]));

/** The same numbers on every run. */
function dice(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}
const random = dice(7);
const anyHex = () => fromHsv({ h: random() * 360, s: random() * 100, v: random() * 100 });
const corners = ['#000000', '#ffffff', '#808080', '#ff0000', '#00ff00', '#0000ff', '#ffff00'];
const cases: ThemeColours[] = [
  ...THEMES,
  ...corners.flatMap((page) => corners.map((primary) => ({ page, primary, secondary: corners[(corners.indexOf(primary) + 3) % 7]! }))),
  ...Array.from({ length: 150 }, () => ({ page: anyHex(), primary: anyHex(), secondary: anyHex() })),
  ...Array.from({ length: 50 }, (_, i) => randomColours(i % 2 === 0, random)),
];

describe('colours', () => {
  it('come back the same from OKLCH and from the sliders', () => {
    for (const hex of [...corners, ...Array.from({ length: 200 }, anyHex)]) {
      expect(toHex(toLch(hex))).toBe(hex);
      expect(fromHsv(toHsv(hex))).toBe(hex);
    }
  });
  it('have the contrast WCAG gives them', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });
});

describe('themeTokens', () => {
  it('gives every colour token of the default theme, so none stays behind from Warm paper', () => {
    const other = ['--font-body', '--font-display', '--r-pill', '--r-sm', '--r', '--r-lg', '--focus', '--ease', '--bar', '--on-dark', '--on-dark-2'];
    const made = Object.keys(themeTokens(THEMES[1]!)).filter((name) => name.startsWith('--'));
    expect(made.sort()).toEqual(Object.keys(inCss).filter((name) => !other.includes(name)).sort());
  });

  it('starts from the same state, move class and chart colours as the style sheets', () => {
    for (const [name, value] of Object.entries({ ...MEANING, ...CHARTS })) expect(inCss[name]!.toLowerCase(), name).toBe(value.toLowerCase());
  });

  it('comes close to the hand-made default for the same three colours', () => {
    const tokens = themeTokens(THEMES[0]!);
    for (const name of ['--bg-base-start', '--surf-0', '--surf-1', '--surf-2', '--surf-3', '--border-default', '--text-0', '--text-1', '--text-2', '--primary', '--primary-text', '--secondary', '--secondary-text']) {
      const [made, real] = [toLch(tokens[name]!), toLch(inCss[name]!)];
      expect(Math.abs(made.l - real.l), name).toBeLessThan(0.035);
      expect(Math.abs(made.c - real.c), name).toBeLessThan(0.02);
    }
  });

  it('keeps everything readable, whatever the three colours are', () => {
    for (const colours of cases) {
      const t = themeTokens(colours);
      const check = (front: string, back: string, ratio: number) => expect(contrast(t[front]!, t[back]!), `${front} on ${back} for ${JSON.stringify(colours)}`).toBeGreaterThanOrEqual(ratio);
      for (const text of ['--text-0', '--text-1', '--text-2', '--text-warm-muted', '--primary-text', '--secondary-text']) for (const back of ['--bg-base-start', '--surf-0', '--surf-1', '--surf-2', '--surf-3']) check(text, back, 4.4);
      check('--on-primary', '--primary-solid', 4.5);
      check('--on-secondary', '--secondary', 4.5);
      check('--primary', '--surf-0', 3);
      check('--secondary', '--surf-0', 3);
      check('--side-black', '--side-white', 10);
      check('--marker', '--side-white', 3);
      for (const name of Object.keys(MEANING)) { check(name, '--surf-0', 4.5); check('--on-state', name, 4.4); }
      for (const name of Object.keys(CHARTS)) check(name, '--surf-0', 3);
      expect(Object.values(t).join()).not.toMatch(/NaN|undefined/);
    }
  });

  it('keeps move colours readable on the selected row of every dark theme', () => {
    for (const theme of THEMES.filter((x) => isDark(x.page))) {
      const t = themeTokens(theme);
      const share = Number(/([\d.]+)\)$/.exec(t['--primary-bg-act']!)![1]);
      const row = mix(t['--surf-0']!, t['--primary']!, share);
      for (const name of Object.keys(MEANING)) expect(contrast(t[name]!, row), `${name} in ${theme.name}`).toBeGreaterThanOrEqual(3.9);
    }
  });

  it('can be fully black, with cards that still stand out', () => {
    const t = themeTokens(THEMES.find((x) => x.id === 'black')!);
    expect(t).toMatchObject({ '--bg-base-start': '#000000', '--primary': '#ffffff' });
    expect(toLch(t['--surf-0']!).l).toBeGreaterThan(0.18);
  });

  it('has a dark theme for a dark page only', () => {
    expect(themeTokens({ ...THEMES[0]!, page: '#202020' })['color-scheme']).toBe('dark');
    expect(themeTokens({ ...THEMES[0]!, page: '#b0b0b0' })['color-scheme']).toBe('light');
    for (let i = 0; i < 50; i++) for (const dark of [true, false]) {
      const made = randomColours(dark, random);
      expect(Object.values(made).every(isHex)).toBe(true);
      expect(isDark(made.page)).toBe(dark);
    }
  });
});

describe('choosing', () => {
  const own = [{ id: 'own-1', name: 'Cave', page: '#101010', primary: '#ff8800', secondary: '#00ccaa' }];

  it('has a blue and green dark theme behind the switch, and goes back to the theme used before', () => {
    const start = { theme: 'sage', lastTheme: 'paper', themes: own };
    const dark = { ...start, ...flipTheme(start) };
    expect(dark.theme).toBe('midnight');
    expect(basicTheme(true).id).toBe('midnight');
    expect(flipTheme(dark).theme).toBe('sage');
    // Another dark theme takes its place.
    const cave = { ...dark, ...pickTheme(dark, 'own-1') };
    expect(cave).toMatchObject({ theme: 'own-1', lastTheme: 'sage' });
    const light = { ...cave, ...flipTheme(cave) };
    expect(light.theme).toBe('sage');
    expect(flipTheme(light).theme).toBe('own-1');
  });

  it('switches sides even if the last theme is gone or has changed sides', () => {
    expect(flipTheme({ theme: 'midnight', lastTheme: 'own-gone', themes: [] }).theme).toBe('paper');
    expect(flipTheme({ theme: 'midnight', lastTheme: 'own-1', themes: own }).theme).toBe('paper');
  });

  it('gives the default for a theme that is gone', () => expect(themeOf('dark', own).id).toBe('paper'));

  it('reads only real themes from a backup', () => {
    expect(readThemes(undefined)).toEqual([]);
    expect(readThemes([null, 3, { ...own[0], page: 'url(x)' }, { ...own[0], id: 'paper' }, { ...own[0], extra: 1 }])).toEqual(own);
  });
});

describe('applyTheme', () => {
  const root = document.documentElement;
  beforeEach(() => { root.removeAttribute('style'); localStorage.clear(); });

  it('sets the colours, keeps them for the next start, and leaves nothing behind for the default', () => {
    applyTheme(basicTheme(true));
    expect(root.style.getPropertyValue('--primary')).toBe(themeTokens(basicTheme(true))['--primary']);
    expect(JSON.parse(localStorage.getItem('chess-theory:theme')!)).toEqual(themeTokens(basicTheme(true)));
    applyTheme(THEMES[0]!);
    expect(root.style).toHaveLength(0);
    expect(localStorage.getItem('chess-theory:theme')).toBeNull();
  });
});
