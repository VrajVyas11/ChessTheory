import Dexie, { type Table } from 'dexie';
import type { Repertoire } from '@/domain/types';
import type { Account, Game, GameReview } from '@/games/types';
import type { StudyCard } from '@/train';

export interface SavedLine { id: string; repId: string; nodeId: string; name: string; createdAt: number }
export interface DayLog { day: string; reviews: number; right: number; learned: number }
interface KeyValue { key: string; value: unknown }
/** What this browser and the account agreed on, see src/sync. Empty without a login. */
export interface Synced { key: string; print?: string; value?: unknown; user?: string; rev?: number }

class AppDb extends Dexie {
  repertoires!: Table<Repertoire, string>;
  cards!: Table<StudyCard, string>;
  saved!: Table<SavedLine, string>;
  days!: Table<DayLog, string>;
  kv!: Table<KeyValue, string>;
  games!: Table<Game, string>;
  gameReviews!: Table<GameReview, string>;
  accounts!: Table<Account, [string, string]>;
  synced!: Table<Synced, string>;

  constructor() {
    super('chess-theory');
    this.version(1).stores({ repertoires: 'id', cards: 'key, repId, due', saved: 'id, repId', days: 'day', kv: 'key' });
    this.version(2).stores({ games: 'id', gameReviews: 'gameId', accounts: '[site+username]' });
    this.version(3).stores({ synced: 'key' });
  }
}

export const db = new AppDb();
