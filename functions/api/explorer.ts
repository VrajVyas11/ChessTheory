/** The same function as on Vercel, for Cloudflare Pages. LICHESS_TOKEN is a secret of the Pages project. */
import { answer, fromElsewhere } from '../../api/explorer';

interface Context { request: Request; env: { LICHESS_TOKEN?: string }; waitUntil: (work: Promise<unknown>) => void }
const WEEK = 604_800;

export async function onRequestGet({ request, env, waitUntil }: Context): Promise<Response> {
  if (fromElsewhere(request)) return answer(request, env.LICHESS_TOKEN);
  // The numbers change slowly, so one visitor's answer serves everyone for a week.
  const cache = (caches as unknown as { default: Cache }).default;
  const held = await cache.match(request.url);
  const found = held ?? await answer(request, env.LICHESS_TOKEN);
  const reply = new Response(found.body, found);
  reply.headers.delete('Vercel-CDN-Cache-Control');
  if (!found.ok) return reply;
  if (!held) {
    const copy = reply.clone();
    copy.headers.set('Cache-Control', `public, s-maxage=${WEEK}`);
    waitUntil(cache.put(request.url, copy));
  }
  reply.headers.set('Cache-Control', 'public, max-age=3600');
  return reply;
}
