import { ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Photo } from '@/art';
import { courseChapters, courseOpenings } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import { lineNames, moveLabel, PositionThumb } from '@/shared';
import { getLines, useActive, useLevel, useStore } from '@/store';
import { lessonRuns, nodeCardKey } from '@/train';
import { Button, cx, Segmented, Select, type SelectOption } from '@/ui';
import { NothingToDo } from '../practice/NothingToDo';
import type { AfterSession } from '../practice/afterSession';
import lesson from '../practice/practice.module.css';
import { ALL, keepChoice, readChoice, sizeFor, sizesFor, type Choice } from './choice';
import { pickLines, pickPositions, type Kind } from './pick';
import { exists, finishedLines, partsOf, poolOf, type Scope } from './pool';
import type { Plan } from './useTest';
import s from './test.module.css';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The part of the active repertoire an address asks for, or null. */
export function scopeOf(params: URLSearchParams, rep: Repertoire): Scope | null {
  const [node, chapter, opening] = ['node', 'chapter', 'opening'].map((k) => params.get(k) ?? undefined);
  if (node) return { rep: rep.id, node };
  if (chapter) return { rep: rep.id, chapter };
  return opening === undefined ? null : { rep: rep.id, opening };
}

const partKey = (x: Scope) => (x.node ? `n:${x.node}` : x.chapter ? `c:${x.chapter}` : x.opening !== undefined ? `o:${x.opening}` : '');

function partName(rep: Repertoire, x: Scope): string {
  if (x.node) return `Moves after ${moveLabel(rep.nodes[x.node]!)}`;
  if (x.chapter) return courseChapters(rep).find((c) => c.id === x.chapter)?.name ?? rep.name;
  return courseOpenings(rep).find((o) => o.id === x.opening)?.name ?? rep.name;
}

/** What to test, how and how much. Everything has a sensible answer already, so one press starts the test. */
export function Setup({ params, onStart }: { params: URLSearchParams; onStart: (plan: Plan) => void }) {
  const repertoires = useStore((st) => st.repertoires);
  const cards = useStore((st) => st.cards);
  const active = useActive();
  const reps = useMemo(() => Object.values(repertoires), [repertoires]);

  const [linked] = useState(() => {
    const scope = scopeOf(params, active);
    if (scope?.node === active.rootId) return { rep: active.id };
    return scope && exists(repertoires, scope) ? scope : null;
  });
  const [choice, setChoice] = useState<Choice>(() => {
    const last = readChoice();
    const usable = !params.has('all') && exists(repertoires, last.scope) && finishedLines(reps, cards, last.scope).length > 0;
    return { ...last, scope: linked ?? (usable ? last.scope : {}) };
  });
  const [byHand, setByHand] = useState(!linked);
  const { scope } = choice;
  const setScope = (next: Scope) => { setByHand(true); setChoice((c) => ({ ...c, scope: next })); };

  const pool = useMemo(() => poolOf(reps, cards, scope), [reps, cards, scope]);
  const each = useMemo(() => reps.map((rep) => ({ rep, lines: finishedLines([rep], cards).length })), [reps, cards]);
  const begun = each.filter((r) => r.lines || r.rep.id === scope.rep);
  const total = each.reduce((n, r) => n + r.lines, 0);
  // With one repertoire there is nothing to choose between, so its parts are offered at once.
  const rep = scope.rep ? repertoires[scope.rep] : begun.length === 1 ? begun[0]!.rep : undefined;
  const parts = useMemo(() => (rep ? partsOf(rep, cards) : []), [rep, cards]);

  // Enter starts the test while nothing else has the focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.repeat && e.target === document.body) document.querySelector<HTMLElement>('[data-start]')?.click();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  // Knowing only the moves that lead to a chapter is not knowing something of it.
  if (!pool.lines.length && pool.places.every((p) => p.early)) return <Nothing scope={scope} total={total} />;

  const kind: Kind = pool.lines.length ? choice.kind : 'positions';
  const size = kind === 'lines' ? pool.lines.length : pool.places.length;
  const wanted = sizeFor(kind, choice.count[kind], size);
  const asked = wanted === ALL ? size : wanted;
  const sizes = sizesFor(kind, size);

  const start = () => {
    const last = readChoice();
    keepChoice({ ...choice, kind: pool.lines.length ? kind : last.kind, scope: byHand && !scope.node ? scope : last.scope });
    const n = wanted === ALL ? Infinity : wanted;
    onStart({
      kind, graded: true,
      rounds: kind === 'lines' ? pickLines(pool.lines, cards, n, (r, id) => nodeCardKey(r, r.nodes[id]!)) : pickPositions(pool.places, cards, n),
    });
  };

  const partOptions: SelectOption<string>[] = rep ? [
    { value: '', label: `Everything in ${rep.name}` },
    ...(scope.node || (partKey(scope) && !parts.some((p) => partKey(p.scope) === partKey(scope))) ? [{ value: partKey(scope), label: partName(rep, scope) }] : []),
    ...parts.map((p) => ({ value: partKey(p.scope), label: `${p.name} (${p.lines})`, group: p.group })),
  ] : [];
  const pickPart = (value: string) => setScope(parts.find((p) => partKey(p.scope) === value)?.scope ?? (value ? scope : { rep: rep!.id }));

  return (
    <div className={cx(lesson.summary, lesson.nothing)}>
      <section className={cx(lesson.result, s.setup)}>
        <div>
          <header>
            <h1>Test me</h1>
            <p>Random questions from the lines you have finished. One try each.</p>
          </header>
          {begun.length > 1 && (
            <Select className={s.select} label="Opening" showLabel value={scope.rep ?? ''} onChange={(id) => setScope(id ? { rep: id } : {})}
              options={[{ value: '', label: `All your openings (${total})` }, ...begun.map((r) => ({ value: r.rep.id, label: `${r.rep.name} (${r.lines})` }))]} />
          )}
          {(partOptions.length > 2 || partKey(scope)) && <Select className={s.select} label="Part" showLabel value={partKey(scope)} options={partOptions} onChange={pickPart} />}
          {scope.node && rep && (
            <div className={s.branch}>
              <PositionThumb rep={rep} nodeId={scope.node} eager />
              <p><strong>Only the lines after {moveLabel(rep.nodes[scope.node]!)}</strong><button type="button" className={s.link} onClick={() => setScope({ rep: rep.id })}>Test everything in {rep.name}</button></p>
            </div>
          )}
          {pool.lines.length > 0 && (
            <div className={s.field}>
              <span>Questions</span>
              <Segmented<Kind> label="Questions" value={kind} onChange={(k) => setChoice((c) => ({ ...c, kind: k }))} options={[{ value: 'positions', label: 'Single positions' }, { value: 'lines', label: 'Whole lines' }]} />
              <small>{kind === 'lines' ? 'Play a line from its first move. Your opponent answers by itself.' : 'A position from the middle of a line. Find your move.'}</small>
            </div>
          )}
          {sizes.length > 1 && (
            <div className={s.field}>
              <span>How many</span>
              <Segmented<number> label="How many" value={wanted} onChange={(n) => setChoice((c) => ({ ...c, count: { ...c.count, [kind]: n } }))} options={sizes.map((n) => ({ value: n, label: n === ALL ? `All ${size}` : `${n}` }))} />
            </div>
          )}
          <div className={s.start}>
            <Button variant="primary" size="lg" data-start="" onClick={start}>Test me on {count(asked, kind === 'lines' ? 'line' : 'position')}<ArrowRight size={16} aria-hidden="true" /></Button>
            <p>{pool.lines.length ? `${count(pool.lines.length, 'finished line')}, ${count(pool.places.length, 'known position')}` : `${count(pool.places.length, 'known position')}. Whole lines can be tested once you have finished one.`}</p>
          </div>
        </div>
        <div className={cx(lesson.resultPhoto, s.photo)}><Photo name="review" eager /></div>
      </section>
    </div>
  );
}

