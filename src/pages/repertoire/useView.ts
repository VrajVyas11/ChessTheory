import { useCallback, useLayoutEffect, useState, type RefObject } from 'react';

/** Rows are drawn this far beyond what is in sight, and the view is only read again after moving half as far. */
const AHEAD = 480;

/**
 * The part of a tall element that is in sight, with some room around it, measured from the element's top.
 * With `zoom` the element is drawn larger or smaller than its own numbers say.
 * `frame` scrolls it; without one the page does.
 */
export function useView(content: RefObject<HTMLElement | null>, frame: RefObject<HTMLElement | null> | null, zoom = 1): { from: number; to: number } {
  const [view, setView] = useState({ from: -AHEAD, to: 2 * AHEAD });
  const read = useCallback(() => {
    const top = content.current?.getBoundingClientRect().top;
    if (top === undefined) return;
    const box = frame?.current?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight };
    const from = (box.top - top) / zoom - AHEAD, to = (box.bottom - top) / zoom + AHEAD;
    setView((v) => (Math.abs(v.from - from) < AHEAD / 2 && Math.abs(v.to - to) < AHEAD / 2 ? v : { from, to }));
  }, [content, frame, zoom]);
  useLayoutEffect(() => {
    read();
    const size = new ResizeObserver(read);
    if (content.current) size.observe(content.current);
    if (frame?.current) size.observe(frame.current);
    addEventListener('scroll', read, { capture: true, passive: true });
    addEventListener('resize', read);
    return () => {
      size.disconnect();
      removeEventListener('scroll', read, { capture: true });
      removeEventListener('resize', read);
    };
  }, [read, content, frame]);
  return view;
}
