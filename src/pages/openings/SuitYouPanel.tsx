import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { MiniBoard } from '@/board';
import { CATALOGUE, type ShippedOpening } from '@/content';
import type { Color } from '@/domain/types';
import { NEEDED, suggestByAnswers, suggestOpenings, useGames, type Suggestion } from '@/games';
import { squaresOf } from '@/shared';
import { sideName, useStore } from '@/store';
import { Segmented } from '@/ui';
import { AddButton } from './AddButton';
import s from './SuitYou.module.css';

interface Props { color: Color; onColor: (color: Color) => void }

export default function SuitYouPanel({ color, onColor }: Props) {
  const ready = useGames((st) => st.ready);
  const games = useGames((st) => st.games);
  const repertoires = useStore((st) => st.repertoires);
  const advice = useMemo(() => suggestOpenings(games, color, CATALOGUE, (id) => id in repertoires), [games, color, repertoires]);
  if (!ready) return <p role="status" className={s.wait}>Looking at your games…</p>;
  const { suggestions, known } = advice;
  const side = sideName(color);
  const own = known.length > 0 && <p>Already in your library: {known.slice(0, 3).map((o, i) => <span key={o.id}>{i > 0 && ', '}<Link to={`/openings/${o.id}`}>{o.name}</Link></span>)}.</p>;
  if (suggestions.length) return (
    <div className={s.panel}>
      <p>Based on your {advice.games} games as {side}.</p>
      <List suggestions={suggestions} />
      {own}
    </div>
  );
  return (
    <div className={s.panel}>
      {!advice.games ? <p>{games.some((g) => !g.foreign) ? `You have no games as ${side} yet.` : <><Link to="/games">Import your games</Link> to see what fits the way you play.</>} Until then, answer these.</p>
        : advice.games < NEEDED ? <p>Suggestions from your games need at least {NEEDED} as {side}. You have {advice.games}. Until then, answer these.</p>
        : known.length ? <><p>You have the openings you play most as {side}.</p>{own}<p>To look for something new, answer these.</p></>
        : <p>Your {advice.games} games as {side} don’t lead to one opening here often enough. Answer these instead.</p>}
      <Questions color={color} onColor={onColor} />
    </div>
  );
}

function Questions({ color, onColor }: Props) {
  const repertoires = useStore((st) => st.repertoires);
  const [move, setMove] = useState<'e4' | 'd4' | 'other'>('e4');
  const [taste, setTaste] = useState<'calm' | 'sharp'>('calm');
  // For Black there is only one opening against the other first moves, so there is nothing to choose from.
  const first = color === 'black' && move === 'other' ? 'e4' : move;
  const suggestions = suggestByAnswers({ color, first, sharp: taste === 'sharp' }, CATALOGUE, (id) => id in repertoires);
  return <>
    <div className={s.questions}>
      <div><span aria-hidden="true">Your colour</span>
        <Segmented label="Colour to learn" value={color} onChange={onColor} options={[{ value: 'white', label: 'White' }, { value: 'black', label: 'Black' }]} /></div>
      <div><span aria-hidden="true">{color === 'white' ? 'You start with' : 'White starts with'}</span>
        <Segmented label={color === 'white' ? 'You start with' : 'White starts with'} value={first} onChange={setMove}
          options={[{ value: 'e4', label: '1.e4' }, { value: 'd4', label: '1.d4' }, ...(color === 'white' ? [{ value: 'other' as const, label: '1.c4, 1.Nf3' }] : [])]} /></div>
      <div><span aria-hidden="true">Your games should be</span>
        <Segmented label="Your games should be" value={taste} onChange={setTaste} options={[{ value: 'calm', label: 'Calm' }, { value: 'sharp', label: 'Sharp' }]} /></div>
    </div>
    <p>Based on these answers, not on your games.</p>
    <List suggestions={suggestions} />
  </>;
}

function List({ suggestions }: { suggestions: Suggestion<ShippedOpening>[] }) {
  return (
    <ul className={s.list}>
      {suggestions.map(({ opening: o, reason }) => (
        <li key={o.id}>
          <span className={s.board}><MiniBoard fen={o.fen} orientation={o.color} lastMove={squaresOf(o.last)} /></span>
          <div><Link to={`/openings/${o.id}`}>{o.name}</Link><p>{reason}</p></div>
          <div className={s.add}><AddButton opening={o} added={false} size="sm" /></div>
        </li>
      ))}
    </ul>
  );
}
