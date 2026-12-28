import { create } from 'zustand';
import { db } from '@/store/db';
import { soundAccount, soundGame, soundReview } from './backup';
import { createPool, type Evaluation, type Evaluator } from './evaluator';
import { newProgress, reviewGame, workFor, type Progress } from './review';
import { flip, flipReview } from './replay';
import { fetchChesscom, findChesscom } from './sites/chesscom';
import { inTurn, SiteError, type Ask } from './sites/http';
import { fetchLichess, findLichess } from './sites/lichess';
import { openingOf, ownPositions } from './theory';
import { SITE_NAME, type Account, type Game, type GamesState, type Site } from './types';

const DEFAULT_IMPORT = 100;
const DEFAULT_REVIEWS = 20;
/** Most games one later sync brings in. */
const SYNC_LIMIT = 1000;
/** A game can turn up late: Lichess lists games by when they started, and Chess.com publishes them with a delay. So look back a little. */
const OVERLAP_MS = 3 * 24 * 3600 * 1000;

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
const ownedBy = (site: Site, username: string) => (g: Game): boolean => !g.foreign && g.site === site && same(g.me.name, username);
const newestFirst = (list: Game[]): Game[] => list.sort((a, b) => b.playedAt - a.playedAt || (a.id < b.id ? 1 : -1));
const without = (reviews: GamesState['reviews'], ids: Set<string>) => Object.fromEntries(Object.entries(reviews).filter(([id]) => !ids.has(id)));
const messageOf = (e: unknown, fallback: string): string => (e instanceof Error && e.message ? e.message : fallback);

const IDLE: GamesState['analysis'] = { running: false, done: 0, total: 0, gameId: null };
let loading: Promise<void> | null = null;
let importing: AbortController | null = null;
/** When this page last looked for new games by itself. */
let lookedAt = 0;
const LOOK_EVERY = 2 * 60 * 1000;
let reviewing: AbortController | null = null;
let queue: string[] = [];
let starting: Promise<void> | null = null;
/** Games already done before a reload, so that the count goes on instead of starting over. */
let doneBefore = 0;
/** Carrying on after a reload, which the user didn't ask for just now. */
let resuming = false;
/** What a stopped review had already looked at, and whether it was a fast one. */
const started = new Map<string, { progress: Progress; fast?: boolean }>();

/** The waiting games and the half-finished one, kept so that a reload can carry on. */
const KEPT = 'chess-theory:review';
interface Kept { waiting: string[]; total: number; looks?: { fast?: boolean; scan: [number, Evaluation[]][]; main: [number, Evaluation[]][]; check: [number, Evaluation[]][] } }
function readKept(): Kept | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Kept | null;
    return Array.isArray(kept?.waiting) && kept.waiting.length ? kept : null;
  } catch { return null; }
}
function keep(kept: Kept | null) {
  try {
    if (kept) localStorage.setItem(KEPT, JSON.stringify(kept));
    else localStorage.removeItem(KEPT);
  } catch { /* Without storage a reload starts the review again. */ }
}
const KEEP_MS = 2000;

/** Only one tab reviews at a time. False when another one is at it. */
async function alone(work: () => Promise<void>): Promise<boolean> {
  if (!navigator.locks) { await work(); return true; }
  return navigator.locks.request('chess-theory:review', { ifAvailable: true }, async (lock) => { if (lock) await work(); return !!lock; });
}
/** Tells the other tabs which game has just been reviewed. */
const news = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('chess-theory:reviews');
/** Engine speed in nodes a millisecond, measured on this computer and remembered for the next visit. */
const SPEED = 'chess-theory:review-speed';
const TYPICAL = 400;
const lastSpeed = (() => { try { return Number(localStorage.getItem(SPEED)) || TYPICAL; } catch { return TYPICAL; } })();
let speed = 0;
/** How long reviewing these games will take, in seconds. */
export const reviewSeconds = (games: Game[], fast: boolean): number =>
  games.reduce((sum, g) => sum + workFor(g.ucis.length, fast), 0) / (speed || lastSpeed) / 1000;

