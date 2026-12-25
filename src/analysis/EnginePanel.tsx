import { AlertCircle, Cpu, RotateCw } from 'lucide-react';
import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { formatLine, isSquare, turnOf } from '@/domain/chess';
import type { Shapes } from '@/domain/types';
import { Button, Card, Segmented, cx } from '@/ui';
import { canRunFull, cancelDownload, downloadFull, useFullEngine } from './build';
import { formatEval, retryEngine } from './engine';
import { useEngine } from './useEngine';
import s from './analysis.module.css';

const EMPTY_SHAPES: Shapes = { arrows: [], marks: [] };
const LINE_COUNTS = [1, 2, 3, 4, 5] as const;

function firstPlyFromFen(fen: string): number {
  const parts = fen.split(' ');
  const fullmove = Number.parseInt(parts[5] ?? '1', 10);
  const move = Number.isFinite(fullmove) && fullmove > 0 ? fullmove : 1;
  return turnOf(fen) === 'black' ? move * 2 : move * 2 - 1;
}

/** Only the move for the side to play. Later moves belong to both sides and would read as one player's plan. */
function moveArrow(uci: string | undefined): Shapes {
  const from = uci?.slice(0, 2) ?? '';
  const to = uci?.slice(2, 4) ?? '';
  return isSquare(from) && isSquare(to) ? { arrows: [{ from, to, tone: 'plan' }], marks: [] } : EMPTY_SHAPES;
}

function scoreChipClass(cp: number, mate: number | null): string | undefined {
  if (mate !== null) return mate > 0 || (mate === 0 && cp > 0) ? s.scoreWhite : s.scoreBlack;
  if (cp >= 50) return s.scoreWhite;
  if (cp <= -50) return s.scoreBlack;
  return s.scoreEven;
}

/** Which Stockfish runs, and the way to the stronger one. */
function Version() {
  const { status, share, error } = useFullEngine();
  const [possible] = useState(canRunFull);
  if (!possible) return null;
  if (status === 'ready') return <p className={s.version}>Full-strength Stockfish 19</p>;
  return (
    <div className={s.version}>
      <span role={error ? 'alert' : undefined}>{status === 'loading' ? `Downloading the full version · ${Math.floor(share * 100)}%` : error ?? 'Standard Stockfish 19. The full version is stronger.'}</span>
      {status === 'loading' ? <Button size="sm" onClick={cancelDownload}>Cancel</Button>
        : <Button size="sm" onClick={() => void downloadFull()}>{status === 'error' ? 'Try again' : 'Download · 95 MB'}</Button>}
    </div>
  );
}

