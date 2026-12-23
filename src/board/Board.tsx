import { Chess } from 'chess.js';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { destinations } from '@/domain/chess';
import type { Color, Shapes, Square } from '@/domain/types';
import { PieceLayer, type Held } from './PieceLayer';
import { fromXY, toXY } from './position';
import { PromotionPicker } from './PromotionPicker';
import { ArrowLayer, MarkLayer, NO_SHAPES, type Draft } from './ShapeLayer';
import { Squares } from './Squares';
import { advance, settle, startTrack } from './track';
import s from './Board.module.css';

export interface BoardProps {
  fen: string;
  orientation?: Color;
  lastMove?: { from: Square; to: Square } | null;
  /** Drawn by the app. */
  shapes?: Shapes;
  /** Drawn by hand; controlled. */
  userShapes?: Shapes;
  /** Right-drag draws an arrow, right-click a mark. Leave out to disable drawing. */
  onUserShapesChange?: (s: Shapes) => void;
  /** Whose pieces the user may move. Null means view only. */
  movable?: Color | 'both' | null;
  /** Called with a legal move in UCI, promotion included. If `fen` then stays the same, the piece goes back. */
  onMove?: (uci: string) => void;
  /** Small badge in the square's corner. */
  feedback?: { square: Square; tone: 'good' | 'bad' } | null;
  /** A larger badge of your own on a square, such as the class of a move. `label` is read by screen readers. */
  badge?: { square: Square; label: string; icon: ReactNode } | null;
  /** Colour for the squares of the last move instead of the usual yellow. */
  tint?: string;
  coordinates?: boolean;
  animationMs?: number;
  label?: string;
}

/** How long a dropped piece waits on its new square for the parent to accept the move. */
const ACCEPT_MS = 120;
const NO_TARGETS: readonly Square[] = [];
const NO_DESTINATIONS = new Map<Square, Square[]>();

/** What the pointer that is down is doing. Kept outside state: it changes with every pixel. */
type Gesture =
  | { kind: 'press'; id: number; square: Square; x: number; y: number; wasSelected: boolean; canDrag: boolean; touch: boolean }
  | { kind: 'drag'; id: number; square: Square; el: HTMLElement; touch: boolean; over: Square | null }
  | { kind: 'draw'; id: number; from: Square; to: Square | null };

const SAFE = { king: null, news: '' };
function checkOf(fen: string): { king: Square | null; news: string } {
  try {
    const chess = new Chess(fen);
    if (!chess.inCheck()) return SAFE;
    return { king: chess.findPiece({ type: 'k', color: chess.turn() })[0] ?? null, news: chess.isCheckmate() ? ' Checkmate.' : ' Check.' };
  } catch {
    return SAFE;
  }
}

