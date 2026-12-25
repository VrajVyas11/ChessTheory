import { Maximize2, Minimize2, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { courseOpenings } from '@/domain/tree';
import { LEVELS, type Level, type Repertoire as Rep } from '@/domain/types';
import { getLines, sideName, useActive, useLevel, useStore } from '@/store';
import { learnedLines } from '@/train';
import { Button, ButtonLink, cx, Empty, IconButton, Select } from '@/ui';
import { useWide } from '../lines/useWide';
import { Detail } from './Detail';
import { above, branchAt, buildMap, keyMove } from './map';
import { MoveMap, ZOOM } from './MoveMap';
import { branchProgress } from './progress';
import { MARK_NAME, StateMark, type Mark } from './StateMark';
import { count, opponent } from './text';
import { usePlace } from './usePlace';
import s from './repertoire.module.css';

export default function Repertoire() {
  const rep = useActive();
  const level = useLevel(rep);
  if (!rep.nodes[rep.rootId]!.children.length) {
    return (
      <div className={s.page}>
        <div className={s.none}>
          <Empty title={`${rep.name} has no moves yet`} action={<div className={s.actions}><ButtonLink to="/explore" variant="primary">Add moves on the board</ButtonLink><ButtonLink to="/openings">See ready-made openings</ButtonLink></div>}>
            As soon as it has some, this page draws them as a tree: every move you can meet, and your answer to it.
          </Empty>
        </div>
      </div>
    );
  }
  return (
    <div className={s.page}>
      {getLines(rep, level).length
        ? <Tree key={`${rep.id}:${level}`} rep={rep} level={level} />
        : <div className={s.none}><Empty title="No lines at this level">Choose a higher level to see your moves.</Empty></div>}
    </div>
  );
}

/** What was folded, for coming back from a lesson, by repertoire and level. And how large the map was. */
const remembered = new Map<string, ReadonlySet<string>>();
let lastZoom = 1;

function Tree({ rep, level }: { rep: Rep; level: Level }) {
  const [params] = useSearchParams();
  const cards = useStore((st) => st.cards);
  const phone = useWide('(max-width: 760px)');
  const lines = getLines(rep, level);
  const map = useMemo(() => buildMap(rep, lines, level), [rep, lines, level]);
  const progress = useMemo(() => branchProgress(rep, map, lines, cards), [rep, map, lines, cards]);
  // As on the page of questions, a line finished at any level counts.
  const finished = useMemo(() => new Set(learnedLines(rep, LEVELS.map((l) => getLines(rep, l.level)), cards).flatMap((l) => l.nodeIds)), [rep, cards]);

  const key = `${rep.id}:${level}`;
  // Every line is there to see from the start. Folding is for those who want less.
  const splits = useMemo(() => [...map.branches.values()].filter((b) => b.children.length).map((b) => b.id), [map]);
  const [open, setOpenState] = useState<ReadonlySet<string>>(() => {
    const start = [...(remembered.get(key) ?? splits)].filter((id) => map.branches.has(id));
    return new Set([...start, ...above(map, branchAt(rep, map, params.get('node')).branch.id)]);
  });
  const setOpen = useCallback((next: ReadonlySet<string>) => {
    remembered.set(key, next);
    setOpenState(next);
  }, [key]);

  const [asked, go] = usePlace(rep.rootId);
  const { branch, nodeId } = useMemo(() => branchAt(rep, map, asked), [rep, map, asked]);
  const [look, setLook] = useState<{ id: string; first?: boolean }>({ id: branch.id, first: true });

  // Also when the address changes from outside: the chosen branch is never hidden in a folded one.
  const hidden = above(map, branch.id).filter((id) => !open.has(id));
  if (hidden.length) setOpenState(new Set([...open, ...hidden]));
  const [shown, setShown] = useState(branch.id);
  if (shown !== branch.id) {
    setShown(branch.id);
    setLook({ id: branch.id });
  }

  const goTo = useCallback((id: string) => go(id), [go]);
  const select = useCallback((id: string) => {
    const b = map.branches.get(id)!;
    if (b.children.length && !open.has(id)) setOpen(new Set([...open, id]));
    setLook({ id });
    go(keyMove(rep, b));
  }, [map, rep, open, setOpen, go]);
  const step = useCallback((id: string) => go(keyMove(rep, map.branches.get(id)!)), [map, rep, go]);
  const fold = useCallback((id: string) => {
    if (id === map.rootId) return;
    const next = new Set(open);
    if (next.delete(id)) {
      // What was chosen inside is out of sight now, so the branch itself is chosen instead.
      if (above(map, branch.id).includes(id)) go(keyMove(rep, map.branches.get(id)!));
    } else next.add(id);
    setOpen(next);
    setLook({ id });
  }, [map, rep, open, branch, setOpen, go]);

  const allOpen = splits.every((id) => open.has(id));
  const openAll = () => {
    setOpen(new Set(splits));
    setLook({ id: branch.id });
  };
  const foldAll = () => {
    // Up to the first move, so that something is still chosen that can be seen.
    const top = above(map, branch.id)[1];
    if (top) go(keyMove(rep, map.branches.get(top)!));
    setOpen(new Set([map.rootId]));
    setLook({ id: top ?? branch.id });
  };

  const [zoom, setZoom] = useState(lastZoom);
  const zoomTo = useCallback((to: number) => setZoom(lastZoom = Math.round(Math.max(ZOOM.min, Math.min(ZOOM.max, to)) * 100) / 100), []);
  const [fit, setFit] = useState<object | null>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    if (!big) return;
    const close = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) setBig(false); };
    addEventListener('keydown', close);
    return () => removeEventListener('keydown', close);
  }, [big]);

  const places = useMemo(() => courseOpenings(rep).flatMap((o) => rep.chapters
    .filter((c) => map.chapterAt.has(c.id) && (o.id ? c.opening === o.id : !rep.openings.some((x) => x.id === c.opening)))
    .map((c) => ({ value: map.chapterAt.get(c.id)!, label: c.name, ...(rep.openings.length > 1 ? { group: o.name } : {}) }))), [rep, map]);
  const chapterHere = [branch.id, ...above(map, branch.id).reverse()].find((id) => places.some((p) => p.value === id)) ?? '';

  return (
    <div className={cx(s.body, big && !phone && s.big)} data-fill>
      <section className={s.mapCard} aria-label="Map of your moves">
        <div className={s.tools}>
          {places.length > 1
            ? <Select label="Go to chapter" size="sm" className={s.jump} value={chapterHere} onChange={(id) => id && select(id)} options={[...(chapterHere ? [] : [{ value: '', label: 'Go to a chapter' }]), ...places]} />
            : <p>{count(lines.length, 'line')}</p>}
          <div>
            {splits.length > 1 && <Button size="sm" variant="ghost" onClick={allOpen ? foldAll : openAll}>{allOpen ? 'Fold all' : 'Open all'}</Button>}
            {!phone && <>
              <div className={s.zoom} role="group" aria-label="Zoom">
                <IconButton size="sm" label="Smaller" disabled={zoom <= ZOOM.min} onClick={() => zoomTo(zoom / 1.2)}><Minus size={14} /></IconButton>
                <button type="button" title="Back to 100%" onClick={() => zoomTo(1)}>{Math.round(zoom * 100)}%</button>
                <IconButton size="sm" label="Larger" disabled={zoom >= ZOOM.max} onClick={() => zoomTo(zoom * 1.2)}><Plus size={14} /></IconButton>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setFit({})}>Whole tree</Button>
              <IconButton size="sm" label={big ? 'Back to the page' : 'Fill the window'} aria-pressed={big} onClick={() => setBig(!big)}>{big ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</IconButton>
            </>}
          </div>
        </div>
        <MoveMap rep={rep} map={map} progress={progress} open={open} selected={branch.id} look={look} zoom={zoom} onZoom={zoomTo} fit={fit} outline={phone} onSelect={select} onStep={step} onFold={fold} onGo={goTo} />
        <ul className={s.legend} aria-label="What the signs mean">
          <li><span className={s.tile} data-side={rep.color === 'white' ? 'black' : 'white'}>{opponent(rep)}</span>can play</li>
          <li><span className={`${s.tile} ${s.mine}`} data-side={rep.color}>{sideName(rep.color)}</span>your answer</li>
          {(['learned', 'learning', 'weak', ...(phone ? ['new'] : [])] as Mark[]).map((m) => <li key={m}><StateMark mark={m} />{MARK_NAME[m]}</li>)}
          <li><span className={s.fold}><Plus size={12} strokeWidth={2.4} aria-hidden="true" />3</span>more lines</li>
        </ul>
      </section>
      <Detail rep={rep} level={level} nodeId={nodeId} branch={branch} progress={progress.get(branch.id)!} tested={nodeId === rep.rootId ? finished.size > 0 : finished.has(nodeId)} sheet={phone} onGo={goTo} />
    </div>
  );
}
