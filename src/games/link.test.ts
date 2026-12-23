import { expect, it } from 'vitest';
import { gameLink } from './link';

it('links only to games on the two sites', () => {
  expect(gameLink('https://www.chess.com/game/live/123')).toEqual({ site: 'Chess.com', href: 'https://www.chess.com/game/live/123' });
  expect(gameLink('https://lichess.org/abcdefgh')).toEqual({ site: 'Lichess', href: 'https://lichess.org/abcdefgh' });
  for (const bad of ['', '?', 'javascript:alert(1)//chess.com', 'https://evil.example/chess.com', 'https://chess.com.evil.example/x', 'https://chess.com@evil.example/', 'https://me@lichess.org/x',
    'http://lichess.org/abcdefgh', 'https://lichess.org:8443/x', 'data:text/html,lichess.org', 'https://evil-lichess.org/x']) expect(gameLink(bad), bad).toBeNull();
});
