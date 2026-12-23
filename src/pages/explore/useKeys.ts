import { useEffect, useRef } from 'react';

/** Page shortcuts by key name ("ctrl+z" for Ctrl or Cmd). A handler that returns false leaves the key to the browser. */
export function useKeys(keys: Record<string, () => boolean | void>) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.shiftKey) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return;
      if (document.querySelector('dialog[open]')) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const run = latest.current[e.ctrlKey || e.metaKey ? `ctrl+${key}` : key];
      if (!run || (e.repeat && key.length === 1)) return;
      if (run() !== false) e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
}
