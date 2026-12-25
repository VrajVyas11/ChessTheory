import { moveNumber } from '@/domain/chess';
import type { Repertoire } from '@/domain/types';
import { mean, scoreOf, type Facts } from '../facts';
import { bookKey, openingKeys } from '../replay';
import { chanceSwing, count, examplesOf, expectedScore, isActive, joined, MIN_CASES, percent, resultsOf, reviewAt, shortfall, showGame, times, timesIn, type Evidence, type Found, type Spot } from './shared';

const PER_KIND = 3;
/** A move this good, in winning chances lost, is a choice and not a mistake. */
const FINE = 3;

type Departure = Spot & { nodeId: string; rep: Repertoire };

/** Where games leave the repertoire again and again, by either side. */
export function departures(e: Evidence): Found[] {
  const spots = e.all.flatMap((f): (Departure & { by: 'you' | 'opponent' })[] => {
    const rep = e.repertoires.find((r) => r.id === f.book?.repId);
    if (!rep || !f.book?.left) return [];
    const { by, ply } = f.book.left;
    return [{ f, ply, review: reviewAt(f, ply), nodeId: f.book.nodeId, rep, by }];
  });
  const yours = grouped(spots.filter((s) => s.by === 'you'), (s) => `${s.rep.id}|${s.nodeId}`);
  const theirs = grouped(spots.filter((s) => s.by === 'opponent'), (s) => `${s.rep.id}|${s.nodeId}|${s.f.game.ucis[s.ply - 1]}`);
  const top = (list: Found[]) => list.sort((a, b) => b.cost - a.cost).slice(0, PER_KIND);
  return [...top(yours.flatMap((g) => youLeft(e, g) ?? [])), ...top(theirs.map((g) => unanswered(e, g)))];
}

function grouped<T>(list: T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of list) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups.values()].filter((g) => g.length >= MIN_CASES);
}

/** Games that had this repertoire position on the board. */
function reached(e: Evidence, { rep, nodeId }: Departure): Facts[] {
  const wanted = bookKey(rep.nodes[nodeId]!.fen);
  return e.all.filter((f) => f.book?.repId === rep.id && openingKeys(f.game.ucis, f.book.plies).includes(wanted));
}

function openingName({ rep, f }: Departure): string {
  const chapter = rep.chapters.find((c) => c.id === f.book?.chapterId);
  const name = rep.openings.find((o) => o.id === chapter?.opening)?.name;
  return name && /Defence|Attack|Gambit|System|Game/.test(name) ? `the ${name}` : 'your repertoire';
}

const moveAt = (s: Departure): string => `${moveNumber(s.ply)}${s.f.game.sans[s.ply - 1]}`;
const listMoves = (group: Departure[]): { san: string; n: number }[] => {
  const n = new Map<string, number>();
  for (const s of group) n.set(s.f.game.sans[s.ply - 1]!, (n.get(s.f.game.sans[s.ply - 1]!) ?? 0) + 1);
  return [...n].map(([san, k]) => ({ san, n: k })).sort((a, b) => b.n - a.n);
};

/** Below this share a different first move is variety and not a habit. */
const OFTEN = 0.4;

