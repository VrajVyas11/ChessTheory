import { useSearchParams } from 'react-router';
import { CATALOGUE, type ShippedOpening } from '@/content';
import { modelGamesOf } from '@/modelgames';
import { ModelGames } from '@/pages/openings/ModelGames';
import { sideName, useStore } from '@/store';
import { Select } from '@/ui';
import s from './model.module.css';

const plays = (o: ShippedOpening) => `You play ${sideName(o.color)}.`;

/** The master games of all openings, the user's own first. */
export default function ModelGamesPage() {
  const repertoires = useStore((st) => st.repertoires);
  const [params, setParams] = useSearchParams();
  const all = CATALOGUE.filter((o) => modelGamesOf(o.id).length > 0);
  const own = all.filter((o) => repertoires[o.id]);
  const rest = all.filter((o) => !repertoires[o.id]).sort((a, b) => a.name.localeCompare(b.name));
  const chosen = rest.find((o) => o.id === params.get('opening')) ?? rest[0];
  const options = (['white', 'black'] as const).flatMap((color) => rest.filter((o) => o.color === color).map((o) => ({ value: o.id, label: o.name, group: color === 'white' ? 'For White' : 'For Black' })));
  return (
    <div className={s.page}>
      <header className={s.head}>
        <h1>Master games</h1>
        <p>Real master games in your openings. Play the winner's side and guess each move.</p>
      </header>
      {own.map((o) => <ModelGames key={o.id} opening={o} title={o.name} hint={plays(o)} />)}
      {chosen && <ModelGames opening={chosen} title={own.length ? 'Other openings' : 'Choose an opening'} hint={plays(chosen)}
        action={<Select label="Opening" value={chosen.id} options={options} onChange={(opening) => setParams({ opening }, { replace: true })} />} />}
    </div>
  );
}
