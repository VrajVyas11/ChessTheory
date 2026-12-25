import { ArrowRight, Lightbulb } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { askMove, CoachSays, moodForLoss, phrase, showMove, trapPassed, useCoach, wrongMove, type Coach as Who, type Moment, type Mood, type Shown } from '@/coaches';
import { isOurTurn } from '@/domain/tree';
import type { RepNode, Repertoire, Shapes } from '@/domain/types';
import { moveLabel, type LineName } from '@/shared';
import { sideName } from '@/store';
import { Button } from '@/ui';
import { LineEnd } from './LineEnd';
import { MainAction } from './MainAction';
import { relationTo } from './relation';
import { lessonName } from './SessionLines';
import type { Opinion } from './useOpinion';
import { firstAsked, isRepeat, type Trainer } from './useTrainer';
import { costsHint } from './useTryOut';
import { unbroken } from './words';
import s from './practice.module.css';

interface Props {
  rep: Repertoire; t: Trainer; names: Map<string, LineName>; opinion: Opinion | null;
  /** Opens the free board, with this move already played on it. */ onTry: (uci?: string) => void;
  /** Draws the plan at the end of a line on the board. The same function each time. */ onPlan?: (shapes: Shapes | null) => void;
}

/** One state of the panel. */
interface View {
  title: string;
  tone?: 'bad' | 'soft' | 'wait';
  /** The line is over, so there is more to say and nothing left to keep in place. */
  end?: boolean;
  mood: Mood;
  /** For the voice. Left out where it may finish what it was saying. */
  moment?: Moment | null;
  /** In the bubble, under the title. */
  words?: ReactNode;
  /** Under the bubble: further reading, and at the end of a line all there is to do. */
  below?: ReactNode;
  /** The buttons, in the lower right corner. The main one is the last. */
  foot?: ReactNode;
}

/** The one place that says what to do now. Everything in it starts at the same spot, so the eye never has to look for it. */
export function Coach(props: Props) {
  const coach = useCoach();
  const box = useRef<HTMLDivElement>(null);
  const { title, tone, end, mood, moment, words, below, foot } = viewOf(props, coach);
  useLayoutEffect(() => { if (box.current) box.current.scrollTop = 0; }, [title]);
  return (
    <div className={s.coach} data-tone={tone} data-end={end || undefined} role={tone === 'bad' || tone === 'soft' ? 'alert' : undefined}>
      <div ref={box} className={s.talk}>
        <CoachSays small mood={mood} moment={moment} bubble={s.says}>
          <h2 aria-live="polite">{title}</h2>
          {words}
        </CoachSays>
        {below}
      </div>
      {foot && <div className={s.foot}>{foot}</div>}
    </div>
  );
}

function viewOf(props: Props, coach: Who): View {
  const { rep, t } = props;
  if (t.miss && t.expected) return wrong(props, coach);
  // The last reply has to land, too, before the panel moves on.
  if (t.lineDone && !t.landing) return t.phase === 'guide' ? seen(props, coach) : done(props, coach);
  if (!t.ourTurn || t.landing) return replying(props, coach);
  const answer = t.expected!;
  const shown = t.phase === 'guide' || t.hint === 2 ? showMove(coach, rep, answer, turnOf(t, answer)) : null;
  const text = t.hint === 1
    ? phrase(coach, 'hint', turnOf(t, answer), { piece: pieceName(answer), from: answer.uci.slice(0, 2) })
    : askMove(coach, rep, t.node, answer, turnOf(t, answer));
  const key = `${lineOf(t)} ${answer.id}`;
  return {
    title: shown ? `Play ${moveLabel(answer)}` : 'Your move',
    mood: shown ? 'calm' : 'thinking',
    moment: t.phase === 'guide' ? (isFirst(t) ? opening(t) : { situation: 'right', key: `${key} shown` }) : t.hint === 2 ? undefined : { situation: t.hint ? 'hint' : 'ask', key },
    words: shown ? <Why shown={shown} /> : <p>{text}</p>,
    below: <>{t.run!.why ? !shown && <Reason t={t} /> : <Relation {...props} />}{t.phase === 'guide' && <Context shown={shown!} />}</>,
    foot: t.phase === 'recall' && <Button onClick={t.giveHint} disabled={t.hint === 2} title="Shortcut: H"><Lightbulb size={15} />{t.hint ? 'Show me the move' : 'Give me a hint'}</Button>,
  };
}