export function Board({
  fen, orientation = 'white', lastMove = null, shapes = NO_SHAPES, userShapes = NO_SHAPES, onUserShapesChange,
  movable = null, onMove, feedback = null, badge: sticker = null, tint, coordinates = true, animationMs = 145, label = 'Chessboard',
}: BoardProps) {
  const root = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  /** The piece that must jump, not slide, to its place in the next commit. */
  const snapping = useRef<HTMLElement | null>(null);

  const [track, setTrack] = useState(() => startTrack(fen));
  const [selected, setSelected] = useState<Square | null>(null);
  const [lifted, setLifted] = useState<Square | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [promoting, setPromoting] = useState<(Held & { byKeyboard: boolean }) | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cursor, setCursor] = useState<Square | null>(null);

  // A new position: work out what moved during render, so that the first paint is already right.
  if (track.fen !== fen) {
    setTrack(advance(track, fen, held?.to ?? null));
    setSelected(null);
    setLifted(null);
    setHeld(null);
    setPromoting(null);
  }

  const legal = useMemo(() => {
    if (!movable) return NO_DESTINATIONS;
    const turn = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    return movable === 'both' || movable === turn ? destinations(fen) : NO_DESTINATIONS;
  }, [fen, movable]);
  const pickable = useMemo(() => new Set(legal.keys()), [legal]);
  const check = useMemo(() => checkOf(fen), [fen]);
  const targets = (selected && legal.get(selected)) || NO_TARGETS;
  const canMove = (from: Square | null, to: Square | null) => !!from && !!to && !!legal.get(from)?.includes(to);

  /* ---- Effects ---- */

  useLayoutEffect(() => {
    const el = snapping.current;
    if (!el) return;
    snapping.current = null;
    el.getBoundingClientRect(); // applies the new place while transitions are still off
    el.removeAttribute('data-snap');
  });

  // Whatever was being dragged belongs to the old position.
  useLayoutEffect(() => () => letGo(), [fen, orientation]);

  useEffect(() => {
    if (!track.ghosts.length && !track.pieces.some((p) => p.moved || p.fresh)) return;
    const t = setTimeout(() => setTrack((now) => (now === track ? settle(now) : now)), animationMs + 60);
    return () => clearTimeout(t);
  }, [track, animationMs]);

  useEffect(() => {
    if (!held || promoting) return;
    const t = setTimeout(() => setHeld(null), ACCEPT_MS);
    return () => clearTimeout(t);
  }, [held, promoting]);

  const cancel = useCallback(() => {
    letGo();
    setSelected(null);
    setLifted(null);
    setPromoting(null);
    setHeld(null);
    setDraft(null);
  }, []);

  const busy = !!(selected || promoting || lifted);
  useEffect(() => {
    if (!busy) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation(); // Escape puts the piece back first; it closes a dialog only when nothing is held
      const back = promoting?.byKeyboard ? promoting.from : null;
      cancel();
      if (back) cell(back)?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, promoting, cancel]);

  /* ---- Moves ---- */

  function commit(from: Square, to: Square, dropped: boolean) {
    setSelected(null);
    const pawn = track.placement.get(from)?.[1] === 'P';
    if (pawn && (to[1] === '8' || to[1] === '1')) {
      setHeld({ from, to });
      setPromoting({ from, to, byKeyboard: !!root.current?.contains(document.activeElement) });
      return;
    }
    if (dropped) setHeld({ from, to });
    onMove?.(from + to);
  }

  function promote(kind: 'q' | 'n' | 'r' | 'b') {
    if (!promoting) return;
    if (promoting.byKeyboard) cell(promoting.to)?.focus({ preventScroll: true });
    setPromoting(null);
    onMove?.(promoting.from + promoting.to + kind);
  }

  /** Click, Enter or Space on a square. */
  function activate(square: Square) {
    if (canMove(selected, square)) commit(selected!, square, false);
    else setSelected(pickable.has(square) && square !== selected ? square : null);
  }

  /* ---- Pointer ---- */

  function cell(square: Square): HTMLElement | null {
    return root.current?.querySelector<HTMLElement>(`[data-square="${square}"]`) ?? null;
  }

  function squareAt(e: { clientX: number; clientY: number; target: EventTarget }): Square | null {
    const box = root.current!.getBoundingClientRect();
    if (!box.width) return (e.target as Element).closest?.<HTMLElement>('[data-square]')?.dataset.square ?? null; // not laid out
    return fromXY(Math.floor(((e.clientX - box.left) / box.width) * 8), Math.floor(((e.clientY - box.top) / box.height) * 8), orientation);
  }

  function setOver(g: Extract<Gesture, { kind: 'drag' }>, square: Square | null) {
    if (g.over === square) return;
    if (g.over) cell(g.over)?.removeAttribute('data-over');
    g.over = square;
    if (square) cell(square)?.setAttribute('data-over', '');
  }

  /** Ends the gesture. A dragged piece slides home unless it is about to be placed somewhere (`snap`). */
  function letGo(snap = false) {
    const g = gesture.current;
    gesture.current = null;
    if (g && root.current?.hasPointerCapture?.(g.id)) root.current.releasePointerCapture(g.id);
    if (g?.kind !== 'drag') return;
    setOver(g, null);
    if (snap) {
      g.el.setAttribute('data-snap', '');
      snapping.current = g.el;
    }
    g.el.removeAttribute('data-dragging');
    g.el.style.removeProperty('--dx');
    g.el.style.removeProperty('--dy');
  }

  function follow(g: Extract<Gesture, { kind: 'drag' }>, e: PointerEvent) {
    const box = root.current!.getBoundingClientRect();
    const size = box.width / 8;
    const home = toXY(g.square, orientation);
    const dx = e.clientX - box.left - (home.x + 0.5) * size;
    const dy = e.clientY - box.top - (home.y + 0.5) * size - (g.touch ? size * 0.55 : 0); // keep it clear of the finger
    g.el.style.setProperty('--dx', `${dx}px`);
    g.el.style.setProperty('--dy', `${dy}px`);
    const square = fromXY(Math.floor((e.clientX - box.left) / size), Math.floor((e.clientY - box.top) / size), orientation);
    setOver(g, canMove(g.square, square) ? square : null);
  }

  function onPointerDown(e: PointerEvent) {
    if (promoting || !e.isPrimary) return;
    const square = squareAt(e);
    if (!square) return;

    if (e.button === 2 && onUserShapesChange) {
      gesture.current = { kind: 'draw', id: e.pointerId, from: square, to: square };
      root.current?.setPointerCapture?.(e.pointerId);
      setDraft({ from: square, to: square, done: false });
      return;
    }
    if (e.button !== 0) return;
    if (onUserShapesChange && (userShapes.arrows.length || userShapes.marks.length)) onUserShapesChange(NO_SHAPES);

    const canDrag = pickable.has(square);
    const wasSelected = selected === square;
    gesture.current = { kind: 'press', id: e.pointerId, square, x: e.clientX, y: e.clientY, wasSelected, canDrag, touch: e.pointerType === 'touch' };
    if (canDrag) {
      root.current?.setPointerCapture?.(e.pointerId);
      setSelected(square);
    }
  }

  function onPointerMove(e: PointerEvent) {
    let g = gesture.current;
    if (!g || g.id !== e.pointerId) return;

    if (g.kind === 'draw') {
      const to = squareAt(e);
      if (to === g.to) return;
      g.to = to;
      setDraft({ from: g.from, to: to ?? g.from, done: false });
      return;
    }
    // The other mouse button puts the piece back.
    if (e.pointerType === 'mouse' && e.buttons & 2) return cancel();

    if (g.kind === 'press') {
      if (!g.canDrag || Math.hypot(e.clientX - g.x, e.clientY - g.y) < (g.touch ? 6 : 3)) return;
      const el = root.current?.querySelector<HTMLElement>(`[data-at="${g.square}"]`);
      if (!el) return;
      el.setAttribute('data-dragging', g.touch ? 'touch' : 'mouse');
      g = gesture.current = { kind: 'drag', id: g.id, square: g.square, el, touch: g.touch, over: null };
      setLifted(g.square);
    }
    follow(g, e);
  }

  /** The browser took the touch over, to scroll the page for example. */
  function onPointerCancel(e: PointerEvent) {
    const g = gesture.current;
    if (g?.id !== e.pointerId) return;
    if (g.kind === 'press') letGo();
    else cancel();
  }

  function onPointerUp(e: PointerEvent) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const square = squareAt(e);

    if (g.kind === 'draw') {
      letGo();
      if (square) toggleShape(g.from, square);
      setDraft(square ? { from: g.from, to: square, done: true } : null);
      return;
    }
    if (g.kind === 'drag') {
      const ok = canMove(g.square, square);
      letGo(ok);
      setLifted(null);
      if (ok) commit(g.square, square!, true);
      else if (square !== g.square) setSelected(null);
      return;
    }
    letGo();
    if (square !== g.square) { if (!g.canDrag) setSelected(null); return; }
    if (canMove(selected, square) && !g.canDrag) commit(selected!, square, false);
    else if (!g.canDrag || g.wasSelected) setSelected(null);
  }

  function toggleShape(from: Square, to: Square) {
    const { arrows, marks } = userShapes;
    if (from === to) {
      const rest = marks.filter((m) => m.square !== from);
      onUserShapesChange?.({ arrows, marks: rest.length < marks.length ? rest : [...marks, { square: from, tone: 'user' }] });
    } else {
      const rest = arrows.filter((a) => a.from !== from || a.to !== to);
      onUserShapesChange?.({ marks, arrows: rest.length < arrows.length ? rest : [...arrows, { from, to, tone: 'user' }] });
    }
  }

  /** The mouse does not take focus, so page shortcuts such as the arrow keys keep working after a move. */
  function onMouseDown(e: MouseEvent) {
    if (promoting) return;
    e.preventDefault();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body && !root.current?.contains(active)) active.blur();
  }

  /** Assistive technology clicks without a pointer. */
  function onClick(e: MouseEvent) {
    if (e.detail !== 0 || promoting) return;
    const square = (e.target as Element).closest<HTMLElement>('[data-square]')?.dataset.square;
    if (square) activate(square);
  }

  /* ---- Keyboard ---- */

  const focusSquare = cursor ?? (orientation === 'white' ? 'e2' : 'e7');

  function onKeyDown(e: KeyboardEvent) {
    const square = (e.target as HTMLElement).dataset.square;
    if (!square || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) activate(square);
      return;
    }
    const { x, y } = toXY(square, orientation);
    const next = {
      ArrowLeft: [x - 1, y], ArrowRight: [x + 1, y], ArrowUp: [x, y - 1], ArrowDown: [x, y + 1], Home: [0, y], End: [7, y],
    }[e.key];
    if (!next) return;
    e.preventDefault();
    e.stopPropagation();
    const to = fromXY(next[0]!, next[1]!, orientation);
    if (to) cell(to)?.focus();
  }

  const place = sticker && toXY(sticker.square, orientation);
  const badge = feedback && toXY(feedback.square, orientation);
  return (
    <div className={s.frame} data-coordinates={coordinates || undefined}>
    <div ref={root} className={s.board} data-tinted={tint ? '' : undefined} style={{ '--ms': `${animationMs}ms`, '--tint': tint } as React.CSSProperties}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onMouseDown={onMouseDown} onClick={onClick} onKeyDown={onKeyDown}
      onFocus={(e) => { if (e.target.dataset.square) setCursor(e.target.dataset.square); }}
      onContextMenu={onUserShapesChange && ((e) => e.preventDefault())}>
      <Squares placement={track.placement} orientation={orientation} coordinates={coordinates} selected={selected} targets={targets}
        movable={pickable} lastFrom={lastMove?.from} lastTo={lastMove?.to} check={check.king} cursor={focusSquare} label={label} />
      <MarkLayer shapes={shapes} userShapes={userShapes} orientation={orientation} />
      <PieceLayer key={orientation} track={track} orientation={orientation} held={held} lifted={lifted} />
      <ArrowLayer key={`arrows-${orientation}`} shapes={shapes} userShapes={userShapes} draft={draft} orientation={orientation} />
      {badge && (
        <div key={feedback.square + feedback.tone} className={s.badge} data-tone={feedback.tone} role="img" aria-label={feedback.tone === 'good' ? 'Right move' : 'Wrong move'}
          style={{ left: `${Math.min(badge.x + 1, 7.82) * 12.5}%`, top: `${Math.max(badge.y, 0.18) * 12.5}%` }}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d={feedback.tone === 'good' ? 'M5 10.6l3.3 3.3L15 6.8' : 'M6.2 6.2l7.6 7.6M13.8 6.2l-7.6 7.6'} /></svg>
        </div>
      )}
      {place && (
        <div key={sticker.square + sticker.label} className={s.sticker} role="img" aria-label={sticker.label}
          style={{ left: `${Math.min(place.x + 0.96, 7.74) * 12.5}%`, top: `${Math.max(place.y + 0.04, 0.26) * 12.5}%` }}>{sticker.icon}</div>
      )}
      {promoting && (
        <PromotionPicker square={promoting.to} orientation={orientation} onPick={promote} onCancel={cancel} />
      )}
      <div className="sr-only" aria-live="polite">{track.news}{track.news && check.news}</div>
    </div>
    </div>
  );
}
