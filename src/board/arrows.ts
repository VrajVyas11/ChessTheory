import type { Color, Square } from '@/domain/types';
import { toXY } from './position';

/** All lengths are in squares; the overlay's viewBox is 8 by 8. */
const TAIL_GAP = 0.36;
const TAIL = 0.05;
const NECK = 0.085;
const HEAD = 0.2;
const HEAD_LENGTH = 0.34;
const BEND = 0.26;

interface V { x: number; y: number }
const at = (p: V, u: V, k: number): V => ({ x: p.x + u.x * k, y: p.y + u.y * k });
const left = (u: V): V => ({ x: u.y, y: -u.x });
const n = (v: number) => String(Math.round(v * 1000) / 1000);
const pt = (p: V) => `${n(p.x)} ${n(p.y)}`;

export interface ArrowPath {
  /** Filled outline. */
  outline: string;
  /** Centre line from tail to tip, used for the draw-in. */
  spine: string;
  length: number;
}

/**
 * Outline of an arrow. Knight moves bend: the long leg first, then the short one.
 * `crowded` stops the tip short of the centre so that several arrows into one square fan out around it.
 */
export function arrowPath(from: Square, to: Square, orientation: Color, crowded = false): ArrowPath {
  const a = toXY(from, orientation);
  const b = toXY(to, orientation);
  const start = { x: a.x + 0.5, y: a.y + 0.5 };
  const end = { x: b.x + 0.5, y: b.y + 0.5 };
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const tipGap = crowded ? 0.27 : 0.08;

  if (Math.abs(dx * dy) === 2) {
    const u = Math.abs(dx) === 2 ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
    const v = Math.abs(dx) === 2 ? { x: 0, y: Math.sign(dy) } : { x: Math.sign(dx), y: 0 };
    const corner = at(start, u, 2);
    const tail = at(start, u, TAIL_GAP);
    const tip = at(end, v, -tipGap);
    const neck = at(tip, v, -HEAD_LENGTH);
    // The inside of the bend is on the side the arrow turns towards.
    const inner = { x: v.x - u.x, y: v.y - u.y };
    const mid = NECK * 0.88;
    const inside = at(corner, inner, mid);
    const outside = at(corner, inner, -mid);
    const r = BEND - 2 * mid;
    return {
      outline: [
        `M${pt(at(tail, v, TAIL))}`,
        `L${pt(at(inside, u, -r))}Q${pt(inside)} ${pt(at(inside, v, r))}`,
        `L${pt(at(neck, u, -NECK))}L${pt(at(neck, u, -HEAD))}L${pt(tip)}L${pt(at(neck, u, HEAD))}L${pt(at(neck, u, NECK))}`,
        `L${pt(at(outside, v, BEND))}Q${pt(outside)} ${pt(at(outside, u, -BEND))}`,
        `L${pt(at(tail, v, -TAIL))}Z`,
      ].join(''),
      spine: `M${pt(tail)}L${pt(corner)}L${pt(tip)}`,
      length: 2 - TAIL_GAP + 1 - tipGap,
    };
  }

  const length = Math.hypot(dx, dy) || 1;
  const u = { x: dx / length, y: dy / length };
  const side = left(u);
  const tail = at(start, u, TAIL_GAP);
  const tip = at(end, u, -tipGap);
  const neck = at(tip, u, -HEAD_LENGTH);
  return {
    outline: [
      `M${pt(at(tail, side, TAIL))}`,
      `L${pt(at(neck, side, NECK))}L${pt(at(neck, side, HEAD))}L${pt(tip)}L${pt(at(neck, side, -HEAD))}L${pt(at(neck, side, -NECK))}`,
      `L${pt(at(tail, side, -TAIL))}Z`,
    ].join(''),
    spine: `M${pt(tail)}L${pt(tip)}`,
    length: length - TAIL_GAP - tipGap,
  };
}
