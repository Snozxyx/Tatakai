import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { updateMalAnimeStatus } from '@/lib/mal';
import { updateAniListAnimeStatus, mapTatakaiStatusToAniList, disconnectAniList } from '@/lib/externalIntegrations';

export type WatchlistStatus = 'watching' | 'completed' | 'plan_to_watch' | 'dropped' | 'on_hold';

export interface WatchlistItem {
  id: string;
  user_id: string;
  anime_id: string;
  anime_name: string;
  anime_poster: string | null;
  status: WatchlistStatus;
  created_at: string;
  updated_at: string;
}

export function useWatchlist() {
  useUiTranslation();
  const { user } = useAuth();

  return useQuery({
    queryKey: ['watchlist', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('watchlist')
        .select('*')
        .eq('user_id', user!.id)
        .order('updated_at', { ascending: false });

      if (error) throw error;
      return data as WatchlistItem[];
    },
    enabled: !!user,
  });
}

export function useWatchlistItem(animeId: string | undefined) {
  useUiTranslation();
  const { user } = useAuth();

  return useQuery({
    queryKey: ['watchlist', user?.id, animeId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('watchlist')
        .select('*')
        .eq('user_id', user!.id)
        .eq('anime_id', animeId!)
        .maybeSingle();

      if (error) throw error;
      return data as WatchlistItem | null;
    },
    enabled: !!user && !!animeId,
  });
}

export function useAddToWatchlist() {
  useUiTranslation();
  const queryClient = useQueryClient();
  const { user, profile } = useAuth();

  return useMutation({
    mutationFn: async ({
      animeId,
      animeName,
      animePoster,
      status = 'plan_to_watch',
      malId,
      anilistId,
      insertOnly = false,
    }: {
      animeId: string;
      animeName: string;
      animePoster?: string;
      status?: WatchlistStatus;
      malId?: number | null;
      anilistId?: number | null;
      insertOnly?: boolean;
    }) => {
      // Ensure numeric IDs are actually numbers (not NaN or strings)
      let cleanMalId = malId ? Number(malId) : null;
      let cleanAnilistId = anilistId ? Number(anilistId) : null;

      const upsertData: any = {
        user_id: user!.id,
        anime_id: animeId,
        anime_name: animeName,
        anime_poster: animePoster,
        status,
        updated_at: new Date().toISOString()
      };

      if (cleanMalId && !isNaN(cleanMalId)) upsertData.mal_id = cleanMalId;
      if (cleanAnilistId && !isNaN(cleanAnilistId)) upsertData.anilist_id = cleanAnilistId;

      console.log('[useWatchlist] Upserting to watchlist:', upsertData);

      const write = supabase
        .from('watchlist')
        .upsert(upsertData, { onConflict: 'user_id,anime_id', ignoreDuplicates: insertOnly })
        .select();
      const { data, error } = await (insertOnly ? write.maybeSingle() : write.single());

      if (error) {
        console.error('[useWatchlist] Supabase error adding to watchlist:', error);
        throw error;
      }
      return data;
    },
    onSuccess: (data, variables) => {
      if (!data) return;
      queryClient.invalidateQueries({ queryKey: ['watchlist'] });
      queryClient.invalidateQueries({ queryKey: ['external-ids', variables.animeId] }); // Refresh external IDs cache
      if (!variables.insertOnly) toast.success(uiI18n.t('app.updated_watchlist_2ff09b08'));

      console.log('[Watchlist Sync] ===== SYNC DEBUG START =====');
      console.log('[Watchlist Sync] Anime:', variables.animeName);
      console.log('[Watchlist Sync] Anime ID:', variables.animeId);
      console.log('[Watchlist Sync] Status:', variables.status);
      console.log('[Watchlist Sync] Provided MAL ID:', variables.malId);
      console.log('[Watchlist Sync] Provided AniList ID:', variables.anilistId);
      console.log('[Watchlist Sync] DB Response mal_id:', data?.mal_id);
      console.log('[Watchlist Sync] DB Response anilist_id:', data?.anilist_id);
      console.log('[Watchlist Sync] MAL Token exists:', !!profile?.mal_access_token);
      console.log('[Watchlist Sync] AniList Token exists:', !!profile?.anilist_access_token);

      // Auto-sync to MAL if linked
      if (profile?.mal_access_token) {
        // Use malId from variables first, then from DB response
        const targetMalId = variables.malId || data?.mal_id;
        
        if (targetMalId) {
          console.log('[Watchlist Sync] ✓ Starting MAL sync with MAL ID:', targetMalId);
          updateMalAnimeStatus(targetMalId, variables.status || 'plan_to_watch')
            .then(() => {
              console.log('[Watchlist Sync] ✓ MAL sync SUCCESSFUL for MAL ID:', targetMalId);
              toast.success(uiI18n.t('app.synced_to_myanimelist_759c85b4'));
            })
            .catch(err => {
              console.error('[Watchlist Sync] ✗ MAL sync FAILED:', err);
              toast.error(uiI18n.t('app.failed_to_sync_to_myanimelist_fb84f91e'));
            });
        } else {
          console.warn('[Watchlist Sync] ✗ Skipping MAL sync: No MAL ID available, falling back to animeId');
          // Fallback to animeId - the updateMalAnimeStatus will try to resolve it
          updateMalAnimeStatus(variables.animeId, variables.status || 'plan_to_watch')
            .then(() => console.log('[Watchlist Sync] ✓ MAL sync (via fallback) SUCCESSFUL'))
            .catch(err => console.warn('[Watchlist Sync] ✗ MAL sync (via fallback) FAILED:', err));
        }
      } else {
        console.log('[Watchlist Sync] - MAL not linked, skipping sync');
      }

      // Auto-sync to AniList if linked
      if (profile?.anilist_access_token) {
        // Use anilistId from variables first, then from DB response
        const targetAnilistId = variables.anilistId || data?.anilist_id;

        if (targetAnilistId) {
          console.log('[Watchlist Sync] ✓ Starting AniList sync with AniList ID:', targetAnilistId);
          const aniStatus = mapTatakaiStatusToAniList(variables.status || 'plan_to_watch');
          console.log('[Watchlist Sync] AniList status mapped to:', aniStatus);

          updateAniListAnimeStatus(profile.anilist_access_token, Number(targetAnilistId), aniStatus)
            .then(() => {
              console.log('[Watchlist Sync] ✓ AniList sync SUCCESSFUL for AniList ID:', targetAnilistId);
              toast.success(uiI18n.t('app.synced_to_anilist_9d547dac'));
            })
            .catch(err => {
              console.error('[Watchlist Sync] ✗ AniList sync FAILED:', err);
              toast.error(uiI18n.t('app.failed_to_sync_to_anilist_4b2bad3b'));
            });
        } else {
          console.warn('[Watchlist Sync] ✗ Skipping AniList sync: No AniList ID available');
        }
      } else {
        console.log('[Watchlist Sync] - AniList not linked, skipping sync');
      }
      
      console.log('[Watchlist Sync] ===== SYNC DEBUG END =====');
    },
    onError: (error: any, variables) => {
      console.error('[useWatchlist] Mutation failed:', error);
      if (!variables.insertOnly) toast.error(uiI18n.t('app.failed_to_update_watchlist_i18n_value_0_44302deb', { value0: error?.message || 'Unknown error' }));
    },
  });
}

