import { CoachSays } from '@/coaches';
import { formatScore, type Played } from '@/domain/chess';
import type { Repertoire } from '@/domain/types';
import { useRating } from '@/ratings';
import { noteFor } from '@/shared';
import { getIndex } from '@/store';
import { judge } from '@/train';
import { Button, ButtonLink } from '@/ui';
import { RatingHistory } from './RatingHistory';
import { gameMove, type Trail } from './sparBook';
import type { Outcome } from './useRatedGame';
import s from './practice.module.css';
import r from './rated.module.css';

const TITLE = { win: 'You won', draw: 'Draw', loss: 'You lost' } as const;
const SAYS = { win: 'won', draw: 'drawn', loss: 'lost' } as const;

function why({ ending, result, score }: Outcome): string {
  if (ending === 'checkmate') return 'By checkmate.';
  if (ending === 'resigned') return 'You resigned.';
  if (ending !== 'judged') return `By ${ending}.`;
  const says = result === 'win' ? 'you are clearly better' : result === 'loss' ? 'you are clearly worse' : 'the position is about level';
  return `Stockfish says ${says} (${formatScore(score!)} for you).`;
}

export function RatedResult({ rep, opening, moves, trail, outcome, again, change }: {
  rep: Repertoire; opening: string | null; moves: readonly Played[]; trail: Trail; outcome: Outcome; again: () => void; change: () => void;
}) {
  const { before, after } = outcome.change;
  const games = useRating(rep.id, opening)?.games ?? [];
  const moved = after - before;
  return (
    <>
      <div className={r.body}>
        <CoachSays small mood={outcome.result === 'loss' ? 'mistake' : 'finished'} moment={{ situation: SAYS[outcome.result], key: `rated ${games.length} ${after}` }} bubble={r.outcome}>
          <h2 aria-live="polite">{TITLE[outcome.result]}</h2>
          <p>{why(outcome)}</p>
        </CoachSays>
        <div className={r.rating}>
          <p><span>{before}</span><span aria-hidden="true">→</span><span className="sr-only">to</span><strong>{after}</strong><b data-way={moved > 0 ? 'up' : moved < 0 ? 'down' : undefined}>{moved > 0 ? `+${moved}` : moved < 0 ? `−${-moved}` : 'No change'}</b></p>
          <RatingHistory games={games} />
        </div>
        <div className={r.book}><h3>Your repertoire</h3><Book rep={rep} moves={moves} trail={trail} /></div>
      </div>
      <div className={`${s.row} ${r.next}`}><Button variant="primary" size="lg" onClick={again}>New game</Button><Button size="lg" onClick={change}>Options</Button></div>
    </>
  );
}

const TrainLink = ({ id }: { id: string }) => <ButtonLink size="sm" to={`/train?mode=line&line=${id}&from=practice`}>Train this line</ButtonLink>;

/** Who left the repertoire first, and what it plays there. */
function Book({ rep, moves, trail: { left, asked, right } }: { rep: Repertoire; moves: readonly Played[]; trail: Trail }) {
  const known = !asked ? '' : right === asked ? ' Every move of yours before that was right.' : '';
  if (!left) return <p>The game ended while it was still in your repertoire.{asked > 0 && right === asked && ' Every move of yours was right.'}</p>;
  const played = moves[left.at]!;
  const said = gameMove(rep, left.at, played.san);
  if (left.by === 'end') return <p>You reached the end of your line before {said}.{known}</p>;
  if (left.by === 'opponent') {
    return left.answer
      ? <><p>Your opponent left the lines of your level with {said}.{known} Your repertoire has an answer to it at a higher level.</p><TrainLink id={left.answer.id} /></>
      : <p>Your opponent left your repertoire with {said}.{known} From there you were on your own.</p>;
  }
  const sound = judge(rep, left.from, undefined, played.uci, getIndex(rep))?.kind === 'alternative';
  const note = noteFor(rep, left.right).text;
  return (
    <>
      <p>You left it with {said}. {sound ? 'That is a good move too, but your repertoire plays' : 'Your repertoire plays'} <strong>{gameMove(rep, left.at, left.right.san)}</strong>.{note && ` ${note}`}</p>
      <TrainLink id={left.right.id} />
    </>
  );
}