function youLeft(e: Evidence, group: Departure[]): Found | null {
  const first = group[0]!;
  const { rep, nodeId, f } = first;
  const all = reached(e, first);
  const these = group.map((s) => s.f);
  const others = all.filter((x) => !these.includes(x));
  const every = listMoves(group);
  const often = every.filter((m) => m.n > 1);
  const moves = every.length > 3 && often.length ? often : every;
  const expected = f.book!.left!.expected;
  const instead = expected.length > 1 ? `one of ${joined(expected.slice(0, 3))}` : expected[0]!;
  const played = `${every.length > Math.min(3, moves.length) ? 'mostly ' : ''}${moves.length === 1 ? moves[0]!.san : joined(moves.slice(0, 3).map((m) => `${m.san} (${times(m.n)})`))}`;
  const losses = group.flatMap((s) => s.review?.loss ?? []);
  const fine = losses.length >= MIN_CASES && mean(losses) < FINE;
  const next = rep.nodes[nodeId]!.children[0] ?? nodeId;
  const best = moves[0]!;
  const uci = group.find((s) => s.f.game.sans[s.ply - 1] === best.san)!;
  const active = isActive(e, rep.id);
  const before = first.ply > 1 ? `${moveNumber(first.ply - 1)}${f.game.sans[first.ply - 2]}` : null;
  // Another first move is a choice of opening, not something forgotten.
  if (first.ply <= 2) {
    return group.length < all.length * OFTEN ? null : {
      id: `left:${rep.id}:${nodeId}`, kind: 'weakness', area: 'opening',
      title: before ? `You often don't play your repertoire against ${before}` : 'You often don\'t play your repertoire with White',
      detail: `In ${group.length} of ${count(all.length, 'game')} you played ${played} instead of ${instead}. Those games ended in ${resultsOf(these)}.`,
      advice: `If you want to play your repertoire, start with ${expected[0]}. If you prefer ${best.san}, add it to a repertoire so that you can train it.`,
      count: group.length, total: all.length, tally: timesIn(group.length, all.length), examples: examplesOf(group).map((x) => ({ ...x, better: bookMove(rep, nodeId) })),
      action: active ? { label: 'Train your repertoire here', to: `/train?mode=line&line=${next}` } : showGame(first),
      cost: group.length * Math.max(0.01, shortfall(these, others)),
    };
  }
  return {
    id: `left:${rep.id}:${nodeId}`, kind: 'weakness', area: 'opening',
    title: `You leave ${openingName(first)} on move ${Math.ceil(first.ply / 2)}, after ${before}`,
    detail: `This position came up in ${count(all.length, 'game')}. In ${group.length === all.length ? 'all' : group.length} of them you played ${played} instead of ${instead}. Those games ended in ${resultsOf(these)}.`,
    advice: fine
      ? `The engine has nothing against ${best.san}. Either learn ${expected[0]} or add ${best.san} to your repertoire, so that you know what comes next.`
      : `Learn ${moveNumber(first.ply)}${expected[0]} and the moves after it, so that you stay in positions you have studied.`,
    count: group.length, total: all.length, tally: timesIn(group.length, all.length), examples: examplesOf(group).map((x) => ({ ...x, better: x.better ?? bookMove(rep, nodeId) })),
    action: !active ? showGame(first)
      : fine ? { label: `Add ${best.san} in Explore`, to: `/explore?node=${nodeId}&try=${uci.f.game.ucis[uci.ply - 1]}` }
        : { label: 'Train this line', to: `/train?mode=line&line=${next}` },
    cost: group.length * Math.max(fine ? 0.03 : 0.08, shortfall(these, others)),
  };
}

function bookMove(rep: Repertoire, nodeId: string) {
  const next = rep.nodes[rep.nodes[nodeId]?.children[0] ?? ''];
  return next ? { from: next.uci.slice(0, 2), to: next.uci.slice(2, 4), san: next.san } : null;
}

function unanswered(e: Evidence, group: Departure[]): Found {
  const first = group[0]!;
  const { rep, nodeId, f, ply } = first;
  const all = reached(e, first);
  const these = group.map((s) => s.f);
  // The position worth seeing is the one the user has to answer.
  const answers = group.filter((s) => s.ply < s.f.game.ucis.length).map((s) => ({ f: s.f, ply: s.ply + 1, review: reviewAt(s.f, s.ply + 1) }));
  return {
    id: `gap:${rep.id}:${nodeId}:${f.game.ucis[ply - 1]}`, kind: 'weakness', area: 'opening',
    title: `Your repertoire has no answer to ${moveAt(first)}`,
    detail: `Opponents played it in ${group.length} of the ${count(all.length, 'game')} that reached this position. Those games ended in ${resultsOf(these)}.`,
    advice: `Decide on one answer to ${moveAt(first)} and add it, so that you don't have to work it out during the game each time.`,
    count: group.length, total: all.length, tally: timesIn(group.length, all.length), examples: examplesOf(answers),
    action: isActive(e, rep.id) ? { label: `Add an answer to ${f.game.sans[ply - 1]}`, to: `/explore?node=${nodeId}&try=${f.game.ucis[ply - 1]}` } : showGame(first),
    cost: group.length * Math.max(0.05, shortfall(these, all.filter((x) => !these.includes(x)))),
  };
}

