import { CornerDownRight, Pencil } from 'lucide-react';
import { useState } from 'react';
import { ButtonLink, Button, Empty } from '@/ui';
import { formatLine, formatScore, play } from '@/domain/chess';
import { describePath } from '@/domain/tree';
import { EditMove } from './EditMove';
import { MiniBoard } from '@/board';
import { squaresOf } from '@/shared';
import type { Say } from './Notice';
import { formatShare } from './stats';
import type { Explorer } from './useExplorer';
import s from './explore.module.css';

export function NotesTab({ x, say }: { x: Explorer; say: Say }) {
  const { rep, node, note, home, elsewhere } = x;
  // Stays open while moving through the repertoire, so a line can be annotated move by move.
  const [editing, setEditing] = useState(false);
  const cp = home?.cp;

  if (!x.scratch && !rep.nodes[rep.rootId]!.children.length) {
    return (
      <Empty title="Play a move on the board to begin" action={<ButtonLink to="/library">Import a PGN</ButtonLink>}>
        Play the first line you want to learn, for both sides, then save it to {rep.name}.
      </Empty>
    );
  }
  return (
    <div className={s.notes}>
      <article className={s.note}>
        <header>
          <h2>{note.title}</h2>
          {typeof cp === 'number' && <span className={s.score} title="Stockfish score, from White's side">{formatScore(cp)}</span>}
          {!x.scratchMove && (
            <Button size="sm" variant="ghost" aria-expanded={editing} onClick={() => setEditing(!editing)}>
              <Pencil size={13} />{editing ? 'Done' : 'Edit note'}
            </Button>
          )}
        </header>
        {note.text && !(editing && note.authored && !x.scratchMove) && <p>{note.text}</p>}
        {note.points.length > 0 && <ul>{note.points.map((p) => <li key={p}>{p}</li>)}</ul>}
      </article>
      {editing && !x.scratchMove && <EditMove key={node.id} x={x} say={say} />}
      {elsewhere && (
        <div className={s.elsewhere}>
          <p>{x.scratchMove ? 'This position is in your repertoire.' : 'This position continues in another line.'}</p>
          <Button size="sm" onClick={() => x.go(elsewhere.id)} title={describePath(rep, elsewhere.id)}><CornerDownRight size={13} />Go to that line</Button>
        </div>
      )}
      {x.mistakes.length > 0 && (
        <section>
          <h3>Common mistakes here</h3>
          <ul className={s.mistakes}>
            {x.mistakes.map((m) => {
              const result = play(x.fen, m.san);
              return (
              <li key={m.san}>
                <button type="button" onClick={() => x.tryMistake(m)} title="Show it on the board">
                  {result && <MiniBoard fen={result.fen} orientation={rep.color} lastMove={squaresOf(result.uci)} />}
                  <strong>{m.san}</strong>
                  <span>{formatShare(m.share)} play it, costs about {(m.loss / 100).toFixed(1)} pawns</span>
                  {m.line.length > 0 && <span className={s.dim}>{formatLine(m.line.slice(0, 4), node.ply + 2)}</span>}
                </button>
              </li>
            ); })}
          </ul>
        </section>
      )}
    </div>
  );
}
