import { useState, type FormEvent } from 'react';
import { chapterOf, describePath, removeChapter, saveChapter } from '@/domain/tree';
import type { Chapter, RepNode, Repertoire } from '@/domain/types';
import { newId } from '@/store';
import { Button, Dialog, Field, inputClass } from '@/ui';
import { change } from './useExplorer';
import s from './explore.module.css';

/** Creates, edits or removes the chapter that starts at this move. */
export function ChapterDialog({ rep, node, chapter, onClose }: { rep: Repertoire; node: RepNode; chapter?: Chapter; onClose: () => void }) {
  const [name, setName] = useState(chapter?.name ?? '');
  const [summary, setSummary] = useState(chapter?.summary ?? '');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const base: Chapter = chapter ?? { id: newId(), opening: chapterOf(rep, node.id)?.opening ?? rep.id, name: '', nodeId: node.id, summary: '', plans: [] };
    change(rep.id, (r) => saveChapter(r, { ...base, name: name.trim(), summary: summary.trim() }));
    onClose();
  };
  return (
    <Dialog open title={chapter ? 'Edit chapter' : 'New chapter'} onClose={onClose}>
      <form className={s.form} onSubmit={submit}>
        <p>It covers every line after {describePath(rep, node.id) || 'the starting position'}.</p>
        <Field label="Name"><input className={inputClass} value={name} required autoFocus onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Summary" hint="Shown at the top of the chapter in Learn.">
          <textarea className={`${inputClass} ${s.textarea}`} rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} />
        </Field>
        <div className={s.row}>
          <Button type="submit" variant="primary" disabled={!name.trim()}>Save chapter</Button>
          {chapter && (
            <Button variant="danger" title="The moves stay" onClick={() => { change(rep.id, (r) => removeChapter(r, chapter.id)); onClose(); }}>Remove chapter</Button>
          )}
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}
