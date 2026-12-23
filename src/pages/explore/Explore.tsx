import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import type { Repertoire } from '@/domain/types';
import { useActive, useStore } from '@/store';
import { Segmented } from '@/ui';
import { DatabasePanel } from '@/analysis';
import { NextMoves } from './NextMoves';
import { BoardColumn, type AnalysisDisplay } from './BoardColumn';
import { EngineSection, toggleEngine } from './EngineSection';
import { Header } from './Header';
import { MoveTree } from './MoveTree';
import { NotesTab } from './NotesTab';
import { Notice, useNotice } from './Notice';
import { SaveDialog, ScratchBar } from './ScratchBar';
import { useExplorer } from './useExplorer';
import { useKeys } from './useKeys';
import s from './explore.module.css';

type Tab = 'notes' | 'engine' | 'database';
const TABS: { value: Tab; label: string }[] = [
  { value: 'notes', label: 'Notes' }, { value: 'engine', label: 'Engine' }, { value: 'database', label: 'Database' },
];
const wide = () => window.matchMedia?.('(min-width: 1130px)');
const subscribe = (changed: () => void) => {
  const query = wide();
  query?.addEventListener('change', changed);
  return () => query?.removeEventListener('change', changed);
};

export default function Explore() {
  const rep = useActive();
  return <Explorer key={rep.id} rep={rep} />;
}

function Explorer({ rep }: { rep: Repertoire }) {
  const x = useExplorer(rep);
  const [flipped, setFlipped] = useState(false);
  const [tab, setTab] = useState<Tab>('notes');
  const [list, setList] = useState<'moves' | 'tree'>('moves');
  const [engineOn, setEngineOn] = useState(false);
  const desktop = useSyncExternalStore(subscribe, () => !!wide()?.matches);
  const board = useRef<AnalysisDisplay>(null);
  const preview = (uci?: string) => board.current?.preview(x.fen, uci);
  const [notice, say] = useNotice();
  const engine = useRef<HTMLDivElement>(null);
  const flip = useCallback(() => setFlipped((f) => !f), []);

  const { undo } = x;
  const undoLast = useCallback(() => {
    if (!useStore.getState().undoStack[rep.id]?.length) return;
    undo();
    say('Last change undone.');
  }, [rep.id, undo, say]);

  useKeys({
    ArrowLeft: () => void x.move('prev'), ArrowRight: () => void x.move('next'),
    ArrowUp: () => x.move('up'), ArrowDown: () => x.move('down'),
    Home: () => void x.move('first'), End: () => void x.move('last'),
    f: flip,
    e: () => {
      if (!engineOn) setTab('engine');
      toggleEngine(engine.current);
    },
    'ctrl+z': undoLast,
  });

  const orientation = flipped === (rep.color === 'white') ? 'black' : 'white';
  const hasMoves = rep.nodes[rep.rootId]!.children.length > 0;
  return (
    <div className={s.explore}>
      <Header x={x} />
      <BoardColumn ref={board} x={x} orientation={orientation} engineOn={engineOn} ideas={desktop || tab === 'notes'}
        showEngine={desktop || tab === 'engine'} onFlip={flip} onUndo={undoLast} say={say} />
      <section className={s.panel} aria-label="Study panel">
        {x.scratch && <ScratchBar x={x} scratch={x.scratch} />}
        {!desktop && <Segmented<Tab> label="Panel" value={tab} options={TABS} onChange={setTab} />}
        {(desktop || tab === 'notes') && <NotesTab x={x} say={say} />}
        <EngineSection ref={engine} hidden={!desktop && tab !== 'engine'} fen={x.fen} onPlay={x.play}
          onShapes={shapes => board.current?.advice(x.fen, shapes)} onToggle={setEngineOn}
          onScore={(cp, mate) => board.current?.score(x.fen, cp, mate)} />
        {desktop && hasMoves && <Segmented<'moves' | 'tree'> label="Explore positions" value={list} onChange={value => { preview(); setList(value); }}
          options={[{ value: 'moves', label: 'Moves' }, { value: 'tree', label: 'All variations' }]} />}
        {(desktop ? list === 'moves' || !hasMoves : tab === 'database')
          ? <DatabasePanel fen={x.fen} renderMoves={data => <NextMoves x={x} data={data} preview={preview} />} />
          : !desktop && tab === 'notes' && hasMoves && <NextMoves x={x} preview={preview} />}
        {hasMoves && (!desktop || list === 'tree') && <MoveTree rep={rep} current={x.node.id} onGo={x.go} />}
      </section>
      <SaveDialog x={x} />
      <Notice notice={notice} />
    </div>
  );
}
