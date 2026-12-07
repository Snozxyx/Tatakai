import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCharacterFavorites } from "@/hooks/user/useCharacterFavorites";
import type { MangaReadlistItem } from "@/hooks/user/useMangaReadlist";
import type { WatchHistoryItem } from "@/lib/continueWatching";
import { fetchWrappedCatalog, type WrappedCatalogReference } from "./wrappedCatalog";
import { buildWrappedCommunity, fetchWrappedCommunityCounts, pendingWrappedCommunity,
  type WrappedCommunityIdentity } from "./wrappedCommunity";
import {
  buildWrappedData,
  demoWrappedData,
  type WrappedExtras,
} from "./wrappedData";

export function useWrappedData(
  history: WatchHistoryItem[],
  name: string,
  userId: string | undefined,
  demo: boolean,
  identity: WrappedCommunityIdentity = {}
) {
  const { username, bannerUrl } = identity;
  const reading = useQuery({
    queryKey: ["wrapped-reading", userId],
    enabled: !!userId && !demo,
    staleTime: 60000,
    queryFn: async ({ signal }) => {
      const rows: MangaReadlistItem[] = [];
      for (let offset = 0; ; ) {
        const { data, error } = await supabase
          .from("manga_readlist")
          .select("*")
          .eq("user_id", userId!)
          .order("id")
          .range(offset, offset + 499)
          .abortSignal(signal);
        if (error) throw error;
        if (!data?.length) break;
        rows.push(...(data as unknown as MangaReadlistItem[]));
        offset += data.length;
      }
      return rows;
    },
  });
  const references = useMemo(() => {
    const refs: WrappedCatalogReference[] = [
      ...history.filter((r) => new Date(r.watched_at).getFullYear() === 2026)
        .map((r) => ({ kind: "anime" as const, id: r.anime_id, anilist_id: r.anilist_id, mal_id: r.mal_id })),
      ...(reading.data || []).map((r) => ({ kind: r.format === "novel" ? "novels" as const : "manga" as const,
        id: r.manga_id, anilist_id: r.anilist_id, mal_id: r.mal_id })),
    ];
    return [...new Map(refs.map((ref) => [JSON.stringify(ref), ref])).values()]
      .sort((a, b) => `${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`));
  }, [history, reading.data]);
  const grouped = useMemo(() => ({
    anime: references.filter((ref) => ref.kind === "anime"),
    manga: references.filter((ref) => ref.kind === "manga"),
    novels: references.filter((ref) => ref.kind === "novels"),
  }), [references]);
  const [animeCatalog, mangaCatalog, novelCatalog] = useQueries({ queries:
    (["anime", "manga", "novels"] as const).map((kind) => ({
    queryKey: ["wrapped-catalog-independent-v3", userId, kind, grouped[kind]],
    enabled: !!userId && !demo && grouped[kind].length > 0,
    staleTime: 3600000,
    // A timed-out optional source should expose retry immediately, not start
    // another full loading cycle while the user waits on the chapter.
    retry: false,
    networkMode: "always" as const,
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchWrappedCatalog(grouped[kind], signal),
  })) });
  const state = (query: typeof animeCatalog, count: number): "ready" | "loading" | "error" =>
    query.isError || query.data?.incomplete ? "error" : count && query.isPending ? "loading" : "ready";
  const animeState = state(animeCatalog, grouped.anime.length);
  const mangaState = reading.isError ? "error" : reading.isLoading ? "loading" : state(mangaCatalog, grouped.manga.length);
  const novelState = reading.isError ? "error" : reading.isLoading ? "loading" : state(novelCatalog, grouped.novels.length);
  const ratings = useQuery({
    queryKey: ["wrapped-ratings", userId],
    enabled: !!userId && !demo,
    staleTime: 300000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const rows: NonNullable<WrappedExtras["ratings"]> = [];
      for (let offset = 0; ; ) {
        const { data, error } = await supabase
          .from("ratings")
          .select("id,anime_id,rating,created_at")
          .eq("user_id", userId!)
          .order("id")
          .range(offset, offset + 499)
          .abortSignal(signal);
        if (error) throw error;
        if (!data?.length) break;
        rows.push(...data);
        offset += data.length;
      }
      return rows;
    },
  });
  const characters = useCharacterFavorites(userId);
  const community = useQuery({
    queryKey: ["wrapped-community", userId],
    enabled: !!userId && !demo,
    staleTime: 60000,
    retry: 1,
    queryFn: ({ signal }) => fetchWrappedCommunityCounts(userId!, signal),
  });
  const data = useMemo(
    () =>
      demo
        ? demoWrappedData
        : buildWrappedData(history, name, {
            reading: reading.data,
            readingState: reading.isError
              ? "error"
              : reading.isLoading
              ? "loading"
              : "ready",
            catalog: [...(animeCatalog.data?.titles || []), ...(mangaCatalog.data?.titles || []), ...(novelCatalog.data?.titles || [])],
            taxonomyStates: { anime: animeState, manga: mangaState, novels: novelState },
            taxonomyState: [animeState, mangaState, novelState].includes("error") ? "error"
              : [animeState, mangaState, novelState].includes("loading") ? "loading" : "ready",
            ratings: ratings.data,
            characters: characters.data,
            community: community.isError || ratings.isError
              ? pendingWrappedCommunity({ username, bannerUrl }, "error")
              : community.isLoading || ratings.isLoading || !community.data
              ? pendingWrappedCommunity({ username, bannerUrl }, "loading")
              : buildWrappedCommunity(history, community.data, ratings.data?.length || 0, { username, bannerUrl }),
          }),
    [
      demo,
      history,
      name,
      reading.data,
      reading.isError,
      reading.isLoading,
      animeCatalog.data,
      mangaCatalog.data,
      novelCatalog.data,
      animeState,
      mangaState,
      novelState,
      ratings.data,
      characters.data,
      community.data,
      community.isError,
      community.isLoading,
      ratings.isError,
      ratings.isLoading,
      username,
      bannerUrl,
    ]
  );
  return { data, retryReading: () => { void reading.refetch();
    void animeCatalog.refetch(); void mangaCatalog.refetch(); void novelCatalog.refetch();
    void community.refetch(); void ratings.refetch(); } };
}
