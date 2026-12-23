import type { Color } from '@/domain/types';
import { cx } from '@/ui';
import { formatEval } from './engine';
import s from './analysis.module.css';

function whiteShare(cp: number | null, mate?: number | null): number {
  if (mate !== null && mate !== undefined) {
    if (mate > 0) return 100;
    if (mate < 0) return 0;
    if (cp !== null && cp > 0) return 100;
    if (cp !== null && cp < 0) return 0;
    return 50;
  }
  if (cp === null) return 50;
  // Lichess-style logistic scaling clamped so both colours remain visible.
  const winPct = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  return Math.max(3, Math.min(97, winPct));
}

function isWhiteAdvantage(cp: number | null, mate?: number | null): boolean {
  if (mate !== null && mate !== undefined) {
    if (mate > 0) return true;
    if (mate < 0) return false;
  }
  return (cp ?? 0) >= 0;
}

export function EvalBar({
  cp,
  mate = null,
  orientation = 'white',
}: {
  cp: number | null;
  mate?: number | null;
  orientation?: Color;
}) {
  const pct = whiteShare(cp, mate);
  const label = formatEval(cp, mate);
  // The bar is narrow, and past ten pawns the decimal says nothing.
  const short = label.length > 4 && cp !== null ? label.replace(/\.\d$/, '') : label;
  const whiteAhead = isWhiteAdvantage(cp, mate);
  const hasEval = cp !== null || (mate !== null && mate !== undefined);

  // When White is at the bottom (default), Black fills from the top.
  const whiteOnBottom = orientation === 'white';
  const topIsWhite = !whiteOnBottom;
  const topPct = topIsWhite ? pct : 100 - pct;
  const bottomPct = 100 - topPct;

  const scoreAtTop = whiteAhead ? topIsWhite : !topIsWhite;
  const scoreTone = whiteAhead ? s.evalLabelOnWhite : s.evalLabelOnBlack;
  const sideLabel =
    !hasEval
      ? 'Evaluation unavailable'
      : mate === 0
        ? `Checkmate, ${whiteAhead ? 'White' : 'Black'} won`
        : `${label} (${whiteAhead ? 'White' : 'Black'})`;

  return (
    <div
      className={s.evalBar}
      role="meter"
      aria-label={`Evaluation: ${sideLabel}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-valuetext={hasEval ? label : 'Unavailable'}
    >
      <div
        className={topIsWhite ? s.evalWhite : s.evalBlack}
        style={{ height: `${topPct}%` }}
      />
      <div
        className={topIsWhite ? s.evalBlack : s.evalWhite}
        style={{ height: `${bottomPct}%` }}
      />
      <span
        className={cx(s.evalLabel, scoreTone, scoreAtTop ? s.evalTop : s.evalBottom)}
        aria-hidden="true"
      >
        {short}
      </span>
    </div>
  );
}
