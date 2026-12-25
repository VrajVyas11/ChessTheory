import { ArrowUpDown, Copy, Eraser, Grid2x2, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as Press } from 'react';
import { EditBoard, PIECE_SRC, pieceName, squareUnder, type PieceCode } from '@/board';
import type { Color, Square } from '@/domain/types';
import type { Placement } from '@/board/position';
import { useStore } from '@/store';
import { Button, IconButton, Segmented } from '@/ui';
import x from '../explore/explore.module.css';
import { canCastle, CASTLING, edit, emptySetup, fenOf, PIECES, problemOf, startSetup, type Setup } from './position';
import s from './board.module.css';

type Tool = PieceCode | 'erase';
/** What the pointer that is down is doing: carrying a piece, or painting squares with the chosen tool. */
type Gesture =
  | { kind: 'carry'; id: number; code: PieceCode; from: Square | null; x: number; y: number; moved: boolean }
  | { kind: 'paint'; id: number; last: Square; put: PieceCode | null };

interface Props {
  setup: Setup; onChange: (change: (s: Setup) => Setup) => void;
  orientation: Color; onFlip: () => void;
  onAnalyse: () => void; onPlay: () => void; onCopy: (text: string, done: string) => void;
}

/** Any pieces on any squares: drag them, or choose one and press squares. */
export function Editor({ setup, onChange, orientation, onFlip, onAnalyse, onPlay, onCopy }: Props) {
  const coordinates = useStore((st) => st.settings.coordinates);
  const board = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const dragged = useRef(false);
  const [tool, setTool] = useState<Tool | null>(null);
  /** Chosen to go to the next square that is pressed. */
  const [picked, setPicked] = useState<Square | null>(null);
  const [hand, setHand] = useState<{ code: PieceCode; from: Square | null; x: number; y: number; over: Square | null; size: number } | null>(null);

  const fen = fenOf(setup);
  const problem = problemOf(setup);
  const change = (how: (p: Placement) => void) => onChange((now) => edit(now, how));
  const put = (square: Square, code: PieceCode | null) => change((p) => { if (code) p.set(square, code); else p.delete(square); });
  const move = (from: Square, to: Square) => change((p) => { const code = p.get(from); if (code && from !== to) { p.delete(from); p.set(to, code); } });
  const choose = (next: Tool) => { setPicked(null); setTool((now) => (now === next ? null : next)); };

  /** What a tool leaves on a square. The same piece again takes it away. */
  const result = (square: Square, with_: Tool) => (with_ === 'erase' || setup.placement.get(square) === with_ ? null : with_);
  const activate = (square: Square) => {
    if (tool) return put(square, result(square, tool));
    if (picked) { move(picked, square); setPicked(null); } else if (setup.placement.has(square)) setPicked(square);
  };

  const onPress = (square: Square, e: Press) => {
    if (gesture.current) return;
    if (e.button === 2) return put(square, null);
    if (e.button !== 0 || !e.isPrimary) return;
    dragged.current = false;
    if (tool) {
      const next = result(square, tool);
      gesture.current = { kind: 'paint', id: e.pointerId, last: square, put: next };
      return put(square, next);
    }
    if (picked && picked !== square) { move(picked, square); return setPicked(null); }
    const code = setup.placement.get(square);
    if (code) gesture.current = { kind: 'carry', id: e.pointerId, code, from: square, x: e.clientX, y: e.clientY, moved: false };
  };
  const onTake = (code: PieceCode, e: Press) => {
    if (gesture.current || e.button !== 0 || !e.isPrimary) return;
    dragged.current = false;
    gesture.current = { kind: 'carry', id: e.pointerId, code, from: null, x: e.clientX, y: e.clientY, moved: false };
  };

  const latest = useRef({ put, change, orientation, picked, setPicked });
  latest.current = { put, change, orientation, picked, setPicked };
  useEffect(() => {
    const under = (e: PointerEvent) => (board.current ? squareUnder(board.current, e.clientX, e.clientY, latest.current.orientation) : null);
    const onMove = (e: PointerEvent) => {
      const g = gesture.current;
      if (g?.id !== e.pointerId) return;
      const over = under(e);
      if (g.kind === 'paint') {
        if (over && over !== g.last) { g.last = over; latest.current.put(over, g.put); }
        return;
      }
      if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return;
      g.moved = dragged.current = true;
      latest.current.setPicked(null);
      setHand({ code: g.code, from: g.from, x: e.clientX, y: e.clientY, over, size: board.current!.getBoundingClientRect().width / 8 });
    };
    const onUp = (e: PointerEvent) => {
      const g = gesture.current;
      if (g?.id !== e.pointerId) return;
      gesture.current = null;
      setHand(null);
      if (g.kind === 'paint') return;
      if (!g.moved) {
        if (g.from) latest.current.setPicked(latest.current.picked === g.from ? null : g.from);
        return;
      }
      const over = under(e);
      // Let go beside the board, a piece is gone.
      if (over !== g.from) latest.current.change((p) => { if (g.from) p.delete(g.from); if (over) p.set(over, g.code); });
    };
    const onCancel = (e: PointerEvent) => { if (gesture.current?.id === e.pointerId) { gesture.current = null; setHand(null); } };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { gesture.current = null; setHand(null); setTool(null); latest.current.setPicked(null); } };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onCancel);
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onCancel);
      removeEventListener('keydown', onKey);
    };
  }, []);

  const replace = (next: Setup) => { setPicked(null); onChange(() => next); };
  const rows: ('w' | 'b')[] = orientation === 'white' ? ['b', 'w'] : ['w', 'b'];

  return <>
    <div className={x.boardCol}>
      <div className={x.boardRow}>
        <div className={`${x.board} ${s.edit}`} data-tool={tool ? '' : undefined} data-position={fen}>
          <EditBoard ref={board} placement={setup.placement} orientation={orientation} coordinates={coordinates} marked={hand ? hand.over : picked}
            lifted={hand?.from ?? null} label="Board to set up" onPress={onPress} onActivate={activate} onErase={(square) => put(square, null)} />
        </div>
      </div>
      <div className={`${x.controls} ${s.tools}`} role="toolbar" aria-label="Board controls">
        <Button size="sm" variant="ghost" aria-label="Starting position" onClick={() => replace(startSetup())}><Grid2x2 size={14} /><span>Start position</span></Button>
        <Button size="sm" variant="ghost" aria-label="Clear board" onClick={() => replace(emptySetup())}><Trash2 size={14} /><span>Clear</span></Button>
        <Button size="sm" variant="ghost" aria-label="Copy position" onClick={() => onCopy(fen, 'Position copied. You can paste it here or on another chess site.')}><Copy size={14} /><span>Copy</span></Button>
        <Button size="sm" variant="ghost" aria-label="Flip board (F)" onClick={onFlip}><ArrowUpDown size={14} /><span>Flip</span></Button>
      </div>
    </div>
    <section className={`${x.panel} ${s.panel}`} aria-label="Position">
      <div className={s.box}>
        {rows.map((side) => (
          <div key={side} className={s.pieces} role="group" aria-label={side === 'w' ? 'White pieces' : 'Black pieces'}>
            {PIECES.map((white) => {
              const code = `${side}${white[1]}` as PieceCode;
              return <button key={code} type="button" aria-label={pieceName(code)} aria-pressed={tool === code} onPointerDown={(e) => onTake(code, e)}
                onClick={(e) => { if (!dragged.current || e.detail === 0) choose(code); }}><img src={PIECE_SRC[code]} alt="" draggable={false} /></button>;
            })}
          </div>
        ))}
        <div className={s.hint}>
          <p>{tool === 'erase' ? 'Press the squares you want to empty.' : tool ? `Press squares to put a ${pieceName(tool)} there.` : 'Drag pieces on and off the board, or choose one and press squares.'}</p>
          <IconButton label="Remove pieces" variant="default" aria-pressed={tool === 'erase'} className={s.eraser} onClick={() => choose('erase')}><Eraser size={16} /></IconButton>
        </div>
      </div>

      <div className={s.line}>
        <h3>To move</h3>
        <Segmented<Color> label="To move" value={setup.turn} onChange={(turn) => onChange((now) => ({ ...now, turn, passant: '-' }))}
          options={[{ value: 'white', label: 'White' }, { value: 'black', label: 'Black' }]} />
      </div>
      <fieldset className={s.castling}>
        <legend>Castling allowed</legend>
        {CASTLING.map(({ right, name }) => {
          const possible = canCastle(setup.placement, right);
          return <label key={right} data-off={!possible || undefined} title={possible ? undefined : 'The king and the rook have to stand on their first squares.'}>
            <input type="checkbox" disabled={!possible} checked={possible && setup.castling.includes(right)}
              onChange={(e) => { const on = e.target.checked; onChange((now) => ({ ...now, castling: now.castling.replace(right, '') + (on ? right : '') })); }} />{name}
          </label>;
        })}
      </fieldset>

      <div className={s.go}>
        <p role="status" className={s.wrong}>{problem}</p>
        <Button variant="primary" size="lg" disabled={!!problem} onClick={onAnalyse}>Analyse this position</Button>
        <Button size="lg" disabled={!!problem} onClick={onPlay}>Play against Stockfish</Button>
      </div>
    </section>
    {hand && <img className={s.hand} src={PIECE_SRC[hand.code]} alt="" data-off={!hand.over || undefined} style={{ left: hand.x, top: hand.y, width: hand.size, height: hand.size }} />}
  </>;
}
