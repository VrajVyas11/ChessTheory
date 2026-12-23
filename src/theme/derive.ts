import { alpha, clamp, contrast, mix, reach, toHex, toLch } from './colour';

/** What a theme is made of. Everything else follows from these three. */
export interface ThemeColours { page: string; primary: string; secondary: string }
export type Tokens = Record<string, string>;

const WHITE = '#ffffff';
const INK = '#14110e';
/** Colours with a meaning of their own, as in tokens.css and classes.css. A theme only makes them lighter or darker. */
export const MEANING: Tokens = {
  '--state-success': '#16703F', '--state-warn': '#8A5200', '--state-danger': '#B42323', '--state-info': '#1D5FBF',
  '--cls-brilliant': '#0A6F78', '--cls-great': '#2B5FA5', '--cls-best': '#2E6B1F', '--cls-excellent': '#476A14', '--cls-good': '#5A6A3A', '--cls-book': '#7A5230',
  '--cls-forced': '#5E564C', '--cls-inaccuracy': '#855800', '--cls-mistake': '#A8480A', '--cls-miss': '#B03052', '--cls-blunder': '#B42323',
};
export const CHARTS: Tokens = { '--chart-1': '#0E7C8F', '--chart-2': '#C2571A', '--chart-3': '#6B4FD0', '--chart-4': '#0E7A48', '--chart-5': '#C2365A' };

export const isDark = (page: string): boolean => toLch(page).l < 0.5;

/** A colour to fill a button with, and the colour of the label on it. */
function fill(colour: string, card: string, dark: boolean): [string, string] {
  let bg = reach(colour, card, 3, dark ? 1 : -1);
  for (;;) {
    if (contrast(WHITE, bg) >= 4.5) return [bg, WHITE];
    if (contrast(INK, bg) >= 4.5) return [bg, INK];
    // A middle tone that suits neither label: a little further from the card.
    const { l, c, h } = toLch(bg);
    bg = toHex({ l: l + (dark ? 0.01 : -0.01), c, h });
  }
}

