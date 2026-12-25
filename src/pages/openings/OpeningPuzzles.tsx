import { Puzzle } from 'lucide-react';
import { openingPuzzleCount } from '@/puzzles';
import { ButtonLink } from '@/ui';

/** The way from an opening to its puzzles, for the ones that have any. */
export function OpeningPuzzles({ id, size = 'lg' }: { id: string; size?: 'sm' | 'md' | 'lg' }) {
  const count = openingPuzzleCount(id);
  if (!count) return null;
  return <ButtonLink to={`/puzzles?opening=${id}`} size={size}><Puzzle size={15} aria-hidden="true" />{count} puzzles</ButtonLink>;
}
