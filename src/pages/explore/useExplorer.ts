import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { playSound } from '@/board';
import { positionKey } from '@/domain/chess';
import { explainMove } from '@/domain/explain';
import { annotate, removeNode, subtreeIds } from '@/domain/tree';
import type { Mistake, RepNode, Repertoire, Shapes } from '@/domain/types';
import { moveLabel, noteFor, shapesFor, type Note } from '@/shared';
import { getIndex, useStore } from '@/store';
import {
  arrive, goTo, mistakesAt, movesFrom, nodeAt, planSave, playMove, scratchMoveAt, scratchOf, showMistake, step, survivor, twinOf, withMainMoves,
  type Clash, type Place, type Step,
} from './place';

const URL_MS = 120;
const REPLY_MS = 900;
const NONE: Shapes = { arrows: [], marks: [] };

/** Edits the stored repertoire rather than the rendered one, so late saves never undo newer work. */
export function change(repId: string, edit: (rep: Repertoire) => Repertoire): void {
  const st = useStore.getState();
  const rep = st.repertoires[repId];
  if (rep) st.edit(edit(rep));
}

const pick = (shapes: Shapes, user: boolean): Shapes => ({
  arrows: shapes.arrows.filter((a) => (a.tone === 'user') === user), marks: shapes.marks.filter((m) => (m.tone === 'user') === user),
});

