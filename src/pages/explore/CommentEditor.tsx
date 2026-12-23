import { useEffect, useRef, useState } from 'react';
import { annotate } from '@/domain/tree';
import type { RepNode } from '@/domain/types';
import { Field, inputClass } from '@/ui';
import { change } from './useExplorer';
import s from './explore.module.css';

const PAUSE_MS = 1000;

function store(repId: string, nodeId: string, text: string) {
  const comment = text.trim() || undefined;
  change(repId, (rep) => {
    const held = rep.nodes[nodeId];
    return !held || (held.comment || undefined) === comment ? rep : annotate(rep, nodeId, { comment });
  });
}

/** The note of one move. Mount it with a key per move: whatever is unsaved goes to the store when it unmounts. */
export function CommentEditor({ repId, node }: { repId: string; node: RepNode }) {
  /** What has been typed since the field was last left. Null means the stored note is shown. */
  const [draft, setDraft] = useState<string | null>(null);
  const unsaved = useRef<string | null>(null);

  const flush = useRef(() => {});
  flush.current = () => {
    if (unsaved.current === null) return;
    const text = unsaved.current;
    unsaved.current = null;
    store(repId, node.id, text);
  };

  useEffect(() => {
    if (draft === null) return;
    const t = setTimeout(() => flush.current(), PAUSE_MS);
    return () => clearTimeout(t);
  }, [draft]);

  useEffect(() => {
    const leave = () => flush.current();
    addEventListener('pagehide', leave);
    return () => {
      removeEventListener('pagehide', leave);
      leave();
    };
  }, []);

  return (
    <Field label="Your note">
      <textarea
        className={`${inputClass} ${s.textarea}`} rows={3} value={draft ?? node.comment ?? ''} placeholder="Why this move? What is the plan?"
        onChange={(e) => { unsaved.current = e.target.value; setDraft(e.target.value); }}
        onBlur={() => { flush.current(); setDraft(null); }}
      />
    </Field>
  );
}
