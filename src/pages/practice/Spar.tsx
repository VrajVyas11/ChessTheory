import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useActive } from '@/store';
import { PracticeGame } from './PracticeGame';
import { Rated } from './Rated';

/** Reads from the address which game to play: `mode=rated`, `opening`, and `from` for a move of the repertoire to play on from. */
export default function Spar() {
  const rep = useActive();
  const [params] = useSearchParams();
  const [game, setGame] = useState(0);
  const opening = params.get('opening');
  if (params.get('mode') === 'rated') return <Rated key={rep.id} rep={rep} opening={opening} />;
  const asked = params.get('from') ?? '';
  // An old link may name a move that is gone. That starts a normal game.
  const from = asked !== rep.rootId && Object.hasOwn(rep.nodes, asked) ? rep.nodes[asked]! : null;
  return <PracticeGame key={`${rep.id}${game}${from?.id ?? ''}`} rep={rep} opening={opening} from={from} restart={() => setGame((g) => g + 1)} />;
}
