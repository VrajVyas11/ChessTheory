import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const TOKEN = 'lip_not_a_real_one';
const FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const lichess = vi.fn<typeof fetch>();
let GET: (request: Request) => Promise<Response>;

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv('LICHESS_TOKEN', TOKEN);
  vi.stubGlobal('fetch', lichess);
  lichess.mockReset().mockImplementation(async () => Response.json({ white: 3, draws: 2, black: 1, moves: [{ uci: 'e2e4', san: 'e4', white: 3, draws: 2, black: 1, game: { id: 'x' } }], opening: null, extra: TOKEN }, { headers: { 'set-cookie': 'a=b', 'x-token': TOKEN } }));
  ({ GET } = await import('../../api/explorer'));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const ask = (query: Record<string, string> | string, headers?: Record<string, string>) => GET(new Request(`https://site.example/api/explorer?${new URLSearchParams(query)}`, { headers }));

describe('api/explorer', () => {
  it('sends the token to Lichess only, and gives back nothing but the numbers', async () => {
    const res = await ask({ source: 'club', fen: FEN }, { 'sec-fetch-site': 'same-origin', cookie: 'secret=1' });
    const [url, init] = lichess.mock.calls[0]!;
    expect(new URL(String(url)).origin).toBe('https://explorer.lichess.ovh');
    expect(new URL(String(url)).searchParams.get('fen')).toBe(`${FEN} 0 1`);
    expect(init).toMatchObject({ redirect: 'manual', headers: { Authorization: `Bearer ${TOKEN}` } });
    expect(JSON.stringify(init)).not.toContain('secret');
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({ white: 3, draws: 2, black: 1, moves: [{ uci: 'e2e4', san: 'e4', white: 3, draws: 2, black: 1 }], opening: null });
    expect(body + JSON.stringify([...res.headers])).not.toContain(TOKEN);
    expect(res.headers.get('vercel-cdn-cache-control')).toContain('s-maxage');
  });

  it('refuses everything that is not one position in one known database', async () => {
    const good = { source: 'club', fen: FEN };
    const bad = [{}, { ...good, source: 'player' }, { ...good, source: 'https://evil.example' }, { ...good, source: '../account' }, { ...good, source: 'constructor' }, { ...good, x: '1' }, { source: 'club' },
      ...[`${FEN} 0 1`, `${FEN}&player=x`, `${FEN}\r\nHost: x`, '8/8/8/8/8/8/8/8 w - -', FEN.replace('8/8', '9/8'), FEN.replace('pppppppp', 'ppppppppp'), FEN.replace('KQkq', ''), FEN.replace('w', 'x'), 'k'.repeat(5000)].map((fen) => ({ ...good, fen }))];
    for (const query of bad) expect((await ask(query as Record<string, string>)).status, JSON.stringify(query).slice(0, 120)).toBe(400);
    expect((await ask(`source=club&source=club&fen=${encodeURIComponent(FEN)}`)).status).toBe(400);
    expect(lichess).not.toHaveBeenCalled();
    for (const fen of [FEN, '4k3/8/8/8/8/8/8/4K3 b - -', 'rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b Kq e3']) expect((await ask({ source: 'masters', fen })).status).toBe(200);
  });

  it('is not open to other websites', async () => {
    for (const site of ['cross-site', 'same-site']) expect((await ask({ source: 'club', fen: FEN }, { 'sec-fetch-site': site })).status).toBe(403);
    expect(lichess).not.toHaveBeenCalled();
  });

  it('leaves Lichess alone for a minute when asked to, and never stores an error', async () => {
    vi.useFakeTimers();
    lichess.mockResolvedValueOnce(new Response(TOKEN, { status: 429 }));
    expect((await ask({ source: 'club', fen: FEN })).status).toBe(429);
    const second = await ask({ source: 'strong', fen: FEN });
    expect([second.status, second.headers.get('cache-control')]).toEqual([429, 'no-store']);
    expect(lichess).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(61_000);
    expect((await ask({ source: 'club', fen: FEN })).status).toBe(200);
  });

  it('says nothing about the reason when Lichess fails', async () => {
    lichess.mockRejectedValueOnce(new Error(`failed with ${TOKEN}`));
    lichess.mockResolvedValueOnce(new Response(TOKEN, { status: 500 }));
    lichess.mockResolvedValueOnce(new Response(TOKEN, { status: 401 }));
    for (const status of [502, 502, 401]) {
      const res = await ask({ source: 'club', fen: FEN });
      expect(res.status).toBe(status);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.text()).not.toContain(TOKEN);
    }
  });
});

describe('what gets published', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : [`${dir}/${f.name}`]));

  it('has no token in it, and no browser code that reads one', () => {
    const texts = [...files('src'), ...files('public'), ...files('api'), ...files('functions'), 'wrangler.jsonc', 'index.html', 'vercel.json', '.env.example'].filter((f) => /\.(ts|tsx|js|json|html|css|example)$/.test(f) && !f.includes('.test.'));
    for (const f of texts) {
      const body = readFileSync(f, 'utf8');
      expect(/lip_[A-Za-z0-9]{8,}/.test(body), f).toBe(false);
      if (f.startsWith('src/')) expect(/LICHESS_TOKEN|import\.meta\.env\.VITE_/.test(body), f).toBe(false);
    }
    expect(readFileSync('.gitignore', 'utf8')).toMatch(/^\.env\*$/m);
  });

  it('forbids inline scripts, and has none', () => {
    const { headers } = JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] };
    const policy = headers[0]!.headers.find((h) => h.key === 'Content-Security-Policy')!.value;
    expect(policy).not.toMatch(/unsafe-inline|'unsafe-eval'|\*/);
    const html = readFileSync('index.html', 'utf8');
    expect(html).not.toMatch(/<script(?![^>]*\ssrc=)|<style|\son\w+=|\sstyle=/);
  });
});
