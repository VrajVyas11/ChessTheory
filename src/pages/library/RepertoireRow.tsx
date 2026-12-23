import { Compass, Copy, Download, FileText, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { MiniBoard } from '@/board';
import { hasOwnMoves } from '@/domain/own';
import type { Repertoire } from '@/domain/types';
import { ProgressMeter } from '@/shared';
import { getLines, sideName, useStore } from '@/store';
import { learnedShare, progressOf } from '@/train';
import { Badge, Button, IconButton } from '@/ui';
import { countMoves, formatLastEdited } from './pgnImport';
import s from './library.module.css';

interface Props {
  rep: Repertoire;
  active: boolean;
  /** The last repertoire can't be deleted. */
  only: boolean;
  onOpen: (rep: Repertoire) => void;
  onRename: (rep: Repertoire) => void;
  onEditDescription: (rep: Repertoire) => void;
  onExport: (rep: Repertoire) => void;
  onDuplicate: (rep: Repertoire) => void;
  onDelete: (rep: Repertoire) => void;
  onRestore: (rep: Repertoire) => void;
}

export function RepertoireRow({
  rep,
  active,
  only,
  onOpen,
  onRename,
  onEditDescription,
  onExport,
  onDuplicate,
  onDelete,
  onRestore,
}: Props) {
  const cards = useStore((st) => st.cards);
  const moves = countMoves(rep);
  const lines = getLines(rep, 4);
  const position = rep.nodes[lines[0]?.id ?? rep.rootId]!;
  const progress = progressOf(rep, lines.flatMap((l) => l.decisions), cards);
  const sharePct = Math.round(learnedShare(progress) * 100);
  const changed = rep.source === 'bundled' && rep.edited;

  return (
    <li className={s.row} data-active={active}>
      <MiniBoard fen={position.fen} orientation={rep.color} label="" />
      <div className={s.info}>
        <div className={s.titleLine}>
          <span className={s.title}>{rep.name}</span>
          <Badge>{sideName(rep.color)}</Badge>
          {active && <Badge tone="good">Active</Badge>}
          {changed && <Badge tone="threat">Edited</Badge>}
        </div>
        {rep.description && <p className={s.desc}>{rep.description}</p>}
        <div className={s.meta}>
          <span>{moves} {moves === 1 ? 'move' : 'moves'}</span>
          <span>{lines.length} {lines.length === 1 ? 'line' : 'lines'}</span>
          <span>{rep.updatedAt ? `Edited ${formatLastEdited(rep)}` : formatLastEdited(rep)}</span>
        </div>
      </div>

      <div className={s.progressCol}>
        <span>{sharePct}% learned</span>
        <ProgressMeter progress={progress} label={`Learned share for ${rep.name}`} />
      </div>

      <div className={s.actions}>
        <Button size="sm" variant={active ? 'default' : 'primary'} onClick={() => onOpen(rep)}>
          <Compass size={13.5} aria-hidden="true" />
          Open
        </Button>
        <IconButton size="sm" label={`Rename ${rep.name}`} onClick={() => onRename(rep)}>
          <Pencil size={13.5} />
        </IconButton>
        <IconButton size="sm" label={`Edit description for ${rep.name}`} onClick={() => onEditDescription(rep)}>
          <FileText size={13.5} />
        </IconButton>
        {hasOwnMoves(rep) && (
          <IconButton size="sm" label={`Export PGN for ${rep.name}`} onClick={() => onExport(rep)}>
            <Download size={13.5} />
          </IconButton>
        )}
        <IconButton size="sm" label={`Duplicate ${rep.name}`} onClick={() => onDuplicate(rep)}>
          <Copy size={13.5} />
        </IconButton>
        {changed && (
          <Button size="sm" variant="ghost" onClick={() => onRestore(rep)}>
            <RotateCcw size={13} aria-hidden="true" />
            Restore original
          </Button>
        )}
        {!only && (
          <IconButton size="sm" variant="ghost" label={`Delete ${rep.name}`} onClick={() => onDelete(rep)}>
            <Trash2 size={13.5} />
          </IconButton>
        )}
      </div>
    </li>
  );
}
