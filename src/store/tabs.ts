import type { StudyCard } from '@/train';
import type { DayLog } from './db';

/** What one tab tells the others, so that they don't go on with old data. */
export type News =
  /** One move was graded. */
  | { kind: 'graded'; card: StudyCard; day: DayLog }
  | { kind: 'settings' }
  /** Repertoires, saved lines or progress changed. */
  | { kind: 'work' }
  /** Progress from the player's other devices has arrived. */
  | { kind: 'synced'; games: boolean }
  /** A backup replaced everything. */
  | { kind: 'restored' };

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('chess-theory:work');
// In Node, which runs the tests, an open channel would keep the process alive.
(channel as unknown as { unref?: () => void } | null)?.unref?.();

export const tell = (news: News): void => channel?.postMessage(news);
export const listen = (hear: (news: News) => void): void => channel?.addEventListener('message', ({ data }) => hear(data as News));
