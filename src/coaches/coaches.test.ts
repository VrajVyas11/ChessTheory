import { describe, expect, it } from 'vitest';
import { unpack, type PackedRepertoire } from '@/content';
import pirc from '@/content/openings/black-pirc-kid.json';
import { isOurTurn } from '@/domain/tree';
import type { Cause, MoveReview } from '@/games';
import { makeGame, makeReview } from '@/games/testkit';
import { fensOf } from '@/games/replay';
import { attackOf, tradeOf, unlessAnswer } from './facts';
import { askMove, showMove, trapPassed, wrongMove } from './lesson';
import { COACHES, coachOf } from './people';
import { phrase } from './phrase';
import { frameRetry, frameReview } from './review';
import { SAMPLE, sampleOf } from './sample';
import type { Coach, Event } from './types';

const rep = unpack(pirc as unknown as PackedRepertoire);
const nodes = Object.values(rep.nodes);
const events = Object.keys(COACHES[0]!.says) as Event[];
const [clara, edmund, rhea, otis, athena, odin, gilgamesh, anubis] = ['clara', 'edmund', 'rhea', 'otis', 'athena', 'odin', 'gilgamesh', 'anubis'].map(coachOf) as [Coach, Coach, Coach, Coach, Coach, Coach, Coach, Coach];

describe('the wording', () => {
  it('is there for every coach and event, plain and dry', () => {
    for (const coach of COACHES) for (const event of events) {
      const { plain, fact = [] } = coach.says[event];
      expect(plain.length, `${coach.id} ${event}`).toBeGreaterThan(0);
      for (const text of [...plain, ...fact]) expect(text, `${coach.id} ${event}`).not.toMatch(/!|—|^\s*$/);
    }
  });

  it('varies where the same event comes again and again', () => {
    for (const coach of COACHES.slice(1)) for (const event of ['ask', 'hint', 'right', 'wrong', 'seen', 'clean'] as Event[]) expect(new Set(coach.says[event].plain).size, `${coach.id} ${event}`).toBeGreaterThan(2);
  });

  it('stays the same for the same seed and changes with the next one', () => {
    const say = (seed: number) => phrase(edmund, 'right', seed, { move: '1…d6' });
    expect(say(4)).toBe(say(4));
    expect(say(4)).not.toBe(say(5));
  });

  it('never leaves a place unfilled', () => {
    const facts = Object.fromEntries('us them last piece from text move why it n count comes right total missed san cost share'.split(' ').map((k) => [k, `<${k}>`]));
    for (const coach of COACHES) for (const event of events) for (const list of [coach.says[event].plain, coach.says[event].fact ?? []]) for (const text of list) {
      for (const [, name] of text.matchAll(/\{(\w+)\}/g)) expect(name === 'fact' || name! in facts, `${coach.id} ${event}: ${name}`).toBe(true);
    }
  });

  it('falls back to Clara for a name it does not know', () => expect(coachOf('nobody')).toBe(clara));
});