/** Navigation, scratch lines and edits of the Explore screen. */
export function useExplorer(rep: Repertoire) {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const index = getIndex(rep);
  const [place, setPlace] = useState<Place>(() => arrive(rep, params, index));
  const [clashes, setClashes] = useState<Clash[] | null>(null);

  // Key repeats and timers can fire before the next render, so actions read from here.
  const live = useRef({ rep, place });
  live.current = { rep, place };

  const apply = useCallback((next: Place | null, sound = false) => {
    if (!next || next === live.current.place) return false;
    live.current.place = next;
    setPlace(next);
    if (sound) {
      const san = (scratchMoveAt(live.current.rep, next) ?? nodeAt(live.current.rep, next)).san;
      if (san) playSound(/[+#]/.test(san) ? 'check' : san.includes('x') ? 'capture' : 'move');
    }
    return true;
  }, []);

  /* ---- Address ---- */

  const node = nodeAt(rep, place);
  const seen = useRef(location.key);
  useEffect(() => {
    if (seen.current === location.key) return;
    seen.current = location.key;
    if ((location.state as { explore?: boolean } | null)?.explore) return; // written by the effect below
    const next = arrive(rep, params, index);
    const held = live.current.place.scratch;
    apply({ ...next, scratch: next.scratch ?? (held && { ...held, at: 0, playing: false }) });
  }, [location, params, rep, index, apply]);

  useEffect(() => {
    const want = node.id === rep.rootId ? null : node.id;
    if (params.get('node') === want && !params.has('try')) return;
    const next = new URLSearchParams(params);
    next.delete('try');
    if (want) next.set('node', want);
    else next.delete('node');
    // A short wait keeps held-down arrow keys from flooding the browser history.
    const t = setTimeout(() => navigate({ search: next.toString() }, { replace: true, state: { explore: true } }), URL_MS);
    return () => clearTimeout(t);
  }, [node.id, rep.rootId, params, navigate]);

  /* ---- Moving around ---- */

  const go = useCallback((id: string) => void apply(goTo(live.current.rep, live.current.place, id)), [apply]);
  const move = useCallback((to: Step) => apply(step(live.current.rep, live.current.place, to), to === 'next' || to === 'prev'), [apply]);
  const play = useCallback((uci: string) => {
    const { rep: r, place: p } = live.current;
    apply(playMove(r, p, uci, getIndex(r)), true);
  }, [apply]);
  const tryMistake = useCallback((m: Mistake) => {
    const { rep: r, place: p } = live.current;
    apply(showMistake(p, nodeAt(r, p), m), true);
  }, [apply]);

  const scratch = scratchOf(rep, place);
  const scratchMove = scratchMoveAt(rep, place);
  const seekScratch = useCallback((at: number) => {
    const p = live.current.place;
    if (p.scratch) apply({ ...p, nodeId: p.scratch.baseId, scratch: { ...p.scratch, at, playing: false } });
  }, [apply]);

  useEffect(() => {
    if (!scratch?.playing || !scratchMove) return;
    const t = setTimeout(() => {
      const at = scratch.at + 1;
      apply({ ...live.current.place, scratch: { ...scratch, at, playing: at < scratch.moves.length } }, true);
    }, REPLY_MS);
    return () => clearTimeout(t);
  }, [scratch, scratchMove, apply]);

  /* ---- Editing ---- */

  /** Saves the scratch line. Asks first when our side would get a second answer to a position. */
  const save = useCallback((answer?: 'main' | 'both') => {
    const { rep: r, place: p } = live.current;
    const line = scratchOf(r, p);
    if (!line) return;
    const plan = planSave(r, line, getIndex(r));
    if (plan.clashes.length && !answer) return setClashes(plan.clashes);
    setClashes(null);
    const shown = p.nodeId === line.baseId ? line.at : plan.ids.length;
    useStore.getState().edit(answer === 'main' ? withMainMoves(plan) : plan.rep);
    apply({ nodeId: plan.ids[shown - 1] ?? line.baseId, tipId: plan.ids.at(-1) ?? line.baseId, scratch: null });
  }, [apply]);

  const discard = useCallback(() => {
    setClashes(null);
    apply({ ...live.current.place, scratch: null });
  }, [apply]);

  /** Deletes a move with everything after it and returns how many moves went. */
  const remove = useCallback((id: string): number => {
    const { rep: r, place: p } = live.current;
    const parent = r.nodes[id]?.parentId;
    if (parent == null) return 0;
    const gone = subtreeIds(r, id).length;
    apply({ ...goTo(r, p, parent), tipId: parent });
    change(r.id, (now) => removeNode(now, id));
    return gone;
  }, [apply]);

  const undo = useCallback((thenGoTo?: string) => {
    const { rep: r, place: p } = live.current;
    const before = useStore.getState().undoStack[r.id]?.at(-1);
    if (!before) return;
    const to = thenGoTo && before.nodes[thenGoTo] ? thenGoTo : survivor(r, p.nodeId, before);
    useStore.getState().undo(r.id);
    if (to !== p.nodeId) apply({ ...p, nodeId: to, tipId: to, scratch: p.scratch && { ...p.scratch, at: 0, playing: false } });
  }, [apply]);

  /* ---- What is on the board ---- */

  const prevFen = scratchMove && scratch ? scratch.moves[scratch.at - 2]?.fen ?? node.fen : null;
  const note = useMemo<Note>(() => {
    if (!scratchMove || !prevFen) return noteFor(rep, node);
    const facts = explainMove(prevFen, scratchMove.uci);
    return {
      title: moveLabel({ ply: scratchMove.ply, san: scratchMove.san } as RepNode), text: facts?.headline ?? null,
      points: facts?.points ?? [], shapes: shapesFor(scratchMove.fen, scratchMove.shapes ?? facts?.shapes ?? NONE), authored: false,
    };
  }, [rep, node, scratchMove, prevFen]);
  const shapes = useMemo(() => pick(note.shapes, false), [note]);
  const userShapes = useMemo(() => pick(note.shapes, true), [note]);

  /** Replaces the hand-drawn arrows and marks; the ones that came with the move stay. */
  const draw = useCallback((drawn: Shapes) => {
    const { rep: r, place: p } = live.current;
    const join = (held: Shapes | undefined): Shapes | undefined => {
      const kept = pick(held ?? NONE, false);
      const all = { arrows: [...kept.arrows, ...drawn.arrows], marks: [...kept.marks, ...drawn.marks] };
      return all.arrows.length || all.marks.length ? all : undefined;
    };
    if (scratchMoveAt(r, p)) {
      const line = p.scratch!;
      const moves = line.moves.map((m, i) => (i === line.at - 1 ? { ...m, shapes: join(m.shapes) } : m));
      apply({ ...p, scratch: { ...line, moves, playing: false } });
    } else {
      const id = nodeAt(r, p).id;
      change(r.id, (now) => annotate(now, id, { shapes: join(now.nodes[id]?.shapes) }));
    }
  }, [apply]);

  const fen = scratchMove?.fen ?? node.fen;
  /** The repertoire's node for the position on the board; null when a scratch line has left the repertoire. */
  const home = scratchMove ? rep.nodes[index.get(positionKey(fen)) ?? ''] ?? null : node;
  const moves = useMemo(() => (home ? movesFrom(rep, home, index) : []), [rep, home, index]);

  return {
    rep, node, scratch, scratchMove, fen, uci: scratchMove?.uci ?? node.uci, ply: scratchMove?.ply ?? node.ply, home, moves,
    /** Where else this position is studied. */
    elsewhere: scratchMove ? home : twinOf(rep, node, index),
    mistakes: scratchMove ? [] : mistakesAt(rep, node, index),
    note, shapes, userShapes, clashes,
    go, move, play, tryMistake, seekScratch, save, discard, remove, undo, draw,
    cancelSave: useCallback(() => setClashes(null), []),
  };
}
export type Explorer = ReturnType<typeof useExplorer>;
