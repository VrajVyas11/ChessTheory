/** Colour maths in OKLCH, where the same lightness looks equally light in every hue. Colours are written as #rrggbb. */
export interface Lch { l: number; c: number; h: number }
type Three = [number, number, number];

export const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));
export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

const channels = (hex: string): Three => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Three;
const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encoded = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const byte = (v: number): string => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');

export function toLch(hex: string): Lch {
  const [r, g, b] = channels(hex).map((v) => linear(v / 255)) as Three;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(a, y), h: (Math.atan2(y, a) * 180) / Math.PI };
}

function toRgb({ l, c, h }: Lch): Three {
  const [a, b] = [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
}

/** Colours a screen can't show lose strength until it can, so the hue and lightness stay right. */
export function toHex(lch: Lch): string {
  const l = clamp(lch.l, 0, 1);
  let c = lch.c;
  while (c > 0 && toRgb({ l, c, h: lch.h }).some((v) => v < -0.0005 || v > 1.0005)) c = Math.max(0, c - 0.004);
  return `#${toRgb({ l, c, h: lch.h }).map((v) => byte(encoded(Math.max(0, v)))).join('')}`;
}

export const alpha = (hex: string, a: number): string => `rgba(${channels(hex).join(', ')}, ${Number(a.toFixed(3))})`;
/** `share` of the second colour laid over the first. */
export function mix(under: string, over: string, share: number): string {
  const [a, b] = [channels(under), channels(over)];
  return `#${a.map((v, i) => byte((v + (b[i]! - v) * share) / 255)).join('')}`;
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => linear(v / 255)) as Three;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast, 1 to 21. Small text needs 4.5; shapes need 3. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** The colour itself if it stands out enough from `against`, or else the nearest lighter (1) or darker (-1) one that does. */
export function reach(hex: string, against: string, ratio: number, way: 1 | -1): string {
  if (contrast(hex, against) >= ratio) return hex;
  const { l, c, h } = toLch(hex);
  for (let step = 0.01; step <= 1; step += 0.01) {
    const next = toHex({ l: l + way * step, c, h });
    if (contrast(next, against) >= ratio) return next;
  }
  return way > 0 ? '#ffffff' : '#000000';
}

/* ---- Hue, strength and brightness, for the sliders ---- */

export interface Hsv { h: number; s: number; v: number }
export function toHsv(hex: string): Hsv {
  const [r, g, b] = channels(hex).map((v) => v / 255) as Three;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: max ? (d / max) * 100 : 0, v: max * 100 };
}
export function fromHsv({ h, s, v }: Hsv): string {
  const f = (n: number) => { const k = (n + h / 60) % 6; return (v / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1))); };
  return `#${byte(f(5))}${byte(f(3))}${byte(f(1))}`;
}
