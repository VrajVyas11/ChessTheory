import { describe, expect, it } from 'vitest';
import { saveChapter } from '@/domain/tree';
import { checkBook } from './book';
import { makeGame, makeRepertoire } from './testkit';

const rep = makeRepertoire('black', ['e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7', 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7', 'd4 Nf6 c4 g6']);

describe('comparing a game with the repertoire', () => {
  it('says who left it, where, and what was expected', () => {
    const you = checkBook(makeGame('e4 d6 d4 Nf6 Nc3 Nbd7 Nf3 e5', { color: 'black' }), [rep])!;
    expect(you).toMatchObject({ repId: rep.id, plies: 5, left: { by: 'you', ply: 6, played: 'Nbd7', expected: ['g6'] } });
    const them = checkBook(makeGame('e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7', { color: 'black' }), [rep])!;
    expect(them.left).toEqual({ by: 'opponent', ply: 7, played: 'Be3', expected: ['Nf3', 'f4'] });
    expect(rep.nodes[them.nodeId]!.san).toBe('g6');
  });
  it('counts transpositions', () => {
    const game = makeGame('d4 d6 e4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O', { color: 'black' });
    expect(checkBook(game, [rep])).toMatchObject({ plies: 8, left: null });
  });
  it('has nothing to say at the end of a line, or when the game stops inside it', () => {
    expect(checkBook(makeGame('e4 d6 d4 Nf6', { color: 'black' }), [rep])).toMatchObject({ plies: 4, left: null });
  });
  it('picks the repertoire of that colour that follows the game longest', () => {
    const other = makeRepertoire('black', ['e4 e5 Nf3 Nc6'], 'other');
    expect(checkBook(makeGame('e4 e5 Nf3 d6', { color: 'black' }), [rep, other])!.repId).toBe('other');
    expect(checkBook(makeGame('e4 e5 Nf3 d6', { color: 'white' }), [rep, other])).toBeNull();
  });
  it('names the chapter', () => {
    const at = checkBook(makeGame('e4 d6 d4 Nf6 Nc3 g6 f4 c5', { color: 'black' }), [rep])!.nodeId;
    const withChapter = saveChapter(rep, { id: 'austrian', opening: 'pirc', name: 'Austrian', nodeId: at, summary: '', plans: [] });
    expect(checkBook(makeGame('e4 d6 d4 Nf6 Nc3 g6 f4 c5', { color: 'black' }), [withChapter])!.chapterId).toBe('austrian');
  });
});
