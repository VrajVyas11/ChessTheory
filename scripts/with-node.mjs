// Runs a tool with Node 22 or newer. If the terminal uses an older Node, this finds a newer one
// installed by nvm-windows and uses it for this command only; the global version is not changed.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN = 22;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [tool, ...args] = process.argv.slice(2);

function findNode() {
  if (Number(process.versions.node.split('.')[0]) >= MIN) return process.execPath;
  const homes = [process.env.NVM_HOME, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'nvm'), process.env.APPDATA && join(process.env.APPDATA, 'nvm')];
  const found = homes
    .filter((h) => h && existsSync(h))
    .flatMap((h) => readdirSync(h).map((d) => ({ major: Number(/^v?(\d+)\./.exec(d)?.[1] ?? 0), exe: join(h, d, 'node.exe') })))
    .filter((n) => n.major >= MIN && existsSync(n.exe))
    .sort((a, b) => b.major - a.major);
  if (found[0]) return found[0].exe;
  console.error(`This project needs Node ${MIN} or newer; this terminal has ${process.version}.\nInstall one with: nvm install 24`);
  process.exit(1);
}

// A tool from node_modules, or a script of this project given by its path.
function findScript() {
  if (tool.endsWith('.mjs')) return join(root, tool);
  const pkg = { tsc: 'typescript', playwright: '@playwright/test' }[tool] ?? tool;
  const { bin } = JSON.parse(readFileSync(join(root, 'node_modules', pkg, 'package.json'), 'utf8'));
  return join(root, 'node_modules', pkg, typeof bin === 'string' ? bin : bin[tool]);
}
const script = findScript();
const node = findNode();
// Tools that start "node" themselves must get the same version.
const env = { ...process.env };
const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
env[pathKey] = `${dirname(node)}${delimiter}${env[pathKey]}`;
const child = spawn(node, [script, ...args], { stdio: 'inherit', cwd: root, env });
child.on('exit', (code) => process.exit(code ?? 1));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
