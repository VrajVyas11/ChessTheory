import type { Guide, Target, Tip } from '@/domain/structure';
import type { Color } from '@/domain/types';
import s from './structure.module.css';

/** "Knight on e5, rook on c1 or e1" */
function squares(list: Target[], now: boolean): string {
  const text = [...new Set(list.map((x) => x.piece))]
    .map((piece) => `${piece} on ${list.filter((x) => x.piece === piece).map((x) => x.to + (now && x.from === x.to ? ' (there now)' : '')).join(', ').replace(/, (?=[^,]*$)/, ' or ')}`).join(', ');
  return text && text[0]!.toUpperCase() + text.slice(1);
}

/** What to do in a pawn structure: the plans, the squares, and what to leave alone. */
export function StructureGuide({ guide, tips, me, now = false }: { guide: Guide; /** The plans to show, when some have been said already. */ tips?: Tip[]; me: Color; /** The guide is about the position on the board. */ now?: boolean }) {
  const plans = tips ?? guide.plans;
  const rows: [string, string | null][] = [
    ['Pawn moves', guide.breaks.map((x) => (me === 'black' ? `...${x.to}` : x.to)).join(', ')],
    ['Pieces', squares(guide.pieces, now)],
    ['Avoid', guide.avoid],
    ['Trades', guide.trades],
  ];
  return (
    <div className={s.guide}>
      {guide.about && <p>{guide.about}</p>}
      {plans.length > 0 && <ul>{plans.map((x) => <li key={x.text}>{x.text}</li>)}</ul>}
      <dl>{rows.map(([name, text]) => text && <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>
    </div>
  );
}