export const useGames = create<GamesState>()((set, get) => {
  news?.addEventListener('message', ({ data }) => {
    void Promise.all([db.gameReviews.get(String(data)), db.games.get(String(data))]).then(([review, game]) => {
      if (!review || !game || !get().ready) return;
      set((s) => ({ reviews: { ...s.reviews, [game.id]: review }, games: newestFirst([...s.games.filter((g) => g.id !== game.id), game]) }));
    }, () => undefined);
  });
  // In Node, which runs the tests, an open channel would keep the process alive.
  (news as unknown as { unref?: () => void } | null)?.unref?.();

  /** Takes games out of the queue. If one of them was being reviewed, the rest carries on once the returned function is called. */
  function drop(gone: Set<string>): () => void {
    const { analysis } = get();
    gone.forEach((id) => started.delete(id));
    if (!reviewing || !queue.some((id) => gone.has(id))) return () => undefined;
    const rest = queue.filter((id) => !gone.has(id));
    if (!analysis.gameId || !gone.has(analysis.gameId)) {
      queue = rest;
      set({ waiting: [...rest], analysis: { ...analysis, total: analysis.done + rest.length } });
      keep(rest.length ? { waiting: rest, total: get().analysis.total } : null);
      return () => undefined;
    }
    get().stop();
    return () => {
      if (!rest.length) return;
      doneBefore = analysis.done;
      void get().analyse(rest);
    };
  }

  async function load() {
    try {
      const [accounts, games, reviews] = await Promise.all([db.accounts.toArray(), db.games.toArray(), db.gameReviews.toArray()]);
      if (get().ready) return;
      // A damaged record is left out, or it would stop every page that lists the games.
      set({ ready: true, accounts: accounts.filter(soundAccount), games: newestFirst(games.filter(soundGame)), reviews: Object.fromEntries(reviews.filter(soundReview).map((r) => [r.gameId, r])) });
      const kept = readKept();
      if (kept) {
        const { looks } = kept;
        if (looks) started.set(kept.waiting[0]!, { fast: looks.fast, progress: { scan: new Map(looks.scan), main: new Map(looks.main), check: new Map(looks.check) } });
        doneBefore = Math.max(0, (kept.total || 0) - kept.waiting.length);
        resuming = true;
        void get().analyse(kept.waiting);
      }
    } catch (e) {
      set({ ready: true, error: messageOf(e, 'This browser is not allowing storage, so your games can\'t be kept.') });
    }
  }

  /** Runs an import with the shared progress, waiting and error handling. */
  async function run(site: Site, username: string, job: (ask: Ask) => Promise<void>) {
    importing ??= new AbortController();
    const { signal } = importing;
    set({ sync: { site, username, found: 0 }, error: null });
    const onWait = (seconds: number) => set({
      error: seconds ? `${SITE_NAME[site]} asked us to slow down. Carrying on by itself in ${seconds} seconds.` : null,
    });
    try {
      await inTurn(site, () => job({ signal, onWait }));
      return true;
    } catch (e) {
      if (!signal.aborted) set({ error: messageOf(e, 'The import failed. Try again.') });
      return false;
    } finally {
      if (!signal.aborted) set({ sync: null });
    }
  }

  const accountOf = (site: Site, username: string) => get().accounts.find((a) => a.site === site && a.username === username);
  const held = (site: Site, username: string) => get().games.filter(ownedBy(site, username));

  async function keepGames(batch: Game[], ask: Ask) {
    ask.signal?.throwIfAborted();
    // A game that was only added to look at becomes the user's own once their account brings it in.
    const known = new Set(get().games.filter((g) => !g.foreign).map((g) => g.id));
    const fresh = batch.filter((g) => !known.has(g.id));
    if (!fresh.length) return 0;
    const ids = new Set(fresh.map((g) => g.id));
    const replaced = get().games.filter((g) => ids.has(g.id)).map((g) => g.id);
    await db.games.bulkPut(fresh);
    if (replaced.length) {
      await db.gameReviews.bulkDelete(replaced);
      set((s) => ({ games: s.games.filter((g) => !ids.has(g.id)), reviews: without(s.reviews, ids) }));
    }
    ask.signal?.throwIfAborted();
    set((s) => ({ games: newestFirst([...s.games, ...fresh]), sync: s.sync && { ...s.sync, found: s.sync.found + fresh.length } }));
    return fresh.length;
  }

  async function keepAccount(site: Site, username: string, ask: Ask, lastSync: number | null, completeTo = accountOf(site, username)?.completeTo) {
    ask.signal?.throwIfAborted();
    const account: Account = { site, username, lastSync, games: held(site, username).length, ...(completeTo && { completeTo }) };
    await db.accounts.put(account);
    set((s) => {
      const at = s.accounts.findIndex((a) => a.site === site && a.username === username);
      return { accounts: at < 0 ? [...s.accounts, account] : s.accounts.with(at, account) };
    });
  }

  /**
   * Brings in everything new, then older games until there are `target`. Games arrive newest first, so a sync that was cut short
   * leaves a gap behind the ones it got. Until one gets through, everything since the oldest game is looked at again.
   * The answer is the time up to which nothing is missing.
   */
  async function collect(site: Site, username: string, target: number, ask: Ask): Promise<number | undefined> {
    const begun = Date.now();
    const before = accountOf(site, username)?.completeTo;
    const mine = held(site, username);
    const [newest, first] = [mine[0]?.playedAt, mine.at(-1)?.playedAt];
    const since = newest === undefined || first === undefined ? Infinity : before ? Math.max(first, Math.min(newest, before) - OVERLAP_MS) : first;
    if (site === 'chesscom') {
      let room = SYNC_LIMIT;
      const known = new Set(mine.map((g) => g.id));
      const months = fetchChesscom(username, ask, ({ end }) => known.size < target || (end > since && room > 0),
        (id, playedAt) => !known.has(id) && (playedAt >= since ? room > 0 : known.size < target));
      for await (const batch of months) {
        const newer = batch.filter((g) => g.playedAt >= since).slice(0, room);
        const older = batch.filter((g) => g.playedAt < since).slice(0, Math.max(0, target - known.size - newer.length));
        room -= newer.length;
        [...newer, ...older].forEach((g) => known.add(g.id));
        await keepGames([...newer, ...older], ask);
      }
      return room > 0 ? begun : before;
    }
    let seen = 0;
    if (newest) for await (const batch of fetchLichess(username, ask, { max: SYNC_LIMIT, since })) {
      seen += batch.length;
      await keepGames(batch, ask);
    }
    const missing = target - held(site, username).length;
    const oldest = held(site, username).at(-1)?.playedAt;
    if (missing > 0) for await (const batch of fetchLichess(username, ask, { max: missing, until: oldest && oldest - 1 })) await keepGames(batch, ask);
    return seen < SYNC_LIMIT ? begun : before;
  }

  async function work(control: AbortController) {
    const evaluator: Evaluator = createPool();
    try {
      while (queue.length && !control.signal.aborted) {
        const id = queue[0]!;
        const game = get().games.find((g) => g.id === id);
        if (game) {
          set((s) => ({ analysis: { ...s.analysis, gameId: id }, waiting: [...queue] }));
          await reviewOne(game, evaluator, control.signal);
        }
        queue.shift();
        set((s) => ({ analysis: { ...s.analysis, done: s.analysis.done + 1 }, waiting: [...queue] }));
        keep(queue.length ? { waiting: queue, total: get().analysis.total } : null);
      }
    } catch (e) {
      if (!control.signal.aborted) set({ error: messageOf(e, 'The review stopped. Start it again to carry on.') });
    } finally {
      evaluator.close();
      if (reviewing === control) {
        reviewing = null;
        queue = [];
        keep(null);
        set({ analysis: IDLE, live: null, waiting: [] });
      }
    }
  }

  async function reviewOne(found: Game, evaluator: Evaluator, signal: AbortSignal) {
    let game = found;
    const { id } = game;
    const { useStore } = await import('@/store');
    signal.throwIfAborted();
    const fast = useStore.getState().settings.reviewDepth === 'fast';
    const before = started.get(id);
    // Only the first look is the same at both depths. A thorough review must not lean on a fast one.
    const progress: Progress = !before ? newProgress() : (before.fast ?? fast) === fast ? before.progress : { ...newProgress(), scan: before.progress.scan };
    started.set(id, { progress, fast });
    keep({ waiting: queue, total: get().analysis.total });
    const own = ownPositions(Object.values(useStore.getState().repertoires).filter((r) => game.foreign || r.color === game.color));
    const book = await openingOf(game.ucis, own);
    signal.throwIfAborted();
    if (!game.opening && book.opening) {
      game = { ...game, opening: book.opening };
      // An update, because the game may be removed at this moment and must not come back.
      await db.games.update(id, { opening: book.opening });
      set((s) => ({ games: s.games.map((g) => (g.id === id ? game : g)) }));
    }
    signal.throwIfAborted();
    let from = 0;
    let first = 0;
    let keptAt = performance.now();
    const review = await reviewGame(game, evaluator.evaluate, {
      signal, progress, fast, book: book.plies,
      onStep: ({ stage, at, evals, classes, done, total }) => {
        if (signal.aborted) return;
        const now = performance.now();
        // Counted from the first answer, because the engines have to load before it.
        if (!from) [from, first] = [now, done];
        else if (now - from > 800) speed = (done - first) / (now - from);
        const left = speed ? (total - done) / speed / 1000 : null;
        const others = queue.slice(1).reduce((sum, other) => sum + (get().games.find((g) => g.id === other)?.ucis.length ?? 0) + 1, 0);
        set({ live: {
          gameId: id, stage, at, evals, classes, plies: game.ucis.length, share: Math.min(0.99, done / total), secondsLeft: left,
          secondsLeftAll: left === null ? null : left + (others * (total / (game.ucis.length + 1))) / speed / 1000,
        } });
        if (now - keptAt > KEEP_MS) {
          keptAt = now;
          keep({ waiting: queue, total: get().analysis.total, looks: { fast, scan: [...progress.scan], main: [...progress.main], check: [...progress.check] } });
        }
      },
    });
    signal.throwIfAborted();
    await db.gameReviews.put(review);
    signal.throwIfAborted();
    started.delete(id);
    try { if (speed) localStorage.setItem(SPEED, String(Math.round(speed))); } catch { /* Measured again next time. */ }
    set((s) => ({ reviews: { ...s.reviews, [id]: review }, live: null }));
    news?.postMessage(id);
  }

  return {
    ready: false, accounts: [], games: [], reviews: {}, sync: null, error: null, analysis: IDLE, live: null, waiting: [],

    hydrate: () => (loading ??= load()),

    async addAccount(site, typed, max = DEFAULT_IMPORT) {
      await get().hydrate();
      await run(site, typed.trim(), async (ask) => {
        const username = await (site === 'chesscom' ? findChesscom : findLichess)(typed, ask);
        const known = get().accounts.find((a) => a.site === site && same(a.username, username));
        const name = known?.username ?? username;
        set({ sync: { site, username: name, found: 0 } });
        await keepAccount(site, name, ask, known?.lastSync ?? null);
        let completeTo: number | undefined;
        try {
          completeTo = await collect(site, name, max, ask);
        } catch (e) {
          if (!ask.signal?.aborted) await keepAccount(site, name, ask, known?.lastSync ?? null);
          throw e;
        }
        await keepAccount(site, name, ask, Date.now(), completeTo);
        if (!held(site, name).length) throw new SiteError(`${name} has no games of standard chess on ${SITE_NAME[site]} yet. The account is saved, so you can sync after your next game.`);
      });
    },

    async removeAccount(site, username) {
      importing?.abort();
      importing = null;
      set({ sync: null });
      await get().hydrate();
      const gone = new Set(held(site, username).map((g) => g.id));
      const names = get().accounts.filter((a) => a.site === site && same(a.username, username)).map((a) => a.username);
      const carryOn = drop(gone);
      try {
        await db.transaction('rw', db.accounts, db.games, db.gameReviews, async () => {
          await db.accounts.bulkDelete(names.map((n) => [site, n]));
          await db.games.bulkDelete([...gone]);
          await db.gameReviews.bulkDelete([...gone]);
        });
      } catch (e) {
        set({ error: messageOf(e, 'The account could not be removed.') });
        carryOn();
        return;
      }
      set((s) => ({
        error: null,
        accounts: s.accounts.filter((a) => a.site !== site || !names.includes(a.username)),
        games: s.games.filter((g) => !gone.has(g.id)),
        reviews: without(s.reviews, gone),
      }));
      carryOn();
    },

    async syncAll() {
      await get().hydrate();
      if (get().sync) return;
      const failed: string[] = [];
      for (const { site, username } of get().accounts) {
        const ok = await run(site, username, async (ask) => {
          const completeTo = await collect(site, username, held(site, username).length ? 0 : DEFAULT_IMPORT, ask);
          await keepAccount(site, username, ask, Date.now(), completeTo);
        });
        if (!ok && get().error) failed.push(get().error!);
        if (!importing) return;
      }
      // A later account that went well must not hide an earlier problem.
      if (failed.length) set({ error: [...new Set(failed)].join(' ') });
    },

    async freshen() {
      await get().hydrate();
      const now = Date.now();
      if (get().sync || !navigator.onLine || now - lookedAt < LOOK_EVERY || !get().accounts.some((a) => now - (a.lastSync ?? 0) > LOOK_EVERY)) return;
      lookedAt = now;
      await get().syncAll();
    },

    async analyse(ids, limit = DEFAULT_REVIEWS) {
      await get().hydrate();
      const { games, reviews } = get();
      const wanted = ids ?? games.filter((g) => !g.foreign && !reviews[g.id]).slice(0, limit).map((g) => g.id);
      const fresh = wanted.filter((id) => !queue.includes(id) && games.some((g) => g.id === id));
      if (!fresh.length) return;
      queue.push(...fresh);
      if (reviewing) {
        set((s) => ({ analysis: { ...s.analysis, total: s.analysis.total + fresh.length }, waiting: [...queue] }));
        keep({ waiting: queue, total: get().analysis.total });
        return;
      }
      const control = (reviewing = new AbortController());
      const previous = starting;
      const quiet = resuming;
      resuming = false;
      set({ error: null, live: null, analysis: { running: true, done: doneBefore, total: doneBefore + queue.length, gameId: null }, waiting: [...queue] });
      doneBefore = 0;
      starting = (async () => {
        await previous; // a stopped review first has to let go of its engines
        if (control.signal.aborted || await alone(() => work(control)) || reviewing !== control) return;
        reviewing = null;
        queue = [];
        set({ analysis: IDLE, waiting: [], error: quiet ? null : 'Another tab of this app is reviewing games. Wait for it or close it, then start again.' });
      })();
      await starting;
    },

    stop() {
      const control = reviewing;
      reviewing = null;
      queue = [];
      keep(null);
      set({ analysis: IDLE, live: null, waiting: [] });
      control?.abort();
    },

    async addGames(list) {
      await get().hydrate();
      const known = new Map(get().games.map((g) => [g.id, g]));
      const fresh = list.filter((g) => !known.has(g.id)).map((g) => ({ ...g, foreign: true }));
      // A game that is here already, but asked for from the other side.
      const turned = list.flatMap((g) => { const old = known.get(g.id); return old?.foreign && old.color !== g.color ? [flip(old)] : []; });
      const { reviews } = get();
      const turnedReviews = turned.flatMap((g) => (reviews[g.id]?.theirs ? [flipReview(reviews[g.id]!)] : []));
      if (!fresh.length && !turned.length) return;
      try {
        await db.transaction('rw', db.games, db.gameReviews, async () => {
          await db.games.bulkPut([...fresh, ...turned]);
          await db.gameReviews.bulkPut(turnedReviews);
        });
      } catch (e) {
        set({ error: messageOf(e, 'The game could not be saved.') });
        return;
      }
      const ids = new Set(turned.map((g) => g.id));
      set((s) => ({
        error: null, games: newestFirst([...s.games.filter((g) => !ids.has(g.id)), ...fresh, ...turned]),
        reviews: { ...s.reviews, ...Object.fromEntries(turnedReviews.map((r) => [r.gameId, r])) },
      }));
    },

    async removeGame(id) {
      if (!get().games.some((g) => g.id === id && g.foreign)) return;
      const carryOn = drop(new Set([id]));
      await db.transaction('rw', db.games, db.gameReviews, async () => {
        await db.games.delete(id);
        await db.gameReviews.delete(id);
      });
      set((s) => ({ games: s.games.filter((g) => g.id !== id), reviews: without(s.reviews, new Set([id])) }));
      carryOn();
    },
  };
});

/** After a sync: accounts and games may have come or gone. A running import or review goes on. */
export async function rereadGames(): Promise<void> {
  if (!useGames.getState().ready) return;
  const [accounts, games, reviews] = await Promise.all([db.accounts.toArray(), db.games.toArray(), db.gameReviews.toArray()]);
  useGames.setState({ accounts: accounts.filter(soundAccount), games: newestFirst(games.filter(soundGame)), reviews: Object.fromEntries(reviews.filter(soundReview).map((r) => [r.gameId, r])) });
  // Games of an account that came from another device haven't been looked for yet.
  lookedAt = 0;
}

/** After a restore: drops whatever was running and shows what is stored now. */
export async function reloadGames(): Promise<void> {
  importing?.abort();
  importing = null;
  useGames.getState().stop();
  started.clear();
  useGames.setState({ ready: false, sync: null, error: null });
  loading = null;
  lookedAt = 0;
  await useGames.getState().hydrate();
}