/** All colours of the app. The page colour gives the hue and says whether the theme is light or dark; text always stays readable. */
export function themeTokens({ page, primary, secondary }: ThemeColours): Tokens {
  const from = toLch(page);
  const dark = isDark(page);
  const way = dark ? 1 : -1;
  // Middle tones leave no room for cards and text, and strong ones tire the eyes over a whole screen.
  const l = dark ? Math.min(from.l, 0.3) : clamp(from.l, 0.84, 0.93);
  const c = Math.min(from.c, dark ? 0.045 : 0.05);
  const tone = (lightness: number, strength = 1) => toHex({ l: lightness, c: c * strength, h: from.h });
  const up = 1 - l;
  // The page may be fully black, but cards on it still have to stand out.
  const low = Math.max(l, 0.15);
  const s = dark
    ? { end: l - 0.015, card: low + 0.045, raised: low + 0.075, inset: low + 0.1, chip: low + 0.13, deep: low + 0.17, subtle: low + 0.11, line: low + 0.19, strong: low + 0.42 }
    : { end: l - 0.022, card: l + up * 0.48, raised: l + up * 0.67, inset: l + up * 0.23, chip: l + up * 0.11, deep: l - 0.035, subtle: l + up * 0.15, line: l - 0.062, strong: l - 0.31 };
  const base = tone(l), card = tone(s.card, 0.8), raised = tone(s.raised, 0.65), inset = tone(s.inset), chip = tone(s.chip);
  // Small text may stand on any of these, so it has to be readable on the one that is closest to it.
  const hardest = dark ? chip : base;
  const ink = (lightness: number) => toHex({ l: lightness, c: Math.min(c, 0.02), h: from.h });
  const text = (lightness: number) => reach(ink(lightness), hardest, 4.5, way);
  const [t0, t1, t2, muted] = dark ? [text(0.95), text(0.89), text(0.78), text(0.72)] : [text(0.235), text(0.3), text(0.42), text(0.49)];

  const accent = (colour: string) => {
    const [solid, on] = fill(colour, card, dark);
    const lch = toLch(solid);
    const words = (shift: number) => reach(toHex({ ...lch, l: lch.l + way * shift }), mix(hardest, solid, 0.16), 4.5, way);
    return { solid, on, hover: toHex({ ...lch, l: lch.l + (on === WHITE ? -0.06 : 0.05) }), text: words(dark ? 0.02 : 0.08), strong: words(dark ? 0.07 : 0.14) };
  };
  const main = accent(primary);
  const second = accent(secondary);
  const tint = (a: number) => (dark ? Math.min(0.75, a * 1.5) : a);
  // A very light main colour, such as white, needs less of it to show.
  const share = (a: number) => (dark ? a * clamp(1.5 - (toLch(main.solid).l - 0.7) * 2.7, 0.7, 1.5) : a);
  const p = (a: number) => alpha(main.solid, share(a));
  const selected = mix(card, main.solid, share(0.24));
  const sideWhite = dark ? ink(0.93) : raised;
  const shade = (a: number) => (dark ? `rgba(0, 0, 0, ${Number(Math.min(0.6, a * 3).toFixed(2))})` : alpha(t0, a));
  const edge = (a: number) => (dark ? `rgba(255, 255, 255, 0.06)` : alpha(t0, a));

  const meaning = Object.fromEntries(Object.entries(MEANING).map(([name, colour]) => [name, dark ? reach(reach(colour, inset, 4.5, way), selected, 4, way) : reach(colour, card, 4.5, way)]));
  const charts = Object.fromEntries(Object.entries(CHARTS).map(([name, colour]) => [name, reach(colour, card, 4.5, way)]));
  const washes = Object.fromEntries((['success', 'warn', 'danger', 'info'] as const).flatMap((k) => {
    const colour = meaning[`--state-${k}`]!;
    return [[`--state-${k}-bg`, alpha(colour, tint(0.09))], [`--state-${k}-border`, alpha(colour, tint(0.32))]];
  }));

  return {
    'color-scheme': dark ? 'dark' : 'light',
    '--bg-base': `linear-gradient(180deg, ${base} 0%, ${tone(s.end)} 100%)`, '--bg-base-start': base, '--bg-base-end': tone(s.end),
    '--surf-0': card, '--surf-1': raised, '--surf-2': inset, '--surf-3': chip, '--surf-deep': tone(s.deep), '--surf-overlay': alpha(t0, dark ? 0.09 : 0.06),
    '--border-subtle': tone(s.subtle), '--border-default': tone(s.line), '--border-strong': tone(s.strong),
    '--border-primary': p(0.34), '--border-primary-h': p(0.64),
    '--primary': main.solid, '--primary-solid': main.solid, '--primary-hover': main.hover, '--on-primary': main.on,
    '--primary-text': main.text, '--text-primary': main.text, '--primary-text-b': main.strong,
    '--primary-bg': p(0.1), '--primary-bg-h': p(0.16), '--primary-bg-act': p(0.24), '--primary-glow': p(0.08), '--primary-border': p(0.38),
    '--secondary': second.solid, '--secondary-text': second.text, '--on-secondary': second.on,
    '--secondary-bg': alpha(second.solid, tint(0.09)), '--secondary-border': alpha(second.solid, tint(0.3)),
    '--text-0': t0, '--text-1': t1, '--text-2': t2, '--text-3': ink(dark ? 0.62 : 0.58), '--text-warm': t0, '--text-warm-muted': muted, '--text-label': t2,
    ...meaning, ...washes, ...charts, '--on-state': dark ? INK : WHITE, '--mark-bg': alpha(charts['--chart-3']!, tint(0.1)),
    '--side-white': sideWhite, '--marker': reach(main.solid, sideWhite, 3, -1), '--side-black': dark ? ink(0.14) : t0, '--piece-edge': dark ? 'drop-shadow(0 0 1px rgba(255, 255, 255, 0.85))' : 'none',
    '--disabled-text': alpha(t2, 0.45), '--disabled-bg': chip,
    '--scroll-track': tone(s.deep), '--scroll-thumb': alpha(tone(s.strong), 0.5), '--scroll-thumb-h': p(0.6),
    '--navbar-bg': card, '--navbar-border': alpha(t0, 0.1), '--backdrop': dark ? 'rgba(0, 0, 0, 0.62)' : alpha(t0, 0.55),
    '--shadow-sm': `0 1px 4px ${shade(0.1)}, 0 0 0 1px ${edge(0.04)}`,
    '--shadow-card': `0 2px 10px ${shade(0.1)}, 0 1px 2px ${shade(0.06)}, 0 0 0 1px ${edge(0.05)}`,
    '--shadow-panel': `0 4px 20px ${shade(0.12)}, 0 1px 4px ${shade(0.07)}, 0 0 0 1px ${edge(0.04)}`,
    '--shadow-modal': `0 12px 48px ${shade(0.18)}, 0 2px 8px ${shade(0.1)}`,
  };
}

/** A new theme that fits together: the page has a hint of the main colour, and the second one is across the colour wheel. */
export function randomColours(dark: boolean, random = Math.random): ThemeColours {
  const hue = random() * 360;
  const other = hue + 140 + random() * 80;
  return {
    page: toHex(dark ? { l: 0.17 + random() * 0.07, c: 0.008 + random() * 0.025, h: hue - 25 + random() * 50 } : { l: 0.85 + random() * 0.06, c: 0.008 + random() * 0.018, h: hue - 25 + random() * 50 }),
    primary: toHex(dark ? { l: 0.72, c: 0.13, h: hue } : { l: 0.52, c: 0.14, h: hue }),
    secondary: toHex(dark ? { l: 0.74, c: 0.1, h: other } : { l: 0.47, c: 0.09, h: other }),
  };
}
