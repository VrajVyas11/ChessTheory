import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { positionKey } from '@/domain/chess';
import { Segmented } from '@/ui';
import { Notice, useNotice } from '../explore/Notice';
import { useKeys } from '../explore/useKeys';
import { Analyse, PlayFrom, type Foe } from './Analyse';
import { fenOf, problemOf, readFen, type Setup } from './position';
import { Editor } from './Editor';
import { LoadGame } from './LoadGame';
import { freshWork, keepWork, loadWork, readGame, type Work } from './work';
import x from '../explore/explore.module.css';
import s from './board.module.css';

type Mode = 'setup' | 'analyse';

/** The start: a position from the address (`?fen=`), or whatever was on the board last time. */
function begin(asked: string | null): { work: Work; setup: Setup | null } {
  const setup = asked ? readFen(asked) : null;
  if (!setup) return { work: loadWork(), setup: null };
  return problemOf(setup) ? { work: loadWork(), setup } : { work: freshWork(fenOf(setup), setup.turn), setup: null };
}

export default function BoardPage() {
  const [params, setParams] = useSearchParams();
  const [start] = useState(() => begin(params.get('fen')));
  const [work, setWork] = useState(start.work);
  const [setup, setSetup] = useState<Setup>(() => start.setup ?? readFen(work.tree.nodes[work.at]!.fen)!);
  const [mode, setMode] = useState<Mode>(start.setup ? 'setup' : 'analyse');
  const [foe, setFoe] = useState<Foe | null>(null);
  const [asking, setAsking] = useState(false);
  const [notice, say] = useNotice();

  useEffect(() => keepWork(work), [work]);
  // From now on the board itself is kept, so a reload must not go back to the position in the address.
  useEffect(() => { if (params.has('fen')) setParams({}, { replace: true }); }, []); // eslint-disable-line

  const flip = useCallback(() => setWork((w) => ({ ...w, orientation: w.orientation === 'white' ? 'black' : 'white' })), []);
  useKeys(mode === 'setup' ? { f: flip } : {});

  const copy = (text: string, done: string) => {
    if (!navigator.clipboard) return say('This browser is not allowing copying.');
    navigator.clipboard.writeText(text).then(() => say(done), () => say('This browser is not allowing copying.'));
  };
  const replace = (next: Work) => {
    const before = work;
    setWork(next);
    if (Object.keys(before.tree.nodes).length > 1) say('A new position is on the board.', () => { setWork(before); setMode('analyse'); setFoe(null); });
  };
  /** The position goes on the board. The same position again keeps its moves. */
  const use = (): boolean => {
    const problem = problemOf(setup);
    if (problem) { say(problem); return false; }
    const fen = fenOf(setup);
    if (positionKey(fen) !== positionKey(work.tree.nodes[work.at]!.fen)) replace(freshWork(fen, work.orientation));
    setMode('analyse');
    return true;
  };
  const change = (to: Mode) => {
    if (to === mode) return;
    if (to === 'analyse') { use(); return; }
    setFoe(null);
    setSetup(readFen(work.tree.nodes[work.at]!.fen)!);
    setMode('setup');
  };
  /** A game, or a position copied from here or another site. */
  const onLoad = (text: string): string | null => {
    const position = readFen(text);
    const game = position ? null : readGame(text);
    if (!position && !game) return 'There are no moves in this text. Copy the whole PGN, with the move list.';
    setFoe(null);
    if (position && problemOf(position)) { setSetup(position); setMode('setup'); return null; }
    replace(game ? { ...game, orientation: work.orientation } : freshWork(fenOf(position!), work.orientation));
    setMode('analyse');
    return null;
  };

  return (
    <div className={x.explore}>
      <div className={`${x.head} ${s.head}`}>
        <h1>Analysis board</h1>
        <LoadGame onLoad={onLoad} />
        <Segmented<Mode> label="What to do" value={mode} onChange={change} options={[{ value: 'setup', label: 'Set up position' }, { value: 'analyse', label: 'Analyse' }]} />
      </div>
      {mode === 'setup'
        ? <Editor setup={setup} onChange={setSetup} orientation={work.orientation} onFlip={flip} onAnalyse={use} onPlay={() => setAsking(true)} onCopy={copy} />
        : <Analyse work={work} onWork={setWork} foe={foe} onFoe={setFoe} onFlip={flip} onCopy={copy} say={say} />}
      {asking && <PlayFrom open fen={fenOf(setup)} onClose={() => setAsking(false)} onStart={(next) => {
        if (!use()) return;
        setWork((w) => ({ ...w, orientation: next.you }));
        setFoe(next);
      }} />}
      <Notice notice={notice} />
    </div>
  );
}
