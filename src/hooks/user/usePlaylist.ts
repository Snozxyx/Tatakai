import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { sanitizeTitle, sanitizeDescription } from '@/lib/sanitize';
import { relatedCollectionRefs, type RelatedTitle } from '@/lib/relatedTitle';
import {
  RELATED_COLLECTION_PAGE_SIZE,
  relatedCollectionCursorFilter,
  relatedCollectionPage,
  type RelatedCollectionCursor,
  type RelatedCollectionPage,
} from '@/lib/relatedCollectionPage';

export interface Playlist {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  cover_image: string | null;
  is_public: boolean;
  items_count: number;
  likes_count?: number | null;
  views_count?: number | null;
  share_slug?: string | null;
  share_description?: string | null;
  embed_allowed?: boolean | null;
  is_flagged?: boolean | null;
  flagged_by?: string | null;
  flagged_reason?: string | null;
  flagged_at?: string | null;
  flag_count?: number | null;
  admin_reviewed?: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface PlaylistItem {
  id: string;
  playlist_id: string;
  anime_id: string;
  anime_name: string;
  anime_poster: string | null;
  /** Precise media type: anime/manga/manhwa/manhua/comic/novel. Null on legacy rows. */
  media_format?: string | null;
  position: number;
  added_at: string;
}

export function useRelatedPlaylists(title: RelatedTitle) {
  const { user } = useAuth();
  const refs = relatedCollectionRefs(title);
  return useInfiniteQuery({
    queryKey: ['playlists', 'related', title.kind, refs, user?.id ?? 'guest'],
    enabled: refs.length > 0,
    initialPageParam: null as RelatedCollectionCursor | null,
    queryFn: async ({ pageParam, signal }): Promise<RelatedCollectionPage<DiscoverPlaylist>> => {
      // Filter by membership at the database so one playlist appears once
      // even if it contains multiple stored aliases for the same title.
      let query = supabase.from('playlists')
        .select('*, matching_items:playlist_items!inner()')
        .eq('is_public', true)
        .in('matching_items.anime_id', refs)
        .order('created_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false })
        .limit(RELATED_COLLECTION_PAGE_SIZE + 1)
        .abortSignal(signal);
      if (pageParam) query = query.or(relatedCollectionCursorFilter(pageParam));

      const { data, error } = await query;
      if (error) throw error;
      const { items, nextCursor } = relatedCollectionPage((data ?? []) as Playlist[]);
      return { items: await withPlaylistAuthors(items), nextCursor };
    },
    getNextPageParam: page => page.nextCursor,
  });
}

// Get all playlists for the current user
export function usePlaylists() {
  useUiTranslation();
  const { user } = useAuth();

  return useQuery({
    queryKey: ['playlists', user?.id],
    queryFn: async () => {
      if (!user) return [];

      const { data, error } = await supabase
        .from('playlists')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });

      if (error) throw error;
      return data as Playlist[];
    },
    enabled: !!user,
  });
}

// Get the public playlists of any user (for the profile Vaults tab).
export function useUserPlaylists(userId: string | undefined) {
  useUiTranslation();
  return useQuery({
    queryKey: ['user-playlists', userId],
    queryFn: async () => {
      if (!userId) return [];
      const { data, error } = await supabase
        .from('playlists')
        .select('*')
        .eq('user_id', userId)
        .eq('is_public', true)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return data as Playlist[];
    },
    enabled: !!userId,
  });
}

// Get ALL playlists of a user for STAFF surfaces (admin user page) — drops the
// is_public filter. Distinct queryKey so it never collides with the public cache.
export function useUserPlaylistsStaff(userId: string | undefined) {
  useUiTranslation();
  return useQuery({
    queryKey: ['user-playlists-staff', userId],
    queryFn: async () => {
      if (!userId) return [];
      const { data, error } = await supabase
        .from('playlists')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return data as Playlist[];
    },
    enabled: !!userId,
  });
}

// Get a single playlist by ID
export function usePlaylist(playlistId: string | undefined) {
  useUiTranslation();
  const {user}=useAuth();
  return useQuery({
    queryKey: ['playlist', playlistId, user?.id ?? 'guest'],
    queryFn: async () => {
      if (!playlistId) return null;

      let query=supabase.from('playlists').select('*').eq('id',playlistId);
      if(!user)query=query.eq('is_public',true);
      const {data,error}=await query.single();

      if (error) throw error;
      return data as Playlist;
    },
    enabled: !!playlistId,
  });
}

// Get items in a playlist
export function usePlaylistItems(playlistId: string | undefined) {
  useUiTranslation();
  const {user}=useAuth();
  return useQuery({
    queryKey: ['playlist_items', playlistId, user?.id ?? 'guest'],
    queryFn: async () => {
      if (!playlistId) return [];

      const { data, error } = await supabase
        .from('playlist_items')
        .select('*')
        .eq('playlist_id', playlistId)
        .order('position', { ascending: true });

      if (error) throw error;
      return data as PlaylistItem[];
    },
    enabled: !!playlistId,
  });
}

