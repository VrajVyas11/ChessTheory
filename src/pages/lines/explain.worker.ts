import { explainMove } from '@/domain/explain';

// Finding what a move does plays through many exchanges, long enough to hold up the mouse. It is done here instead.
addEventListener('message', ({ data }: MessageEvent<{ key: string; fen: string; uci: string }>) =>
  postMessage({ key: data.key, shapes: explainMove(data.fen, data.uci)?.shapes ?? null }));
