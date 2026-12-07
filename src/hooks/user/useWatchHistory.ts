import { useQueries, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { updateMalAnimeStatus } from '@/lib/mal';
import { isIncognitoEnabled } from '@/lib/incognito';
import { updateAniListAnimeStatus, mapTatakaiStatusToAniList } from '@/lib/externalIntegrations';
import { db } from '@/core/db';
import { getLocalContinueWatching, removeSeriesFromLocalContinueWatching } from '@/lib/localStorage';
import { fetchWatchHistory } from '@/lib/watchHistoryQuery';
import { episodesQuery } from '@/hooks/api/useAnimeData';
import { hasFinishedEpisode, isNewerOrBetter, latestWatchedSeries, watchResumeItem, type WatchHistoryItem } from '@/lib/continueWatching';

const CONTINUE_WATCHING_LIMIT = 4;

export function useWatchHistory(limit?: number) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['watch_history', user?.id, limit],
    queryFn: ({ signal }) => fetchWatchHistory(supabase, user!.id, limit, signal),
    enabled: !!user,
  });
}

export function useContinueWatching(guest = false) {
  const { user } = useAuth();
  const enabled = guest ? !user : !!user;

  const history = useQuery({
    queryKey: ['continue_watching', user?.id],
    enabled,
    networkMode: 'always',
    queryFn: async () => {
      const byEpisode = new Map<string, WatchHistoryItem>();
      const remember = (row: WatchHistoryItem) => {
        const existing = byEpisode.get(row.episode_id);
        if (!existing) {
          byEpisode.set(row.episode_id, row);
          return;
        }
        const preferred = isNewerOrBetter(row, existing) ? row : existing;
        byEpisode.set(row.episode_id, {
          ...preferred,
          anilist_id: row.anilist_id ?? existing.anilist_id,
          mal_id: row.mal_id ?? existing.mal_id,
        });
      };

      // Keep completion in the merge so a stale copy cannot restore the episode.
      try {
        const local = user ? await db.watchProgress.orderBy('updatedAt').reverse().limit(30).toArray() : [];

        for (const item of local) {
          let cachedMedia: any = null;
          try {
            cachedMedia = await db.cachedMedia.get(item.mediaId);
          } catch {
            cachedMedia = null;
          }

          remember({
            id: item.id,
            user_id: user?.id || 'guest',
            anime_id: item.mediaId,
            anime_name: item.animeName || cachedMedia?.title || 'Unknown',
            anime_poster: item.animePoster || cachedMedia?.poster || null,
            episode_id: item.episodeId,
            episode_number: item.episodeNumber ?? 0,
            progress_seconds: item.progress,
            duration_seconds: item.duration,
            completed: hasFinishedEpisode(item.progress, item.duration, item.completed),
            watched_at: item.updatedAt,
            anilist_id: null,
            mal_id: null,
          });
        }
      } catch (err) {
        console.warn('[useContinueWatching] Local DB error:', err);
      }

      // 1b. localStorage mirror — written synchronously on every progress tick, so
      // it survives an abrupt tab/window close that drops in-flight Dexie/Supabase
      // writes. Newest-wins against the Dexie row so the exact stop position sticks.
      try {
        for (const it of getLocalContinueWatching()) {
          remember({
            id: `${it.animeId}:${it.episodeId}`,
            user_id: user?.id || 'guest',
            anime_id: it.animeId,
            anime_name: it.animeName || 'Unknown',
            anime_poster: it.animePoster || null,
            episode_id: it.episodeId,
            episode_number: it.episodeNumber ?? 0,
            progress_seconds: it.progressSeconds,
            duration_seconds: it.durationSeconds,
            completed: hasFinishedEpisode(it.progressSeconds, it.durationSeconds, it.completed),
            watched_at: it.watchedAt,
            anilist_id: it.anilistId ?? null,
            mal_id: null,
          });
        }
      } catch (err) {
        console.warn('[useContinueWatching] localStorage mirror error:', err);
      }

      // 2. Supabase — merge in cross-device progress; keep whichever is newer.
      if (user) {
        try {
          for (const row of await fetchWatchHistory(supabase, user.id, 30)) {
            remember({ ...row, completed: hasFinishedEpisode(row.progress_seconds, row.duration_seconds, row.completed) });
          }
        } catch (err) {
          console.warn('[useContinueWatching] Supabase error:', err);
        }
      }

      return latestWatchedSeries(byEpisode.values());
    },
  });

  const rows = enabled ? history.data ?? [] : [];
  let ready = 0;
  const end = rows.findIndex(row => !row.completed && ++ready === CONTINUE_WATCHING_LIMIT);
  const candidates = end < 0 ? rows : rows.slice(0, end + 1);
  const completed = candidates.filter(row => row.completed);
  const episodes = useQueries({ queries: completed.map(row => episodesQuery(row.anime_id)) });
  const episodesBySeries = new Map(completed.map((row, index) => [
    row.anime_id, episodes[index].data?.episodes,
  ]));
  const data = candidates.map(row => watchResumeItem(row, episodesBySeries.get(row.anime_id)))
    .filter(item => item !== null).slice(0, CONTINUE_WATCHING_LIMIT);

  return { data, isLoading: history.isLoading };
}