const MIN_OPENING_GAMES = 6;
const CLEAR_GAP = 15;

/** Openings that score clearly worse or better than the ratings, or the user's other games, say they should. */
export function openingResults(e: Evidence): Found[] {
  return e.openings.flatMap(({ row, list, repId }): Found[] => {
    if (list.length < MIN_OPENING_GAMES || row.name === 'Unnamed opening') return [];
    const others = e.all.filter((f) => !list.includes(f));
    const byRating = expectedScore(list);
    const usual = byRating ?? (others.length >= MIN_OPENING_GAMES ? scoreOf(others) : null);
    if (usual === null) return [];
    const score = scoreOf(list);
    const gap = score - usual;
    if (Math.abs(gap) < Math.max(CLEAR_GAP, chanceSwing(list.length, usual))) return [];
    const bad = gap < 0;
    const wanted = list.filter((f) => f.game.result === (bad ? 'loss' : 'win'));
    const spots: Spot[] = wanted.map((f) => {
      const worst = [...f.mistakes].sort((a, b) => b.loss - a.loss)[0];
      return bad && worst ? { f, ply: worst.ply, review: worst } : { f, ply: Math.min(f.game.ucis.length, f.game.color === 'white' ? 17 : 18) };
    });
    const against = byRating !== null ? `The ratings suggest about ${percent(usual)}.` : `In your other games you scored ${percent(usual)}.`;
    const side = row.color === 'white' ? 'White' : 'Black';
    return [{
      id: `opening:${row.color}:${row.name}`, kind: bad ? 'weakness' : 'strength', area: 'opening',
      title: bad ? `The ${row.name} costs you points as ${side}`.replace('The Flank openings cost', 'Flank openings cost') : `You do well in the ${row.name} as ${side}`,
      detail: `You scored ${percent(score)} in ${count(list.length, 'game')}: ${resultsOf(list)}. ${against}`,
      advice: bad ? 'Go through the plans of this opening, then replay the games you lost and find where they turned.' : 'Keep playing it. It is worth learning its lines one level deeper.',
      count: bad ? wanted.length : row.wins, total: list.length, tally: bad ? `Lost ${wanted.length} of ${count(list.length, 'game')}` : undefined, examples: examplesOf(spots),
      action: row.chapterId && isActive(e, repId) ? { label: 'Open the chapter', to: `/learn/${row.chapterId}` } : spots[0] ? showGame(spots[0]) : null,
      cost: (Math.abs(gap) / 100) * list.length,
    }];
  });
}

const DEEP = 8;
/** Strength: games in which the user stayed in the repertoire go better. */
export function knowsTheLines(e: Evidence): Found[] {
  const inBook = e.all.filter((f) => f.book);
  const stayed = inBook.filter((f) => f.book!.plies >= DEEP && f.book!.left?.by !== 'you');
  const others = inBook.filter((f) => !stayed.includes(f));
  if (stayed.length < MIN_OPENING_GAMES || others.length < MIN_OPENING_GAMES || -shortfall(stayed, others) * 100 < CLEAR_GAP) return [];
  return [{
    id: 'stays-in-book', kind: 'strength', area: 'opening', title: 'Your repertoire works for you',
    detail: `In ${count(stayed.length, 'game')} you followed it for at least four moves until your opponent left it. You scored ${percent(scoreOf(stayed))} in them and ${percent(scoreOf(others))} in the others.`,
    advice: 'Learning the next lines should pay off in the same way.',
    count: stayed.length, total: inBook.length,
    examples: examplesOf(stayed.map((f) => ({ f, ply: Math.min(f.game.ucis.length, f.book!.plies) })).filter((s) => s.ply > 0)),
    action: { label: 'Learn new lines', to: '/train?mode=learn' }, cost: -shortfall(stayed, others) * stayed.length,
  }];
}
