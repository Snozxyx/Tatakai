import type { Database } from '@/integrations/supabase/types';
import type { EpisodeData } from '@/types/anime';
import { compareWatchHistory } from './watchHistoryQuery';

export type WatchHistoryItem = Database['public']['Tables']['watch_history']['Row'];

type WatchPosition = Pick<WatchHistoryItem, 'progress_seconds' | 'watched_at' | 'completed'>;

export function hasFinishedEpisode(progress: number | null, duration?: number | null, completed?: boolean | null): boolean {
  return completed === true || (!!duration && duration > 0 && (progress ?? 0) / duration >= 0.9);
}

export function isNewerOrBetter(incoming: WatchPosition, existing: WatchPosition): boolean {
  const incomingProgress = incoming.progress_seconds ?? 0;
  const existingProgress = existing.progress_seconds ?? 0;
  const incomingHasProgress = Boolean(incoming.completed) || incomingProgress > 0;
  const existingHasProgress = Boolean(existing.completed) || existingProgress > 0;
  if (incomingHasProgress !== existingHasProgress) return incomingHasProgress;
  const delta = Date.parse(incoming.watched_at) - Date.parse(existing.watched_at);
  if (Math.abs(delta) > 1000) return delta > 0;
  // A final write and its local backup can land within a second of each other.
  if (Boolean(incoming.completed) !== Boolean(existing.completed)) return incoming.completed === true;
  return incomingProgress > existingProgress || (incomingProgress === existingProgress && delta > 0);
}

export function latestWatchedSeries(rows: Iterable<WatchHistoryItem>): WatchHistoryItem[] {
  const bySeries = new Map<string, WatchHistoryItem>();
  for (const row of Array.from(rows).sort(compareWatchHistory)) {
    if (!bySeries.has(row.anime_id)) bySeries.set(row.anime_id, row);
  }
  return Array.from(bySeries.values());
}

export function watchResumeItem(saved: WatchHistoryItem, episodes: EpisodeData[] = []): WatchHistoryItem | null {
  if (!saved.completed) return saved;
  const exact = episodes.findIndex(episode => episode.episodeId === saved.episode_id);
  const current = exact >= 0 ? exact : episodes.findIndex(episode => episode.number === saved.episode_number);
  const next = current >= 0 ? episodes[current + 1] : undefined;
  if (!next?.episodeId || next.hasAired === false) return null;
  return {
    ...saved,
    episode_id: next.episodeId,
    episode_number: next.number,
    progress_seconds: 0,
    duration_seconds: null,
    completed: false,
  };
}