export function EnginePanel({
  fen,
  seconds,
  startOn = false,
  onPlay,
  onShapes, onScore,
}: {
  fen: string;
  /** Stop then instead of searching for ever. */
  seconds?: number;
  /** Thinks at once, without waiting for the switch. */
  startOn?: boolean;
  onPlay?: (uci: string) => void;
  onScore?: (cp: number | null, mate: number | null) => void;
  onShapes?: (s: Shapes) => void;
}) {
  const [enabled, setEnabled] = useState(startOn);
  const [multipv, setMultipv] = useState<number>(3);
  const state = useEngine(fen, { enabled, multipv, seconds });
  const best = state.lines[0];
  const scoreRef = useRef(onScore);
  scoreRef.current = onScore;
  useEffect(() => {
    scoreRef.current?.(best?.cp ?? null, best?.mate ?? null);
  }, [fen, best?.cp, best?.mate]);
  const onShapesRef = useRef(onShapes);
  onShapesRef.current = onShapes;
  // The line under the pointer or focus, or else the best one.
  const [picked, setPicked] = useState<number | null>(null);
  const shown = (state.lines.find((l) => l.multipv === picked) ?? state.lines[0])?.uci[0];

  useEffect(() => {
    onShapesRef.current?.(moveArrow(shown));
  }, [fen, shown]);
  useEffect(() => () => onShapesRef.current?.(EMPTY_SHAPES), []);

  const firstPly = firstPlyFromFen(fen);
  const statusText = (() => {
    switch (state.status) {
      case 'off':
        return 'Off';
      case 'loading':
        return 'Loading…';
      case 'thinking':
        return state.depth > 0 ? `Depth ${state.depth}` : 'Thinking…';
      case 'done':
        return state.depth > 0 ? `Depth ${state.depth} · done` : 'Done';
      case 'error':
        return 'Error';
    }
  })();

  const handleToggle = () => {
    setEnabled((prev) => !prev);
  };

  const handleRetry = () => {
    retryEngine();
  };

  const showPlaceholders = enabled && state.status !== 'error' && state.lines.length < multipv && state.status !== 'done';

  return (
    <Card className={s.panel} aria-label="Engine analysis">
      <div className={s.panelHead}>
        <div className={s.headLeft}>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Engine analysis"
            className={cx(s.switchBtn, enabled && s.switchOn)}
            onClick={handleToggle}
          >
            <span className={s.switchTrack} aria-hidden="true">
              <span className={s.switchThumb} />
            </span>
            <Cpu size={13} aria-hidden="true" />
            <span className={s.headTitle}>Engine</span>
          </button>
          {enabled && <span className="sr-only">{turnOf(fen) === 'white' ? 'White' : 'Black'} to move</span>}
          <span className={s.meta} aria-live="polite">{statusText}</span>
        </div>

        {enabled && <div className={s.headRight}>
          <span className={s.meta}>Lines</span>
          <Segmented
            label="Number of engine lines"
            value={multipv}
            options={LINE_COUNTS.map((n) => ({
              value: n,
              label: <span className={s.segDigit}>{n}</span>,
              title: `${n} ${n === 1 ? 'line' : 'lines'}`,
            }))}
            onChange={setMultipv}
          />
        </div>}
      </div>

      <div
        className={s.engineBody}
        style={{ minHeight: !enabled || state.status === 'error' ? undefined : `calc(${multipv} * var(--line-row) + ${Math.max(0, multipv - 1)} * 2px)` }}
      >
        {state.status === 'off' && (
          <p className={s.notice}>Turn on Stockfish to compare moves.</p>
        )}

        {state.status === 'error' && (
          <div className={s.errorBox} role="alert">
            <AlertCircle size={13.5} aria-hidden="true" />
            <span>{state.error ?? 'The engine stopped unexpectedly.'}</span>
            <Button size="sm" onClick={handleRetry}>
              <RotateCw size={12} aria-hidden="true" />
              Retry
            </Button>
          </div>
        )}

        {state.status !== 'off' && state.status !== 'error' && (
          <div className={s.lineList} role="list" aria-label="Principal variations">
            {state.lines.map((line) => {
              const firstMove = line.uci[0];
              const isTerminal = line.pv.length === 0;
              const evalLabel = formatEval(line.cp, line.mate);
              const movesText = isTerminal
                ? line.mate === 0
                  ? 'Checkmate'
                  : 'Draw'
                : formatLine(line.pv.slice(0, 16), firstPly);

              const handleEnter = () => setPicked(line.multipv);
              const handleBlur = (e: FocusEvent<HTMLDivElement>) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setPicked(null);
                }
              };

              return (
                <div
                  key={line.multipv}
                  role="listitem"
                  className={s.lineRow}
                  onMouseEnter={handleEnter}
                  onMouseLeave={() => setPicked(null)}
                  onFocus={handleEnter}
                  onBlur={handleBlur}
                >
                  <span className={cx(s.scoreChip, scoreChipClass(line.cp, line.mate))}>
                    {evalLabel}
                  </span>
                  {isTerminal || !firstMove ? (
                    <span className={s.lineTerminal}>{movesText}</span>
                  ) : (
                    <button
                      type="button"
                      className={s.lineMoveBtn}
                      onClick={() => onPlay?.(firstMove)}
                      aria-label={`Play ${line.pv[0]} (evaluation ${evalLabel})`}
                      title={formatLine(line.pv, firstPly)}
                    >
                      {movesText}
                    </button>
                  )}
                </div>
              );
            })}

            {showPlaceholders &&
              Array.from({ length: Math.max(0, multipv - state.lines.length) }).map((_, i) => (
                <div key={`ph-${i}`} className={s.linePlaceholder} aria-hidden="true">
                  <span className={s.skChip} />
                  <span className={s.skText} />
                </div>
              ))}
          </div>
        )}
      </div>
      {enabled && <Version />}
    </Card>
  );
}
