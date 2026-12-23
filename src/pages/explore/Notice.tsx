import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/ui';
import s from './explore.module.css';

interface Message { text: string; undo?: () => void }
export type Say = (text: string, undo?: () => void) => void;

/** A short message at the bottom of the screen that leaves by itself. */
export function useNotice(): [Message | null, Say] {
  const [notice, setNotice] = useState<Message | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), notice.undo ? 8000 : 3000);
    return () => clearTimeout(t);
  }, [notice]);
  return [notice, useCallback((text, undo) => setNotice({ text, undo: undo && (() => { setNotice(null); undo(); }) }), [])];
}

export function Notice({ notice }: { notice: Message | null }) {
  return (
    <div className={s.noticeArea} role="status">
      {notice && <p className={s.notice}>{notice.text}{notice.undo && <Button size="sm" onClick={notice.undo}>Undo</Button>}</p>}
    </div>
  );
}
