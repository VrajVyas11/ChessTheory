import { BookMarked, Download, Plus, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { basedOn } from '@/domain/own';
import type { Repertoire } from '@/domain/types';
import { newId, useStore } from '@/store';
import { useAccount } from '@/sync';
import { Button, ButtonLink } from '@/ui';
import { ImportPgnPanel } from './ImportPgnPanel';
import {
  DeleteRepertoireDialog,
  DescriptionDialog,
  ExportPgnDialog,
  RenameDialog,
  RestoreBackupDialog,
  RestoreBundledDialog,
} from './LibraryDialogs';
import { NewRepertoireDialog } from './NewRepertoireDialog';
import { downloadFile, safeFilename } from './pgnImport';
import { RepertoireRow } from './RepertoireRow';
import s from './library.module.css';

export default function Library() {
  const navigate = useNavigate();
  const repertoires = useStore((st) => st.repertoires);
  const activeId = useStore((st) => st.activeId);
  const synced = useAccount((st) => st.status === 'in');
  const setActive = useStore((st) => st.setActive);
  const putRepertoire = useStore((st) => st.putRepertoire);
  const edit = useStore((st) => st.edit);
  const deleteRepertoire = useStore((st) => st.deleteRepertoire);
  const restoreShipped = useStore((st) => st.restoreShipped);
  const exportBackup = useStore((st) => st.exportBackup);
  const importBackup = useStore((st) => st.importBackup);

  const [newOpen, setNewOpen] = useState(false);
  const [renaming, setRenaming] = useState<Repertoire | null>(null);
  const [editingDesc, setEditingDesc] = useState<Repertoire | null>(null);
  const [exporting, setExporting] = useState<Repertoire | null>(null);
  const [deleting, setDeleting] = useState<Repertoire | null>(null);
  const [restoring, setRestoring] = useState<Repertoire | null>(null);

  const backupInputRef = useRef<HTMLInputElement>(null);
  const [backupFile, setBackupFile] = useState<{ name: string; json: string } | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupDone, setBackupDone] = useState<string | null>(null);

  const lastFocusRef = useRef<HTMLElement | null>(null);
  const anyDialogOpen = newOpen || !!renaming || !!editingDesc || !!exporting || !!deleting || !!restoring || !!backupFile;
  const wasOpenRef = useRef(false);

  const captureFocus = () => {
    lastFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };

  useEffect(() => {
    if (wasOpenRef.current && !anyDialogOpen) {
      const target = lastFocusRef.current;
      lastFocusRef.current = null;
      if (target && target.isConnected) {
        requestAnimationFrame(() => target.focus());
      }
    }
    wasOpenRef.current = anyDialogOpen;
  }, [anyDialogOpen]);

  const list = Object.values(repertoires).sort((a, b) => {
    if (a.id === activeId) return -1;
    if (b.id === activeId) return 1;
    return b.updatedAt - a.updatedAt;
  });

  const handleOpen = (rep: Repertoire) => {
    setActive(rep.id);
    navigate('/explore');
  };

  const handleDuplicate = (rep: Repertoire) => {
    const now = Date.now();
    const copy: Repertoire = {
      ...rep,
      id: newId(),
      name: `${rep.name} (copy)`,
      source: 'user',
      base: basedOn(rep),
      edited: undefined,
      contentVersion: undefined,
      nodes: { ...rep.nodes },
      chapters: rep.chapters.map((c) => ({ ...c })),
      openings: rep.openings.map((o) => ({ ...o })),
      createdAt: now,
      updatedAt: now,
    };
    putRepertoire(copy);
  };

  const handleDownloadBackup = async () => {
    setBackupDone(null);
    setBackupError(null);
    const json = await exportBackup().catch((err: Error) => setBackupError(err.message));
    if (!json) return;
    const date = new Date().toISOString().slice(0, 10);
    downloadFile(safeFilename(`chess-theory-backup-${date}`, 'json'), json, 'application/json');
  };

  const handlePickBackup = async (file: File | undefined) => {
    if (!file) return;
    captureFocus();
    setBackupDone(null);
    setBackupError(null);
    try {
      const json = typeof file.text === 'function' ? await file.text() : await new Response(file).text();
      setBackupFile({ name: file.name, json });
    } catch {
      setBackupError('The backup file could not be read. Choose it again.');
      setBackupFile({ name: file.name, json: '' });
    } finally {
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!backupFile) return;
    setBackupBusy(true);
    setBackupError(null);
    try {
      await importBackup(backupFile.json);
      const name = backupFile.name;
      setBackupFile(null);
      setBackupDone(`Restored data from ${name}.`);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'This file is not a valid Chess Theory backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Library</h1>
        </div>
        <div className={s.backupActions}>
          <ButtonLink to="/openings" variant="primary">
            <BookMarked size={14} aria-hidden="true" />
            Add an opening
          </ButtonLink>
          <Button onClick={() => { captureFocus(); setNewOpen(true); }}>
            <Plus size={14} aria-hidden="true" />
            New repertoire
          </Button>
        </div>
      </header>

      <section className={s.section} aria-labelledby="lib-reps-heading">
        <div className={s.sectionHead}>
          <h2 id="lib-reps-heading">Your repertoires</h2>
          <p>{list.length} {list.length === 1 ? 'repertoire' : 'repertoires'} stored in this browser.</p>
        </div>
        <ul className={s.list}>
          {list.map((rep) => (
            <RepertoireRow
              key={rep.id}
              rep={rep}
              active={rep.id === activeId}
              only={list.length === 1}
              onOpen={handleOpen}
              onRename={(r) => { captureFocus(); setRenaming(r); }}
              onEditDescription={(r) => { captureFocus(); setEditingDesc(r); }}
              onExport={(r) => { captureFocus(); setExporting(r); }}
              onDuplicate={handleDuplicate}
              onDelete={(r) => { captureFocus(); setDeleting(r); }}
              onRestore={(r) => { captureFocus(); setRestoring(r); }}
            />
          ))}
        </ul>
      </section>

      <section className={s.section} aria-labelledby="lib-import-heading">
        <div className={s.sectionHead}>
          <h2 id="lib-import-heading">Import PGN</h2>
          <p>Review games before saving them.</p>
        </div>
        <ImportPgnPanel />
      </section>

      <section className={s.section} aria-labelledby="lib-backup-heading">
        <div className={s.sectionHead}>
          <h2 id="lib-backup-heading">Backup</h2>
          <p>Save repertoires, progress, activity, saved lines and settings in one file.</p>
        </div>
        <div className={s.backup}>
          <div className={s.backupText}>
            <h3>Full JSON backup</h3>
            <p>{synced ? 'Your progress is synced with your account. A backup is an extra copy for yourself.' : 'Everything stays in this browser unless you download a backup or log in under Settings.'}</p>
          </div>
          <div className={s.backupActions}>
            <Button onClick={() => void handleDownloadBackup()}>
              <Download size={13.5} aria-hidden="true" />
              Download backup
            </Button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json,application/json"
              className={s.fileInput}
              id="backup-file-input"
              onChange={(e) => void handlePickBackup(e.target.files?.[0])}
            />
            <Button onClick={() => backupInputRef.current?.click()}>
              <Upload size={13.5} aria-hidden="true" />
              Restore from file
            </Button>
          </div>
        </div>
        {backupError && !backupFile && <p role="alert">{backupError}</p>}
        {backupDone && <p className={s.okMsg} role="status">{backupDone}</p>}
      </section>

      <NewRepertoireDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreate={(id, createFn) => {
          const rep = createFn();
          putRepertoire(rep);
          setActive(id);
          setNewOpen(false);
          navigate('/explore');
        }}
      />

      <RenameDialog
        rep={renaming}
        onClose={() => setRenaming(null)}
        onSave={(rep, name) => {
          edit({ ...rep, name, updatedAt: Date.now() });
          setRenaming(null);
        }}
      />

      <DescriptionDialog
        rep={editingDesc}
        onClose={() => setEditingDesc(null)}
        onSave={(rep, description) => {
          edit({ ...rep, description, updatedAt: Date.now() });
          setEditingDesc(null);
        }}
      />

      <ExportPgnDialog rep={exporting} onClose={() => setExporting(null)} />

      <DeleteRepertoireDialog
        rep={deleting}
        onClose={() => setDeleting(null)}
        onConfirm={(rep) => {
          void deleteRepertoire(rep.id);
          setDeleting(null);
        }}
      />

      <RestoreBundledDialog
        rep={restoring}
        onClose={() => setRestoring(null)}
        onConfirm={(rep) => {
          void restoreShipped(rep.id);
          setRestoring(null);
        }}
      />

      <RestoreBackupDialog
        fileName={backupFile?.name ?? null}
        error={backupError}
        busy={backupBusy}
        onClose={() => { if (!backupBusy) { setBackupFile(null); setBackupError(null); } }}
        onConfirm={() => void handleConfirmRestore()}
      />
    </div>
  );
}
