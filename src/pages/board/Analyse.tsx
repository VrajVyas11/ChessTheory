import { ArrowUpDown, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, ClipboardCopy, Copy, Eye, Swords, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DatabasePanel, engineMove, EvalBar } from '@/analysis';
import { Board, playSound } from '@/board';
import { gameEnding, turnOf } from '@/domain/chess';
import { addMove, pathTo, removeNode } from '@/domain/tree';
import type { Color, Shapes } from '@/domain/types';
import { squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { Button, Dialog, IconButton, Segmented } from '@/ui';
import { EngineSection, toggleEngine } from '../explore/EngineSection';
import { MoveTree } from '../explore/MoveTree';
import type { Say } from '../explore/Notice';
import { useKeys } from '../explore/useKeys';
import { standing } from '../games/say';
import { passed, useThreat } from '../games/useThreat';
import { depthFor, SKILLS } from '../practice/skills';
import { pgnOf, type Work } from './work';
import x from '../explore/explore.module.css';
import s from './board.module.css';

const EMPTY: Shapes = { arrows: [], marks: [] };
export interface Foe { you: Color; skill: number }
const soundOf = (san: string) => (/[+#]/.test(san) ? 'check' : san.includes('x') ? 'capture' : 'move');

interface Props {
  work: Work; onWork: (change: (w: Work) => Work) => void;
  foe: Foe | null; onFoe: (foe: Foe | null) => void;
  onFlip: () => void; onCopy: (text: string, done: string) => void; say: Say;
}

/** Moves for both sides from any position, with Stockfish, variations and the database. Or a game on from here. */
export function Analyse({ work, onWork, foe, onFoe, onFlip, onCopy, say }: Props) {
  const coordinates = useStore((st) => st.settings.coordinates);
  const { tree, at, orientation } = work;
  const node = tree.nodes[at]!;
  const { fen } = node;
  const [live, setLive] = useState<{ fen: string; cp: number | null; mate: number | null } | null>(null);
  const [advice, setAdvice] = useState<{ fen: string; shapes: Shapes }>({ fen: '', shapes: EMPTY });
  const [drawn, setDrawn] = useState<{ fen: string; shapes: Shapes }>({ fen: '', shapes: EMPTY });
  const [engineOn, setEngineOn] = useState(true);
  const [threatOn, setThreatOn] = useState(false);
  const [list, setList] = useState<'moves' | 'database'>('moves');
  const [failed, setFailed] = useState(false);
  const engine = useRef<HTMLDivElement>(null);

  const over = useMemo(() => gameEnding([tree.nodes[tree.rootId]!.fen, ...pathTo(tree, at).map((n) => n.fen)]), [tree, at]);
  const turn = turnOf(fen);
  const mine = !foe || turn === foe.you;
  /** Stockfish only answers at the end of a line, so that going back through the game changes nothing. */
  const waiting = !!foe && !mine && !over && !node.children.length && !failed;
  const { threat, state } = useThreat(fen, threatOn && !foe);

  const go = (id: string | null | undefined) => { if (id && id !== at) onWork((w) => (w.tree.nodes[id] ? { ...w, at: id } : w)); };
  const add = (from: string, uci: string) => {
    const made = addMove(tree, from, uci);
    if (!made) return;
    playSound(soundOf(made.rep.nodes[made.id]!.san));
    onWork((w) => { const now = addMove(w.tree, from, uci); return now ? { ...w, tree: now.rep, at: now.id } : w; });
  };
  const forward = () => { const next = node.children[0]; if (next) playSound(soundOf(tree.nodes[next]!.san)); go(next); };
  const end = () => { let id = at; while (tree.nodes[id]!.children[0]) id = tree.nodes[id]!.children[0]!; go(id); };
  const remove = () => {
    const before = work;
    onWork((w) => ({ ...w, tree: removeNode(w.tree, at), at: node.parentId! }));
    say(`${node.san} and the moves after it were deleted.`, () => onWork(() => before));
  };

  useEffect(() => setFailed(false), [fen, foe]);
  useEffect(() => {
    if (!waiting) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const pause = new Promise((done) => { timer = setTimeout(done, 350); });
    void Promise.all([engineMove(fen, { skill: foe!.skill, depth: depthFor(foe!.skill) }), pause]).then(([uci]) => {
      if (current && uci) add(at, uci);
    }, () => { if (current) setFailed(true); });
    return () => { current = false; clearTimeout(timer); };
  }, [waiting, fen, at, foe]); // eslint-disable-line

  useKeys({
    ArrowLeft: () => go(node.parentId), ArrowRight: forward, Home: () => go(tree.rootId), End: end, f: onFlip,
    e: () => toggleEngine(engine.current),
  });

  const score = live?.fen === fen && live.cp !== null ? live : null;
  const shapes = useMemo<Shapes>(() => {
    if (foe) return EMPTY;
    const own = engineOn && advice.fen === fen ? advice.shapes : EMPTY;
    const arrow = threat && squaresOf(threat.uci);
    return arrow ? { ...own, arrows: [...own.arrows, { ...arrow, tone: 'threat' }] } : own;
  }, [foe, engineOn, advice, fen, threat]);
  const lastMove = useMemo(() => squaresOf(node.uci), [node.uci]);
  const mover = sideName(turn);
  const other = sideName(turn === 'white' ? 'black' : 'white');
  const ended = over && (over === 'checkmate' ? `Checkmate. ${other} won` : `Draw by ${over}`);
  const threatText = threatOn && !foe && !over && (state === 'thinking' ? `Looking for what ${other} threatens.`
    : threat ? `If ${mover} did nothing, ${other} would play ${threat.san}.` : passed(fen) ? `${other} threatens nothing.` : `${mover} is in check, so there is nothing else to look at.`);
  const hasMoves = tree.nodes[tree.rootId]!.children.length > 0;

  return <>
    <div className={x.boardCol}>
      <div className={x.boardRow}>
        <div className={x.board}>
          <Board fen={fen} orientation={orientation} coordinates={coordinates} lastMove={lastMove} shapes={shapes} label="Analysis board"
            userShapes={drawn.fen === fen ? drawn.shapes : EMPTY} onUserShapesChange={(next) => setDrawn({ fen, shapes: next })}
            movable={over ? null : foe ? (mine ? foe.you : null) : 'both'} onMove={(uci) => add(at, uci)} />
        </div>
        {engineOn && !foe && <div className={x.evalBar}><EvalBar cp={score?.cp ?? null} mate={score?.mate} orientation={orientation} /></div>}
      </div>
      <div className={x.controls} role="toolbar" aria-label="Board controls">
        <IconButton label="First position (Home)" onClick={() => go(tree.rootId)}><ChevronFirst size={18} /></IconButton>
        <IconButton label="Previous move (left arrow)" onClick={() => go(node.parentId)}><ChevronLeft size={20} /></IconButton>
        <IconButton label="Next move (right arrow)" onClick={forward}><ChevronRight size={20} /></IconButton>
        <IconButton label="End of the line (End)" onClick={end}><ChevronLast size={18} /></IconButton>
        <span className={x.gap} />
        <IconButton label="Delete this move and the ones after it" disabled={!node.parentId} onClick={remove}><Trash2 size={16} /></IconButton>
        <Button size="sm" variant="ghost" aria-label="Copy moves as PGN" onClick={() => onCopy(pgnOf(tree), 'Moves copied as PGN.')}><ClipboardCopy size={14} /><span>Copy PGN</span></Button>
        <Button size="sm" variant="ghost" aria-label="Copy position" onClick={() => onCopy(fen, 'Position copied. You can paste it here or on another chess site.')}><Copy size={14} /><span>Copy position</span></Button>
        <Button size="sm" variant="ghost" aria-label="Flip board (F)" onClick={onFlip}><ArrowUpDown size={14} /><span>Flip board</span></Button>
      </div>
    </div>

    <section className={x.panel} aria-label={foe ? 'Game against Stockfish' : 'Analysis'}>
      <div className={s.verdict}>
        <div role="status">
          <h2>{ended || (foe ? (failed ? 'Stockfish could not reply' : mine ? 'Your move' : waiting ? 'Stockfish is thinking' : 'Going back through the game')
            : !engineOn ? `${mover} to move` : score ? standing(score.cp!, score.mate) : 'Stockfish is looking at it')}</h2>
          <p>{foe ? `You play ${sideName(foe.you)}. Strength: ${SKILLS.find((k) => k.value === foe.skill)!.label}.`
            : threatText || (over ? 'Go back a move to try something else.' : `${engineOn ? `${mover} to move. ` : ''}Play any move, for either side.`)}</p>
        </div>
        {foe ? <div className={x.row}>
          {failed && <Button size="sm" variant="primary" onClick={() => setFailed(false)}>Try again</Button>}
          <Button size="sm" onClick={() => onFoe(null)}>Stop and analyse</Button>
        </div> : <div className={x.row}>
          <Button size="sm" aria-pressed={threatOn} className={threatOn ? s.on : undefined} disabled={!!over} onClick={() => setThreatOn(!threatOn)}><Eye size={14} aria-hidden="true" />{threatOn ? 'Hide threat' : 'Show threat'}</Button>
          <PlayFrom fen={fen} disabled={!!over} onStart={(next) => { onWork((w) => ({ ...w, orientation: next.you })); onFoe(next); }} />
        </div>}
      </div>
      {!foe && <EngineSection ref={engine} hidden={false} startOn fen={fen} onPlay={(uci) => add(at, uci)} onToggle={setEngineOn}
        onShapes={(next) => setAdvice({ fen, shapes: next })} onScore={(cp, mate) => setLive({ fen, cp, mate })} />}
      {!foe && <Segmented<'moves' | 'database'> label="Below the engine" value={list} onChange={setList}
        options={[{ value: 'moves', label: 'Moves' }, { value: 'database', label: 'Database' }]} />}
      {!foe && list === 'database' ? <DatabasePanel fen={fen} onPlay={(uci) => add(at, uci)} />
        : hasMoves ? <MoveTree rep={tree} current={at} onGo={go} plain />
        : <p className={x.dim}>The moves you play are listed here. Go back and play something else to start a variation.</p>}
    </section>
  </>;
}

/** Asks for the side and the strength, then the game goes on from the board. */
export function PlayFrom({ fen, disabled, onStart, open: begun = false, onClose }: {
  fen: string; disabled?: boolean; onStart: (foe: Foe) => void; /** Shown at once, without the button. */ open?: boolean; onClose?: () => void;
}) {
  const [open, setOpen] = useState(begun);
  const [you, setYou] = useState<Color>(turnOf(fen));
  const [skill, setSkill] = useState(6);
  const close = () => { setOpen(false); onClose?.(); };
  return <>
    {!begun && <Button size="sm" disabled={disabled} onClick={() => { setYou(turnOf(fen)); setOpen(true); }}><Swords size={14} aria-hidden="true" />Play from here</Button>}
    <Dialog open={open} title="Play against Stockfish" onClose={close}>
      <div className={s.ask}>
        <div><h3>You play</h3><Segmented<Color> label="You play" value={you} onChange={setYou} options={[{ value: 'white', label: 'White' }, { value: 'black', label: 'Black' }]} /></div>
        <div><h3>Strength</h3><Segmented label="Stockfish strength" value={skill} onChange={setSkill} options={SKILLS} /></div>
        <Button variant="primary" size="lg" onClick={() => { close(); onStart({ you, skill }); }}>Start</Button>
      </div>
    </Dialog>
  </>;
}

