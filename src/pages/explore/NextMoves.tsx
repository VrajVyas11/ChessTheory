import { useMemo } from 'react';
import type { DbMove, DbResult } from '@/analysis';
import { MiniBoard } from '@/board';
import { formatScore, moveNumber, play, positionEnding, turnOf } from '@/domain/chess';
import { chapterOf } from '@/domain/tree';
import { LEVELS, type RepNode } from '@/domain/types';
import { glyphs, squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { nodeCardKey, strength } from '@/train';
import { titleIfCut } from '@/ui';
import { branches, chaptersFrom, formatGames, formatShare, nextDecision, plural } from './stats';
import type { Explorer } from './useExplorer';
import s from './explore.module.css';

interface Candidate { node?: RepNode; db?: DbMove; fen: string; uci: string; san: string }

function candidates(fen: string, moves: RepNode[], data?: DbResult | null) {
  const byMove = new Map(data?.moves.map(m => [m.uci, m]));
  const rows: Candidate[] = moves.map(node => {
    const db = byMove.get(node.uci);
    byMove.delete(node.uci);
    return { node, db, fen: node.fen, uci: node.uci, san: node.san };
  });
  for (const db of byMove.values()) {
    const result = play(fen, db.uci);
    if (result) rows.push({ db, fen: result.fen, uci: db.uci, san: result.san });
  }
  return rows;
}

function Results({ data }: { data: DbMove }) {
  const label = 'White ' + formatShare(data.white) + ', draw ' + formatShare(data.draws) + ', Black ' + formatShare(data.black);
  // A narrow part has no room for its number. The label has all three.
  const part = (share: number, look?: string) => <i className={look} style={{ width: `${share * 100}%` }}>{share >= 0.22 && formatShare(share)}</i>;
  return <span role="img" aria-label={label} className={s.result}>{part(data.white, s.white)}{part(data.draws)}{part(data.black, s.black)}</span>;
}

interface Props {
  x: Explorer;
  data?: DbResult | null;
  preview: (uci?: string) => void;
}
export function NextMoves({ x, data, preview }: Props) {
  const { rep, fen, moves } = x;
  const cards = useStore(st => st.cards);
  const rows = useMemo(() => candidates(fen, moves, data), [fen, moves, data]);
  const ending = useMemo(() => moves.length ? null : positionEnding(fen), [fen, moves.length]);
  const turn = turnOf(fen);
  if (!rows.length) return <p className={s.dim}>{ending === 'checkmate' ? 'Checkmate.' : ending ? `Draw by ${ending}.` : 'Play a move on the board to extend this line.'}</p>;
  const size = branches(rep);
  const chapters = chaptersFrom(rep);
  return (
    <section>
      <h3>{turn === rep.color ? 'Your move' : 'What ' + sideName(turn) + ' can play'}</h3>
      <ul className={s.next} onMouseLeave={() => preview()}>
        {rows.map(({ node, db, fen: after, san, uci }) => {
          const decision = node && (turn === rep.color ? x.home : nextDecision(rep, node));
          const state = decision && strength(cards[nodeCardKey(rep, decision)]);
          const share = db?.share ?? (data ? undefined : node?.share);
          // The stored counts belong to one move order and the shares to the position, so side by side they wouldn't add up.
          const games = db?.games;
          const ahead = node ? chapters.get(node.id)?.size ?? 0 : 0;
          const name = ahead > 1 ? plural(ahead, 'chapter') : node && chapterOf(rep, node.id)?.name;
          const status = node ? state && state !== 'new' ? ' · ' + state : '' : 'Not covered';
          return (
            <li key={uci}>
              <button type="button" onClick={() => { preview(); x.play(uci); }}
                onMouseEnter={() => preview(uci)} onFocus={() => preview(uci)} onBlur={() => preview()}>
                <span aria-hidden="true" className={s.picture}><MiniBoard fen={after} orientation={rep.color} lastMove={squaresOf(uci)} /></span>
                <span className={s.details}>
                  <span><strong>{moveNumber(x.ply + 1)}{san}{node && glyphs(node)}</strong> {node?.cp !== undefined && <span className={s.score}>{formatScore(node.cp)}</span>}</span>{' '}
                  {node && <span onMouseEnter={titleIfCut}>{name ?? LEVELS[node.level - 1]!.name}</span>}{' '}
                  <span className={node ? s.known : s.dim}>
                    {node && <><span className="sr-only">In repertoire </span>{plural(size.get(node.id)?.lines ?? 1, 'line')}</>}{status}
                  </span>
                </span>
                <span className={s.stats}>{' '}
                  {share !== undefined && <b>{formatShare(share)} </b>}
                  {games !== undefined && <span title={games.toLocaleString() + ' games'}>{formatGames(games)}</span>}
                  {db && <Results data={db} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
