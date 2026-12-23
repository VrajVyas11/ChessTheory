import { BUNDLED_ID, type ShippedOpening } from '@/content';
import type { Color } from '@/domain/types';

export interface Group { id: string; name: string; hint: string; holds: (o: ShippedOpening) => boolean }
const starts = (o: ShippedOpening, ...moves: string[]) => moves.every((m, i) => o.moves[i] === m);
export const GROUPS: Record<Color, Group[]> = {
  white: [
    { id: 'open', name: '1.e4 e5', hint: 'Black copies your first move. Pick one of these.', holds: (o) => starts(o, 'e4', 'e5') },
    { id: 'sicilian', name: 'Against the Sicilian', hint: 'The most common answer to 1.e4. One weapon is enough.', holds: (o) => starts(o, 'e4', 'c5') },
    { id: 'french', name: 'Against the French', hint: 'Black starts with 1…e6 and 2…d5.', holds: (o) => starts(o, 'e4', 'e6') },
    { id: 'caro', name: 'Against the Caro-Kann', hint: 'Black starts with 1…c6 and 2…d5.', holds: (o) => starts(o, 'e4', 'c6') },
    { id: 'rest', name: 'Against everything else', hint: 'This one completes your 1.e4.', holds: (o) => starts(o, 'e4') },
    { id: 'd4', name: '1.d4', hint: 'The London, the Jobava London and the Colle are quick to learn. The Queen’s Gambit needs the Indian defences next to it.', holds: (o) => starts(o, 'd4') },
    { id: 'flank', name: '1.c4 and 1.Nf3', hint: 'You start from the side and take the centre later.', holds: () => true },
  ],
  black: [
    { id: 'all', name: 'One setup against everything', hint: 'A complete repertoire, whatever White starts with.', holds: (o) => o.id === BUNDLED_ID },
    { id: 'open', name: '1.e4 e5', hint: 'The classical answer to 1.e4. Each of these covers the whole opening.', holds: (o) => starts(o, 'e4', 'e5') },
    { id: 'sicilian', name: 'Sicilian Defence', hint: 'You answer 1.e4 with 1…c5. Each of these includes White’s other tries, such as the Alapin.', holds: (o) => starts(o, 'e4', 'c5') },
    { id: 'e4', name: 'Other answers to 1.e4', hint: 'Solid like the Caro-Kann or provocative like the Alekhine.', holds: (o) => starts(o, 'e4') },
    { id: 'd5', name: '1.d4 d5', hint: 'You hold the centre with a pawn. The London is covered too.', holds: (o) => starts(o, 'd4', 'd5') },
    { id: 'd4', name: 'Other answers to 1.d4', hint: 'Indian defences, gambits and the Dutch.', holds: (o) => starts(o, 'd4') },
    { id: 'flank', name: '1.c4, 1.Nf3 and the rest', hint: 'Add this one to any Black repertoire.', holds: () => true },
  ],
};
/** Every opening belongs to the first group that holds it. */
export const groupOf = (o: ShippedOpening) => GROUPS[o.color].find((g) => g.holds(o))!.id;
export const numbered = (moves: readonly string[]) => moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}.${m}`)).join(' ');
