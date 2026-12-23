import { ArrowRight, Lightbulb } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { isOurTurn } from '@/domain/tree';
import type { RepNode, Repertoire } from '@/domain/types';
import { PositionThumb, moveLabel, noteFor, type LineName } from '@/shared';
import { sideName } from '@/store';
import { Button } from '@/ui';
import { MainAction } from './MainAction';
import { lessonName } from './SessionLines';
import type { Opinion } from './useOpinion';
import type { Trainer } from './useTrainer';
import s from './practice.module.css';

interface Props { rep: Repertoire; t: Trainer; names: Map<string, LineName>; opinion: Opinion | null }

/** The one place that says what to do now. Everything in it starts at the same spot, so the eye never has to look for it. */
export function Coach(props: Props) {
  const { rep, t } = props;
  if (t.miss && t.expected) return <Wrong {...props} />;
  // The last reply has to land, too, before the panel moves on.
  if (t.lineDone && !t.landing) return t.phase === 'guide' ? <Seen {...props} /> : <Done {...props} />;
  if (!t.ourTurn || t.landing) return <Replying {...props} />;
  const shown = t.phase === 'guide' || t.hint === 2;
  return (
    <Slot title={shown ? `Play ${moveLabel(t.expected!)}` : 'Your move'}>
      {shown
        ? <Why rep={rep} node={t.expected!} />
        : <p>{t.hint === 1 ? `Move the ${pieceName(t.expected!)} from ${t.expected!.uci.slice(0, 2)}.` : ask(rep, t.node)}</p>}
      {t.phase === 'guide'
        ? <Context rep={rep} node={t.node} />
        : <div className={s.row}><Button onClick={t.giveHint} disabled={t.hint === 2} title="Shortcut: H"><Lightbulb size={15} />{t.hint ? 'Show me the move' : 'Give me a hint'}</Button></div>}
    </Slot>
  );
}

function Slot({ title, tone, children }: { title: string; tone?: 'bad' | 'soft' | 'wait'; children?: ReactNode }) {
  return (
    <div className={s.coach} data-tone={tone} role={tone === 'bad' || tone === 'soft' ? 'alert' : undefined}>
      <h2 aria-live="polite">{title}</h2>
      {children}
    </div>
  );
}

const other = (rep: Repertoire) => sideName(rep.color === 'white' ? 'black' : 'white');
const ask = (rep: Repertoire, last: RepNode) => (last.parentId === null
  ? `Which move does ${sideName(rep.color)} start with?`
  : `${other(rep)} played ${moveLabel(last)}. What do you answer?`);

/** Between the learner's move and the next question. It never says what comes next. */
function Replying({ rep, t }: Props) {
  const mine = t.ourTurn ? rep.nodes[t.node.parentId ?? ''] : t.node;
  const first = t.at <= (t.run?.startAt ?? 0);
  return (
    <Slot tone="wait" title={first ? `Watch ${other(rep)}'s move` : `${other(rep)} is replying`}>
      {!first && mine && !isOurTurn(rep, mine) && (t.phase === 'guide' ? <Why rep={rep} node={mine} /> : <p>{moveLabel(mine)} is right.</p>)}
    </Slot>
  );
}

function Why({ rep, node }: { rep: Repertoire; node: RepNode }) {
  const note = noteFor(rep, node);
  return (
    <div className={s.note}>
      {note.text && <p>{note.text}</p>}
      {note.points.length > 0 && <ul>{note.points.slice(0, 2).map((p) => <li key={p}>{p}</li>)}</ul>}
    </div>
  );
}

/** What the opponent's last move is about, and the slip to avoid now. */
function Context({ rep, node }: { rep: Repertoire; node: RepNode }) {
  const slip = node.mistakes?.[0];
  const note = node.parentId === null ? null : noteFor(rep, node);
  if (!slip && !note?.text) return null;
  return (
    <div className={s.context}>
      {note?.text && <p><strong>{note.title}</strong> {note.text}</p>}
      {slip && <p><strong>Avoid {slip.san}.</strong> It costs about {(slip.loss / 100).toFixed(1)} pawns, and {Math.round(slip.share * 100)}% of club players choose it.</p>}
    </div>
  );
}

