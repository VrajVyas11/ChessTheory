import { ArrowRight, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Photo } from '@/art';
import { courseChapters, courseOpenings } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import { LevelPicker } from '@/shared';
import { getLines, sideName, useActive, useLevel, useStore } from '@/store';
import { useRating } from '@/ratings';
import { dueLabel, lineStrength, nodeCardKey, planReview, punishRuns, weakRuns } from '@/train';
import { ButtonLink, Segmented } from '@/ui';
import { finishedLines } from '../test/pool';
import s from './practice.module.css';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function Practice() {
  const rep = useActive();
  return <PracticeModes key={rep.id} rep={rep} />;
}

function PracticeModes({ rep }: { rep: Repertoire }) {
  const level = useLevel(rep);
  const cards = useStore((st) => st.cards);
  const repertoires = useStore((st) => st.repertoires);
  const reviews = useStore((st) => st.settings.reviewsPerSession);
  const [opening, setOpening] = useState('');
  const openings = courseOpenings(rep).filter((o) => o.id);
  const rating = useRating(rep.id, opening);
  const scope = `&from=practice${opening ? `&opening=${opening}` : ''}`;

  const n = useMemo(() => {
    const chapters = new Set(courseChapters(rep).filter((c) => c.opening === opening).map((c) => c.id));
    const mine = (id: string | null) => !opening || chapters.has(id ?? 'all');
    const lines = getLines(rep, level).filter((l) => mine(l.chapterId));
    const all = getLines(rep, 4).filter((l) => mine(l.chapterId));
    const decisions = all.flatMap((l) => l.decisions);
    const dates = decisions.flatMap((d) => cards[nodeCardKey(rep, rep.nodes[d]!)]?.due ?? []);
    const review = planReview(rep, all, cards, reviews);
    return {
      due: review.due,
      // What one session asks for, as on Today.
      now: review.runs.reduce((t, r) => t + r.graded.size, 0),
      nextDue: dates.length ? Math.min(...dates) : null,
      // Counted as on Learn, so both pages give the same number.
      fresh: lines.filter((l) => l.decisions.length && lineStrength(rep, l, cards) === 'new').length,
      weak: weakRuns(rep, lines, all, cards, reviews).reduce((t, r) => t + r.graded.size, 0),
      punish: punishRuns(rep, lines, lines.length).length,
    };
  }, [rep, level, cards, opening, reviews]);

  // Without a choice above, the test asks from every repertoire.
  const finished = useMemo(() => finishedLines(Object.values(repertoires), cards, opening ? { rep: rep.id, opening } : {}).length, [repertoires, rep, cards, opening]);

  const game = { id: 'game', to: `/spar?level=${level}${opening ? `&opening=${opening}` : ''}`, title: 'Practice game', text: `Play ${sideName(rep.color)} against the moves people choose most often, then play on against Stockfish.`, ready: 'Play a game', empty: '', any: true };
  const review = {
    id: 'review', to: `/train?mode=review${scope}`, title: 'Review', text: 'Play the moves you are about to forget.', any: n.due > 0,
    ready: n.now < n.due ? `${n.now} of ${n.due} due moves` : `${count(n.due, 'move')} to review`,
    empty: n.nextDue === null ? 'Nothing to review yet. Learn a line first.' : `Nothing to review now. The next moves come back ${dueLabel(n.nextDue)}.`,
  };
  const rest = [
    { id: 'rated', to: `/spar?mode=rated${opening ? `&opening=${opening}` : ''}`, title: 'Rated game', text: 'Play against moves from people at your level. Your rating shows how well the opening works for you.', any: true, ready: rating ? `Your rating: ${rating.rating}` : 'Get your first rating', empty: '' },
    { id: 'test', to: `/test${opening ? `?opening=${encodeURIComponent(opening)}` : ''}`, title: 'Test me', text: 'Random questions from the lines you have finished.', any: finished > 0, ready: count(finished, 'finished line'), empty: 'Nothing to test yet. Finish a line first.' },
    { id: 'learn', to: `/train?mode=learn${scope}`, title: 'New lines', text: 'See the moves, then play them from memory.', any: n.fresh > 0, ready: `${count(n.fresh, 'line')} to learn`, empty: 'You have learned every line at this level.' },
    { id: 'punish', to: `/train?mode=punish${scope}`, title: 'Punish mistakes', text: 'Your opponent goes wrong. Find the best answer.', any: n.punish > 0, ready: count(n.punish, 'position'), empty: 'No mistakes by the opponent are marked at this level yet.' },
    { id: 'weak', to: `/train?mode=weak${scope}`, title: 'Weak spots', text: 'Moves you missed, and places where many players go wrong.', any: n.weak > 0, ready: count(n.weak, 'move'), empty: 'No weak spots right now. Moves you get wrong show up here.' },
    { id: 'puzzles', to: '/puzzles', title: 'Puzzles', text: 'Find the tactic in positions from real games.', any: true, ready: '1,000 puzzles', empty: '' },
    { id: 'model', to: '/model', title: 'Master games', text: 'Guess the moves of strong players in the openings you play.', any: true, ready: 'Choose a game', empty: '' },
    { id: 'endgames', to: '/endgames', title: 'Endgames', text: 'Win or hold the endings that come up most, against Stockfish.', any: true, ready: 'Choose an ending', empty: '' },
  ];
  // Reviews go first while there are any, because they are the ones that can't wait.
  const [lead, second] = n.due ? [review, game] : [game, review];

  return (
    <div className={s.page}>
      <header className={s.head}><h1>Practice</h1><LevelPicker rep={rep} /></header>
      <section className={s.lead}>
        <div className={s.leadPhoto}><Photo name={lead.id === 'game' ? 'game' : 'review'} eager /></div>
        <div className={s.leadText}>
          <h2>{lead.title}</h2>
          <p>{lead.text}</p>
          <ButtonLink to={lead.to} variant="primary" size="lg">{lead.id === 'game' ? 'Start a game' : n.now < n.due ? `Review ${n.now} of ${n.due} moves` : `Review ${count(n.due, 'move')}`}<ArrowRight size={16} aria-hidden="true" /></ButtonLink>
        </div>
      </section>
      {openings.length > 1 && (
        <Segmented label="Opening" value={opening} onChange={setOpening} options={[{ value: '', label: 'All openings' }, ...openings.map((o) => ({ value: o.id, label: o.name }))]} />
      )}
      <ul className={s.modes}>
        {[second, ...rest].map((m) => {
          const body = <><strong>{m.title}</strong><span className={s.what}>{m.any ? m.text : m.empty}</span></>;
          return (
            <li key={m.id}>
              {m.any
                ? <Link to={m.to} className={s.mode}>{body}<span className={s.ready}>{m.ready}</span><ChevronRight size={16} aria-hidden="true" /></Link>
                : <div className={s.mode}>{body}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
