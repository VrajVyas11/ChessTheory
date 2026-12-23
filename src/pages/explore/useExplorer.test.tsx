import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { sansTo } from '@/domain/tree';
import type { Repertoire } from '@/domain/types';
import { useActive } from '@/store';
import { idOf, loadStore, smallRepertoire, stored } from './fixture';
import { lineText } from './lineText';
import { useExplorer } from './useExplorer';

const start = (rep: Repertoire, query = '') => {
  loadStore(rep);
  const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[`/explore${query}`]}>{children}</MemoryRouter>;
  return renderHook(() => ({ x: useExplorer(useActive()), search: useLocation().search, navigate: useNavigate() }), { wrapper }).result;
};
const path = (r: ReturnType<typeof start>) => sansTo(stored(), r.current.x.node.id).join(' ');

describe('walking the tree', () => {
  it('opens the move in the address and keeps the address in step', async () => {
    const rep = smallRepertoire();
    const r = start(rep, `?node=${idOf(rep, 'e4 d6 d4')}`);
    expect(path(r)).toBe('e4 d6 d4');
    act(() => void r.current.x.move('next'));
    expect(path(r)).toBe('e4 d6 d4 Nf6');
    await waitFor(() => expect(r.current.search).toBe(`?node=${idOf(rep, 'e4 d6 d4 Nf6')}`));
    act(() => void r.current.navigate(`/explore?node=${idOf(rep, 'd4')}`));
    await waitFor(() => expect(path(r)).toBe('d4'));
    act(() => void r.current.navigate('/explore?node=gone'));
    await waitFor(() => expect(path(r)).toBe(''));
  });

  it('switches between branches, and goes forward along the branch it came from', () => {
    const rep = smallRepertoire();
    const r = start(rep, `?node=${idOf(rep, 'e4 d6 d4 Nf6 Nc3 g6 f4')}`);
    act(() => void r.current.x.move('down'));
    expect(path(r)).toBe('e4 d6 d4 Nf6 Nc3 g6 Be3');
    act(() => { r.current.x.move('prev'); r.current.x.move('prev'); });
    expect(path(r)).toBe('e4 d6 d4 Nf6 Nc3');
    act(() => void r.current.x.move('last'));
    expect(path(r)).toBe('e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2 c6');
    act(() => void r.current.x.move('first'));
    expect(path(r)).toBe('');
  });

  it('lists the moves of a position that continues in another line, and saves new moves there', () => {
    const rep = smallRepertoire();
    const r = start(rep, `?node=${idOf(rep, 'd4 d6 e4')}`);
    const twin = idOf(rep, 'e4 d6 d4');
    expect(r.current.x.elsewhere?.id).toBe(twin);
    expect(r.current.x.moves.map((m) => m.san)).toEqual(['Nf6']);
    act(() => r.current.x.play('g7g6'));
    act(() => r.current.x.save('both'));
    expect(stored().nodes[twin]!.children).toHaveLength(2);
    expect(path(r)).toBe('e4 d6 d4 g6');
  });
});

