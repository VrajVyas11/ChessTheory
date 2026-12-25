import { useEffect, useId, useState } from 'react';
import { subscribeEngine, unsubscribeEngine, type EngineState } from './engine';

const OFF_STATE: EngineState = { status: 'off', depth: 0, lines: [] };
const WAITING: EngineState = { status: 'thinking', depth: 0, lines: [] };

export function useEngine(
  fen: string,
  opts: { enabled: boolean; /** How long to look at a position. None is without end. */ seconds?: number; /** Stop at this depth instead. */ depth?: number; multipv?: number },
): EngineState {
  const id = useId();
  const [found, setFound] = useState<{ fen: string; state: EngineState }>({ fen, state: OFF_STATE });
  const { enabled, seconds, depth, multipv } = opts;

  useEffect(() => {
    subscribeEngine(id, fen, { enabled, seconds, depth, multipv }, (state) => setFound({ fen, state }));
  }, [id, fen, enabled, seconds, depth, multipv]);

  useEffect(() => {
    return () => unsubscribeEngine(id);
  }, [id]);

  if (!enabled) return OFF_STATE;
  // Right after a move the last answer still belongs to the position before it.
  return found.fen === fen ? found.state : WAITING;
}
