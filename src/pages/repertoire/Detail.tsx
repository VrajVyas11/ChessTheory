import { ArrowRight, ChevronLeft, ChevronRight, ChevronUp, CornerDownRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Board } from '@/board';
import { formatScore } from '@/domain/chess';
import { chapterOf, pathTo } from '@/domain/tree';
import type { Level, Repertoire } from '@/domain/types';
import { moveLabel, Moves, noteFor, PositionThumb, squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { ButtonLink, cx, IconButton } from '@/ui';
import { isMine, type Branch } from './map';
import type { BranchProgress } from './progress';
import { StateMark } from './StateMark';
import { learnedText, opponent, percent, verdict, weakText } from './text';
import s from './repertoire.module.css';

/** The chosen position on a board, what is known about it, and what can be done with the branch. */
export function Detail({ rep, level, nodeId, branch, progress: p, tested, sheet, onGo }: {
  rep: Repertoire; level: Level; nodeId: string; branch: Branch; progress: BranchProgress;
  /** Something in the branch has been finished, so there is something to ask about. */
  tested: boolean;
  /** On a phone it lies at the bottom of the screen and opens on a tap. */
  sheet: boolean;
  onGo: (nodeId: string) => void;
}) {
  const coordinates = useStore((st) => st.settings.coordinates);
  const [up, setUp] = useState(false);
  const node = rep.nodes[nodeId]!;
  const before = rep.nodes[node.parentId ?? ''];
  const path = useMemo(() => pathTo(rep, nodeId), [rep, nodeId]);
  const note = noteFor(rep, node);
  const chapter = before && rep.chapters.length ? chapterOf(rep, nodeId) : null;
  const mine = !!before && isMine(rep, node);
  const next = node.children.flatMap((c) => (rep.nodes[c] && rep.nodes[c].level <= level ? [rep.nodes[c]] : []));
  const often = (share?: number) => (!share ? '' : `, played ${percent(share)} of the time`);

  const lead = !before ? `Your ${sideName(rep.color)} repertoire`
    : !mine ? `${opponent(rep)} can play${!node.share ? '' : `, ${percent(node.share)} of the time`}`
    : before.san ? `Against ${moveLabel(before)}${often(before.share)}` : 'Your first move';
  const title = !before ? rep.name : mine ? `You play ${moveLabel(node)}` : moveLabel(node);
  const state = <span className={s.known}><StateMark mark={p.state} share={p.share} />{learnedText(branch, p)}</span>;

  const at = before ? `node=${encodeURIComponent(nodeId)}` : '';
  const one = branch.lines === 1;
  const fresh = p.learned < p.total;
  const body = (
    <>
      <div className={s.position}>
        <Board coordinates={coordinates} fen={node.fen} orientation={rep.color} lastMove={squaresOf(node.uci)} movable={null} shapes={note.shapes}
          label={before ? `Position after ${moveLabel(node)}` : 'First position'} />
        <div className={s.steps}>
          <IconButton size="sm" label="Previous move" disabled={!before} onClick={() => before && onGo(before.id)}><ChevronLeft size={16} /></IconButton>
          <span>{before ? moveLabel(node) : 'Start'}</span>
          <IconButton size="sm" label="Next move" disabled={!next.length} onClick={() => onGo(next[0]!.id)}><ChevronRight size={16} /></IconButton>
        </div>
      </div>
      <div className={s.words}>
        {!sheet && <header><p>{lead}</p><h2>{title}</h2></header>}
        {before && !mine && next.length > 0 && <p className={s.answer}>You answer <strong>{next.map(moveLabel).join(' or ')}</strong></p>}
        {before && !mine && !next.length && !branch.joins && <p>You have no answer to this move yet.</p>}
        {path.length > 1 && <p className={s.line}><Moves sans={path.map((n) => n.san)} firstPly={path[0]!.ply} strong={(i) => i === path.length - 1} /></p>}
        {before ? note.text && <p className={s.note}>{note.text}</p> : rep.description && <p className={s.note}>{rep.description}</p>}
        {note.points.length > 0 && <ul className={s.points}>{note.points.map((x) => <li key={x}>{x}</li>)}</ul>}
        {node.cp !== undefined && before && <p className={s.score}><b>{formatScore(node.cp)}</b>{verdict(node.cp)}</p>}
        {branch.joins && (
          <p className={s.joins}>This position is also in line {branch.joins.line + 1}, where the moves go on. <button type="button" onClick={() => onGo(branch.joins!.nodeId)}><CornerDownRight size={13} aria-hidden="true" />Go to line {branch.joins.line + 1}</button></p>
        )}
      </div>
      <div className={s.doing}>
        <div className={s.progress}>
          {!sheet && state}
          {chapter && <Link to={`/learn/${chapter.id}`}>{chapter.name}</Link>}
          {p.weak > 0 && <span className={s.known}><StateMark mark="weak" /><span>{weakText(p.weak)}. <Link to={`/train?mode=weak&only=missed${at && `&${at}`}&from=repertoire`}>Practise {p.weak === 1 ? 'it' : 'them'}</Link></span></span>}
        </div>
        <div className={s.actions}>
          {fresh && <ButtonLink variant="primary" to={`/train?mode=learn${at && `&${at}`}&from=repertoire`}>{!before ? 'Learn new lines' : one ? 'Learn this line' : 'Learn this branch'}<ArrowRight size={15} aria-hidden="true" /></ButtonLink>}
          {tested && <ButtonLink variant={fresh ? 'default' : 'primary'} to={`/test${at && `?${at}`}`}>{!before ? 'Test me' : one ? 'Test me on this line' : 'Test me on this branch'}</ButtonLink>}
          <ButtonLink to={`/explore${at && `?${at}`}`}>Open in Explore</ButtonLink>
        </div>
      </div>
    </>
  );

  if (!sheet) return <section className={s.detail} aria-label="Chosen move">{body}</section>;
  return (
    <section className={cx(s.sheet, up && s.sheetUp)} aria-label="Chosen move">
      <button type="button" className={s.grip} aria-expanded={up} onClick={() => setUp(!up)}>
        <PositionThumb rep={rep} nodeId={nodeId} eager />
        <span><small>{lead}</small><strong>{title}</strong>{state}</span>
        <ChevronUp size={20} aria-hidden="true" />
      </button>
      {up && <div className={s.sheetBody}>{body}</div>}
    </section>
  );
}
