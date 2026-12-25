import { useEffect, useState, type FormEvent } from 'react';
import { basedOn, ownMoves } from '@/domain/own';
import { LEVELS, type Level, type Repertoire } from '@/domain/types';
import { getLines, useStore } from '@/store';
import { writePgn } from '@/pgn';
import { Button, Dialog, Field, inputClass } from '@/ui';
import { countMoves, downloadFile, safeFilename } from './pgnImport';
import s from './library.module.css';

export function RenameDialog({
  rep,
  onClose,
  onSave,
}: {
  rep: Repertoire | null;
  onClose: () => void;
  onSave: (rep: Repertoire, name: string) => void;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (rep) {
      setName(rep.name);
      setError('');
    }
  }, [rep]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!rep) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a name for this repertoire.');
      return;
    }
    onSave(rep, trimmed);
  };

  return (
    <Dialog open={!!rep} title="Rename repertoire" onClose={onClose}>
      <form className={s.form} onSubmit={handleSubmit} noValidate>
        <Field label="Name" hint={error || undefined}>
          <input
            className={inputClass}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            autoFocus
            aria-invalid={error ? true : undefined}
          />
        </Field>
        <div className={s.dialogActions}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">Save name</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function DescriptionDialog({
  rep,
  onClose,
  onSave,
}: {
  rep: Repertoire | null;
  onClose: () => void;
  onSave: (rep: Repertoire, description: string) => void;
}) {
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (rep) setDescription(rep.description);
  }, [rep]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!rep) return;
    onSave(rep, description.trim());
  };

  return (
    <Dialog open={!!rep} title="Edit description" onClose={onClose}>
      <form className={s.form} onSubmit={handleSubmit}>
        <Field label="Description">
          <textarea
            className={`${inputClass} ${s.textarea}`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what this repertoire covers"
            autoFocus
          />
        </Field>
        <div className={s.dialogActions}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">Save description</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ExportPgnDialog({
  rep,
  onClose,
}: {
  rep: Repertoire | null;
  onClose: () => void;
}) {
  const [maxLevel, setMaxLevel] = useState<Level>(4);

  useEffect(() => {
    if (rep) setMaxLevel(4);
  }, [rep]);

  const handleExport = () => {
    if (!rep) return;
    const pgn = writePgn(ownMoves(rep), { maxLevel, event: rep.name });
    const suffix = maxLevel < 4 ? `-level-${maxLevel}` : '';
    downloadFile(safeFilename(rep.name + suffix, 'pgn'), pgn, 'application/x-chess-pgn;charset=utf-8');
    onClose();
  };

  const countFor = (level: Level) => (rep ? getLines(rep, level).length : 0);

  return (
    <Dialog open={!!rep} title={rep ? `Export ${rep.name}` : 'Export PGN'} onClose={onClose}>
      {rep && (
        <div className={s.form}>
          <p className={s.inlineMsg}>{basedOn(rep)
            ? 'You get the moves you added, with your notes on them. The opening itself stays in Chess Theory.'
            : 'Choose how much to include. You get one study with all moves and notes. Players, results and clock times of imported games are not part of it.'}</p>
          {!basedOn(rep) && <div className={s.radioGroup} role="radiogroup" aria-label="Export level">
            <label className={s.radioRow}>
              <input
                type="radio"
                name="export-level"
                checked={maxLevel === 4}
                onChange={() => setMaxLevel(4)}
              />
              <span>
                Whole repertoire
                <small>{countFor(4)} lines, {countMoves(rep)} moves</small>
              </span>
            </label>
            {LEVELS.filter((l) => l.level < 4).map((l) => (
              <label key={l.level} className={s.radioRow}>
                <input
                  type="radio"
                  name="export-level"
                  checked={maxLevel === l.level}
                  onChange={() => setMaxLevel(l.level)}
                />
                <span>
                  Up to {l.name}
                  <small>{countFor(l.level)} lines. {l.blurb}</small>
                </span>
              </label>
            ))}
          </div>}
          <div className={s.dialogActions}>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={handleExport}>Download PGN</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

export function DeleteRepertoireDialog({
  rep,
  onClose,
  onConfirm,
}: {
  rep: Repertoire | null;
  onClose: () => void;
  onConfirm: (rep: Repertoire) => void;
}) {
  const cards = useStore((st) => st.cards);
  const saved = useStore((st) => st.saved);

  const cardCount = rep ? Object.values(cards).filter((c) => c.repId === rep.id).length : 0;
  const savedCount = rep ? saved.filter((l) => l.repId === rep.id).length : 0;
  const lineCount = rep ? getLines(rep, 4).length : 0;
  const moveCount = rep ? countMoves(rep) : 0;

  return (
    <Dialog open={!!rep} title="Delete repertoire" onClose={onClose}>
      {rep && (
        <div className={s.form}>
          <p>
            Deleting <strong>{rep.name}</strong> removes it from this browser. {rep.source === 'bundled' && !rep.edited
              ? 'You can add it again on the Openings page, but your progress in it is gone.'
              : 'Download a backup first if you may want it back.'}
          </p>
          <ul className={s.listCompact}>
            <li>{moveCount} {moveCount === 1 ? 'move' : 'moves'} and {lineCount} {lineCount === 1 ? 'line' : 'lines'}</li>
            <li>{cardCount} studied {cardCount === 1 ? 'position' : 'positions'} of progress</li>
            {savedCount > 0 && <li>{savedCount} saved {savedCount === 1 ? 'line' : 'lines'}</li>}
          </ul>
          <div className={s.dialogActions}>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="danger" onClick={() => onConfirm(rep)}>Delete repertoire</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

export function RestoreBundledDialog({
  rep,
  onClose,
  onConfirm,
}: {
  rep: Repertoire | null;
  onClose: () => void;
  onConfirm: (rep: Repertoire) => void;
}) {
  return (
    <Dialog open={!!rep} title="Restore original repertoire" onClose={onClose}>
      <div className={s.form}>
        <p className={s.warnMsg}>
          This discards your edits to <strong>{rep?.name}</strong> and restores the original shipped lines and notes.
        </p>
        <p className={s.inlineMsg}>Your study progress stays where positions still match. Download a backup first if you want to keep your changes.</p>
        <div className={s.dialogActions}>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={() => rep && onConfirm(rep)}>Restore original</Button>
        </div>
      </div>
    </Dialog>
  );
}

export function RestoreBackupDialog({
  fileName,
  error,
  busy,
  onClose,
  onConfirm,
}: {
  fileName: string | null;
  error: string | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={!!fileName} title="Restore backup" onClose={onClose}>
      <div className={s.form}>
        <p className={s.warnMsg}>
          Restoring <strong>{fileName}</strong> replaces what this browser holds: your repertoires, study progress, saved lines, activity and settings. If the file has them, it also replaces your imported games and their reviews, your connected accounts, and your puzzle, rating, master game and endgame results.
        </p>
        <p className={s.inlineMsg}>Download a backup of your current data first if you want a copy.</p>
        {error && (
          <p className={s.errorMsg} role="alert">
            {error} Check that you chose an undamaged Chess Theory JSON backup and try again.
          </p>
        )}
        <div className={s.dialogActions}>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="danger" onClick={onConfirm} disabled={busy}>
            {busy ? 'Restoring…' : 'Replace current data'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
