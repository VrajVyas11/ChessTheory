import { useMemo, useState } from 'react';
import { courseOpenings } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import { opponentFor, START_RATING, useRating, type Length } from '@/ratings';
import { RatedGame } from './RatedGame';
import { RatedSetup } from './RatedSetup';
import { trunkOf } from './sparBook';

/** A game for a rating: the choices first, then the game with its result. */
export function Rated({ rep: current, opening: asked }: { rep: Repertoire; opening: string | null }) {
  const [rep] = useState(current);
  const openings = useMemo(() => courseOpenings(rep).filter((o) => o.id), [rep]);
  const opening = openings.length > 1 && openings.some((o) => o.id === asked) ? asked : null;
  const trunk = useMemo(() => trunkOf(rep, opening), [rep, opening]);
  const held = useRating(rep.id, opening);
  const [length, setLength] = useState<Length>('short');
  const [start, setStart] = useState(START_RATING);
  /** Zero while choosing. The opponent is fixed when a game starts, so that the new rating doesn't change it at the end. */
  const [round, setRound] = useState(0);
  const [foe, setFoe] = useState(() => opponentFor(START_RATING));
  const rating = held?.rating ?? start;
  const name = openings.find((o) => o.id === opening)?.name ?? rep.name;

  if (round) {
    return <RatedGame key={round} rep={rep} name={name} opening={opening} trunk={trunk} foe={foe} length={length} start={start} rating={rating}
      again={() => { setFoe(opponentFor(rating)); setRound(round + 1); }} change={() => setRound(0)} />;
  }
  return <RatedSetup rep={rep} name={name} opening={opening} openings={openings} trunk={trunk} held={held} start={start} onStart={setStart} length={length} onLength={setLength}
    foe={opponentFor(rating)} play={() => { setFoe(opponentFor(rating)); setRound(1); }} />;
}
