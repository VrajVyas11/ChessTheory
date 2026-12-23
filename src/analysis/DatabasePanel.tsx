import { AlertCircle, Check, Clock, KeyRound, RotateCw, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Badge, Button, Card, Meter, Segmented, cx } from '@/ui';
import { DbError, queryDatabase, type DbResult, type DbSource } from './database';
import s from './analysis.module.css';

const DEBOUNCE_MS = 250;
const NOT_COVERED_SHARE = 0.05;

const SOURCES: { value: DbSource; label: string }[] = [
  { value: 'club', label: 'Club' },
  { value: 'strong', label: 'Strong' },
  { value: 'masters', label: 'Masters' },
];

function formatCount(n: number): string {
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1) + 'B';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(n);
}

function formatShare(share: number): string {
  const pct = share * 100;
  if (pct > 0 && pct < 1) return '<1%';
  return `${Math.round(pct)}%`;
}

export function DatabasePanel({
  fen,
  known = [],
  onPlay, renderMoves,
}: {
  fen: string;
  known?: string[];
  renderMoves?: (data: DbResult | null) => ReactNode;
  onPlay?: (uci: string) => void;
}) {
  const [source, setSource] = useState<DbSource>('club');
  const [last, setLast] = useState<{ fen: string; source: DbSource; data: DbResult } | null>(null);
  const current = last?.fen === fen && last.source === source ? last.data : null;
  const result = renderMoves ? current : last?.data ?? null;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DbError | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const knownSet = useMemo(() => new Set(known), [known]);

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);

    const timer = setTimeout(() => {
      queryDatabase(fen, source, controller.signal)
        .then((data) => {
          if (controller.signal.aborted) return;
          setLast({ fen, source, data });
          setError(null);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          if (err instanceof Error && err.name === 'AbortError') return;
          const dbErr =
            err instanceof DbError
              ? err
              : new DbError('network', 'Could not reach the opening database. Try again in a moment.');
          setError(dbErr);
          setLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fen, source, reloadTick]);

  const errorIcon = (() => {
    if (!error) return null;
    switch (error.kind) {
      case 'offline':
        return <WifiOff size={13.5} aria-hidden="true" />;
      case 'auth':
        return <KeyRound size={13.5} aria-hidden="true" />;
      case 'rate-limit':
        return <Clock size={13.5} aria-hidden="true" />;
      default:
        return <AlertCircle size={13.5} aria-hidden="true" />;
    }
  })();

  const hasRows = result !== null && result.moves.length > 0;

  return (
    <Card className={s.panel} aria-label="Opening database">
      <div className={cx(s.panelHead, renderMoves && s.databaseHead)}>
        <Segmented
          label="Opening database source"
          value={source}
          options={SOURCES}
          onChange={setSource}
        />
        {result && !error && (
          <span className={s.meta} aria-live="polite">
            {loading ? 'Updating…' : `${formatCount(result.total)} games`}
          </span>
        )}
        {!result && loading && <span className={s.meta} aria-live="polite">Loading…</span>}
      </div>

      {renderMoves && (error || result?.opening || result?.total === 0) && <div className={s.context} aria-live="polite">
        {error ? <>{errorIcon}<span title={error.message}>{error.kind === 'auth' ? 'Add a Lichess token in Settings' : error.message}</span>{error.kind !== 'auth' && error.kind !== 'rate-limit' && <Button size="sm" onClick={() => setReloadTick(t => t+1)}>Retry</Button>}</>
          : result?.opening ? result.opening.eco + ' · ' + result.opening.name
          : 'No games for this position'}
      </div>}
      {!renderMoves && result?.opening && (
        <div className={s.openingName}>
          <span className={s.openingEco}>{result.opening.eco}</span>
          <span>{result.opening.name}</span>
        </div>
      )}

      {!renderMoves && error && (
        <div className={s.errorBox} role="alert">
          {errorIcon}
          <span>{error.message}</span>
          {error.kind !== 'auth' && error.kind !== 'rate-limit' && (
            <Button size="sm" onClick={() => setReloadTick((t) => t + 1)}>
              <RotateCw size={12} aria-hidden="true" />
              Retry
            </Button>
          )}
        </div>
      )}

      {!renderMoves && !error && !loading && result && result.total === 0 && (
        <p className={s.notice}>No games found in this database for this position.</p>
      )}

      {renderMoves?.(error ? null : current)}
      {!renderMoves && hasRows && (
        <div
          className={cx(s.dbList, loading && s.dbDimmed)}
          role="list"
          aria-label="Database moves"
          aria-busy={loading}
        >
          {result.moves.map((m) => {
            const isKnown = knownSet.has(m.uci);
            const isGap = !isKnown && m.share >= NOT_COVERED_SHARE;
            const wPct = Math.round(m.white * 100);
            const dPct = Math.round(m.draws * 100);
            const bPct = Math.round(m.black * 100);
            const barLabel = `${m.san}: White ${wPct}%, Draw ${dPct}%, Black ${bPct}%`;

            return (
              <div key={`${m.uci}-${m.san}`} role="listitem">
                <button
                  type="button"
                  className={s.dbRow}
                  onClick={() => onPlay?.(m.uci)}
                  aria-label={`${m.san}, ${formatShare(m.share)}, ${formatCount(m.games)} games${isKnown ? ', in repertoire' : isGap ? ', not covered' : ''}`}
                >
                  <span className={s.dbMoveCell}>
                    <span className={s.dbSan}>{m.san}</span>
                    {isKnown && (
                      <span className={s.knownMark} title="In your repertoire" aria-hidden="true">
                        <Check size={12} strokeWidth={2.5} />
                      </span>
                    )}
                    {isGap && <Badge tone="threat">Not covered</Badge>}
                  </span>

                  <span className={s.dbStats}>
                    <span className={s.dbShare}>{formatShare(m.share)}</span>
                    <span className={s.dbCount}>{formatCount(m.games)}</span>
                  </span>

                  <span className={s.dbBarWrap}>
                    <Meter
                      label={barLabel}
                      parts={[
                        { value: m.white, color: 'var(--db-white)' },
                        { value: m.draws, color: 'var(--db-draw)' },
                        { value: m.black, color: 'var(--db-black)' },
                      ]}
                    />
                    <span className="sr-only">{barLabel}</span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {!renderMoves && !hasRows && loading && !error && (
        <div className={s.dbList} aria-hidden="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={`db-ph-${i}`} className={s.linePlaceholder}>
              <span className={s.skChip} />
              <span className={s.skText} />
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
