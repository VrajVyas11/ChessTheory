import '@/games/classes.css';
import { useId, type ReactNode } from 'react';
import { cx } from '@/ui';
import type { Mood } from './moods';
import type { CoachId } from './types';
import s from './coaches.module.css';

interface Art {
  /** The outline of the piece, and further parts of it such as a ball on top. */
  piece: ReactNode;
  /** Cuts in the piece, drawn in the colour of the ground. */
  cuts: ReactNode;
  /** Fine lines, only at sizes where they can be told apart. */
  ground: string;
  shade: string;
  /** The side in the shade at small sizes, if it isn't the right half. */
  dark?: string;
}

/** A line that swells from nothing, as a burin cuts it. It bends by `sag` and ends `end` thick. */
const cut = (x1: number, y1: number, x2: number, y2: number, sag: number, end: number): string => {
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2 + sag];
  return `M${x1} ${y1}Q${mx} ${my} ${x2} ${y2 - end / 2}V${y2 + end / 2}Q${mx} ${my + end / 2} ${x1} ${y1}Z`;
};
const rows = (from: number, to: number, step: number, line: (y: number, i: number) => string): string => {
  let d = '';
  for (let y = from, i = 0; y <= to; y += step, i++) d += line(y, i);
  return d;
};

const polar = (cx0: number, cy0: number, r: number, degrees: number): string => {
  const a = degrees * Math.PI / 180;
  return `${(cx0 + r * Math.cos(a)).toFixed(1)} ${(cy0 + r * Math.sin(a)).toFixed(1)}`;
};