export function useUpdateWatchHistory() {
  const queryClient = useQueryClient();
  const { user, profile } = useAuth();

  return useMutation({
    mutationFn: async ({
      animeId,
      animeName,
      animePoster,
      episodeId,
      episodeNumber,
      progressSeconds,
      durationSeconds,
      completed = false,
      malId,
      anilistId,
    }: {
      animeId: string;
      animeName: string;
      animePoster?: string;
      episodeId: string;
      episodeNumber: number;
      progressSeconds: number;
      durationSeconds?: number;
      completed?: boolean;
      malId?: number | null;
      anilistId?: number | null;
      isLastEpisode?: boolean;
    }) => {
      if (isIncognitoEnabled()) return null;
      // Netflix-style completion: an episode watched to >=90% counts as finished, so
      // it drops out of Continue Watching even if the user never hit the exact end.
      const effectiveCompleted = hasFinishedEpisode(progressSeconds, durationSeconds, completed);
      const watchedAt = new Date().toISOString();

      // Build upsert object dynamically to only include mal_id/anilist_id if provided
      const upsertData: any = {
        user_id: user!.id,
        anime_id: animeId,
        anime_name: animeName,
        anime_poster: animePoster,
        episode_id: episodeId,
        episode_number: episodeNumber,
        progress_seconds: Math.round(progressSeconds),
        duration_seconds: durationSeconds != null ? Math.round(durationSeconds) : durationSeconds,
        completed: effectiveCompleted,
        watched_at: watchedAt,
      };

      console.debug('[useUpdateWatchHistory] Received IDs:', { malId, anilistId });

      // Only update MAL/AniList IDs if they're provided (avoid overwriting with null)
      if (malId !== undefined && malId !== null) {
        upsertData.mal_id = malId;
      }
      if (anilistId !== undefined && anilistId !== null) {
        upsertData.anilist_id = anilistId;
      }

      console.debug('[useUpdateWatchHistory] Upserting data with IDs:', {
        mal_id: upsertData.mal_id,
        anilist_id: upsertData.anilist_id
      });

      // Local DB Upsert (Dexie) - Offline first!
      try {
        await db.watchProgress.put({
          id: `${animeId}:${episodeId}`,
          mediaId: animeId,
          episodeId: episodeId,
          animeName,
          animePoster,
          episodeNumber,
          progress: progressSeconds,
          duration: durationSeconds || 0,
          updatedAt: watchedAt,
          completed: effectiveCompleted,
        });
      } catch (err) {
        console.warn('[useUpdateWatchHistory] Local DB save failed:', err);
      }

      if (!user) return null;

      const { data, error } = await supabase
        .from('watch_history')
        .upsert(upsertData, { onConflict: 'user_id,episode_id' })
        .select()
        .single();

      if (error) throw error;

      // Also update the watchlist table if we have MAL/AniList IDs
      // This ensures that even if an anime was added to watchlist without IDs,
      // it gets enriched once the user starts watching it.
      if (malId || anilistId) {
        const watchlistUpdate: any = {};
        if (malId) watchlistUpdate.mal_id = malId;
        if (anilistId) watchlistUpdate.anilist_id = anilistId;

        await supabase
          .from('watchlist')
          .update(watchlistUpdate)
          .eq('user_id', user!.id)
          .eq('anime_id', animeId);
      }

      return data;
    },
    onSuccess: (data, variables) => {
      if (isIncognitoEnabled()) return;
      queryClient.invalidateQueries({ queryKey: ['watch_history'] });
      queryClient.invalidateQueries({ queryKey: ['profile-watch-time'] });
      queryClient.invalidateQueries({ queryKey: ['continue_watching'] });
      if (variables.completed || (variables.progressSeconds || 0) < 10) {
        void queryClient.invalidateQueries({ queryKey: ['badge-progress', user?.id] });
      }

      // Auto-sync to MAL if linked
      if (profile?.mal_access_token) {
        // Only sync to MAL if:
        // 1. It's the start of an episode (progress < 10s to catch initial clicks)
        // 2. The episode is completed
        const isStart = (variables.progressSeconds || 0) < 10;
        const isEnd = variables.completed;

        if (isStart || isEnd) {
          // If it's the end of the episode, we mark as completed ONLY if it's actually the last episode
          // Otherwise, we stay in 'watching' status but with the updated count.
          const syncStatus = (isEnd && variables.isLastEpisode) ? 'completed' : 'watching';

          // CRITICAL: User wants "add 1 ep" when starting Ep 1, then "add 2nd ep" for Ep 2.
          // So we always send the current episode number.
          const episodeToSync = variables.episodeNumber;

          console.log('[useWatchHistory] Automatic MAL sync starting. Mode:', isEnd ? 'completed' : 'started', {
            animeId: variables.animeId,
            malId: variables.malId,
            episode: episodeToSync,
            syncStatus,
            isLast: variables.isLastEpisode
          });

          updateMalAnimeStatus(
            variables.malId || variables.animeId,
            syncStatus,
            undefined,
            episodeToSync
          ).then(() => console.log('[useWatchHistory] Automatic MAL sync successful'))
            .catch(err => console.error('[useWatchHistory] Automatic MAL sync failed:', err));
        } else {
          console.log('[useWatchHistory] Mid-episode progress detected; skipping automatic MAL sync');
        }
      } else {
        console.log('[useWatchHistory] MAL not linked, skipping auto-sync');
      }

      // Auto-sync to AniList if linked
      if (profile?.anilist_access_token) {
        const isStart = (variables.progressSeconds || 0) < 10;
        const isEnd = variables.completed;

        if (isStart || isEnd) {
          const syncStatus = (isEnd && variables.isLastEpisode) ? 'completed' : 'watching';
          const episodeToSync = variables.episodeNumber;
          const aniListStatus = mapTatakaiStatusToAniList(syncStatus);

          // AniList needs the MEDIA ID. We hopefully have it in variables.anilistId
          // If not, we might fail to sync unless we look it up, but for now let's rely on the ID being present
          // or provided.
          if (variables.anilistId) {
            console.log('[useWatchHistory] Automatic AniList sync starting.', {
              mediaId: variables.anilistId,
              status: aniListStatus,
              progress: episodeToSync
            });

            updateAniListAnimeStatus(
              profile.anilist_access_token,
              variables.anilistId,
              aniListStatus,
              episodeToSync
            ).then(() => console.log('[useWatchHistory] Automatic AniList sync successful'))
              .catch(err => console.error('[useWatchHistory] Automatic AniList sync failed:', err));
          } else {
            console.warn('[useWatchHistory] Cannot sync to AniList: Missing AniList ID');
          }
        }
      }
    },
  });
}

