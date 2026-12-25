import { useState } from 'react';
import { useStore } from '@/store';
import type { SelectOption } from '@/ui';

/**
 * How far the engine looks on this screen. A time is the setting "Time per position", so both places always agree.
 * A depth belongs to this screen. It remembers the time it stands in for, and gives way once that is changed in Settings.
 */
const DEPTHS = [18, 22, 26];
const TIMES: [number, string][] = [[10, '10 seconds'], [30, '30 seconds'], [60, '1 minute'], [0, 'No limit']];
const COUNTS = [1, 2, 3, 4, 5];
const DEPTH_KEY = 'chess-theory:review-depth';
const COUNT_KEY = 'chess-theory:review-line-count';

const read = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Only for this visit then. */ } };

export const LIMITS: SelectOption<string>[] = [
  ...DEPTHS.map((n) => ({ value: `d${n}`, label: `To depth ${n}`, group: 'Stop at a depth' })),
  ...TIMES.map(([n, label]) => ({ value: `t${n}`, label, group: 'Stop after a time' })),
];
export const LINE_COUNTS: SelectOption<number>[] = COUNTS.map((n) => ({ value: n, label: n === 1 ? '1 line' : `${n} lines` }));

interface Chosen { depth: number; instead: number }
function readDepth(): Chosen | null {
  const kept = read(DEPTH_KEY) as Partial<Chosen> | null;
  return kept && DEPTHS.includes(kept.depth!) && typeof kept.instead === 'number' ? kept as Chosen : null;
}

export interface EngineLimit { seconds?: number; depth?: number; count: number; value: string; choose: (value: string) => void; setCount: (n: number) => void }

export function useEngineLimit(): EngineLimit {
  const seconds = useStore((st) => st.settings.engineSeconds);
  const update = useStore((st) => st.updateSettings);
  const [chosen, setChosen] = useState(readDepth);
  const [count, setCount] = useState(() => { const n = read(COUNT_KEY); return COUNTS.includes(n as number) ? n as number : 3; });
  const depth = chosen?.instead === seconds ? chosen.depth : undefined;
  return {
    count, value: depth ? `d${depth}` : `t${seconds}`,
    ...(depth ? { depth } : { seconds }),
    choose: (value) => {
      const n = Number(value.slice(1));
      const next = value[0] === 'd' ? { depth: n, instead: seconds } : null;
      setChosen(next);
      write(DEPTH_KEY, next);
      if (!next) update({ engineSeconds: n });
    },
    setCount: (n) => { setCount(n); write(COUNT_KEY, n); },
  };
}
