import { Search } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { courseChapters, courseOpenings } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import { chapterLines, LevelPicker, lineNames, PositionThumb, STRENGTH_NAME } from '@/shared';
import { getLines, useActive, useLevel, useStore } from '@/store';
import { lineStrength, STRENGTHS, type Strength } from '@/train';
import { Button, ButtonLink, Empty, inputClass, Select } from '@/ui';
import { LearnTabs } from '../learn/LearnTabs';
import type { Group } from './LineGroups';
import { LineList } from './LineList';
import s from './lines.module.css';

export default function Lines() {
  const rep = useActive();
  return <FilteredLines key={rep.id} rep={rep} />;
}

function FilteredLines({ rep }: { rep: Repertoire }) {
  const level = useLevel(rep);
  const cards = useStore((st) => st.cards);
  const saved = useStore((st) => st.saved);
  const [query, setQuery] = useState('');
  const [chapter, setChapter] = useState('');
  const [status, setStatus] = useState<Strength | '' | 'saved'>('');
  const needle = useDeferredValue(query.trim().toLowerCase());
  const all = getLines(rep, level);
  const names = lineNames(rep, all);
  const chapters = useMemo(() => courseChapters(rep), [rep]);
  const strengths = useMemo(() => new Map(all.map((l) => [l.id, lineStrength(rep, l, cards)])), [all, rep, cards]);

  const shown = useMemo(() => {
    if (!chapter && !status && !needle) return all;
    const byId = new Map(chapters.map((c) => [c.id, c]));
    const savedIds = new Set(saved.filter((l) => l.repId === rep.id).map((l) => l.nodeId));
    const words = needle.replace(/\d+\.+|…/g, ' ').split(/\s+/).filter(Boolean);
    return all.filter((l) => {
      const own = l.chapterId ?? 'all';
      if (chapter && !(own === chapter || byId.get(own)?.opening === chapter)) return false;
      if (status === 'saved' ? !savedIds.has(l.id) : status && strengths.get(l.id) !== status) return false;
      if (!words.length) return true;
      const name = byId.get(own)?.name.toLowerCase() ?? '';
      const sans = l.sans.map((x) => x.toLowerCase());
      return words.every((w) => name.includes(w) || sans.some((x) => x.startsWith(w)));
    });
  }, [all, chapters, chapter, status, needle, saved, strengths, rep]);

  const groups = useMemo((): Group[] => {
    const byChapter = chapterLines(shown);
    const result = chapters.flatMap(({ id, name }) => {
      const lines = byChapter.get(id);
      byChapter.delete(id);
      return lines ? [{ id, name, lines }] : [];
    });
    if (byChapter.size) result.push({ id: 'rest', name: 'Other lines', lines: [...byChapter.values()].flat() });
    return result;
  }, [chapters, shown]);

  // Saved positions that aren't the end of a line at this level still belong in the saved list.
  const loose = status === 'saved' ? saved.filter((l) => l.repId === rep.id && rep.nodes[l.nodeId] && !all.some((x) => x.id === l.nodeId)) : [];

  return (
    <div className={s.page}>
      <header className={s.head}>
        <h1>Learn</h1>
        <LearnTabs />
        <LevelPicker rep={rep} counts />
      </header>
      <div className={s.filters}>
        <label className={s.search}><Search size={15} aria-hidden="true" /><span className="sr-only">Search lines</span>
          <input className={inputClass} type="search" placeholder="Search moves or names" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <Select label="Chapter" value={chapter} onChange={setChapter} options={[
          { value: '', label: 'All chapters' },
          ...courseOpenings(rep).flatMap((o) => [
            ...(o.id ? [{ value: o.id, label: `Everything in ${o.name}`, group: o.name }] : []),
            ...chapters.filter((c) => (o.id ? c.opening === o.id : !rep.openings.some((x) => x.id === c.opening))).map((c) => ({ value: c.id, label: c.name, group: o.name })),
          ]),
        ]} />
        <Select<typeof status> label="Status" value={status} onChange={setStatus}
          options={[{ value: '', label: 'Any state' }, { value: 'saved', label: 'Saved lines' }, ...STRENGTHS.map((x) => ({ value: x, label: STRENGTH_NAME[x] }))]} />
        <p className={s.found} role="status">{shown.length === all.length ? `${all.length} lines` : `${shown.length} of ${all.length} lines`}</p>
      </div>
      <LineList key={`${rep.id}:${level}`} rep={rep} groups={groups} names={names} strengths={strengths} showLevel={level > 1} before={loose.length > 0 && (
        <section className={s.group}>
          <h2>Saved positions</h2>
          <ul>{loose.map((l) => (
            <li key={l.id} className={s.row}>
              <span className={s.pick}><PositionThumb rep={rep} nodeId={l.nodeId} /><span className={s.rowText}><strong>{l.name}</strong></span></span>
              <ButtonLink size="sm" to={`/explore?node=${l.nodeId}`}>Open in Explore</ButtonLink>
            </li>
          ))}</ul>
        </section>
      )}>
        {!shown.length && !loose.length && (
          <div className={s.none}><Empty title={status === 'saved' ? 'No saved lines yet' : 'No lines match'} action={<Button variant="primary" onClick={() => { setQuery(''); setChapter(''); setStatus(''); }}>Show all lines</Button>}>
            {status === 'saved' ? 'Use the star next to a line to keep it here.' : 'Try fewer words, another chapter or a higher level.'}
          </Empty></div>
        )}
      </LineList>
    </div>
  );
}
