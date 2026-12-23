import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { MiniBoard } from '@/board';
import { createRepertoire, addLine } from '@/domain/tree';
import type { Color } from '@/domain/types';
import { newId } from '@/store';
import { Button, Dialog, Field, inputClass, Segmented } from '@/ui';
import { parseOpeningMoves } from './pgnImport';
import s from './library.module.css';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreate: (repId: string, createFn: () => ReturnType<typeof createRepertoire>) => void;
}

export function NewRepertoireDialog({ open, onClose, onCreate }: Props) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<Color>('white');
  const [description, setDescription] = useState('');
  const [movesText, setMovesText] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (open) {
      setName('');
      setColor('white');
      setDescription('');
      setMovesText('');
      setNameError('');
    }
  }, [open]);

  const parsed = useMemo(() => parseOpeningMoves(movesText), [movesText]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('Enter a name for this repertoire.');
      return;
    }
    if (parsed.error) return;
    const id = newId();
    onCreate(id, () => {
      const base = createRepertoire({ id, name: trimmed, color, description: description.trim() });
      if (!parsed.moveCount) return base;
      const sans = Object.values(parsed.rep.nodes)
        .filter((n) => n.parentId !== null)
        .sort((a, b) => a.ply - b.ply)
        .map((n) => n.san);
      return addLine(base, base.rootId, sans).rep;
    });
  };

  return (
    <Dialog open={open} title="New repertoire" onClose={onClose}>
      <form className={s.form} onSubmit={handleSubmit} noValidate>
        <Field label="Name" hint={nameError || undefined}>
          <input
            className={inputClass}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError('');
            }}
            placeholder="Italian Game, Caro-Kann, etc."
            autoFocus
            aria-invalid={nameError ? true : undefined}
          />
        </Field>

        <div className={s.inlineRow}>
          <span className={s.inlineMsg}>Side</span>
          <Segmented<Color>
            label="Side"
            value={color}
            onChange={setColor}
            options={[
              { value: 'white', label: 'White' },
              { value: 'black', label: 'Black' },
            ]}
          />
        </div>

        <Field label="Description (optional)">
          <input
            className={inputClass}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short note about what this covers"
          />
        </Field>

        <div className={s.previewRow}>
          <div className={s.miniWrap}>
            <MiniBoard
              fen={parsed.fen}
              orientation={color}
              lastMove={parsed.lastMove}
              label="Starting moves preview"
            />
          </div>
          <Field
            label="First moves (optional)"
            hint={
              parsed.error
                ? undefined
                : parsed.moveCount
                  ? `${parsed.moveCount} ${parsed.moveCount === 1 ? 'move' : 'moves'} ready.`
                  : 'For example: 1. e4 e5 2. Nf3 Nc6 3. Bc4'
            }
          >
            <textarea
              className={`${inputClass} ${s.textarea}`}
              value={movesText}
              onChange={(e) => setMovesText(e.target.value)}
              placeholder="1. e4 e5 2. Nf3 Nc6"
              aria-invalid={parsed.error ? true : undefined}
            />
          </Field>
        </div>

        {parsed.error && (
          <p className={s.errorMsg} role="alert">
            {parsed.error}
          </p>
        )}

        <div className={s.dialogActions}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!!parsed.error}>
            Create and open
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
