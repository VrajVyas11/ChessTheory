import { ArrowUpDown, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, ClipboardCopy, Copy, Undo2 } from 'lucide-react';
import { useMemo, useRef, useState, useImperativeHandle, useLayoutEffect, type Ref } from 'react';
import { EvalBar } from '@/analysis';
import { Board } from '@/board';
import { basedOn } from '@/domain/own';
import type { Color, Shapes } from '@/domain/types';
import { squaresOf } from '@/shared';
import { useStore } from '@/store';
import { Button, IconButton } from '@/ui';
import { lineText } from './lineText';
import type { Say } from './Notice';
import type { Explorer } from './useExplorer';
import s from './explore.module.css';

const EMPTY: Shapes = { arrows: [], marks: [] };
export interface AnalysisDisplay {
  advice: (fen: string, shapes: Shapes) => void;
  score: (fen: string, cp: number | null, mate: number | null) => void;
  preview: (fen: string, uci?: string) => void;
}

interface Props {
  ref: Ref<AnalysisDisplay>;
  x: Explorer; orientation: Color; engineOn: boolean; showEngine: boolean;
  /** Draw the note's arrows. Off while the engine or database is open, where they'd look like its advice. */
  ideas: boolean; onFlip: () => void; onUndo: () => void; say: Say;
}

export function BoardColumn({ ref, x, orientation, engineOn, showEngine, ideas, onFlip, onUndo, say }: Props) {
  const coordinates = useStore((st) => st.settings.coordinates);
  const canUndo = useStore((st) => !!st.undoStack[x.rep.id]?.length);
  // Updating the live evaluation and hover arrows must not render the move tree.
  const [advice, setAdvice] = useState({ fen: '', shapes: EMPTY });
  const [hover, setHover] = useState({ fen: '', shapes: EMPTY });
  const [live, setLive] = useState<{ fen: string; cp: number | null; mate: number | null }>();
  useLayoutEffect(() => {
    setHover(previous => previous.shapes === EMPTY ? previous : { fen: '', shapes: EMPTY });
  }, [x.fen]);
  useImperativeHandle(ref, () => ({
    advice: (fen, shapes) => setAdvice({ fen, shapes }),
    score: (fen, cp, mate) => setLive({ fen, cp, mate }),
    preview: (fen, uci) => {
      const move = squaresOf(uci ?? '');
      setHover({ fen, shapes: move ? { arrows: [{ ...move, tone: 'plan' }], marks: [] } : EMPTY });
    },
  }), []);
  const score = live?.fen === x.fen && live.cp !== null ? live : { cp: x.home?.cp ?? null, mate: null };
  const shapes = hover.fen === x.fen && hover.shapes !== EMPTY ? hover.shapes
    : showEngine && engineOn ? (advice.fen === x.fen ? advice.shapes : EMPTY)
    : ideas ? x.shapes : EMPTY;
  const lastMove = useMemo(() => squaresOf(x.uci), [x.uci]);
  const button = useRef(0);

  const copy = (text: string, done: string) => {
    if (!navigator.clipboard) return say('This browser is not allowing copying.');
    navigator.clipboard.writeText(text).then(() => say(done), () => say('This browser is not allowing copying.'));
  };
  return (
    <div className={s.boardCol}>
      <div className={s.boardRow}>
        {/* The board clears drawings on a left click. These are saved with the move, so only a right-drag may change them. */}
        <div className={s.board} onPointerDownCapture={(e) => { button.current = e.button; }}>
          <Board
            fen={x.fen} orientation={orientation} coordinates={coordinates} lastMove={lastMove} shapes={shapes}
            userShapes={x.userShapes} onUserShapesChange={(drawn) => { if (button.current === 2) x.draw(drawn); }}
            movable="both" onMove={x.play} label="Analysis board"
          />
        </div>
        {engineOn && <div className={s.evalBar}><EvalBar cp={score.cp} mate={score.mate} orientation={orientation} /></div>}
      </div>
      <div className={s.controls} role="toolbar" aria-label="Board controls">
        <IconButton label="First position (Home)" onClick={() => x.move('first')}><ChevronFirst size={18} /></IconButton>
        <IconButton label="Previous move (left arrow)" onClick={() => x.move('prev')}><ChevronLeft size={20} /></IconButton>
        <IconButton label="Next move (right arrow)" onClick={() => x.move('next')}><ChevronRight size={20} /></IconButton>
        <IconButton label="End of the line (End)" onClick={() => x.move('last')}><ChevronLast size={18} /></IconButton>
        <span className={s.gap} />
        <IconButton label="Undo last change (Ctrl+Z)" disabled={!canUndo} onClick={onUndo}><Undo2 size={16} /></IconButton>
        {(!basedOn(x.rep) || x.scratchMove || x.node.custom) && <Button size="sm" variant="ghost" aria-label="Copy line as PGN" onClick={() => copy(lineText(x), 'Line copied as PGN.')}><ClipboardCopy size={14} /><span>Copy PGN</span></Button>}
        <Button size="sm" variant="ghost" aria-label="Copy position as FEN" onClick={() => copy(x.fen, 'Position copied as FEN.')}><Copy size={14} /><span>Copy FEN</span></Button>
        <Button size="sm" variant="ghost" aria-label="Flip board (F)" onClick={onFlip}><ArrowUpDown size={14} /><span>Flip board</span></Button>
      </div>
    </div>
  );
}