const isFirst = (t: Trainer): boolean => !t.run || t.at <= firstAsked(t.run);
/** Only a line with moves that are new is announced as one. */
const opening = (t: Trainer): Moment => ({ situation: 'start', key: `${lineOf(t)} ${t.run!.line.id}` });

/** Which wording comes next. It goes up with every move and line, and stays the same while a move is on the board. */
const turnOf = (t: Trainer, move: RepNode): number => (move.ply >> 1) + lineOf(t);
const lineOf = (t: Trainer): number => Math.max(0, t.queue?.indexOf(t.run!) ?? 0);

const other = (rep: Repertoire) => sideName(rep.color === 'white' ? 'black' : 'white');

/** At the start of a line: what it has in common with the one before. In a lesson it stays until the new part begins. */
function Relation({ rep, t }: Props) {
  const text = t.at <= t.run!.startAt && (t.phase === 'guide' || !t.run!.guided) ? relationTo(rep, t.queue, t.run!) : null;
  return text ? <p className={s.relation}>{unbroken(text)}</p> : null;
}

/** Why this move is asked in this session. */
function Reason({ t }: { t: Trainer }) {
  const text = t.run!.why!.get(t.node.id);
  return text ? <p className={s.relation}>{text}</p> : null;
}

/** Between the learner's move and the next question. It never says what comes next. */
function replying(props: Props, coach: Who): View {
  const { rep, t } = props;
  const mine = t.ourTurn ? rep.nodes[t.node.parentId ?? ''] : t.node;
  if (isFirst(t)) return { tone: 'wait', title: `Watch ${other(rep)}'s move`, mood: 'calm', moment: t.phase === 'guide' ? opening(t) : undefined, below: t.run!.why ? undefined : <Relation {...props} /> };
  if (t.passing) return { tone: 'wait', title: 'On to the next one', mood: 'calm' };
  const title = `${other(rep)} is replying`;
  const below = t.run!.why ? undefined : <Relation {...props} />;
  if (!mine || isOurTurn(rep, mine)) return { tone: 'wait', title, mood: 'calm', below };
  if (t.phase === 'guide') return { tone: 'wait', title, mood: 'calm', words: <Why shown={showMove(coach, rep, mine, turnOf(t, mine))} />, below };
  return { tone: 'wait', title, mood: 'pleased', moment: { situation: 'right', key: `${lineOf(t)} ${mine.id}` }, words: <p>{phrase(coach, 'right', turnOf(t, mine), { move: moveLabel(mine) })}</p>, below };
}

function Why({ shown: { lines, points, reason } }: { shown: Shown }) {
  return (
    <div className={s.note}>
      {lines.map((x) => <p key={x}>{x}</p>)}
      {reason && <p><strong>{reason.label}</strong> {reason.text}</p>}
      {points.length > 0 && <ul>{points.map((p) => <li key={p}>{p}</li>)}</ul>}
    </div>
  );
}

/** What the opponent's last move is about, and the slip to avoid now. */
function Context({ shown: { them, trap } }: { shown: Shown }) {
  if (!them && !trap) return null;
  return (
    <div className={s.context}>
      {them && <p><strong>{them.label}</strong> {them.text}</p>}
      {trap && <p><strong>{trap.label}</strong> {trap.text}</p>}
    </div>
  );
}

