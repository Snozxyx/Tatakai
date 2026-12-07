import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import type { LibraryKind } from '@/lib/favoritesLibrary';
import { useAddToWatchlist } from '@/hooks/user/useWatchlist';
import { useUpsertMangaReadlist } from '@/hooks/user/useMangaReadlist';
import { useUpsertNovelReadlist } from '@/hooks/user/useNovelReadlist';

type Functions = Database['public']['Functions'];
export type ComparisonPerson = Functions['list_library_comparison_people']['Returns'][number];
export type ComparisonTitle = Functions['get_library_comparison_titles']['Returns'][number];
export type ComparisonPool = 'friends' | 'discover';
export type ComparisonFilter = 'all' | 'shared' | 'new';
export interface ComparisonPreview {
  counts: { kind: LibraryKind; shared_count: number; new_count: number }[];
  titles: { kind: LibraryKind; media_id: string; title: string; poster: string | null }[];
}

const comparisonPageSize = 24;
const comparisonQueryKey = ['library-comparison'] as const;
const comparisonFreshness = {
  gcTime: 0,
  staleTime: 0,
  refetchOnMount: 'always',
  refetchOnWindowFocus: 'always',
  retry: false,
} as const;

export function useComparisonPeople(viewer: string, pool: ComparisonPool) {
  return useInfiniteQuery({
    ...comparisonFreshness,
    queryKey: [...comparisonQueryKey, viewer, 'people', pool],
    initialPageParam: null as ComparisonPerson | null,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await supabase.rpc('list_library_comparison_people', {
        p_mode: pool,
        p_after_created_at: pageParam?.created_at,
        p_after_user_id: pageParam?.user_id,
      }).abortSignal(signal);
      if (error) throw error;
      return data;
    },
    getNextPageParam: page => page.length === comparisonPageSize ? page.at(-1) : undefined,
  });
}

export function useComparisonPreview(viewer: string, person: string) {
  return useQuery({
    ...comparisonFreshness,
    queryKey: [...comparisonQueryKey, viewer, 'preview', person],
    queryFn: async ({ signal }): Promise<ComparisonPreview> => {
      const { data, error } = await supabase.rpc('get_library_comparison_preview', {
        p_target: person,
      }).abortSignal(signal);
      if (error) throw error;
      return data as unknown as ComparisonPreview;
    },
  });
}

export function useComparisonTitles(viewer: string, person: string, kind: LibraryKind, filter: ComparisonFilter) {
  return useInfiniteQuery({
    ...comparisonFreshness,
    queryKey: [...comparisonQueryKey, viewer, 'titles', person, kind, filter],
    initialPageParam: null as ComparisonTitle | null,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await supabase.rpc('get_library_comparison_titles', {
        p_target: person,
        p_kind: kind,
        p_filter: filter,
        p_after_updated_at: pageParam?.updated_at,
        p_after_row_id: pageParam?.row_id,
      }).abortSignal(signal);
      if (error) throw error;
      return data;
    },
    getNextPageParam: page => page.length === comparisonPageSize ? page.at(-1) : undefined,
  });
}

export function useSaveComparisonTitle(viewer: string) {
  const cache = useQueryClient();
  const anime = useAddToWatchlist();
  const manga = useUpsertMangaReadlist();
  const novel = useUpsertNovelReadlist();

  async function save(kind: LibraryKind, title: ComparisonTitle) {
    const ids = { malId: title.mal_id, anilistId: title.anilist_id, insertOnly: true };
    if (kind === 'anime') {
      return anime.mutateAsync({
        ...ids, animeId: title.media_id, animeName: title.title, animePoster: title.poster ?? undefined,
      });
    }
    if (kind === 'novel') {
      return novel.mutateAsync({
        ...ids, novelId: title.media_id, novelTitle: title.title, novelPoster: title.poster, silentToast: true,
      });
    }
    return manga.mutateAsync({
      ...ids, mangaId: title.media_id, mangaTitle: title.title, mangaPoster: title.poster,
      format: title.format, silentToast: true,
    });
  }

  function refreshTitles() {
    void cache.invalidateQueries({ queryKey: [...comparisonQueryKey, viewer, 'titles'] });
    void cache.invalidateQueries({ queryKey: [...comparisonQueryKey, viewer, 'preview'] });
  }

  return { save, refreshTitles, saving: anime.isPending || manga.isPending || novel.isPending };
}
