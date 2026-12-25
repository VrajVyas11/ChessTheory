import { FileUp, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { Color, Repertoire } from '@/domain/types';
import { newId, sideName, useStore } from '@/store';
import { Button, ButtonLink, Field, inputClass, Meter, Segmented, Select } from '@/ui';
import { fetchStudy, isLink, readStudyLink, StudyError } from './lichessStudy';
import {
  buildRepertoireFromPreview,
  computeMergeSummary,
  countMoves,
  parsePgnSources,
  type ImportPreview,
  type ImportProgress,
} from './pgnImport';
import s from './library.module.css';

type DestMode = 'new' | 'merge';

const PROBLEMS_SHOWN = 10;

export function ImportPgnPanel() {
  const repertoires = useStore((st) => st.repertoires);
  const putRepertoire = useStore((st) => st.putRepertoire);
  const edit = useStore((st) => st.edit);
  const setActive = useStore((st) => st.setActive);
  const fileRef = useRef<HTMLInputElement>(null);

  const [pasteText, setPasteText] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [color, setColor] = useState<Color>('white');
  const [destMode, setDestMode] = useState<DestMode>('new');
  const [newName, setNewName] = useState('');
  const [targetId, setTargetId] = useState('');
  const [nameError, setNameError] = useState('');
  const [showAllProblems, setShowAllProblems] = useState(false);
  const [result, setResult] = useState<{ kind: DestMode; name: string; added: number; repId: string } | null>(null);

  const [link, setLink] = useState('');
  const [variants, setVariants] = useState(0);
  const [fetching, setFetching] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const repList = useMemo(() => Object.values(repertoires), [repertoires]);

  const applySources = async (sources: { name: string; text: string }[], name?: string) => {
    setParseError(null);
    setResult(null);
    setVariants(0);
    setNameError('');
    setShowAllProblems(false);

    if (!sources.length || sources.every((src) => !src.text.trim())) {
      setPreview(null);
      setParseError('Nothing to read yet. Paste PGN text or choose a .pgn file.');
      return;
    }

    setProgress({ done: 0, total: sources.length, label: 'Reading PGN' });
    try {
      const parsed = await parsePgnSources(sources, setProgress);
      setProgress(null);

      if (parsed.games.length === 0 || parsed.moveCount === 0) {
        setPreview(parsed.problems.length ? parsed : null);
        setParseError(
          'No legal chess moves were found. Check that the text or file is a valid PGN export and try again.',
        );
        return;
      }

      setPreview(parsed);
      setColor(parsed.guessedColor);
      setNewName(name ?? parsed.defaultName);
      setDestMode('new');
      setTargetId((prev) => (prev && repertoires[prev] ? prev : repList[0]?.id ?? ''));
    } catch {
      setProgress(null);
      setPreview(null);
      setParseError('The file could not be read. Check that it is plain-text PGN and try again.');
    }
  };

  const readStudy = async (text: string) => {
    setResult(null);
    const found = readStudyLink(text);
    if (!found) {
      setParseError(text.trim() ? 'This is not the link of a Lichess study. It looks like https://lichess.org/study/ followed by 8 letters and digits.' : 'Paste the link of a Lichess study first.');
      return;
    }
    setParseError(null);
    const control = (request.current = new AbortController());
    setFetching(true);
    try {
      const study = await fetchStudy(found, control.signal);
      await applySources([{ name: '', text: study.pgn }], study.name);
      setVariants(study.variants);
    } catch (e) {
      if (!control.signal.aborted) setParseError(e instanceof StudyError ? e.message : 'The study could not be read. Try again.');
    } finally {
      setFetching(false);
    }
  };

  const readFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    setProgress({ done: 0, total: files.length, label: 'Loading files' });
    try {
      const sources: { name: string; text: string }[] = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i]!;
        setProgress({ done: i, total: files.length, label: `Loading ${f.name}` });
        const text = typeof f.text === 'function' ? await f.text() : await new Response(f).text();
        sources.push({ name: f.name, text });
      }
      await applySources(sources);
    } catch {
      setProgress(null);
      setParseError('One of the files could not be opened. Try choosing it again.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) {
      void readFiles(e.dataTransfer.files);
    }
  };

  const previewRep = useMemo<Repertoire | null>(() => {
    if (!preview || preview.moveCount === 0) return null;
    return buildRepertoireFromPreview(preview, { id: 'import-preview', name: preview.defaultName, color });
  }, [preview, color]);

  // Games share their first moves, so this is what the import really adds.
  const uniqueMoves = useMemo(() => previewRep ? countMoves(previewRep) : 0, [previewRep]);

  const targetRep = targetId ? repertoires[targetId] : undefined;

  const mergeInfo = useMemo(() => {
    if (destMode !== 'merge' || !previewRep || !targetRep) return null;
    return computeMergeSummary(targetRep, previewRep);
  }, [destMode, previewRep, targetRep]);

  const canSave =
    !!preview &&
    preview.moveCount > 0 &&
    !progress &&
    (destMode === 'new' || (!!mergeInfo && !mergeInfo.startDiffers && mergeInfo.rep !== targetRep));

  const handleSave = () => {
    if (!preview || preview.moveCount === 0) return;

    if (destMode === 'new') {
      const trimmed = newName.trim();
      if (!trimmed) {
        setNameError('Enter a name for the new repertoire.');
        return;
      }
      const id = newId();
      const rep = buildRepertoireFromPreview(preview, { id, name: trimmed, color });
      putRepertoire(rep);
      setActive(rep.id);
      const added = Math.max(0, Object.keys(rep.nodes).length - 1);
      setResult({ kind: 'new', name: rep.name, added, repId: rep.id });
      setPreview(null);
      setPasteText('');
      setLink('');
      return;
    }

    if (!mergeInfo || !targetRep || mergeInfo.startDiffers) return;
    edit(mergeInfo.rep);
    setActive(targetRep.id);
    setResult({ kind: 'merge', name: targetRep.name, added: mergeInfo.added, repId: targetRep.id });
    setPreview(null);
    setPasteText('');
    setLink('');
  };

  const handleCancel = () => {
    setPreview(null);
    setParseError(null);
    setNameError('');
    setShowAllProblems(false);
  };

  const visibleProblems = preview ? (showAllProblems ? preview.problems : preview.problems.slice(0, PROBLEMS_SHOWN)) : [];
  const hiddenCount = preview ? preview.problems.length - visibleProblems.length : 0;

  return (
    <div className={s.importBox}>
      {result && (
        <div className={s.okMsg} role="status">
          <p>
            {result.kind === 'new'
              ? `Imported ${result.added} ${result.added === 1 ? 'move' : 'moves'} into ${result.name}.`
              : result.added === 0 ? `Added annotations to ${result.name}. You can undo this in Explore.`
              : `Merged ${result.added} new ${result.added === 1 ? 'move' : 'moves'} into ${result.name}. You can undo this in Explore.`}
          </p>
          <div className={s.inlineRow}>
            <ButtonLink to="/learn" size="sm" variant="primary">Open Learn</ButtonLink>
            <ButtonLink to="/explore" size="sm">Open Explore</ButtonLink>
          </div>
        </div>
      )}

      {!preview && (
        <>
          <div
            className={`${s.dropZone} ${dragOver ? s.dropOver : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
          >
            <Upload size={20} aria-hidden="true" />
            <p>Drop one or more PGN files here</p>
            <div className={s.dropActions}>
              <input
                ref={fileRef}
                type="file"
                accept=".pgn,text/plain"
                multiple
                className={s.fileInput}
                id="pgn-file-input"
                onChange={(e) => e.target.files && void readFiles(e.target.files)}
              />
              <Button size="sm" onClick={() => fileRef.current?.click()} disabled={!!progress}>
                <FileUp size={13.5} aria-hidden="true" />
                Choose files
              </Button>
            </div>
          </div>

          <div className={s.orRow}>or paste PGN text</div>

          <Field label="PGN text">
            <textarea
              className={`${inputClass} ${s.textarea}`}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder='[Event "My opening"]&#10;1. e4 c5 2. Nf3 d6'
            />
          </Field>

          <div className={s.inlineRow}>
            <Button variant="primary" onClick={() => void (isLink(pasteText) ? readStudy(pasteText) : applySources([{ name: '', text: pasteText }]))} disabled={!!progress || fetching}>
              Preview import
            </Button>
          </div>

          <div className={s.orRow}>or import a Lichess study</div>

          <form className={s.linkRow} onSubmit={(e) => { e.preventDefault(); if (!fetching && !progress) void readStudy(link); }}>
            <Field label="Link of the study or chapter">
              <input className={inputClass} type="text" inputMode="url" autoComplete="off" spellCheck={false} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://lichess.org/study/…" />
            </Field>
            {fetching ? <Button onClick={() => request.current?.abort()}>Cancel</Button> : <Button type="submit" disabled={!!progress}>Get study</Button>}
          </form>
          {fetching && <p className={s.inlineMsg} role="status">Getting the study from Lichess…</p>}
        </>
      )}

      {progress && (
        <div className={s.progressStatus} role="status" aria-live="polite">
          <span>
            {progress.label} ({progress.done} of {progress.total})
          </span>
          <Meter
            label="Reading PGN files"
            parts={[{ value: progress.total ? progress.done / progress.total : 0, color: 'var(--secondary)' }]}
          />
        </div>
      )}

      {parseError && (
        <p className={s.errorMsg} role="alert">
          {parseError}
        </p>
      )}

      {preview && (
        <div className={s.previewBox}>
          <div className={s.stats}>
            <div className={s.stat}>
              <b>{preview.games.length}</b>
              <span>{preview.games.length === 1 ? 'game found' : 'games found'}</span>
            </div>
            <div className={s.stat}>
              <b>{uniqueMoves}</b>
              <span>{uniqueMoves === 1 ? 'move' : 'different moves'}</span>
            </div>
            {preview.problems.length > 0 && (
              <div className={s.stat}>
                <b>{preview.problems.length}</b>
                <span>{preview.problems.length === 1 ? 'problem' : 'problems'}</span>
              </div>
            )}
            {preview.skippedGames > 0 && (
              <div className={s.stat}>
                <b>{preview.skippedGames}</b>
                <span>skipped start positions</span>
              </div>
            )}
          </div>

          {preview.emptyGames > 0 && preview.moveCount > 0 && (
            <p className={s.warnMsg}>
              {preview.emptyGames} {preview.emptyGames === 1 ? 'game has' : 'games have'} no legal moves and will be skipped.
            </p>
          )}
          {variants > 0 && (
            <p className={s.warnMsg}>
              {variants} {variants === 1 ? 'chapter is a chess variant and was' : 'chapters are chess variants and were'} left out.
            </p>
          )}
          {preview.skippedGames > 0 && (
            <p className={s.warnMsg}>
              {preview.skippedGames} {preview.skippedGames === 1 ? 'game starts' : 'games start'} from a different position than the first playable game and will be skipped.
            </p>
          )}

          {preview.problems.length > 0 && (
            <div className={s.problems}>
              <h3>Problems found</h3>
              <ul className={s.problemList}>
                {visibleProblems.map((p, idx) => (
                  <li key={`${p.game}-${p.line}-${idx}`}>
                    <span className={s.problemLoc}>Game {p.game}, line {p.line}</span>
                    <span>{p.message}</span>
                  </li>
                ))}
              </ul>
              {hiddenCount > 0 && (
                <div>
                  <Button size="sm" variant="ghost" onClick={() => setShowAllProblems(true)}>
                    Show {hiddenCount} more {hiddenCount === 1 ? 'problem' : 'problems'}
                  </Button>
                </div>
              )}
            </div>
          )}

          {preview.moveCount > 0 && (
            <div className={s.destGrid}>
              <div className={s.inlineRow}>
                <span className={s.inlineMsg}>
                  Colour (guessed as {sideName(preview.guessedColor)})
                </span>
                <Segmented<Color>
                  label="Repertoire colour"
                  value={color}
                  onChange={setColor}
                  options={[
                    { value: 'white', label: 'White' },
                    { value: 'black', label: 'Black' },
                  ]}
                />
              </div>

              <div className={s.inlineRow}>
                <span className={s.inlineMsg}>Destination</span>
                <Segmented<DestMode>
                  label="Import destination"
                  value={destMode}
                  onChange={(mode) => {
                    setDestMode(mode);
                    setNameError('');
                  }}
                  options={[
                    { value: 'new', label: 'New repertoire' },
                    { value: 'merge', label: 'Merge into existing' },
                  ]}
                />
              </div>

              {destMode === 'new' ? (
                <Field label="Repertoire name" hint={nameError || undefined}>
                  <input
                    className={inputClass}
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      if (nameError) setNameError('');
                    }}
                    aria-invalid={nameError ? true : undefined}
                  />
                </Field>
              ) : (
                <div className={s.form}>
                  <Select label="Target repertoire" showLabel value={targetId} onChange={setTargetId}
                    options={repList.map((r) => ({ value: r.id, label: `${r.name} (${sideName(r.color)})` }))} />

                  {mergeInfo && targetRep && (
                    <>
                      {mergeInfo.startDiffers ? (
                        <p className={s.errorMsg} role="alert">
                          The starting position differs from {targetRep.name}, so these moves cannot be merged. Import them as a new repertoire instead.
                        </p>
                      ) : (
                        <p className={s.inlineMsg}>
                          {mergeInfo.rep === targetRep
                            ? `All moves are already in ${targetRep.name}.`
                            : mergeInfo.added === 0 ? `Add missing annotations to ${targetRep.name}. Existing notes will stay unchanged.`
                            : `${mergeInfo.added} new ${mergeInfo.added === 1 ? 'move' : 'moves'} will be added to ${targetRep.name}.`}
                        </p>
                      )}
                      {mergeInfo.colorDiffers && (
                        <p className={s.warnMsg}>
                          This import is set to {sideName(color)}, but {targetRep.name} is for {sideName(targetRep.color)}.
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          <div className={s.inlineRow}>
            {preview.moveCount > 0 && (
              <Button variant="primary" onClick={handleSave} disabled={!canSave}>
                {destMode === 'new' ? 'Import repertoire' : 'Merge moves'}
              </Button>
            )}
            <Button onClick={handleCancel}>
              {preview.moveCount > 0 ? 'Cancel' : 'Dismiss'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