export function useRemoveWatchHistory() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    networkMode: 'always',
    mutationFn: async (animeId: string) => {
      if (user) {
        const { error } = await supabase
          .from('watch_history')
          .delete()
          .eq('user_id', user.id)
          .eq('anime_id', animeId);
        if (error) throw error;
      }

      removeSeriesFromLocalContinueWatching(animeId);
      if (typeof indexedDB !== 'undefined') {
        await db.watchProgress.where('mediaId').equals(animeId).delete();
      }
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['continue_watching', user?.id] }),
        queryClient.invalidateQueries({ queryKey: ['watch_history', user?.id] }),
        queryClient.invalidateQueries({ queryKey: ['profile-watch-time'] }),
        queryClient.invalidateQueries({ queryKey: ['badge-progress', user?.id] }),
      ]);
    },
  });
}

export function useClearAllWatchHistory() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('watch_history')
        .delete()
        .eq('user_id', user!.id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['watch_history'] });
      queryClient.invalidateQueries({ queryKey: ['profile-watch-time'] });
      queryClient.invalidateQueries({ queryKey: ['continue_watching'] });
    },
  });
}

export interface SavedProgress {
  progress: number;
  duration: number;
  completed: boolean;
  updatedAt: string;
}

/**
 * Newest-wins lookup of a single episode's saved position across every store this
 * device can see: the local Dexie row, the localStorage mirror, and (when signed in)
 * the Supabase row. Used to auto-resume on ANY entry point, not just `?t=` links.
 */
