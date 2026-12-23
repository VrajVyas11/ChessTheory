// Stockfish (GPL-3.0) is served as separate worker files, not as part of the app bundle. src/analysis/build.ts chooses one.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules', 'stockfish');
const to = join(root, 'public', 'engine');
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
const copy = (name, as) => copyFileSync(join(from, 'bin', name), join(to, as));
for (const kind of ['lite', 'lite-single']) for (const ext of ['js', 'wasm']) copy(`stockfish-19-${kind}.${ext}`, `${kind}.${ext}`);

// The full engine is about 95 MB. Hosts limit the size of one file, so it is served in parts.
const PART = 16 * 1024 * 1024;
copy('stockfish-19.js', 'full.js');
const wasm = readFileSync(join(from, 'bin', 'stockfish-19.wasm'));
const parts = [];
for (let at = 0; at < wasm.length; at += PART) {
  parts.push(`full-19.0.2-${parts.length + 1}.bin`);
  writeFileSync(join(to, parts.at(-1)), wasm.subarray(at, at + PART));
}
writeFileSync(join(to, 'full.json'), JSON.stringify({ size: wasm.length, parts }));
// Its licence has to travel with it.
copyFileSync(join(from, 'Copying.txt'), join(to, 'COPYING.txt'));