/** Nothing finished at all, or nothing in the part that was asked for. */
function Nothing({ scope, total }: { scope: Scope; total: number }) {
  const rep = useActive();
  const level = useLevel(rep);
  const cards = useStore((st) => st.cards);
  const lines = getLines(rep, level);
  const names = lineNames(rep, lines);
  const here = scope.chapter ? `&chapter=${encodeURIComponent(scope.chapter)}` : scope.opening ? `&opening=${encodeURIComponent(scope.opening)}` : scope.node ? `&node=${scope.node}` : '';
  const chapters = new Set(courseChapters(rep).filter((c) => (scope.chapter ? c.id === scope.chapter : c.opening === scope.opening)).map((c) => c.id));
  const inside = !here ? lines : lines.filter((l) => (scope.node ? l.nodeIds.includes(scope.node) : chapters.has(l.chapterId ?? 'all')));
  const fresh = (lessonRuns(rep, inside, cards, 1)[0] ?? lessonRuns(rep, lines, cards, 1)[0])?.line;
  const learn: AfterSession = fresh ? { label: `Learn a line: ${names.get(fresh.id)!.full}`, to: `/train?mode=learn${inside.includes(fresh) ? here : ''}&from=practice`, line: fresh }
    : { label: lines.length ? 'Choose a line' : 'Add moves in Explore', to: lines.length ? '/lines' : '/explore' };
  if (!total) {
    return <NothingToDo rep={rep} back={{ to: '/practice', label: 'Back to Practice' }} about={{
      title: 'Test me', photo: 'empty', next: learn, why: 'You have no finished lines yet. Learn one, and its moves are asked here in random order.',
    }} />;
  }
  return <NothingToDo rep={rep} back={{ to: learn.to, label: fresh ? 'Learn a line here first' : learn.label }} about={{
    title: 'Test me', photo: 'empty', next: { label: total === 1 ? 'Test the line you have finished' : `Test all ${total} finished lines`, to: '/test?all=1' },
    why: `You have not finished a line in ${scope.rep === rep.id && here ? partText(rep, scope) : 'this opening'} yet. You have finished ${count(total, 'line')} elsewhere.`,
  }} />;
}

const partText = (rep: Repertoire, x: Scope) => (x.node ? `the branch after ${moveLabel(rep.nodes[x.node]!)}` : partName(rep, x));