// Create a new playlist
export function useCreatePlaylist() {
  useUiTranslation();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ name, description, isPublic }: { name: string; description?: string; isPublic?: boolean }) => {
      if (!user) throw new Error(uiI18n.t('app.not_logged_in_53802e67'));

      // Sanitize inputs
      const sanitizedName = sanitizeTitle(name);
      const sanitizedDesc = description ? sanitizeDescription(description) : null;

      const { data, error } = await supabase
        .from('playlists')
        .insert({
          user_id: user.id,
          name: sanitizedName,
          description: sanitizedDesc,
          is_public: isPublic || false,
        })
        .select()
        .single();

      if (error) throw error;
      return data as Playlist;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      toast.success(uiI18n.t('app.playlist_created_c042000e'));
    },
    onError: (error: any) => {
      toast.error(uiI18n.t('app.failed_to_create_playlist_i18n_value_0_b4db8a63', { value0: error.message }));
    },
  });
}

// Update a playlist
export function useUpdatePlaylist() {
  useUiTranslation();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ 
      id, 
      name, 
      description, 
      isPublic, 
      coverImage,
      shareSlug,
      shareDescription,
      embedAllowed
    }: { 
      id: string; 
      name?: string; 
      description?: string; 
      isPublic?: boolean; 
      coverImage?: string;
      shareSlug?: string | null;
      shareDescription?: string | null;
      embedAllowed?: boolean;
    }) => {
      const updates: any = { updated_at: new Date().toISOString() };
      if (name !== undefined) updates.name = sanitizeTitle(name);
      if (description !== undefined) updates.description = description ? sanitizeDescription(description) : null;
      if (isPublic !== undefined) updates.is_public = isPublic;
      if (coverImage !== undefined) updates.cover_image = coverImage;
      if (shareSlug !== undefined) updates.share_slug = shareSlug;
      if (shareDescription !== undefined) updates.share_description = shareDescription;
      if (embedAllowed !== undefined) updates.embed_allowed = embedAllowed;

      const { error } = await supabase
        .from('playlists')
        .update(updates)
        .eq('id', id);

      if (error) throw error;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      queryClient.invalidateQueries({ queryKey: ['playlist', variables.id] });
      toast.success(uiI18n.t('app.playlist_updated_691ea7bd'));
    },
    onError: (error: any) => {
      toast.error(uiI18n.t('app.failed_to_update_playlist_i18n_value_0_0d56acd2', { value0: error.message }));
    },
  });
}

// Delete a playlist
export function useDeletePlaylist() {
  useUiTranslation();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (playlistId: string) => {
      const { error } = await supabase
        .from('playlists')
        .delete()
        .eq('id', playlistId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      toast.success(uiI18n.t('app.playlist_deleted_fcb788dc'));
    },
    onError: (error: any) => {
      toast.error(uiI18n.t('app.failed_to_delete_playlist_i18n_value_0_d314b9b8', { value0: error.message }));
    },
  });
}

// Add anime to a playlist
export function useAddToPlaylist() {
  useUiTranslation();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      playlistId,
      animeId,
      animeName,
      animePoster,
      mediaFormat,
    }: {
      playlistId: string;
      animeId: string;
      animeName: string;
      animePoster?: string;
      mediaFormat?: string | null;
    }) => {
      // Get current max position
      const { data: items } = await supabase
        .from('playlist_items')
        .select('position')
        .eq('playlist_id', playlistId)
        .order('position', { ascending: false })
        .limit(1);

      const nextPosition = items && items.length > 0 ? items[0].position + 1 : 0;

      const { error } = await supabase
        .from('playlist_items')
        .insert({
          playlist_id: playlistId,
          anime_id: animeId,
          anime_name: animeName,
          anime_poster: animePoster || null,
          media_format: mediaFormat || null,
          position: nextPosition,
        } as any);

      if (error) {
        if (error.code === '23505') {
          throw new Error(uiI18n.t('app.anime_already_in_playlist_8f6f3df2'));
        }
        throw error;
      }
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['playlist_items', variables.playlistId] });
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      queryClient.invalidateQueries({ queryKey: ['playlist', variables.playlistId] });
      // Invalidate anime-in-playlists lookup so UI shows the "added" state quickly
      queryClient.invalidateQueries({ queryKey: ['anime_in_playlists', variables.animeId] });
      toast.success(uiI18n.t('app.added_to_playlist_4c973202'));
    },

    onError: (error: any) => {
      toast.error(error.message);
    },
  });
}

