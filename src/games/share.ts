import { formatScore } from '@/domain/chess';
import { classOf } from './classes';
import { CLASS_NAME, CLASS_SIGN } from './names';
import { movesOf } from './summary';
import type { Game, GameReview } from './types';

const tag = (name: string, value: string): string => `[${name} "${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
const clock = (seconds: number): string => `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** The game as PGN, with each move's class, sign and score as comments when there is a review. */
export function annotatedPgn(game: Game, review?: GameReview): string {
  const [white, black] = game.color === 'white' ? [game.me, game.opponent] : [game.opponent, game.me];
  const result = game.ending === 'unfinished' ? '*' : game.result === 'draw' ? '1/2-1/2' : (game.result === 'win') === (game.color === 'white') ? '1-0' : '0-1';
  const day = game.playedAt ? new Date(game.playedAt).toISOString().slice(0, 10).replaceAll('-', '.') : '????.??.??';
  const tags = [
    tag('Event', 'Reviewed game'), tag('Site', game.url || '?'), tag('Date', day), tag('Round', '?'), tag('White', white.name), tag('Black', black.name), tag('Result', result),
    ...(white.rating ? [tag('WhiteElo', String(white.rating))] : []), ...(black.rating ? [tag('BlackElo', String(black.rating))] : []),
    ...(game.clock ? [tag('TimeControl', `${game.clock.start}+${game.clock.increment}`)] : []),
    ...(game.opening ? [tag('ECO', game.opening.eco), tag('Opening', game.opening.name)] : []),
  ];
  const reviewed = new Map(review && movesOf(review).map((m) => [m.ply, m]));
  let afterComment = true;
  const words = game.sans.flatMap((san, i) => {
    const ply = i + 1;
    const m = reviewed.get(ply);
    const cls = m && classOf(m);
    const sign = cls && CLASS_SIGN[cls];
    const notes = [m && cls && `${CLASS_NAME[cls]}, ${formatScore(m.after)}.${m.why ? ` ${m.why}` : ''}`, game.clocks[i] != null && `[%clk\u00a0${clock(game.clocks[i]!)}]`].filter(Boolean);
    const number = ply % 2 ? `${(ply + 1) / 2}.` : afterComment ? `${ply / 2}...` : '';
    afterComment = notes.length > 0;
    return [...(number ? [number] : []), san, ...(sign ? [`$${sign.nag}`] : []), ...(notes.length ? [`{ ${notes.join(' ').replace(/[{}]/g, '')} }`] : [])];
  });
  const lines: string[] = [''];
  for (const word of [...words, result].join(' ').split(' ')) {
    if (lines.at(-1)!.length + word.length > 78) lines.push('');
    lines[lines.length - 1] += (lines.at(-1) ? ' ' : '') + word;
  }
  // The clock was held together so that no line breaks inside it.
  return `${tags.join('\n')}\n\n${lines.join('\n').replaceAll('[%clk\u00a0', '[%clk ')}\n`;
}