const ART: Record<CoachId, Art> = {
  // A bishop upright in the middle, on the diagonals it moves along.
  clara: {
    piece: <>
      <circle cx="48" cy="15.6" r="3.7" />
      <path d="M48 18.6C56.5 25 62.6 33.6 62.6 42.2 62.6 49.6 57 54.6 48 54.6S33.4 49.6 33.4 42.2C33.4 33.6 39.5 25 48 18.6Z" />
      <path d="M34.6 56.3H61.4A2.9 2.9 0 0 1 61.4 62.1H34.6A2.9 2.9 0 0 1 34.6 56.3Z" />
      <path d="M38.2 63.8H57.8C57.8 75 62 83 71 96H25C34 83 38.2 75 38.2 63.8Z" />
    </>,
    cuts: <path d="M50.6 35.4 57.4 25.8" strokeWidth="2.6" />,
    ground: rows(-90, 96, 6.4, (y) => `M0 ${y}L96 ${y + 96}M96 ${y}L0 ${y + 96}`),
    shade: rows(22, 94, 2.3, (y, i) => cut(49 + (i % 2) * 3, y, 74, y - 1.5, 2.4, 1.5)),
  },
  // A rook, square to the viewer, on the files and ranks of the board.
  edmund: {
    piece: <path d="M25.5 20.5H35.4V27H43.2V20.5H52.8V27H60.6V20.5H70.5V35.6C70.5 39.4 66.4 41.6 63.4 43.8L62.4 47C62.4 65 65.4 78 70 96H26C30.6 78 33.6 65 33.6 47L32.6 43.8C29.6 41.6 25.5 39.4 25.5 35.6Z" />,
    cuts: <><path d="M26 34.4H70" strokeWidth="1.7" /><path d="M33 45.6H63" strokeWidth="1.7" /></>,
    ground: rows(0, 96, 6.4, (y) => `M0 ${y}H96M${y} 0V96`),
    shade: rows(22, 94, 2.3, (y, i) => cut(48 + (i % 2) * 3, y, 73, y, 0, 1.5)),
  },
  // A knight turned to the left and close up, on lines that run from where it looks.
  rhea: {
    piece: <path d="M32 96C31.5 84 39 76 46.5 66.5 49 63 50 60 49.6 57 46 60.2 41.5 61 37.6 62.6 35.4 63.6 34 66 31.2 66.6 28.6 67 26.8 65.6 26.6 63.6 22.4 64.2 18.8 60.6 19 56.6 19.2 53.6 21.4 51.4 22.8 48.6 25.2 44 27 39.8 29.4 35.6 30.8 33 33.4 30.8 35 28.6 35.6 25.4 35 21 36.2 14.6 39.4 17 41.6 19.8 42.8 22.6 43.6 19.6 44.6 17.4 46.6 14.8 48.6 18 49.4 21 49.6 24.2 54.5 23.6 59.5 25.6 62.8 29.4L61.2 30.8C66 32.4 69.4 36.6 71 41.4L69 42C73 45.4 75.2 50.6 75.8 56L73.6 56.2C77 61 78 67 77.8 73L75.6 72.8C78 79 78 87 77 96Z" />,
    cuts: <>
      <path d="M33 39C34.6 35.8 38.6 34.8 41.4 36.8 39.8 39.8 36 41 33 39Z" fill="var(--ground)" stroke="none" />
      <path d="M22 57.8C22.8 55.4 25.4 54.6 27.4 55.6 26.4 58 24 59 22 57.8Z" fill="var(--ground)" stroke="none" />
      <path d="M26.6 63.6C28.6 62.2 31 61.8 33.6 62.2" strokeWidth="1.5" />
      <path d="M49.6 57C53.6 52.6 54 46.6 50.6 41.4" strokeWidth="1.7" />
      <path d="M49.6 24.2C57.5 32 62 46 61 60 60.2 73 57 85 57 98" strokeWidth="1.5" />
    </>,
    ground: rows(0, 23, 1, (i) => {
      const [x, y] = [Math.cos(i * 0.2618 + 0.1), Math.sin(i * 0.2618 + 0.1)];
      return `M${(12 + 13 * x).toFixed(1)} ${(60 + 13 * y).toFixed(1)}L${(12 + 120 * x).toFixed(1)} ${(60 + 120 * y).toFixed(1)}`;
    }),
    shade: rows(27, 96, 3.1, (y) => { const x = 50 + 11.5 * Math.sin(Math.min(1, (y - 24) / 34) * 1.571) - Math.max(0, y - 66) * 0.15; return cut(x, y, x + 21, y + 8, -2.5, 2); })
      + rows(66, 94, 2.3, (y, i) => cut(47 - i * 0.2, y + 1, 38 - i * 0.9, y + 2, 1, 1.3)),
    dark: 'M49.6 24.2C57.5 32 62 46 61 60 60.2 73 57 85 57 98H96V0H49.6Z',
  },
  // A pawn, plain and solid, on the ranks it walks up.
  otis: {
    piece: <>
      <circle cx="48" cy="33" r="15.5" />
      <path d="M31.2 49.6H64.8A3.3 3.3 0 0 1 64.8 56.2H31.2A3.3 3.3 0 0 1 31.2 49.6Z" />
      <path d="M39.4 58H56.6C57 71 65 81 77 96H19C31 81 39 71 39.4 58Z" />
    </>,
    cuts: null,
    ground: rows(3, 96, 3.2, (y) => `M0 ${y}H96`),
    shade: rows(19, 94, 2.3, (y, i) => cut(49 + (i % 2) * 3, y, 78, y - 2, 2.8, 1.5)),
  },
  // A queen in the crested helmet, on the weave of a loom.
  athena: {
    piece: <>
      <path d="M37 71H59L60 76C61 85 65 91 74 97H22C31 91 35 85 36 76Z" />
      <path d="M17.5 40C14 18 30 5.5 48 5.5S82 18 78.5 40L68.5 39C68.5 25 60 17.5 48 17.5S27.5 25 27.5 39Z" />
      <path d="M30.5 41C29.5 27.5 37 20.5 48 20.5S66.5 27.5 65.5 41C65 51 65.5 58 61.5 66.5L52.8 74H43.2L34.5 66.5C30.5 58 31 51 30.5 41Z" />
    </>,
    cuts: <>
      <path d="M33.6 44.2C36.8 40.4 42.4 41 45 46.4 41.4 49.6 36 49 33.6 44.2ZM62.4 44.2C59.2 40.4 53.6 41 51 46.4 54.6 49.6 60 49 62.4 44.2Z" fill="var(--ground)" stroke="none" />
      <path d="M43.4 53.5 48 63.5 52.6 53.5 53.2 75H42.8Z" fill="var(--ground)" stroke="none" />
      <path d="M31.5 37.5C37 33.8 44 35 48 40.5 52 35 59 33.8 64.5 37.5" strokeWidth="1.6" />
      <path d="M35 80.5C43 83.5 53 83.5 61 80.5" strokeWidth="1.6" />
      <path d={rows(-172, -8, 13.7, (a) => `M${polar(48, 40, 23.5, a)}L${polar(48, 40, 30.5, a)}`)} strokeWidth="1.1" />
    </>,
    ground: rows(0, 15, 1, (y) => rows(0, 7, 1, (x) => `M${x * 12.8 + (y % 2) * 6.4} ${y * 6.4}h6.4`)) + rows(3.2, 96, 6.4, (x) => `M${x} 0V96`),
    shade: rows(42, 94, 2.3, (y, i) => cut(53 + (i % 2) * 3, y, 78, y - 1.5, 2, 1.5)),
  },
  // A king as the old wanderer: a wide hat over the lost eye, a long beard, and a raven on the shoulder.
  odin: {
    piece: <>
      <path d="M33 66C22 71 14 82 11 97H85C83 86 78 78 70 73L60 66Z" />
      <path d="M66.5 66C66.5 56 71 49 78 48.6L87.5 52.6 81 55.2C82.5 64 79 72.5 71.5 77L60 91 62 78.5Z" />
      <path d="M33.5 39H62.5C63.5 48 63 53 63.5 58 62.5 71 55 79 47 91 40 79 33 71 32.5 58 33 53 32.5 48 33.5 39Z" />
      <path d="M31.5 34C34 21 42 10.5 53.5 6.5 54.5 15 60 24 65.5 31.5Z" />
      <path d="M10.5 44.5C20 35.5 33 31.5 48 30.5S74 30 85.5 33.5C76 39.5 62 40.5 48 42S21 46 10.5 44.5Z" />
    </>,
    cuts: <>
      <path d="M51.5 47.5C54 44.7 57.6 44.7 60 46.8 57.5 49.5 54 49.8 51.5 47.5Z" fill="var(--ground)" stroke="none" />
      <path d="M41 45 38.8 54.5" strokeWidth="1.7" />
      <path d="M48 57.5C44 55.5 39 57 35.5 62.5M48 57.5C52 55.5 57 57 60.5 62.5" strokeWidth="1.7" />
      <path d="M47.5 63V82M42 64C42 71 43.5 76 45.5 80.5M53.5 64C53.5 71 52 76 49.8 80.5" strokeWidth="1.3" />
      <path d="M77 52.6H77.1" strokeWidth="2.2" /><path d="M71.5 60C71 67 69 73 64.5 79.5M76 62C75 68 72.5 72 69 75.5" strokeWidth="1.2" /><path d="M31 72C25 77 21.5 84 20 95M37 80C33 85 31 90 30.5 96" strokeWidth="1.5" />
      <path d="M34 29.5C43 27 53 26 61.5 26.5" strokeWidth="1.5" />
    </>,
    ground: rows(3, 96, 9.3, (x, i) => `M${x} ${(i % 2) * 6}V${40 + (i % 3) * 8}M${x} ${10 + (i % 4) * 5}l4 4M${x} ${20 + (i % 3) * 6}l${i % 2 ? 4 : -4} 4M${x} ${58 + (i % 2) * 5}V96M${x} ${66 + (i % 3) * 5}l${i % 2 ? -4 : 4} 4`),
    shade: rows(12, 44, 2.3, (y, i) => cut(56 + (i % 2) * 3, y, 86, y + 1.5, 2, 1.5)) + rows(47, 66, 2.3, (y, i) => cut(57.5 + (i % 2) * 1.5, y + 3.5, 65, y + 3, 1, 1.4)),
  },
  // A king with the horned crown and the square, curled beard, before the bricks of Uruk.
  gilgamesh: {
    piece: <>
      <path d="M31 72C21 77 15 86 12 97H84C81 86 75 77 65 72Z" />
      <path d="M34 40C25 41 22.5 47 23.5 53 24.2 58 20.5 60 18 63.5 22 70 30 71 35 67ZM62 40C71 41 73.5 47 72.5 53 71.8 58 75.5 60 78 63.5 74 70 66 71 61 67Z" />
      <path d="M33 37H63V80C58 84.5 38 84.5 33 80Z" />
      <path d="M40 14.5C42 9 54 9 56 14.5L63.5 38.5H32.5Z" />
      <path d="M34 38.5C21 39.5 14 31.5 17.5 19.5 20.5 28 27 31.5 36 31.2ZM62 38.5C75 39.5 82 31.5 78.5 19.5 75.5 28 69 31.5 60 31.2Z" />
      <path d="M37 28.5C29 28.8 25.5 22.5 28 14 30.5 19.8 34 22 39 21.8ZM59 28.5C67 28.8 70.5 22.5 68 14 65.5 19.8 62 22 57 21.8Z" />
    </>,
    cuts: <>
      <path d="M38.5 21.5C43 23 53 23 58 21.5M35.5 30.8C43 32.8 53 32.8 60.5 30.800" strokeWidth="1.5" />
      <path d="M35.5 45.5C39 42.2 44.5 42.5 48 46 51.5 42.5 57 42.2 60.5 45.5" strokeWidth="2.3" />
      <path d="M36.8 49.8C39 47.3 43 47.4 45.3 50.3 42.5 52 39 51.9 36.8 49.8ZM59.2 49.8C57 47.3 53 47.4 50.7 50.3 53.5 52 57 51.9 59.2 49.8Z" fill="var(--ground)" stroke="none" />
      <path d="M28.5 46C32 47.5 32 52 28.5 53.5M26 58.5C31 58.5 32.5 63 28.5 66M67.5 46C64 47.5 64 52 67.5 53.5M70 58.5C65 58.5 63.5 63 67.5 66" strokeWidth="1.4" />
      <path d="M36 61.5C37.5 57 45 55.2 48 58 51 55.2 58.5 57 60 61.500" strokeWidth="1.7" />
      <path d={rows(66.5, 80, 4.8, (y, i) => rows(36 + (i % 2) * 2.5, 57, 5.2, (x) => `M${x} ${y}a2.1 2.1 0 1 0 2.1-2.1`))} strokeWidth="1.2" />
    </>,
    ground: rows(1, 96, 7.5, (y, i) => `M0 ${y}H96${rows((i % 2) * 8, 96, 16, (x) => `M${x} ${y}v7.5`)}`),
    shade: rows(24, 94, 2.3, (y, i) => cut(56 + (i % 2) * 3, y, 82, y - 0.5, 1.5, 1.5)),
  },
  // A knight with the head of the jackal, before the reeds of the river.
  anubis: {
    piece: <>
      <path d="M50 30C65 25.5 75 37 77 53 78.5 69 82 83 87 97H33C40 85 44.5 73 45 58Z" />
      <path d="M58 33 62.5 6.5C68.5 14 71 25 69.5 38Z" />
      <path d="M10.5 51C11.5 46.8 18 46.2 24.5 44 33 41 38 33.5 47 31 57 28.8 63.5 34.5 63.5 43.5 63.5 54 56 61.5 46.5 62.5 38 62.5 30 59 21 58 14.5 57.5 10 55.5 10.5 51Z" />
      <path d="M44 34.5 46.5 4C54.5 11.5 59.5 23 59.5 36.5Z" />
    </>,
    cuts: <>
      <path d="M34.5 44.5C38 41.3 43 41.3 46.5 45 42.5 47.4 38 47.2 34.5 44.5Z" fill="var(--ground)" stroke="none" />
      <path d="M46 45 54.5 47.5M42 48.5 44 53.5" strokeWidth="1.6" />
      <path d="M13.5 54C21 53.2 28 55.2 35 54.2" strokeWidth="1.5" />
      <path d="M10.5 51C11 48.6 13.5 47.8 16.5 47.3 16 49.5 13.5 51.3 10.5 51Z" fill="var(--ground)" stroke="none" />
      <path d="M49.5 12.5C52.5 18.5 53.5 25 53 32" strokeWidth="1.6" />
      <path d={rows(0, 5, 1, (i) => `M${(48 - i * 2.3).toFixed(1)} ${66 + i * 5.2}C${58 - i} ${70 + i * 5.2} ${68 + i} ${69 + i * 5.2} ${(77.5 + i * 1.4).toFixed(1)} ${63 + i * 5.2}`)} strokeWidth="1.7" />
      <path d="M67 41.5C71 43 73.5 43 75 42.5M66.5 49C70.5 50.5 74 50.5 76.5 49.5M63.5 56.5C68 58.5 73 58.5 77 57" strokeWidth="1.7" />
    </>,
    ground: rows(2, 96, 6.4, (x, i) => `M${x} 96V${18 + (i * 7) % 5 * 7}m-1.5 0q1.5-7 1.5-9q0 2 1.5 9`),
    shade: rows(34, 60, 2.3, (y, i) => cut(50 + (i % 2) * 3, y + 3, 64, y - 2, 2, 1.3)) + rows(8, 34, 2.3, (y) => cut(63 + (y - 8) * 0.05, y + 3, 72, y + 2, 0, 1.3)),
    dark: 'M50 30C58 34 64 40 63.5 46 62 56 56 62 46 62L33 97H96V0H56Z',
  },
};

