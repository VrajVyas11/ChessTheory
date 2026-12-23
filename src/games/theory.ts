import { bookKey, openingKeys } from './replay';

/** Opening names and moves from the public domain list at github.com/lichess-org/chess-openings, as "eco|name|moves". */
interface Theory { known: Set<string>; names: Map<string, { eco: string; name: string }> }
let theory: Promise<Theory> | null = null;

/** Lets the page draw between two pieces of work. Browsers slow timers down in hidden tabs, but not messages. */
export const breathe = (): Promise<void> => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(0);
});

export const loadTheory = (): Promise<Theory> => (theory ??= build());
async function build(): Promise<Theory> {
  const rows = (await import('./theory.json')).default as string[];
  const known = new Set<string>();
  const names: Theory['names'] = new Map();
  let since = performance.now();
  for (const row of rows) {
    const [eco, name, moves] = row.split('|') as [string, string, string];
    const keys = openingKeys(moves.match(/.{4}/g)!, 99);
    keys.forEach((k) => known.add(k));
    names.set(keys.at(-1)!, { eco, name });
    if (performance.now() - since > 10) { await breathe(); since = performance.now(); }
  }
  return { known, names };
}

/** How many of the game's first moves are known theory or in `own`, and the last opening named on the way. */
export async function openingOf(ucis: readonly string[], own: ReadonlySet<string> = new Set()): Promise<{ plies: number; opening: { eco: string; name: string } | null }> {
  const { known, names } = await loadTheory();
  const keys = openingKeys(ucis, 60);
  let plies = 0;
  while (plies + 1 < keys.length && (known.has(keys[plies + 1]!) || own.has(keys[plies + 1]!))) plies++;
  const named = keys.slice(0, plies + 1).findLast((k) => names.has(k));
  return { plies, opening: named ? names.get(named)! : null };
}

/** Every position of the user's repertoires. */
export const ownPositions = (repertoires: { nodes: Record<string, { fen: string }> }[]): Set<string> =>
  new Set(repertoires.flatMap((r) => Object.values(r.nodes).map((n) => bookKey(n.fen))));
