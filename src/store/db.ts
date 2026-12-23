import Dexie, { type Table } from 'dexie';
import type { Repertoire } from '@/domain/types';
import type { Account, Game, GameReview } from '@/games/types';
import type { StudyCard } from '@/train';

export interface SavedLine { id: string; repId: string; nodeId: string; name: string; createdAt: number }
export interface DayLog { day: string; reviews: number; right: number; learned: number }
interface KeyValue { key: string; value: unknown }

class AppDb extends Dexie {
  repertoires!: Table<Repertoire, string>;
  cards!: Table<StudyCard, string>;
  saved!: Table<SavedLine, string>;
  days!: Table<DayLog, string>;
  kv!: Table<KeyValue, string>;
  games!: Table<Game, string>;
  gameReviews!: Table<GameReview, string>;
  accounts!: Table<Account, [string, string]>;

  constructor() {
    super('chess-theory');
    this.version(1).stores({ repertoires: 'id', cards: 'key, repId, due', saved: 'id, repId', days: 'day', kv: 'key' });
    this.version(2).stores({ games: 'id', gameReviews: 'gameId', accounts: '[site+username]' });
  }
}

export const db = new AppDb();