export function useRemoveFromWatchlist() {
  useUiTranslation();
  const queryClient = useQueryClient();
  const { user, profile } = useAuth();

  return useMutation({
    mutationFn: async (animeId: string) => {
      const { error } = await supabase
        .from('watchlist')
        .delete()
        .eq('user_id', user!.id)
        .eq('anime_id', animeId);

      if (error) throw error;
    },
    onSuccess: (_, animeId) => {
      queryClient.invalidateQueries({ queryKey: ['watchlist'] });
      // Explicitly invalidate the specific item query as well
      queryClient.invalidateQueries({ queryKey: ['watchlist', user?.id, animeId] });
      queryClient.invalidateQueries({ queryKey: ['external-ids', animeId] }); // Refresh external IDs cache

      // Sync removal to MAL if linked AND auto-delete is enabled (Dangerous feature)
      if (profile?.mal_access_token && profile?.mal_auto_delete) {
        import('@/lib/mal').then(({ deleteMalAnimeStatus }) => {
          deleteMalAnimeStatus(animeId).catch(err => console.error('[Watchlist] MAL removal failed:', err));
        });
      }

      toast.success(uiI18n.t('app.removed_from_watchlist_91f4d440'));
    },
    onError: () => {
      toast.error(uiI18n.t('app.failed_to_remove_from_watchlist_f6073067'));
    },
  });
}

// Bulk remove multiple anime ids from watchlist (used for multi-select delete)
export function useBulkRemoveFromWatchlist() {
  useUiTranslation();
  const queryClient = useQueryClient();
  const { profile } = useAuth();

  return useMutation({
    mutationFn: async (animeIds: string[]) => {
      if (!animeIds || animeIds.length === 0) return;
      const { error } = await supabase
        .from('watchlist')
        .delete()
        .in('anime_id', animeIds);
      if (error) throw error;
    },
    onSuccess: (_, animeIds) => {
      queryClient.invalidateQueries({ queryKey: ['watchlist'] });

      // Sync removal to MAL if linked AND auto-delete is enabled
      if (profile?.mal_access_token && profile?.mal_auto_delete) {
        import('@/lib/mal').then(({ deleteMalAnimeStatus }) => {
          animeIds.forEach(id => {
            deleteMalAnimeStatus(id).catch(err => console.error(`[Watchlist] Bulk MAL removal failed for ${id}:`, err));
          });
        });
      }

      toast.success(uiI18n.t('app.removed_items_from_watchlist_e41e80dd'));
    },
    onError: (error: any) => {
      toast.error(uiI18n.t('app.failed_to_remove_i18n_value_0_54db62eb', { value0: error?.message || String(error) }));
    },
  });
}
