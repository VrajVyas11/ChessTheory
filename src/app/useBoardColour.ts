import { useEffect } from 'react';
import { useStore } from '@/store';

/** Applies the chosen board and mirrors it for index.html, which sets it before the first paint. */
export function useBoardColour() {
  const board = useStore((s) => s.settings.board);
  const ready = useStore((s) => s.ready);
  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.board = board;
    localStorage.setItem('chess-theory:board', board);
  }, [board, ready]);
}
