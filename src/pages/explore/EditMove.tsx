import { ArrowUpToLine, Bookmark, Eraser, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { annotate, promote, subtreeIds } from '@/domain/tree';
import { LEVELS, type Level } from '@/domain/types';
import { moveLabel } from '@/shared';
import { useStore } from '@/store';
import { Button, Dialog, Select } from '@/ui';
import { ChapterDialog } from './ChapterDialog';
import { CommentEditor } from './CommentEditor';
import type { Say } from './Notice';
import { plural } from './stats';
import { change, type Explorer } from './useExplorer';
import s from './explore.module.css';

const GLYPHS: { nag: number; text: string; name: string }[] = [
  { nag: 3, text: '!!', name: 'Brilliant move' }, { nag: 1, text: '!', name: 'Good move' }, { nag: 5, text: '!?', name: 'Interesting move' },
  { nag: 6, text: '?!', name: 'Dubious move' }, { nag: 2, text: '?', name: 'Mistake' }, { nag: 4, text: '??', name: 'Blunder' },
];

/** Everything that can be changed about the selected move. */
export function EditMove({ x, say }: { x: Explorer; say: Say }) {
  const { rep, node, userShapes } = x;
  const [dialog, setDialog] = useState<'delete' | 'chapter' | null>(null);
  const isRoot = node.parentId === null;
  const isMain = isRoot || rep.nodes[node.parentId!]!.children[0] === node.id;
  const chapter = rep.chapters.find((c) => c.nodeId === node.id);
  const nags = node.nags ?? [];

  const setGlyph = (nag: number) => {
    const others = nags.filter((n) => !GLYPHS.some((g) => g.nag === n));
    const next = nags.includes(nag) ? others : [nag, ...others];
    change(rep.id, (r) => annotate(r, node.id, { nags: next.length ? next : undefined }));
  };
  const remove = () => {
    setDialog(null);
    const gone = x.remove(node.id);
    const last = () => useStore.getState().undoStack[rep.id]?.at(-1);
    const before = last();
    say(`Deleted ${plural(gone, 'move')}.`, () => {
      if (last() === before) x.undo(node.id);
      else say('Something else changed since. Use the undo button to step back.');
    });
  };

  return (
    <div className={s.edit}>
      <CommentEditor repId={rep.id} node={node} />
      <p className={s.hint}>Right-drag on the board to draw an arrow, right-click to mark a square.</p>
      {!isRoot && (
        <div className={s.row}>
          <div className={s.glyphs} role="group" aria-label="Move rating">
            {GLYPHS.map((g) => (
              <button key={g.nag} type="button" aria-pressed={nags.includes(g.nag)} aria-label={g.name} title={g.name} onClick={() => setGlyph(g.nag)}>{g.text}</button>
            ))}
          </div>
          <Select<Level> label="Level" size="sm" value={node.level} options={LEVELS.map((l) => ({ value: l.level, label: l.name }))}
            onChange={(level) => change(rep.id, (r) => annotate(r, node.id, { level }))} />
        </div>
      )}
      <div className={s.row}>
        {!isMain && <Button size="sm" onClick={() => change(rep.id, (r) => promote(r, node.id))}><ArrowUpToLine size={13} />Make main move</Button>}
        <Button size="sm" onClick={() => setDialog('chapter')}><Bookmark size={13} />{chapter ? 'Edit chapter' : 'Make this a chapter'}</Button>
        {userShapes.arrows.length + userShapes.marks.length > 0 && (
          <Button size="sm" onClick={() => x.draw({ arrows: [], marks: [] })}><Eraser size={13} />Clear my drawings</Button>
        )}
        {!isRoot && <Button size="sm" variant="danger" onClick={() => setDialog('delete')}><Trash2 size={13} />Delete move</Button>}
      </div>
      {dialog === 'chapter' && <ChapterDialog rep={rep} node={node} chapter={chapter} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <Dialog open title={`Delete ${moveLabel(node)}?`} onClose={() => setDialog(null)}>
          <DeleteText x={x} />
          <div className={s.row}>
            <Button variant="danger" onClick={remove}>Delete {plural(subtreeIds(rep, node.id).length, 'move')}</Button>
            <Button variant="ghost" onClick={() => setDialog(null)}>Cancel</Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function DeleteText({ x: { rep, node } }: { x: Explorer }) {
  const ids = new Set(subtreeIds(rep, node.id));
  const chapters = rep.chapters.filter((c) => ids.has(c.nodeId)).length;
  const after = ids.size - 1;
  return (
    <p>
      {after ? `This deletes ${node.san} and the ${plural(after, 'move')} after it` : `This deletes ${node.san}. No moves come after it`}
      {chapters > 0 && `, with ${plural(chapters, 'chapter')}`}. You can undo it.
    </p>
  );
}
