import { Cpu } from 'lucide-react';
import type { EngineState } from '@/analysis';
import { formatScore, moveNumber } from '@/domain/chess';
import { cx, Select } from '@/ui';
import { LIMITS, LINE_COUNTS, type EngineLimit } from './useEngineLimit';
import s from './study.module.css';

const score = (cp: number, mate: number | null): string => (mate === null ? formatScore(cp) : mate === 0 ? '#' : `${mate > 0 ? '+' : '−'}M${Math.abs(mate)}`);

/** The engine's best lines. Every move can be pressed to put that point of the line on the board. */
export function EngineLines({ state, limit, firstPly, on, busy, onToggle, onStep, onPoint }: {
  state: EngineState; limit: EngineLimit; firstPly: number; on: boolean; busy: boolean; onToggle: () => void; onStep: (ucis: string[]) => void; onPoint: (uci: string | null) => void;
}) {
  return <section className={s.engine} aria-label="Engine lines">
    <header>
      <button type="button" role="switch" aria-checked={on} onClick={onToggle}><Cpu size={13.5} aria-hidden="true" />Engine<i aria-hidden="true" /></button>
      <span className={s.reached}>{!on ? '' : busy ? 'Waits for the review' : state.status === 'error' ? 'Stopped' : state.depth ? `Depth ${state.depth}` : state.status === 'done' ? '' : 'Thinking'}</span>
      {on && <div className={s.limit}>
        <Select size="sm" label="How far the engine looks" value={limit.value} options={LIMITS} onChange={limit.choose} />
        <Select size="sm" label="Number of engine lines" value={limit.count} options={LINE_COUNTS} onChange={limit.setCount} />
      </div>}
    </header>
    {on && !busy && <ol>
      {Array.from({ length: limit.count }, (_, i) => state.lines[i]).map((line, i) => <li key={i} onMouseLeave={() => onPoint(null)}>
        {!line ? (state.status === 'done' || state.status === 'error' ? null : <span className={s.empty} />) : <>
          <b data-side={line.cp >= 0 ? 'white' : 'black'}>{score(line.cp, line.mate)}</b>
          <span onMouseEnter={() => onPoint(line.uci[0] ?? null)}>{line.pv.length ? line.pv.slice(0, 10).map((san, k) => {
            const ply = firstPly + k;
            return <button key={k} type="button" className={cx(!k && s.first)} onClick={() => onStep(line.uci.slice(0, k + 1))}>{(ply % 2 === 1 || !k) && <small>{moveNumber(ply)}</small>}{san}</button>;
          }) : line.mate === 0 ? 'Checkmate' : 'Draw'}</span>
        </>}
      </li>)}
    </ol>}
    {on && state.status === 'error' && <p role="alert">{state.error ?? 'The engine stopped. Turn the lines off and on again.'}</p>}
  </section>;
}
