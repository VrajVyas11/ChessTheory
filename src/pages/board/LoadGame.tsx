import { FileUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, Dialog, Field, inputClass } from '@/ui';
import s from './board.module.css';

/** Puts a game on the board from pasted text or a file. `onLoad` says what is wrong with the text, or null when it worked. */
export function LoadGame({ onLoad }: { onLoad: (text: string) => string | null }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = (from: string) => {
    const problem = onLoad(from);
    setError(problem);
    if (!problem) { setOpen(false); setText(''); }
  };
  return <>
    <Button onClick={() => { setError(null); setOpen(true); }}><FileUp size={15} aria-hidden="true" />Load PGN</Button>
    <Dialog open={open} title="Load a game" onClose={() => setOpen(false)}>
      <form className={s.ask} onSubmit={(e) => { e.preventDefault(); load(text); }}>
        <Field label="Paste the PGN" hint="On Chess.com and Lichess you get it from the Share button of a game.">
          <textarea className={`${inputClass} ${s.pgn}`} rows={8} value={text} spellCheck={false} autoFocus placeholder="1. e4 e5 2. Nf3 Nc6 …" onChange={(e) => { setText(e.target.value); setError(null); }} />
        </Field>
        {error && <p role="alert" className={s.wrong}>{error}</p>}
        <input ref={file} type="file" accept=".pgn,.txt,text/plain,application/x-chess-pgn" hidden aria-label="PGN file" onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = '';
          if (chosen) void chosen.text().then(load, () => setError('This file could not be read.'));
        }} />
        <div className={s.pair}>
          <Button type="submit" variant="primary" size="lg" disabled={!text.trim()}>Put it on the board</Button>
          <Button size="lg" onClick={() => file.current?.click()}>Choose a file</Button>
        </div>
      </form>
    </Dialog>
  </>;
}
