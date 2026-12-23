const SITES: Record<string, string> = { 'chess.com': 'Chess.com', 'lichess.org': 'Lichess' };

/** Where a game can be opened. Addresses come from files other people made, so only real ones of the two sites count. */
export function gameLink(url: string): { site: string; href: string } | null {
  if (!URL.canParse(url)) return null;
  const { protocol, hostname, username, port, href } = new URL(url);
  const site = SITES[hostname.replace(/^www\./, '')];
  return protocol === 'https:' && site && !username && !port ? { site, href } : null;
}
