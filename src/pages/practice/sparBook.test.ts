import { describe, expect, it } from 'vitest';
import { playLine, START_FEN } from '@/domain/chess';
import { addLine, createRepertoire, positionIndex, saveChapter } from '@/domain/tree';
import type { Color, Level, Repertoire } from '@/domain/types';
import { followBook, gameMove, trunkOf } from './sparBook';

const make = (color: Color, ...lines: string[]): Repertoire =>
  lines.reduce((rep, l) => addLine(rep, 'root', l.split(' ')).rep, createRepertoire({ id: 'r', name: '', color }));
const sans = (rep: Repertoire, opening: string | null = null) => trunkOf(rep, opening).map((n) => n.san).join(' ');
const follow = (rep: Repertoire, game: string, given = 0, level: Level = 4) => followBook(rep, positionIndex(rep), level, playLine(START_FEN, game.split(' ')), given);

describe('trunkOf', () => {
  it('takes the moves all lines share', () => {
    expect(sans(make('black', 'e4 c5 Nf3 d6', 'e4 c5 Nc3 Nc6'))).toBe('e4 c5');
    expect(sans(make('black', 'e4 d6', 'd4 d6'))).toBe('');
  });
  it('leaves something to play when there is only one line, or none', () => {
    expect(sans(make('white', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4'))).toBe('e4 e5');
    expect(sans(make('white'))).toBe('');
  });
  it('starts one opening of several at its own first moves', () => {
    let rep = make('white', 'e4 e5 Nf3 Nc6', 'e4 e5 Nf3 d6', 'd4 d5 Bf4 c5', 'd4 d5 Bf4 e6');
    const at = (line: string) => addLine(rep, 'root', line.split(' ')).id;
    for (const [id, line] of [['italian', 'e4 e5 Nf3'], ['london', 'd4 d5 Bf4']] as const) rep = saveChapter(rep, { id, opening: id, name: id, nodeId: at(line), summary: '', plans: [] });
    expect(sans(rep, 'london')).toBe('d4 d5 Bf4');
    expect(sans(rep)).toBe('');
  });
});

describe('followBook', () => {
  const rep = make('black', 'e4 d6 d4 Nf6 Nc3 g6', 'e4 d6 Nf3 Nf6', 'd4 d6 e4 Nf6');
  it('says where the learner left, and what the repertoire plays there', () => {
    const t = follow(rep, 'e4 d6 d4 e5 Nf3 exd4');
    expect(t).toMatchObject({ node: null, asked: 2, right: 1, left: { by: 'you', at: 3, right: { san: 'Nf6' } } });
    expect(gameMove(rep, 3, 'e5')).toBe('2…e5');
  });
  it('says when the opponent left, and does not ask for moves after that', () => {
    expect(follow(rep, 'e4 d6 h3 e5 d4')).toMatchObject({ node: null, asked: 1, right: 1, left: { by: 'opponent', at: 2, answer: undefined } });
  });
  it('knows the end of a line from leaving it', () => {
    expect(follow(rep, 'e4 d6 Nf3 Nf6').left).toBeNull();
    expect(follow(rep, 'e4 d6 Nf3 Nf6 Nc3').left).toEqual({ by: 'end', at: 4 });
  });
  it('comes back into the repertoire by another order of moves, and forgives only the opponent', () => {
    const wide = make('black', 'e4 d6 d4 Nf6 Nc3 g6', 'Nc3 d6');
    expect(follow(wide, 'Nc3 d6 e4 Nf6 d4')).toMatchObject({ left: null, node: { san: 'Nc3' } });
    expect(follow(wide, 'e4 Nf6 d4 d6 Nc3')).toMatchObject({ left: { by: 'you', at: 1 }, node: { san: 'Nc3' } });
  });
  it('does not blame the learner for moves above the chosen level, nor count the given ones', () => {
    const id = addLine(rep, 'root', ['e4', 'd6', 'Nf3']).id;
    const high = { ...rep, nodes: { ...rep.nodes, [id]: { ...rep.nodes[id]!, level: 3 as const } } };
    expect(follow(high, 'e4 d6 Nf3 e5', 2, 1)).toMatchObject({ asked: 0, left: { by: 'opponent', at: 2, answer: { san: 'Nf3' } } });
  });
});
