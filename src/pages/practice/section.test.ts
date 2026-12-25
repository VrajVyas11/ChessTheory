import { expect, it } from 'vitest';
import { backFrom, sectionOf } from './section';

it('keeps a session in the section it was started from', () => {
  const section = (search: string) => sectionOf('/train', search);
  expect(section('?mode=learn')).toBe('/');
  expect(section('?mode=learn&chapter=pirc-150')).toBe('/learn');
  expect(section('?mode=line&line=x')).toBe('/learn');
  expect(section('?mode=learn&from=practice')).toBe('/practice');
  expect(section('?mode=line&line=x&from=explore')).toBe('/explore');
  expect(section('?mode=review')).toBe('/practice');
  expect(['/', '/lines', '/learn/pirc-150', '/spar'].map((p) => sectionOf(p, ''))).toEqual(['/', '/learn', '/learn', '/practice']);
  expect(section('?mode=learn&node=x&from=repertoire')).toBe('/learn');
  expect(backFrom(new URLSearchParams('mode=learn&node=x&from=repertoire')).to).toBe('/repertoire?node=x');
  expect(['/repertoire', '/test'].map((p) => sectionOf(p, ''))).toEqual(['/learn', '/practice']);
  expect(backFrom(new URLSearchParams('chapter=a&mode=test')).to).toBe('/learn/a');
});
