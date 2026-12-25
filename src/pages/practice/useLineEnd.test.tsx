import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineLine } from '@/analysis';
import { addLine, createRepertoire, linesOf, saveChapter } from '@/domain/tree';
import type { RepNode, Repertoire } from '@/domain/types';
import { knownScore, meaningFor, nextMoves, plansFor, useLineEnd } from './useLineEnd';

const { analyse } = vi.hoisted(() => ({ analyse: vi.fn() }));
vi.mock('@/analysis', () => ({ analyseOnce: analyse }));
vi.mock('@/content', () => ({ BUNDLED_ID: 'bundled', isShipped: () => false, loadShipped: vi.fn() }));

const built = addLine(createRepertoire({ id: 'r', name: 'Mine', color: 'black' }), 'root', ['e4', 'e5', 'Nf3', 'Nc6']).rep;
const line = linesOf(built)[0]!;
const patch = (rep: Repertoire, i: number, x: Partial<RepNode>): Repertoire => ({ ...rep, nodes: { ...rep.nodes, [line.nodeIds[i]!]: { ...rep.nodes[line.nodeIds[i]!]!, ...x } } });
const best = (cp: number, pv: string[], mate: number | null = null) => [{ cp, mate, pv } as unknown as EngineLine];
beforeEach(() => { analyse.mockReset().mockReturnValue(new Promise(() => {})); });

describe('the score at the end of a line', () => {
  it('uses the last position, or one just before it that shipped with the opening', () => {
    expect(knownScore(patch(built, 3, { cp: 25 }), line)).toBe(25);
    expect(knownScore(patch(patch(built, 3, { custom: false }), 2, { cp: 40 }), line)).toBe(40);
    // The last move is the user's own: what was true before it may not be true now.
    expect(knownScore(patch(built, 2, { cp: 40 }), line)).toBeNull();
    expect(knownScore(built, line)).toBeNull();
  });
  it('says what it means for the side that played the line', () => {
    expect(meaningFor(10, 'black', true)).toBe('That is a good result for Black.');
    expect(meaningFor(10, 'white', true)).toBe('Both sides can play for a win.');
    expect(meaningFor(60, 'black', true)).toBe('That is normal for Black.');
    expect(meaningFor(60, 'black', false)).toBe('You have a little to make up.');
    expect(meaningFor(60, 'white', true)).toBe('That is a good result for you.');
    expect(meaningFor(-400, 'black', true)).toBe('You are winning here.');
    expect(meaningFor(200, 'black', true)).toMatch(/difficult for you/);
    expect(meaningFor(-500, 'white', true)).toMatch(/leaves you in trouble/);
  });
});