// Remove anime from a playlist
export function useRemoveFromPlaylist() {
  useUiTranslation();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ playlistId, animeId }: { playlistId: string; animeId: string }) => {
      const { error } = await supabase
        .from('playlist_items')
        .delete()
        .eq('playlist_id', playlistId)
        .eq('anime_id', animeId);

      if (error) throw error;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['playlist_items', variables.playlistId] });
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      queryClient.invalidateQueries({ queryKey: ['playlist', variables.playlistId] });
      toast.success(uiI18n.t('app.removed_from_playlist_0b7501cd'));
    },
    onError: (error: any) => {
      toast.error(uiI18n.t('app.failed_to_remove_i18n_value_0_54db62eb', { value0: error.message }));
    },
  });
}

// Reorder playlist items
export function useReorderPlaylistItems() {
  useUiTranslation();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ playlistId, itemIds }: { playlistId: string; itemIds: string[] }) => {
      // Update positions for all items
      const updates = itemIds.map((id, index) => 
        supabase
          .from('playlist_items')
          .update({ position: index })
          .eq('id', id)
      );

      await Promise.all(updates);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['playlist_items', variables.playlistId] });
    },
    onError: (error: any) => {
      toast.error(uiI18n.t('app.failed_to_reorder_i18n_value_0_5701e8b5', { value0: error.message }));
    },
  });
}

// Get public playlists by user ID
export function usePublicPlaylists(userId: string | undefined) {
  useUiTranslation();
  return useQuery({
    queryKey: ['public_playlists', userId],
    queryFn: async () => {
      if (!userId) return [];

      const { data, error } = await supabase
        .from('playlists')
        .select('*')
        .eq('user_id', userId)
        .eq('is_public', true)
        .order('updated_at', { ascending: false });

      if (error) throw error;
      return data as Playlist[];
    },
    enabled: !!userId,
  });
}

export type DiscoverSort = 'trending' | 'most_liked' | 'newest';

export interface DiscoverPlaylist extends Playlist {
  author: {
    username: string | null;
    display_name: string | null;
    avatar_url: string | null;
  } | null;
}

async function withPlaylistAuthors(playlists: Playlist[]): Promise<DiscoverPlaylist[]> {
  const userIds = [...new Set(playlists.map(playlist => playlist.user_id))];
  if (userIds.length === 0) return [];

  const { data: profiles } = await supabase.from('profiles')
    .select('user_id, username, display_name, avatar_url')
    .in('user_id', userIds);
  const profilesByUser = new Map(profiles?.map(profile => [profile.user_id, profile]));

  return playlists.map(playlist => ({
    ...playlist,
    author: profilesByUser.get(playlist.user_id) ?? null,
  }));
}

// Browse everyone's public playlists (the Discover section) with search + sort.
export function useDiscoverPlaylists({ search = '', sort = 'trending', limit = 48, enabled = true }: {
  search?: string;
  sort?: DiscoverSort;
  limit?: number;
  enabled?: boolean;
} = {}) {
  useUiTranslation();
  return useQuery({
    queryKey: ['playlists', 'discover', search, sort, limit],
    enabled,
    queryFn: async () => {
      const orderFor = (s: DiscoverSort) =>
        s === 'most_liked'
          ? { column: 'likes_count', ascending: false }
          : s === 'newest'
            ? { column: 'created_at', ascending: false }
            : { column: 'updated_at', ascending: false };

      const runQuery = (order: { column: string; ascending: boolean }) => {
        let q = supabase.from('playlists').select('*').eq('is_public', true);
        const term = search.trim();
        if (term) q = q.ilike('name', `%${term}%`);
        return q.order(order.column, { ascending: order.ascending }).limit(limit);
      };

      let { data, error } = await runQuery(orderFor(sort));

      // likes_count column may not exist yet (migration unapplied) — fall back to recency.
      if (error && sort === 'most_liked') {
        ({ data, error } = await runQuery(orderFor('trending')));
      }
      if (error) {
        console.error('Failed to fetch discover playlists:', error);
        return [] as DiscoverPlaylist[];
      }

      return withPlaylistAuthors((data ?? []) as Playlist[]);
    },
  });
}

// Check if anime is in any of user's playlists
export function useAnimeInPlaylists(animeId: string | undefined) {
  useUiTranslation();
  const { user } = useAuth();

  return useQuery({
    queryKey: ['anime_in_playlists', animeId, user?.id],
    queryFn: async () => {
      if (!user || !animeId) return [];

      const { data, error } = await supabase
        .from('playlist_items')
        .select('playlist_id, playlists!inner(id, name, user_id)')
        .eq('anime_id', animeId)
        .eq('playlists.user_id', user.id);

      if (error) throw error;
      return data.map(item => item.playlist_id);
    },
    enabled: !!user && !!animeId,
  });
}
