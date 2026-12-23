import { useState } from 'react';
import { Compass, Copy, Download, ExternalLink } from 'lucide-react';
import { annotatedPgn, checkBook, gameLink, type Game, type GameReview } from '@/games';
import { useStore } from '@/store';
import { Button, ButtonLink, Dialog } from '@/ui';
import s from './study.module.css';

export function Share({ game, review, fen, at, onClose }: { game: Game; review?: GameReview; fen: string; at: number; onClose: () => void }) {
  const reps = useStore((st) => st.repertoires);
  const activeId = useStore((st) => st.activeId);
  const [note, setNote] = useState('');
  const pgn = () => annotatedPgn(game, review);
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setNote(`${what} copied.`); }
    catch { setNote('This browser did not allow copying. Download the PGN instead.'); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([pgn()], { type: 'application/x-chess-pgn' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${game.me.name}-${game.opponent.name}.pgn`.replace(/[^\w.-]+/g, '_') });
    a.click();
    URL.revokeObjectURL(url);
    setNote('PGN downloaded.');
  };
  // Explore shows the active repertoire, so it can only open where the game touches it.
  const rep = reps[activeId];
  const book = rep ? checkBook({ ...game, ucis: game.ucis.slice(0, at), color: rep.color }, [rep]) : null;
  const uci = book && book.plies < at ? game.ucis[book.plies] : undefined;
  const link = gameLink(game.url);
  return <Dialog open title="Share and open" onClose={onClose}>
    <div className={s.share}>
      <Button onClick={() => void copy(pgn(), 'PGN')}><Copy size={14} aria-hidden="true" />{review ? 'Copy PGN with the classes' : 'Copy PGN'}</Button>
      <Button onClick={() => void copy(fen, 'Position')}><Copy size={14} aria-hidden="true" />Copy this position (FEN)</Button>
      <Button onClick={download}><Download size={14} aria-hidden="true" />Download PGN</Button>
      {book && <ButtonLink to={`/explore?node=${encodeURIComponent(book.nodeId)}${uci ? `&try=${uci}` : ''}`}><Compass size={14} aria-hidden="true" />{uci ? 'Open in Explore where your repertoire ends' : 'Open in Explore'}</ButtonLink>}
      {link && <a href={link.href} target="_blank" rel="noreferrer"><ExternalLink size={14} aria-hidden="true" />Open on {link.site}</a>}
    </div>
    <p role="status">{note}</p>
  </Dialog>;
}
