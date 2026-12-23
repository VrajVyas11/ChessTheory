import type { Line, Repertoire } from '@/domain/types';
import type { LineName } from '@/shared';
import { rowMoves } from './rowMoves';

const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');

/** Widths of words in one font. Lines share most of their moves, so nearly every width is known already. */
function ruler(style: CSSStyleDeclaration, weight = style.fontWeight): (word: string) => number {
  const ctx = canvas?.getContext?.('2d');
  const font = `${weight} ${style.fontSize} ${style.fontFamily}`;
  const known = new Map<string, number>();
  return (word) => {
    let width = known.get(word);
    if (width === undefined && ctx) {
      ctx.font = font;
      // All digits are as wide as a zero: the page uses tabular figures.
      width = ctx.measureText(word.replace(/\d/g, '0')).width;
      known.set(word, width);
    }
    return width ?? 0;
  };
}

/** How many lines words of these widths take up. */
export function countLines(widths: number[], space: number, room: number): number {
  let lines = 1;
  let x = 0;
  for (const w of widths) {
    if (x > 0 && x + w > room) { lines++; x = 0; }
    x += w + space;
  }
  return lines;
}

/** Works out how high rows will be from one that is on the page, so that the list has its full height before they are drawn. */
export function rowHeights(row: HTMLElement, rep: Repertoire): (line: Line, name: LineName) => number {
  const pick = row.querySelector('button')!;
  const [picture, text, state] = [...pick.children] as [HTMLElement, HTMLElement, HTMLElement];
  const [title, moves] = [...text.children] as [HTMLElement, HTMLElement];
  const [box, titleStyle, moveStyle] = [getComputedStyle(pick), getComputedStyle(title), getComputedStyle(moves)];
  const room = text.getBoundingClientRect().width;
  const bold = ruler(titleStyle);
  const plain = ruler(moveStyle);
  const strong = ruler(moveStyle, titleStyle.fontWeight);
  // On phones the state is under the text instead of beside it.
  const under = state.getBoundingClientRect().bottom - text.getBoundingClientRect().bottom;
  const below = state.getBoundingClientRect().top >= text.getBoundingClientRect().bottom ? under : 0;
  const padding = parseFloat(box.paddingTop) + parseFloat(box.paddingBottom);
  const gap = parseFloat(getComputedStyle(text).rowGap) || 0;
  const [pictureHeight, titleHeight, moveHeight] = [picture.offsetHeight, parseFloat(titleStyle.lineHeight), parseFloat(moveStyle.lineHeight)];

  return (line, name) => {
    const widths = rowMoves(rep, line, name).map((m) => (m.key ? (m.number ? plain(m.number) + 1 : 0) + strong(m.san) : plain(m.number + m.san)));
    const titleLines = countLines(name.moves.split(' ').map(bold), bold(' '), room);
    const moveLines = countLines(widths, plain(' '), room);
    const words = titleLines * titleHeight + gap + moveLines * moveHeight;
    return padding + Math.max(pictureHeight, words + below);
  };
}
