import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

/** Browsers limit how often an address may change, so it follows once the arrow keys rest. */
const URL_MS = 150;

/** The chosen move, kept in the address as `?node=`. Without one it is the first position. */
export function usePlace(rootId: string): [string, (nodeId: string) => void] {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const asked = params.get('node') ?? rootId;
  const [at, setAt] = useState(asked);
  const [seen, setSeen] = useState(location);
  // A link or the back button leads somewhere else. Our own changes only follow what is chosen already.
  if (seen !== location) {
    setSeen(location);
    if (!location.state?.chosen) setAt(asked);
  }
  useEffect(() => {
    if (at === asked) return;
    const next = new URLSearchParams(params);
    if (at === rootId) next.delete('node'); else next.set('node', at);
    const wait = setTimeout(() => navigate({ search: next.toString() }, { replace: true, state: { chosen: true } }), URL_MS);
    return () => clearTimeout(wait);
  }, [at, asked, params, rootId, navigate]);
  return [at, useCallback((nodeId: string) => setAt(nodeId), [])];
}