describe('scratch lines', () => {
  it('follows known moves and starts a scratch line on the first new one', () => {
    const r = start(smallRepertoire());
    act(() => r.current.x.play('e2e4'));
    expect(path(r)).toBe('e4');
    expect(r.current.x.scratch).toBeNull();
    act(() => { r.current.x.play('g8f6'); r.current.x.play('e4e5'); r.current.x.play('f6d5'); });
    expect(r.current.x.scratch?.moves.map((m) => m.san)).toEqual(['Nf6', 'e5', 'Nd5']);
    expect(lineText(r.current.x)).toBe('1. e4 1... Nf6 2. e5 Nd5');
    const { rep: shown, node } = r.current.x;
    const shipped = { ...shown, base: 'italian', nodes: { ...shown.nodes, [node.id]: { ...node, custom: undefined, comment: 'Ours' } } };
    expect(lineText({ ...r.current.x, rep: shipped })).toBe('1. e4 1... Nf6 2. e5 Nd5');
    act(() => void r.current.x.move('prev'));
    act(() => r.current.x.play('f6g8'));
    expect(r.current.x.scratch?.moves.map((m) => m.san)).toEqual(['Nf6', 'e5', 'Ng8']);
    expect(path(r)).toBe('e4');
  });

  it('keeps the line while looking elsewhere and drops it on discard', () => {
    const rep = smallRepertoire();
    const r = start(rep);
    act(() => r.current.x.play('c2c4'));
    act(() => r.current.x.go(idOf(rep, 'd4')));
    expect(r.current.x.scratchMove).toBeNull();
    expect(r.current.x.scratch?.moves).toHaveLength(1);
    act(() => r.current.x.seekScratch(1));
    expect(r.current.x.scratchMove?.san).toBe('c4');
    act(() => r.current.x.discard());
    expect(r.current.x.scratch).toBeNull();
    expect(stored()).toBe(rep);
  });

  it('saves a new line with its drawings and undoes it', () => {
    const rep = smallRepertoire();
    const r = start(rep);
    act(() => { r.current.x.play('c2c4'); r.current.x.play('g7g6'); });
    act(() => r.current.x.draw({ arrows: [{ from: 'f8', to: 'g7', tone: 'user' }], marks: [] }));
    act(() => r.current.x.save());
    expect(path(r)).toBe('c4 g6');
    expect(r.current.x.scratch).toBeNull();
    expect(r.current.x.userShapes.arrows).toEqual([{ from: 'f8', to: 'g7', tone: 'user' }]);
    act(() => r.current.x.undo());
    expect(stored()).toBe(rep);
    expect(path(r)).toBe('');
  });

  it('plays a move from the address, and the refutation when it is a known mistake', async () => {
    const rep = smallRepertoire();
    const at = idOf(rep, 'e4 d6 d4');
    const r = start(rep, `?node=${at}&try=e7e5`);
    expect(r.current.x.scratch?.mistake?.san).toBe('e5');
    expect(r.current.x.scratchMove?.san).toBe('e5');
    await waitFor(() => expect(r.current.x.scratchMove?.san).toBe('dxe5'), { timeout: 2000 });
    await waitFor(() => expect(r.current.search).toBe(`?node=${at}`));
    expect(start(rep, `?node=${at}&try=g8f6`).current.x.scratch).toBeNull();
    expect(start(rep, `?node=${at}&try=a1a8`).current.x.node.id).toBe(at);
  });
});

describe('two answers to one position', () => {
  const clash = () => {
    const r = start(smallRepertoire());
    act(() => { r.current.x.play('e2e4'); r.current.x.play('e7e5'); });
    act(() => r.current.x.save());
    return r;
  };
  const answers = () => stored().nodes[idOf(stored(), 'e4')]!.children.map((c) => stored().nodes[c]!.san);

  it('asks before saving, and keeps both in order', () => {
    const r = clash();
    expect(r.current.x.clashes?.[0]?.held.map((n) => n.san)).toEqual(['d6']);
    expect(answers()).toEqual(['d6']);
    act(() => r.current.x.save('both'));
    expect(answers()).toEqual(['d6', 'e5']);
  });

  it('can put the new move first', () => {
    const r = clash();
    act(() => r.current.x.save('main'));
    expect(answers()).toEqual(['e5', 'd6']);
    expect(path(r)).toBe('e4 e5');
  });

  it("does not ask about the opponent's moves", () => {
    const r = start(smallRepertoire());
    act(() => r.current.x.play('c2c4'));
    act(() => r.current.x.save());
    expect(r.current.x.clashes).toBeNull();
    expect(path(r)).toBe('c4');
  });
});

it('keeps the arrows that came with a move when the user draws', () => {
  const rep = smallRepertoire();
  const id = idOf(rep, 'e4 d6');
  const r = start(rep, `?node=${id}`);
  act(() => r.current.x.draw({ arrows: [{ from: 'c7', to: 'c5', tone: 'user' }], marks: [] }));
  expect(stored().nodes[id]!.shapes!.arrows.map((a) => a.tone)).toEqual(['plan', 'user']);
  act(() => r.current.x.draw({ arrows: [], marks: [{ square: 'e5', tone: 'user' }] }));
  expect(stored().nodes[id]!.shapes).toEqual({ arrows: [{ from: 'g8', to: 'f6', tone: 'plan' }], marks: [{ square: 'e5', tone: 'user' }] });
});