function wrong({ t, opinion, onTry }: Props, coach: Who): View {
  const v = t.miss!.verdict;
  const soft = v.kind === 'alternative' || v.kind === 'other-line';
  // Only a move with an answer to it has something to teach. The rest is fine or not looked at yet.
  const why = opinion?.why && opinion.reply && !soft
    ? wrongMove(coach, { why: opinion.why, reply: opinion.reply, fen: t.miss!.fen, share: v.kind === 'mistake' ? v.mistake.share : undefined }, t.expected!, turnOf(t, t.expected!))
    : opinion?.why;
  const loss = v.kind === 'mistake' ? v.mistake.loss : opinion?.loss ?? 0;
  return {
    tone: soft ? 'soft' : 'bad',
    title: soft ? `${v.san} is good, but not in this line` : `${v.san} isn't the move`,
    mood: soft ? 'calm' : why ? moodForLoss(loss) : 'thinking',
    moment: soft ? null : { situation: 'wrong', key: `${lineOf(t)} ${t.expected!.id} ${t.miss!.uci}` },
    words: <p aria-live="polite">{why ?? 'Checking with Stockfish…'}</p>,
    foot: <>
      <Button variant="ghost" onClick={() => onTry(t.miss!.uci)}>{soft ? 'Try it out' : 'See why'}{costsHint(t) && <small>counts as a hint</small>}</Button>
      <div className={s.answers}>
        {t.phase === 'recall' && <Button size="lg" onClick={() => { t.retry(); t.giveHint(); }}>Give me a hint</Button>}
        <MainAction onClick={t.retry}>Try again</MainAction>
      </div>
    </>,
  };
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function seen({ rep, t, onPlan }: Props, coach: Who): View {
  const mine = t.run!.line.decisions.filter((d) => t.run!.line.nodeIds.indexOf(d) + 1 >= firstAsked(t.run!)).length;
  return {
    end: true, mood: 'calm',
    title: mine === 1 ? "You've seen the move" : `You've seen all ${mine} moves`,
    words: <p>{phrase(coach, 'seen', lineOf(t), { it: mine === 1 ? 'it' : 'them' })}</p>,
    below: <>
      <div className={s.answers}>
        <MainAction onClick={t.endRun}>Play it from memory<ArrowRight size={16} aria-hidden="true" /></MainAction>
      </div>
      <Button variant="ghost" className={s.tuck} onClick={() => t.go('guide')}>See the moves again</Button>
      <LineEnd rep={rep} line={t.run!.line} onShapes={onPlan} />
    </>,
  };
}

function done({ rep, t, names, onPlan }: Props, coach: Who): View {
  const run = t.run!;
  const repeat = isRepeat(run);
  // Also a move on the way counts when it went wrong or needed help.
  const missed = t.wrong.length;
  const helped = repeat ? 0 : t.helped.filter((d) => !t.wrong.includes(d)).length;
  const asked = new Set([...run.graded, ...t.wrong, ...t.helped]).size;
  const next = t.next.kind === 'line' || t.next.kind === 'missed' ? t.next : null;
  const say = (event: Parameters<typeof phrase>[1], facts = {}) => phrase(coach, event, lineOf(t), facts);
  const text = repeat ? (missed ? 'Not yet. It comes back soon.' : say('again'))
    : missed ? say('missed', { right: asked - missed, total: count(asked, 'move'), missed: missed === 1 ? 'The missed one comes' : 'The missed ones come' })
    : helped ? say('helped', { count: count(helped, 'move'), comes: helped === 1 ? 'it comes' : 'they come' })
    : say(asked === 1 ? 'one' : 'clean', { n: asked, fact: trapPassed(coach, rep, run.graded) });
  const key = `${lineOf(t)} ${run.line.id}`;
  return {
    end: true, mood: missed ? 'calm' : 'finished',
    title: missed || helped ? 'Line finished' : run.guided ? 'You know this line' : repeat ? 'Now you have it' : run.fresh || run.why ? (asked === 1 ? 'You found it' : 'You found them all') : 'Still in your memory',
    // The lines for a clean run speak of a whole line, played without any help.
    moment: missed ? { situation: 'misses', key } : helped ? undefined : { situation: asked > 1 ? 'clean' : 'right', key },
    words: <p>{text}</p>,
    below: <>
      <div className={s.next}>
        <MainAction onClick={t.endRun}>
          <span>{next ? `${next.kind === 'line' ? 'Next line' : 'Try the missed moves'}: ${unbroken(lessonName(rep, next.run.line, names.get(next.run.line.id)) ?? '')}` : 'See your results'}</span>
          <ArrowRight size={16} aria-hidden="true" />
        </MainAction>
      </div>
      <div className={s.row}>
        <Button variant="ghost" className={s.tuck} onClick={() => t.go(run.guided ? 'guide' : 'recall')}>Repeat this line</Button>
        {next && <Button variant="ghost" onClick={t.finish}>Finish for today</Button>}
      </div>
      <LineEnd rep={rep} line={run.line} onShapes={onPlan} />
    </>,
  };
}

const NAMES: Record<string, string> = { N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king', O: 'king' };
const pieceName = (n: RepNode) => NAMES[n.san[0]!] ?? 'pawn';