function Wrong({ t, opinion }: Props) {
  const v = t.miss!.verdict;
  const soft = v.kind === 'alternative' || v.kind === 'other-line';
  return (
    <Slot tone={soft ? 'soft' : 'bad'} title={soft ? `${v.san} is good, but not in this line` : `${v.san} isn't the move`}>
      <p aria-live="polite">{opinion?.why ?? 'Checking with Stockfish…'}</p>
      <div className={s.row}>
        <MainAction onClick={t.retry}>Try again</MainAction>
        {t.phase === 'recall' && <Button size="lg" onClick={() => { t.retry(); t.giveHint(); }}>Give me a hint</Button>}
      </div>
      {v.kind !== 'other-line' && <Link className={s.quiet} to={`/explore?node=${t.node.id}&try=${t.miss!.uci}`}>Open this position in Explore</Link>}
    </Slot>
  );
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Seen({ t }: Props) {
  const mine = t.run!.line.decisions.filter((d) => t.run!.line.nodeIds.indexOf(d) + 1 >= t.run!.startAt).length;
  return (
    <Slot title={mine === 1 ? "You've seen the move" : `You've seen all ${mine} moves`}>
      <p>Now find {mine === 1 ? 'it' : 'them'} without the arrows. You can ask for a hint.</p>
      <div className={s.row}>
        <MainAction onClick={t.endRun}>Play it from memory<ArrowRight size={16} aria-hidden="true" /></MainAction>
      </div>
      <Button variant="ghost" className={s.tuck} onClick={() => t.go('guide')}>See the moves again</Button>
    </Slot>
  );
}

function Done({ rep, t, names }: Props) {
  const run = t.run!;
  const asked = run.graded.size;
  const missed = t.wrong.filter((d) => run.graded.has(d)).length;
  const helped = t.helped.filter((d) => run.graded.has(d) && !t.wrong.includes(d)).length;
  const next = t.next.kind === 'line' || t.next.kind === 'missed' ? t.next : null;
  const text = !asked ? 'You found the moves you missed earlier.'
    : missed ? `${asked - missed} of ${count(asked, 'move')} right. ${missed === 1 ? 'The missed one comes' : 'The missed ones come'} back before the session ends.`
    : helped ? `You needed a hint for ${count(helped, 'move')}, so ${helped === 1 ? 'it comes' : 'they come'} back sooner.`
    : asked === 1 ? 'You found the move without help.' : `You found all ${asked} moves without help.`;
  return (
    <Slot title={missed ? 'Line finished' : run.guided ? 'You know this line' : asked ? 'Still in your memory' : 'Now you have it'}>
      <p>{text}</p>
      <div className={s.next}>
        {next && <PositionThumb rep={rep} nodeId={next.run.line.decisions[0] ?? rep.rootId} eager />}
        <MainAction onClick={t.endRun}>
          <span>{next ? `${next.kind === 'line' ? 'Next line' : 'Try the missed moves'}: ${lessonName(rep, next.run.line, names.get(next.run.line.id)) ?? ''}` : 'See your results'}</span>
          <ArrowRight size={16} aria-hidden="true" />
        </MainAction>
      </div>
      <div className={s.row}>
        <Button variant="ghost" className={s.tuck} onClick={() => t.go(run.guided ? 'guide' : 'recall')}>Repeat this line</Button>
        {next && <Button variant="ghost" onClick={t.finish}>Finish for today</Button>}
      </div>
    </Slot>
  );
}

const NAMES: Record<string, string> = { N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king', O: 'king' };
const pieceName = (n: RepNode) => NAMES[n.san[0]!] ?? 'pawn';