export async function getSavedProgress(
  animeId: string,
  episodeId: string,
  userId?: string,
): Promise<SavedProgress | null> {
  const candidates: SavedProgress[] = [];

  try {
    const row = await db.watchProgress.get(`${animeId}:${episodeId}`);
    if (row) {
      candidates.push({
        progress: row.progress || 0,
        duration: row.duration || 0,
        completed: hasFinishedEpisode(row.progress, row.duration, row.completed),
        updatedAt: row.updatedAt,
      });
    }
  } catch {
    /* ignore */
  }

  try {
    const local = getLocalContinueWatching().find((i) => i.episodeId === episodeId);
    if (local) {
      candidates.push({
        progress: local.progressSeconds || 0,
        duration: local.durationSeconds || 0,
        completed: hasFinishedEpisode(local.progressSeconds, local.durationSeconds, local.completed),
        updatedAt: local.watchedAt,
      });
    }
  } catch {
    /* ignore */
  }

  if (userId) {
    try {
      const { data } = await supabase
        .from('watch_history')
        .select('progress_seconds, duration_seconds, completed, watched_at')
        .eq('user_id', userId)
        .eq('episode_id', episodeId)
        .maybeSingle();
      if (data) {
        candidates.push({
          progress: data.progress_seconds || 0,
          duration: data.duration_seconds || 0,
          completed: hasFinishedEpisode(data.progress_seconds, data.duration_seconds, data.completed),
          updatedAt: data.watched_at,
        });
      }
    } catch {
      /* ignore */
    }
  }

  if (candidates.length === 0) return null;
  // Use the same reconciliation as the home row, including its completion tie-break.
  let best = candidates[0];
  for (let i = 1; i < candidates.length; i += 1) {
    const incoming = candidates[i];
    if (
      isNewerOrBetter(
        { progress_seconds: incoming.progress, watched_at: incoming.updatedAt, completed: incoming.completed },
        { progress_seconds: best.progress, watched_at: best.updatedAt, completed: best.completed },
      )
    ) {
      best = incoming;
    }
  }
  return best;
}

/**
 * One-shot reconciliation when a guest signs in: push this device's local watch
 * progress (Dexie) up to Supabase so their history follows the account. Newest-wins —
 * a local row is only pushed when it is newer than what the server already has.
 */
export async function migrateGuestProgressToAccount(userId: string): Promise<void> {
  const flagKey = `tatakai_progress_migrated_${userId}`;
  try {
    if (localStorage.getItem(flagKey)) return;
  } catch {
    /* ignore */
  }

  let localRows: any[] = [];
  try {
    localRows = await db.watchProgress.orderBy('updatedAt').reverse().limit(200).toArray();
  } catch {
    localRows = [];
  }
  if (localRows.length === 0) {
    try {
      localStorage.setItem(flagKey, '1');
    } catch {
      /* ignore */
    }
    return;
  }

  const episodeIds = localRows.map((r) => r.episodeId);
  const existing = new Map<string, string>();
  try {
    const { data } = await supabase
      .from('watch_history')
      .select('episode_id, watched_at')
      .eq('user_id', userId)
      .in('episode_id', episodeIds);
    (data || []).forEach((r: any) => existing.set(r.episode_id, r.watched_at));
  } catch {
    /* treat as none present */
  }

  const upserts = localRows
    .filter((r) => {
      const prev = existing.get(r.episodeId);
      return !prev || new Date(r.updatedAt).getTime() > new Date(prev).getTime();
    })
    .map((r) => ({
      user_id: userId,
      anime_id: r.mediaId,
      anime_name: r.animeName || 'Unknown',
      anime_poster: r.animePoster || null,
      episode_id: r.episodeId,
      episode_number: r.episodeNumber ?? 0,
      progress_seconds: Math.round(r.progress || 0),
      duration_seconds: r.duration ? Math.round(r.duration) : null,
      completed: !!r.completed,
      watched_at: r.updatedAt,
    }));

  if (upserts.length > 0) {
    try {
      await supabase
        .from('watch_history')
        .upsert(upserts, { onConflict: 'user_id,episode_id' });
    } catch (e) {
      console.warn('[migrateGuestProgress] upsert failed:', e);
      return; // don't set the flag — retry on next sign-in
    }
  }

  try {
    localStorage.setItem(flagKey, '1');
  } catch {
    /* ignore */
  }
}