describe('the plan', () => {
  const chapter = (rep: Repertoire, id: string, i: number, plans: string[]) => saveChapter(rep, { id, opening: '', name: id, nodeId: line.nodeIds[i]!, summary: '', plans });
  it('comes from the deepest chapter that has one, at most three', () => {
    let rep = chapter(built, 'outer', 0, ['a', 'b', 'c', 'd']);
    expect(plansFor(rep, linesOf(rep)[0]!)).toEqual(['a', 'b', 'c']);
    rep = chapter(rep, 'inner', 2, []);
    expect(plansFor(rep, linesOf(rep)[0]!)).toEqual(['a', 'b', 'c']);
    rep = chapter(rep, 'inner', 2, ['own']);
    expect(plansFor(rep, linesOf(rep)[0]!)).toEqual(['own']);
    expect(plansFor(built, line)).toEqual([]);
  });
  it('leaves out what the line has already done', () => {
    const long = addLine(createRepertoire({ id: 'p', name: '', color: 'black' }), 'root', ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Nf3', 'Bg7', 'Be2', 'O-O', 'O-O', 'e5']).rep;
    const whole = linesOf(long)[0]!;
    const plans = ['Castle early.', 'Hit back with ...e5 or ...c5.', '...g6 and ...c6 hold the light squares.', '...Rb4 presses on the centre.', 'When White takes on e5, ...Qxd1 trades queens.'];
    const rep = saveChapter(long, { id: 'c', opening: '', name: 'c', nodeId: whole.nodeIds[0]!, summary: '', plans });
    expect(plansFor(rep, linesOf(rep)[0]!)).toEqual(['...g6 and ...c6 hold the light squares.', 'When White takes on e5, ...Qxd1 trades queens.']);
  });
  it('leaves out advice against a move the opponent did not play', () => {
    const plans = ['Play ...d5 against 2.Nc3.', 'Develop against 2.Nf3.', 'Push on after 9.h3.'];
    const rep = chapter(built, 'c', 0, plans);
    expect(plansFor(rep, linesOf(rep)[0]!)).toEqual(['Develop against 2.Nf3.', 'Push on after 9.h3.']);
    const white = saveChapter({ ...built, color: 'white' }, { id: 'w', opening: '', name: '', nodeId: line.nodeIds[0]!, summary: '', plans: ['Take on d5 after 1...d5.', 'Pin the knight after 2...Nc6.'] });
    expect(plansFor(white, linesOf(white)[0]!)).toEqual(['Pin the knight after 2...Nc6.']);
  });
  it('is that of the chapter a shortened line has reached', () => {
    const rep = chapter(chapter(built, 'outer', 0, ['early']), 'inner', 3, ['late']);
    const whole = linesOf(rep)[0]!;
    expect(whole.chapterId).toBe('inner');
    expect(plansFor(rep, whole)).toEqual(['late']);
    expect(plansFor(rep, { ...whole, nodeIds: whole.nodeIds.slice(0, 2), sans: whole.sans.slice(0, 2) })).toEqual(['early']);
  });
  it('is the engine’s next moves when there is none, with facts about the learner’s own', () => {
    const end = built.nodes[line.id]!;
    expect(nextMoves(end, 'black', ['Bb5', 'a6', 'Ba4', 'Nf6', 'O-O'])).toEqual(['Stockfish goes on with 3.Bb5 a6 4.Ba4 Nf6.', '3…a6: the pawn on a6 attacks the bishop on b5, which has no legal defender.']);
    expect(nextMoves(built.nodes[line.nodeIds[2]!]!, 'black', ['Nc6', 'Bb5'])[0]).toBe('Stockfish goes on with 2…Nc6 3.Bb5.');
    expect(nextMoves(end, 'black', ['Kd4'])).toEqual([]);
  });
});

describe('asking Stockfish', () => {
  it('happens only for what the repertoire does not say, and stops with the page', async () => {
    analyse.mockResolvedValue(best(-30, ['Bb5', 'a6']));
    const { result, unmount } = renderHook(() => useLineEnd(built, line, true));
    expect(result.current).toMatchObject({ verdict: null, thinking: true, aims: [] });
    await act(async () => {});
    expect(result.current).toMatchObject({ verdict: 'The position is about level', score: '−0.3', ahead: 'black', thinking: false, written: false });
    expect(result.current!.aims[0]).toBe('Stockfish goes on with 3.Bb5 a6.');
    const { signal } = analyse.mock.calls[0]![1] as { signal: AbortSignal };
    unmount();
    expect(signal.aborted).toBe(true);
    analyse.mockClear();
    renderHook(() => useLineEnd(patch(built, 3, { cp: 0, pv: ['Bb5'] }), line, true));
    renderHook(() => useLineEnd(built, line, false));
    expect(analyse).not.toHaveBeenCalled();
  });
  it('says nothing rather than something made up when the engine fails', async () => {
    analyse.mockRejectedValue(new Error('no engine'));
    const { result } = renderHook(() => useLineEnd(built, line, true));
    await act(async () => {});
    expect(result.current).toMatchObject({ verdict: null, score: null, meaning: null, aims: [], thinking: false });
  });
  it('knows a finished game without asking', () => {
    const won = addLine(createRepertoire({ id: 'm', name: '', color: 'black' }), 'root', ['f3', 'e5', 'g4', 'Qh4#']).rep;
    const { result } = renderHook(() => useLineEnd(won, linesOf(won)[0]!, true));
    expect(result.current).toMatchObject({ verdict: 'Checkmate', meaning: 'Black has won.' });
    expect(analyse).not.toHaveBeenCalled();
  });
});
