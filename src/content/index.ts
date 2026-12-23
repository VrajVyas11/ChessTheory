import { START_FEN } from '@/domain/chess';
import type { Chapter, Color, Level, Mistake, OpeningInfo, RepNode, Repertoire, Shapes } from '@/domain/types';
import catalogue from './catalogue.json';

/** An opening that ships with the app, as the Openings page shows it. Its moves are loaded only when it is used. */
export interface ShippedOpening {
  id: string; color: Color; name: string; tagline: string; about: string; style: string;
  /** The moves that define it, and the position and last move they lead to. */
  moves: string[]; fen: string; last: string;
  chapters: number; lines: number;
}
export const CATALOGUE = catalogue as ShippedOpening[];

/** The opening a new visitor starts with. */
export const BUNDLED_ID = 'black-pirc-kid';
export const isShipped = (id: string): boolean => CATALOGUE.some((o) => o.id === id);

/** Compact form written by the builders in tools/content. Parents always come before their children. */
export interface PackedNode {
  id: string; p: number; s: string; u: string; f: string; l: Level;
  c?: string; sh?: Shapes; n?: number[]; g?: number; r?: number; cp?: number; pv?: string[]; m?: Mistake[]; a?: string[]; t?: string;
}
export interface PackedRepertoire {
  version: number; id: string; color: Color; name: string; description: string; root: { cp?: number; g?: number };
  openings: OpeningInfo[]; chapters: Chapter[]; nodes: PackedNode[];
}

export function unpack(data: PackedRepertoire): Repertoire {
  const root: RepNode = { id: 'root', parentId: null, san: '', uci: '', fen: START_FEN, ply: 0, children: [], level: 1, games: data.root.g, cp: data.root.cp };
  const list: RepNode[] = [root];
  const nodes: Record<string, RepNode> = { root };
  for (const d of data.nodes) {
    const parent = list[d.p]!;
    const node: RepNode = {
      id: d.id, parentId: parent.id, san: d.s, uci: d.u, fen: d.f, ply: parent.ply + 1, children: [], level: d.l,
      comment: d.c, shapes: d.sh, nags: d.n, games: d.g, share: d.r, cp: d.cp, pv: d.pv, mistakes: d.m, alts: d.a, transposesTo: d.t,
    };
    parent.children.push(node.id);
    list.push(node);
    nodes[node.id] = node;
  }
  return {
    id: data.id, name: data.name, color: data.color, source: 'bundled', description: data.description, rootId: 'root',
    nodes, chapters: data.chapters, openings: data.openings, contentVersion: data.version, createdAt: 0, updatedAt: 0,
  };
}

const files = import.meta.glob<{ default: unknown }>('./openings/*.json');
const loading = new Map<string, Promise<Repertoire>>();
const loaded = new Map<string, Repertoire>();

/** The opening, if it has been loaded before. */
export const peekShipped = (id: string): Repertoire | undefined => loaded.get(id);

export function loadShipped(id: string): Promise<Repertoire> {
  const held = loading.get(id);
  if (held) return held;
  const load = files[`./openings/${id}.json`];
  if (!load) return Promise.reject(new Error(`There is no opening called ${id}`));
  const made = load().then((m) => unpack(m.default as PackedRepertoire));
  loading.set(id, made);
  // Offline the first time? Then the next try has to load again.
  made.then((rep) => loaded.set(id, rep), () => loading.delete(id));
  return made;
}