describe('a lesson', () => {
  const asked = nodes.filter((n) => n.parentId && isOurTurn(rep, rep.nodes[n.parentId]!)).slice(0, 120);

  it('says what a move takes, gains and lets go of', () => {
    expect(tradeOf(rep.nodes.root!.fen, 'e2e4')).toBe('The pawn now covers d5 and f5 and no longer covers d3 and f3.');
    expect(tradeOf('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'e4d5')).toBe('The pawn takes the pawn on d5, now covers c6 and e6 and no longer covers f5.');
    expect(tradeOf(rep.nodes.root!.fen, 'g1f3')).toBeNull();
  });

  it('never gives away the move that is asked', () => {
    for (const coach of COACHES) for (const answer of asked) {
      const last = rep.nodes[answer.parentId!]!;
      // The opponent's own move may well have the same name, as in an exchange.
      const text = askMove(coach, rep, last, answer, answer.ply).replaceAll(`${last.san}`, '');
      expect(unlessAnswer(text, answer), `${coach.id} ${last.san} ${answer.san}: ${text}`).toBe(text);
    }
  }, 60000);

  it('names neither the answer nor its square after a wrong move', () => {
    const start = rep.nodes.root!.fen;
    expect(unlessAnswer('The pawn on e5 attacks the knight on f6.', { san: 'Nf6', uci: 'g8f6' })).toBeNull();
    expect(unlessAnswer('The pawn on e5 attacks the knight on f6.', { san: 'd5', uci: 'd7d5' })).not.toBeNull();
    const why = 'White answers 3.e5 and it costs you about 1.0 pawns.';
    const fen = 'rnbqkb1r/pppppppp/5n2/8/3PP3/8/PPP2PPP/RNBQKBNR w KQkq - 0 1';
    const at = (san: string, uci: string) => wrongMove(rhea, { why, reply: 'e4e5', fen }, { ...rep.nodes.root!, san, uci }, 0);
    expect(at('d5', 'd7d5')).toBe(`${why} The pawn on e5 attacks the knight on f6, a more valuable piece.`);
    expect(at('Nf6', 'g8f6')).not.toContain('f6');
    expect(wrongMove(otis, { why, reply: 'e4e5', fen, share: 0.22 }, rep.nodes.root!, 0)).toBe(`22% of club players play this move here. ${why}`);
    expect(attackOf(start, 'g1f3')).toBe('The knight on f3 covers d4 and e5.');
  });

  it('keeps to the facts of the app: Clara as before, the others with their own start', () => {
    expect(COACHES.map(sampleOf)).toEqual([
      SAMPLE.comment,
      `Rule out O-O first. It costs about 1.0 pawns. ${SAMPLE.comment}`,
      `The pawn on c5 challenges the pawn on d4. ${SAMPLE.comment}`,
      `27% of club players play O-O here, which costs about 1.0 pawns. ${SAMPLE.comment}`,
      `First the plan. ...e5 attacks d4. ${SAMPLE.comment}`,
      `What changes hands here? The pawn now covers d4 and no longer covers d6. ${SAMPLE.comment}`,
      expect.stringMatching(/The pawn on c5 challenges the pawn on d4\..*White is coming for your king/),
      `O-O weighs about 1.0 pawns. 27% of club players carry it anyway. ${SAMPLE.comment}`,
    ]);
    const node = SAMPLE.moves.reduce((at, san) => at.children.map((id) => rep.nodes[id]!).find((n) => n.san === san)!, rep.nodes[rep.rootId]!);
    const last = rep.nodes[node.parentId!]!;
    expect({ share: last.share, slip: { ...last.mistakes![0]!, line: [] } }).toEqual({ share: SAMPLE.share, slip: SAMPLE.slip });
    expect(showMove(clara, rep, node, 3).trap).toEqual({ label: 'Avoid O-O.', text: 'It costs about 1.0 pawns, and 27% of club players choose it.' });
  });

  it('tells the common mistake on the way only as Otis', () => {
    const at = nodes.find((n) => n.mistakes)!;
    expect(trapPassed(otis, rep, [at.id])).toContain(`go wrong with ${at.mistakes!.reduce((a, b) => (b.share > a.share ? b : a)).san}.`);
    expect(trapPassed(clara, rep, [at.id])).toBeNull();
  });
});

describe('a game review', () => {
  const game = makeGame('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5', { color: 'white' });
  const slip = (causes: Cause[], over: Partial<MoveReview> = {}): MoveReview => ({
    ...makeReview(game).moves[3]!, ply: 7, cls: 'mistake', before: 60, after: -120, causes, best: { uci: 'f3d4', san: 'Nxd4', line: ['Nxd4'] }, reply: { uci: 'd8g5', san: 'Qg5', line: ['Qg5'] }, ...over,
  });
  const say = (coach: Coach, m: MoveReview, reveal = false) => frameReview(coach, { game, m, cls: m.cls!, fens: () => fensOf(game) }, 'It takes a pawn.', reveal);

  it('adds what each coach looks at', () => {
    expect(say(clara, slip(['fork']))).toBe('It takes a pawn.');
    expect(say(edmund, slip(['back-rank']))).toBe('It takes a pawn. Check that your king has a way off the back rank.');
    expect(say(rhea, slip(['fork']))).toBe('It takes a pawn. The answer is Qg5. The queen on g5 attacks the pawn on g2 and the knight on e5.');
    expect(say(otis, slip(['fork']))).toMatch(/1\.8 pawns/);
    expect(say(odin, slip(['fork']))).toMatch(/It takes a pawn\. .*1\.8 pawns/);
    expect(say(anubis, slip(['fork']))).toBe('From +0.6 to −1.2. It takes a pawn.');
    expect(say(gilgamesh, slip(['fork']))).toContain('The answer is Qg5. The queen on g5 attacks the pawn on g2 and the knight on e5.');
    expect(say(athena, slip(['fork']))).toMatch(/^It takes a pawn\. .*(plan|prepares)/);
  });

  it('says nothing about pawns when it is mate, and gives no advice on the opponent’s moves', () => {
    expect(say(otis, slip(['allowed-mate'], { after: -10000 }))).toBe('It takes a pawn.');
    expect(say(edmund, slip(['fork'], { ply: 6 }))).toBe('It takes a pawn.');
  });

  it('keeps the better move to itself until it is asked for', () => {
    for (const coach of COACHES) {
      expect(say(coach, slip(['fork']))).not.toContain('Nxd4');
      expect(frameRetry(coach, game, slip(['fork']), 'White to move.')).not.toMatch(/Nxd4|d4/);
    }
  });
});