/** Wedges of light from a point, wide at the rim. */
const rays = (x: number, y: number, inner: number, outer: number, from: number, to: number, step: number, width: number): string =>
  rows(from, to, step, (a, i) => `M${polar(x, y, inner + (i % 2) * 5, a)}L${polar(x, y, outer, a - width / (1 + i % 2))}L${polar(x, y, outer, a + width / (1 + i % 2))}Z`);
/** Lines that fall from the top, each ending somewhere else. */
const falling = (step: number, reach: number, slant: number): string =>
  rows(4, 110, step, (x, i) => { const y = reach * (0.55 + ((i * 37) % 10) / 22); return `M${x - 0.8} 0H${x + 0.8}L${(x - slant * y).toFixed(1)} ${y.toFixed(1)}Z`; });
const rings = rows(12, 44, 5.4, (r) => `M${48 - r} 44a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`);

/** Light and lines behind the piece. Moods without an entry keep the pattern of the coach. */
const LIGHT: Partial<Record<Mood, { d: string; line?: boolean; opacity: number }>> = {
  thinking: { d: rings, line: true, opacity: 0.55 },
  pleased: { d: rays(48, 48, 33, 42, 0, 349, 11.25, 1.6), opacity: 0.7 },
  great: { d: rays(48, 98, 30, 120, 192, 348, 13, 2.6), opacity: 0.5 },
  brilliant: { d: rays(48, 46, 12, 70, 0, 349, 11.25, 3.4), opacity: 0.85 },
  inaccuracy: { d: falling(11, 40, 0.18), opacity: 0.4 },
  mistake: { d: falling(7, 62, 0.3), opacity: 0.45 },
  blunder: { d: falling(4.6, 74, 0), opacity: 0.5 },
};

