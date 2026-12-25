import { ArrowRight, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { MiniBoard } from '@/board';
import { CATALOGUE, type ShippedOpening } from '@/content';
import type { Color } from '@/domain/types';
import { squaresOf } from '@/shared';
import { useStore } from '@/store';
import { Badge, Button, ButtonLink, cx, Empty, inputClass, Segmented, Select } from '@/ui';
import { AddButton } from './AddButton';
import { SuitYou } from './SuitYou';
import { GROUPS, groupOf, numbered } from './groups';
import s from './openings.module.css';

const STYLES = [...new Set(CATALOGUE.map((o) => o.style))].sort();
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').toLowerCase();
const found = (o: ShippedOpening, query: string) => {
  const text = plain(`${o.name} ${o.tagline} ${o.style} ${numbered(o.moves)} ${o.moves.join(' ')}`);
  return plain(query).split(/\s+/).every((word) => text.includes(word));
};

export default function Openings() {
  const repertoires = useStore((st) => st.repertoires);
  const [color, setColor] = useState<Color>('white');
  const [group, setGroup] = useState('');
  const [style, setStyle] = useState('');
  const [query, setQuery] = useState('');
  const fits = (o: ShippedOpening) => (!style || o.style === style) && found(o, query);
  const mine = CATALOGUE.filter((o) => o.color === color && fits(o));
  const shown = GROUPS[color].map((g) => ({ ...g, openings: mine.filter((o) => groupOf(o) === g.id) })).filter((g) => g.openings.length > 0 && (!group || g.id === group));
  const count = (c: Color) => CATALOGUE.filter((o) => o.color === c && fits(o)).length;
  const choose = (c: Color) => { setColor(c); setGroup(''); };
  const clear = () => { setGroup(''); setStyle(''); setQuery(''); };
  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Openings</h1>
          <p>Add the ones you want to play. Each comes with chapters, plans and lines to practise.</p>
        </div>
        <Segmented label="Your colour" value={color} onChange={choose}
          options={[{ value: 'white', label: `White · ${count('white')}` }, { value: 'black', label: `Black · ${count('black')}` }]} />
      </header>
      <SuitYou color={color} onColor={choose} />
      <div className={s.filters}>
        <label className={s.search}>
          <Search size={17} aria-hidden="true" />
          <input type="search" className={inputClass} aria-label="Search openings" placeholder="Search by name or moves" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <Select label="First moves" value={group} onChange={setGroup}
          options={[{ value: '', label: 'All first moves' }, ...GROUPS[color].map((g) => ({ value: g.id, label: g.name }))]} />
        <Select label="Style" value={style} onChange={setStyle}
          options={[{ value: '', label: 'Any style' }, ...STYLES.map((x) => ({ value: x, label: x }))]} />
      </div>
      {shown.map((g) => (
        <section key={g.id} className={s.group} aria-labelledby={`openings-${color}-${g.id}`}>
          <div className={s.groupHead}>
            <h2 id={`openings-${color}-${g.id}`}>{g.name}</h2>
            <p>{g.hint}</p>
          </div>
          <ul className={s.cards}>
            {g.openings.map((o) => <Item key={o.id} opening={o} added={!!repertoires[o.id]} />)}
          </ul>
        </section>
      ))}
      {shown.length === 0 && (
        <Empty title={`No ${color === 'white' ? 'White' : 'Black'} opening fits`} action={<Button onClick={clear}>Show all openings</Button>}>
          Try another name, or change the filters.
        </Empty>
      )}
      <aside className={s.own}>
        <div>
          <h2>Your opening isn’t here?</h2>
          <p>Build it move by move on the board, or import a PGN file.</p>
        </div>
        <ButtonLink to="/library">Make your own<ArrowRight size={16} aria-hidden="true" /></ButtonLink>
      </aside>
    </div>
  );
}

function Item({ opening: o, added }: { opening: ShippedOpening; added: boolean }) {
  return (
    <li className={cx(s.card, added && s.added)}>
      <span className={s.board}><MiniBoard fen={o.fen} orientation={o.color} lastMove={squaresOf(o.last)} /></span>
      <div className={s.text}>
        <h3><Link to={`/openings/${o.id}`}>{o.name}</Link></h3>
        <p className={s.moves}>{numbered(o.moves)}</p>
        <Badge>{o.style}</Badge>
      </div>
      <p className={s.about}><strong>{o.tagline}.</strong> {o.about}</p>
      <div className={s.foot}>
        <span>{o.chapters} chapters · {o.lines} lines</span>
        <AddButton opening={o} added={added} size="sm" />
      </div>
    </li>
  );
}
