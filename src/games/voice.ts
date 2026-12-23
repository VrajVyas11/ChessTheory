import type { Color } from '@/domain/types';

const NAME: Record<Color, string> = { white: 'White', black: 'Black' };

/** Explanations are written to the user. For moves by anyone else the same sentence names the sides. */
export function inThirdPerson(why: string, mover: Color): string {
  const me = NAME[mover];
  const them = NAME[mover === 'white' ? 'black' : 'white'];
  return why.replace(/\byour opponent\b/gi, them).replace(/\byou have\b/gi, `${me} has`).replace(/\byour\b/gi, `${me}'s`).replace(/\byou\b/gi, me);
}

/** Cuts an explanation into sentences. */
const sentences = (text: string): string[] => text.split(/(?<=\.) (?=[A-Z0-9])|(?<=\.) (?=[a-h][x1-8])/);
const mentions = (sentence: string, san: string): boolean => sentence.split(/[\s:,]+|\.(?=\s|$)/).includes(san);

/** The explanation without the better move, so that it can still be found on the board. */
export const withoutAnswer = (why: string, best: string): string => sentences(why).filter((s) => !mentions(s, best)).join(' ');