/** One half of a laurel wreath: pairs of leaves along an arc. The other half is its mirror image. */
const LEAVES = Array.from({ length: 7 }, (_, i) => 100 + i * 17).flatMap((a, i) => [-1, 1].map((side) => ({ at: polar(48, 48, 33.5, a), turn: a + 90 + side * 30, size: 1.05 - i * 0.04 })));
const Laurel = () => (
  <g className={s.front} fill="var(--relief)" stroke="var(--ground)" strokeWidth="1.1" paintOrder="stroke">
    {[1, -1].map((x) => (
      <g key={x} transform={x < 0 ? 'matrix(-1 0 0 1 96 0)' : undefined}>
        <path d={`M${polar(48, 48, 33.5, 92)}A33.5 33.5 0 0 1 ${polar(48, 48, 33.5, 206)}`} fill="none" stroke="var(--relief)" strokeWidth="1.2" />
        {LEAVES.map(({ at, turn, size }, i) => <path key={i} transform={`translate(${at}) rotate(${turn}) scale(${size.toFixed(2)})`} d="M0 0C2.5-3.6 7.5-3.6 11 0 7.5 2.8 2.5 2.8 0 0Z" />)}
      </g>
    ))}
  </g>
);
const Book = () => (
  <g className={s.front} strokeLinejoin="round">
    <path d="M48 63.5C41 58.5 29 57.5 17.5 60.5V80.5C29 77.5 41 78.5 48 83.5 55 78.5 67 77.5 78.5 80.5V60.5C67 57.5 55 58.5 48 63.5Z" fill="var(--relief)" stroke="var(--ground)" strokeWidth="3" paintOrder="stroke" />
    <path d="M48 63.5V83.5M23 65.2C30 63.8 37 64.3 43 66.8M23 70C30 68.6 37 69.1 43 71.6M23 74.8C30 73.4 37 73.9 43 76.4M73 65.2C66 63.8 59 64.3 53 66.8M73 70C66 68.6 59 69.1 53 71.6M73 74.8C66 73.4 59 73.9 53 76.4" fill="none" stroke="var(--ground)" strokeWidth="1.3" />
  </g>
);
/** What a pawn becomes on its best day. */
const Crown = () => <path className={s.front} d="M37.5 19.5 34.5 6.5 42.2 12 48 3.5 53.8 12 61.5 6.5 58.5 19.5Z" fill="var(--relief)" stroke="var(--ground)" strokeWidth="2.4" strokeLinejoin="round" paintOrder="stroke" />;
/** A tower doesn't bend, it cracks. */
const Crack = ({ far }: { far: boolean }) => <path className={s.front} d={far ? 'M55 20.5 50.5 31 56 39 48.5 50 54.5 60 47 72 51 84' : 'M55 20.5 50.5 31 56 39 51.5 47'} fill="none" stroke="var(--ground)" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />;

