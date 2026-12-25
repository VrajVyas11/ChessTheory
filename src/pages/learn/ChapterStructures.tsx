import { ChevronDown } from 'lucide-react';
import { useMemo } from 'react';
import { commonStructures } from '@/domain/structure';
import type { Chapter, Line, Repertoire } from '@/domain/types';
import { StructureGuide } from '../practice/StructureGuide';
import p from '../practice/structure.module.css';
import { stillNew } from '../practice/useLineEnd';
import s from './learn.module.css';

/** The pawn structures that most lines of a chapter lead to, and how to play them. */
export function ChapterStructures({ rep, chapter, lines }: { rep: Repertoire; chapter: Chapter; lines: Line[] }) {
  // One text, so that a new list with the same positions isn't worked out again.
  const key = lines.map((l) => rep.nodes[l.nodeIds.at(-1) ?? rep.rootId]!.fen).join();
  const found = useMemo(() => commonStructures(key.split(','), rep.color), [key, rep.color]);
  if (!found.length) return null;
  return (
    <details className={s.plans}>
      <summary>What to do after the opening<ChevronDown size={14} aria-hidden="true" /></summary>
      <div className={p.chapter}>
        {found.map(({ guide, count }) => (
          <section key={guide.key}>
            <h3>{guide.name}<small>{lines.length === 1 ? 'where this line ends' : `${count} of ${lines.length} lines end in it`}</small></h3>
            <StructureGuide guide={guide} tips={stillNew(guide.plans, chapter.plans)} me={rep.color} />
          </section>
        ))}
      </div>
    </details>
  );
}
