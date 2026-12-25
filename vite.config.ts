import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { loadEnv, type Connect, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { GET as explorer } from './api/explorer.ts';

/** Runs the Vercel Function in the dev and preview server, so both behave like the deployed site. */
function api(): Plugin {
  const serve = (middlewares: Connect.Server) => void middlewares.use('/api/explorer', async (req, res) => {
    const headers = new Headers();
    if (typeof req.headers['sec-fetch-site'] === 'string') headers.set('sec-fetch-site', req.headers['sec-fetch-site']);
    const answer = req.method === 'GET'
      ? await explorer(new Request(new URL(req.originalUrl ?? '/', 'http://localhost'), { headers })) : new Response(null, { status: 405 });
    res.writeHead(answer.status, Object.fromEntries(answer.headers)).end(await answer.text());
  });
  return { name: 'api', configureServer: (server) => serve(server.middlewares), configurePreviewServer: (server) => {
    serve(server.middlewares);
    // The same as the rewrite in vercel.json, which leaves addresses with a file of their own alone.
    server.middlewares.use((req, _res, next) => {
      const { pathname } = new URL(req.url ?? '/', 'http://localhost');
      if (/^\/(learn|lines|explore|board|practice|train|test|repertoire|spar|puzzles|endgames|model|games|insights|library|settings)(\/|$)/.test(pathname) && !existsSync(`dist${pathname}.html`)) req.url = '/app.html';
      next();
    });
  } };
}

/** As in vercel.json. The engine can only use several processor cores with these. */
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };

export default defineConfig(({ mode, isSsrBuild }) => {
  // For the function above only. Vite puts nothing in the browser files unless its name starts with VITE_.
  process.env.LICHESS_TOKEN ??= loadEnv(mode, process.cwd(), 'LICHESS_').LICHESS_TOKEN ?? '';
  return {
    plugins: [react(), api()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    // Libraries change rarely, so a new version of the app leaves them in the browser's cache.
    build: isSsrBuild ? {} : { manifest: true, rolldownOptions: { output: {
      // The openings and puzzles get a folder of their own, so that the firewall can limit how fast somebody fetches them.
      chunkFileNames: (chunk) => (/[\\/]src[\\/](content[\\/]openings|puzzles|modelgames[\\/]data)[\\/][^\\/]+\.json$/.test(chunk.facadeModuleId ?? '') ? 'assets/book/[hash].js' : 'assets/[name]-[hash].js'),
      codeSplitting: { groups: [
      { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler|zustand)[\\/]/ },
      { name: 'data', test: /node_modules[\\/](dexie|chess\.js|ts-fsrs)[\\/]/ },
    ] } } } },
    server: { port: 5180, strictPort: true, headers },
    preview: { port: 5181, headers },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      css: { modules: { classNameStrategy: 'non-scoped' } },
      // Tests must never see the real one.
      env: { LICHESS_TOKEN: '' },
    },
  };
});