/**
 * The emblem of a coach: a chess piece cut into a medal. It is decoration, so the name has to stand next to it.
 * The mood shows in how the piece stands, in the light behind it and in the colour of the medal; the places are in the CSS.
 */
export function Portrait({ id, size, mood = 'calm', className }: { id: CoachId; size: number; mood?: Mood; className?: string }) {
  const key = useId();
  const { piece, cuts, ground, shade, dark = 'M48 0H96V96H48Z' } = ART[id];
  const fine = size >= 40;
  const light = LIGHT[mood];
  const crack = id === 'edmund' && (mood === 'mistake' || mood === 'blunder');
  return (
    <svg className={cx(s.portrait, className)} data-coach={id} data-mood={mood} data-tinted={!['calm', 'thinking', 'finished'].includes(mood) || undefined} width={size} height={size} viewBox="0 0 96 96" aria-hidden="true">
      <defs>
        <clipPath id={`${key}f`}><circle cx="48" cy="48" r={fine ? 41 : 44} /></clipPath>
        <clipPath id={`${key}p`}>{piece}</clipPath>
      </defs>
      <circle className={s.edge} cx="48" cy="48" r="48" />
      <circle className={s.field} cx="48" cy="48" r="41.5" />
      <g clipPath={`url(#${key}f)`}>
        {fine && <g key={mood} className={s.back}>
          {light && <path d={light.d} opacity={light.opacity} {...(light.line ? { fill: 'none', stroke: 'var(--relief)', strokeWidth: 0.9 } : { fill: 'var(--relief)' })} />}
          {!light && <path d={ground} fill="none" stroke="var(--relief)" strokeWidth=".55" opacity=".3" />}
        </g>}
        {/* Where the chance was, and nobody is standing. */}
        {mood === 'miss' && <g className={s.front} fill="none" stroke="var(--relief)" strokeWidth="1.5" strokeDasharray="3 2.6" opacity=".85">{piece}</g>}
        <g className={s.body}>
          <g fill="var(--relief)" stroke="var(--ground)" strokeWidth={fine ? 2.4 : 0} paintOrder="stroke">{piece}<rect x="17" y="97.5" width="62" height="9" rx="3" /></g>
          <g clipPath={`url(#${key}p)`}>{fine ? !(crack && mood === 'blunder') && <path d={shade} fill="var(--ground)" /> : <path d={dark} fill="var(--ground)" opacity=".24" />}</g>
          <g fill="none" stroke="var(--ground)" strokeLinecap="round">{cuts}</g>
          {crack && <Crack far={mood === 'blunder'} />}
          {id === 'otis' && mood === 'brilliant' && <Crown />}
        </g>
        {mood === 'blunder' && <path className={s.front} d="M4 77.5H92M24 81H46M54 81H76" fill="none" stroke="var(--relief)" strokeWidth="1.3" />}
        {mood === 'book' && <Book />}
        {mood === 'finished' && <Laurel />}
      </g>
      {fine ? <>
        <circle cx="48" cy="48" r="41" fill="none" stroke="var(--relief)" strokeWidth={mood === 'brilliant' ? 2.2 : 0.9} />
        <circle cx="48" cy="48" r="44.4" fill="none" stroke="var(--beads)" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="0 3.1" />
        <circle className={s.line} cx="48" cy="48" r="47.3" fill="none" strokeWidth="1.4" />
      </> : <circle className={s.line} cx="48" cy="48" r="45.5" fill="none" strokeWidth="3" />}
    </svg>
  );
}
