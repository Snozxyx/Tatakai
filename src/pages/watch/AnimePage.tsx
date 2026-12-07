import { PageLoader } from '@/components/layout/PageLoader';
import { SlidingTabList } from '@/components/ui/sliding-tab-list';
import { DetailTag, DetailTooltip } from '@/components/media/DetailTooltip';
import '@/components/anime/detail-polish.css';
import '@/components/layout/catalog-polish.css';
import { CharacterQuickFavorite } from '@/components/media/MediaLibraryMenu';
import { MobileDetailQuickActions } from '@/components/anime/MobileDetailQuickActions';
import '@/components/anime/mobile-detail.css';
import type { CatalogDetailProps } from "@/components/extensions/CatalogSourceContext";
import { RelatedTitlePanel } from "@/components/media/RelatedTitlePanel";
import { createRelatedTitle } from "@/lib/relatedTitle";
import uiI18n from '@/lib/uiI18n';
import { MediaPreviewButton } from '@/components/media/MediaPreviewButton';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
/**
 * AnimePage.tsx
 * Dynamic Anime detail and episode listing page.
 * Features:
 * - Dynamic Video Background Hero
 * - Intelligent episode grouping
 * - Series Relation Tree matching the Watch Order rail design
 * - Integration with Jikan for HQ covers
 */

import { lazy, useMemo, useEffect, useState, useRef } from "react";
import { useAppThemePresentation } from '@/hooks/ui/useAppThemePresentation';
import { useParams, useNavigate, Link } from "react-router-dom";
import { useRecordTitleVisit } from '@/hooks/user/useRecentTitleVisits';
import { ANILIST_GRAPHQL_ENDPOINT, resolveApiV3Base } from "@/lib/api/backendOrigin";
import { useAnimeInfo, useEpisodes, useNextEpisodeSchedule } from "@/hooks/api/useAnimeData";
import { useAnimeSeasons } from "@/hooks/api/useAnimeSeasons";
import { useAniListRecommendations } from "@/hooks/api/useAniListRecommendations";
import { useRecommendationEngine } from "@/hooks/api/useRecommendationEngine";
import { useAuth } from "@/contexts/AuthContext";
import { ContentEditSheet, type EditableColumns } from "@/components/admin/ContentEditSheet";
import { Button } from "@/components/ui/button";
import { contentGraph, toAnimeCard } from "@/core";
import type { MediaRelation } from "@/core/content/types";
import type { AnimeCard } from "@/types/anime";
import { Background } from "@/components/layout/Background";
import { MobileNav } from "@/components/layout/MobileNav";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { Skeleton } from "@/components/ui/skeleton-custom";
import { AnimeGrid } from "@/components/anime/AnimeGrid";
import { VideoBackground } from "@/components/anime/VideoBackground";
import { AnimeDetailHero, AnimeDetailPoster, AnimeDetailContent, AnimeDetailTitle, AnimeDetailDescription, AnimeDetailFacts, AnimeDetailActions, AnimeDetailPrimaryAction } from '@/components/anime/AnimeDetailLayout';
import { EpisodeComments } from "@/components/video/EpisodeComments";
import { RatingsSection } from "@/components/anime/RatingsSection";
import { AnimeStills } from "@/components/anime/AnimeStills";
import { WatchlistButton } from "@/components/anime/WatchlistButton";
import { ShareButton } from "@/components/anime/ShareButton";
import { AddToPlaylistButton } from "@/components/playlist/AddToPlaylistButton";
import { OpenInAppButton } from "@/components/common/OpenInAppButton";
import { NextEpisodeSchedule } from "@/components/anime/NextEpisodeSchedule";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { getProxiedImageUrl, fetchJikanCover, fetchProducerAnimes } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import {
  Loader2,
  Search,
  ArrowLeft,
  Play,
  Star,
  Calendar,
  Clock,
  Film,
  Tv,
  Layers,
  Users,
  Download,
  CloudDownload,
  Sparkles,
  PenTool,
  ExternalLink as ExternalLinkIcon,
  GitGraph,
  ArrowRight,
  ChevronRight,
  ChevronLeft,
  LayoutGrid,
  List,
  Tag,
  Pencil,
  Database,
  CheckCircle2,
} from "lucide-react";
import { SeasonDownloadModal } from "@/components/anime/SeasonDownloadModal";
import { Helmet } from "react-helmet-async";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { fetchCombinedSources, isEpisodeUnaired } from "@/lib/api";
import { useIsNativeApp, useIsDesktopApp, useIsMobileApp } from '@/hooks/ui/useIsNativeApp';
import { setViewingRpc, clearDiscordRpc } from '@/lib/discordRpc';
import { useIsMobile } from '@/hooks/ui/use-mobile';
import { Capacitor } from '@capacitor/core';

const EPISODES_PER_GROUP = 24;
const CinemaAnimePage = lazy(() => import('@/themes/cinema/CinemaAnimePage'));

import { ExtensionSlot } from "@/core/extensions/ExtensionSlot";
import { useContentSafetySettings } from "@/hooks/user/useContentSafetySettings";
import { AdultWarningGate } from "@/components/content/AdultWarningGate";
import { TatakaiAnimeViews } from '@/components/media/TatakaiAnimeViews';

// --- Helper Component: Relation Tree ---
// Renders the "Series Tree" relations with the SAME 16:9 rail card design as the
// Watch Order section (rounded cover, top-left status badge, "N EPS" pill,
// title + format · year meta below) so related-media reads consistently across
// the page. Relations carry no rating, so that segment is simply omitted.
function RelationTree({ relations }: { relations: MediaRelation[] }) {
  useUiTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);

  if (relations.length === 0) return null;

  const scroll = (direction: 'left' | 'right') => {
    scrollRef.current?.scrollBy({ left: direction === 'left' ? -450 : 450, behavior: 'smooth' });
  };

  return (
    <div className="relative group/rail">
      <button
        type="button"
        onClick={() => scroll('left')}
        aria-label={uiI18n.t('app.scroll_series_tree_left_b8db9779')}
        className="absolute -left-3 top-1/2 -translate-y-8 z-20 w-10 h-10 rounded-full bg-black/80 hover:bg-black text-white border border-white/10 hidden md:flex items-center justify-center opacity-0 group-hover/rail:opacity-100 transition-[color,background-color,border-color,opacity] shadow-xl backdrop-blur-md"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>

      <div ref={scrollRef} className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide scroll-smooth">
      {relations.map((rel, index) => {
        const fmt = rel.format?.toUpperCase() || '';
        const isNovel = fmt.includes('NOVEL');
        const isManga = fmt.includes('MANGA') || fmt.includes('ONE_SHOT');
        const to = isNovel ? '/novel/comingsoon' : isManga ? `/manga/${rel.id}` : `/anime/${rel.id}`;
        const title = rel.titleEnglish || rel.titleRomaji || uiI18n.t('app.untitled_621521f9');
        const relLabel = (rel.relationType || 'RELATED').replace(/_/g, ' ');
        const year = rel.seasonYear || rel.startDate?.year;

        return (
          <Link
            key={`${rel.id}-${index}`}
            to={to}
            className="group flex-shrink-0 w-60 sm:w-64 md:w-72 block transition-transform"
          >
            <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden bg-muted/40 transition-[color,background-color,border-color,opacity] duration-300  hover:ring-2 hover:ring-white/40">
              <img
                src={getProxiedImageUrl(rel.coverImage || '')}
                alt={title}
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-500 "
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/30" />

              {/* Relation type badge — top-left */}
              <div className="absolute top-2.5 left-2.5">
                <span className="px-2.5 py-1 rounded-md bg-black/80 text-white text-xs font-medium normal-case tracking-normal backdrop-blur-md border border-white/10 shadow-md">
                  {relLabel}
                </span>
              </div>

              {/* Episode count badge — bottom-right */}
              {rel.episodes ? (
                <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/80 text-white text-xs font-medium normal-case tracking-normal backdrop-blur-md border border-white/10 shadow-md">
                  {rel.episodes} {uiI18n.t('app.eps_65884e31')}
                </div>
              ) : null}
            </div>

            {/* Title & Metadata below card */}
            <div className="mt-2.5 px-1">
              <h4
                className="text-sm font-medium truncate text-foreground group-hover:text-primary transition-colors"
                title={title}
              >
                {title}
              </h4>
              <div className="flex items-center gap-1.5 mt-1 text-xs text-muted-foreground font-medium">
                <span>{rel.format || uiI18n.t('app.tv_56ab49a5')}</span>
                {year && (
                  <>
                    <span>·</span>
                    <span>{year}</span>
                  </>
                )}
              </div>
            </div>
          </Link>
        );
      })}
      </div>

      <button
        type="button"
        onClick={() => scroll('right')}
        aria-label={uiI18n.t('app.scroll_series_tree_right_37e703d6')}
        className="absolute -right-3 top-1/2 -translate-y-8 z-20 w-10 h-10 rounded-full bg-black/80 hover:bg-black text-white border border-white/10 hidden md:flex items-center justify-center opacity-0 group-hover/rail:opacity-100 transition-[color,background-color,border-color,opacity] shadow-xl backdrop-blur-md"
      >
        <ChevronRight className="w-5 h-5" />
      </button>
    </div>
  );
}

export default function AnimePage({ catalogId, sourceContext }: CatalogDetailProps = {}) {
  useUiTranslation();
  const { animeId: routeId } = useParams<{ animeId: string }>();
  const animeId = catalogId || routeId;
  const cinema = useAppThemePresentation() === 'cinema' && !sourceContext;
  const navigate = useNavigate();
  const routeAnimeId = animeId;
  const { isAdmin } = useAuth();
  const [editOpen, setEditOpen] = useState(false);

  const { data: animeData, isLoading: loadingInfo, error: animeError } = useAnimeInfo(routeAnimeId);
  useEffect(() => { if (sourceContext && !loadingInfo && (!animeData || animeError)) sourceContext.onUnavailable(); }, [sourceContext, loadingInfo, animeData, animeError]);
  const { data: mappingDebug } = useQuery({
    queryKey: ["anime-mapping-debug", routeAnimeId],
    queryFn: async () => {
      if (!routeAnimeId) return null;
      const res = await fetch(`${resolveApiV3Base()}/content/${encodeURIComponent(routeAnimeId)}`);
      if (!res.ok) return null;
      const json = await res.json();
      return json?.data ?? null;
    },
    enabled: !!routeAnimeId,
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (!import.meta.env.DEV || !mappingDebug) return;
    
    // Extract any additional mapping IDs from debug data
    const tmdbId = mappingDebug.tmdbId || mappingDebug.media?.tmdbId || 
                 mappingDebug.media?.externalLinks?.find((l: any) => l.site.toLowerCase() === 'tmdb')?.url.split('/').pop();

    console.debug("[AnimePage] Comprehensive Mapping Debug", {
      tatakaiId: mappingDebug.media?.tatakaiId || mappingDebug.id,
      anilistId: mappingDebug.media?.anilistId || mappingDebug.anilistId,
      malId: mappingDebug.media?.malId || mappingDebug.malId,
      tmdbId,
      source: mappingDebug.source || mappingDebug.media?.source_api,
      raw: mappingDebug
    });
  }, [mappingDebug]);

  const anilistId = animeData?.moreInfo?.anilistId || mappingDebug?.media?.anilistId || mappingDebug?.anilistId || null;
  const parsedAniListId = useMemo(() => {
    if (anilistId != null) {
      const num = Number(anilistId);
      if (Number.isFinite(num) && num > 0) return num;
    }
    const rawId = routeAnimeId || '';
    const numericMatch = rawId.match(/^anilist[:_-]?(\d+)$/i) || rawId.match(/^(\d+)$/);
    if (numericMatch?.[1]) {
      const num = Number(numericMatch[1]);
      if (Number.isFinite(num) && num > 0) return num;
    }
    return undefined;
  }, [anilistId, routeAnimeId]);

  const previewTitles = useMemo(() => {
    if (!animeData?.info?.name) return [];
    return [
      animeData.info.name,
      (animeData.info as any).japaneseName,
      (animeData.info as any).englishName,
    ].filter(Boolean) as string[];
  }, [animeData?.info]);

  const contentAnimeId = useMemo(() => {
    if (anilistId && Number.isFinite(Number(anilistId))) return String(anilistId);
    if (!routeAnimeId) return undefined;
    return routeAnimeId;
  }, [routeAnimeId, anilistId]);

  const seasonsQueryId = useMemo(() => {
    if (anilistId && Number.isFinite(Number(anilistId))) return String(anilistId);
    if (routeAnimeId && /^\d+$/.test(routeAnimeId)) return routeAnimeId;
    return undefined;
  }, [anilistId, routeAnimeId]);

  const { data: seasonsData } = useAnimeSeasons(seasonsQueryId);
  const watchOrderScrollRef = useRef<HTMLDivElement>(null);

  // Tags query from AniList (with fallback to moreInfo.tags)
  const { data: directAniListTags = [] } = useQuery({
    queryKey: ['anime-tags-direct', parsedAniListId],
    queryFn: async () => {
      if (!parsedAniListId) return [];
      const gql = `
        query ($id: Int) {
          Media(id: $id, type: ANIME) {
            tags {
              id
              name
              category
              description
              rank
              isMediaSpoiler
              isGeneralSpoiler
              isAdult
            }
          }
        }
      `;
      try {
        const res = await fetch(ANILIST_GRAPHQL_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: gql, variables: { id: parsedAniListId } }),
        });
        if (!res.ok) return [];
        const json = await res.json();
        return (json?.data?.Media?.tags ?? []) as Array<{
          id: number;
          name: string;
          category?: string;
          description?: string;
          rank?: number;
          isMediaSpoiler?: boolean;
          isGeneralSpoiler?: boolean;
          isAdult?: boolean;
        }>;
      } catch {
        return [];
      }
    },
    enabled: Boolean(parsedAniListId),
    staleTime: 60 * 60 * 1000,
  });

  const animeTags = useMemo(() => {
    const raw = directAniListTags.length > 0 ? directAniListTags : ((animeData?.moreInfo?.tags || []) as any[]);
    return raw.filter((t) => !t.isMediaSpoiler && !t.isGeneralSpoiler);
  }, [directAniListTags, animeData?.moreInfo?.tags]);

  const [selectedEpisodeGroup, setSelectedEpisodeGroup] = useState(0);
  const [episodeQuery, setEpisodeQuery] = useState("");
  const [episodeLayout, setEpisodeLayout] = useState<"grid" | "compact">("compact");

  const { data: episodesData, isLoading: loadingEpisodes } = useEpisodes(sourceContext ? undefined : contentAnimeId);
  const { data: nextEpisodeSchedule } = useNextEpisodeSchedule(contentAnimeId);

  /**
   * Episodes matching the search box, or all of them when it is empty.
   *
   * Matches the number, the title, every localized title ani.zip carries and the
   * synopsis — so "temple" finds the episode by what happens in it, not just by
   * what it is called.
   */
  const filteredEpisodes = useMemo(() => {
    const episodes = episodesData?.episodes || [];
    const needle = episodeQuery.trim().toLowerCase();
    if (!needle) return episodes;

    return episodes.filter((ep) => {
      if (String(ep.number) === needle) return true;
      const haystack = [
        ep.title,
        ep.overview,
        ...Object.values(ep.titles ?? {}),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [episodesData?.episodes, episodeQuery]);

  const episodeGroups = useMemo(() => {
    const episodes = filteredEpisodes;
    if (episodes.length <= EPISODES_PER_GROUP) return [episodes];

    const groups: typeof episodes[] = [];
    for (let index = 0; index < episodes.length; index += EPISODES_PER_GROUP) {
      groups.push(episodes.slice(index, index + EPISODES_PER_GROUP));
    }
    return groups;
  }, [filteredEpisodes]);

  /**
   * Thumbnails are only worth a card grid if there are thumbnails. ani.zip covers
   * most catalogued shows but not all, and a wall of empty 16:9 boxes reads worse
   * than the numbered pills, so the default follows the data.
   */
  const episodesHaveThumbnails = useMemo(() => {
    const episodes = episodesData?.episodes || [];
    if (episodes.length === 0) return false;
    const withImage = episodes.filter((ep) => Boolean(ep.image)).length;
    return withImage / episodes.length >= 0.5;
  }, [episodesData?.episodes]);

  useEffect(() => {
    setEpisodeLayout(episodesHaveThumbnails ? "grid" : "compact");
  }, [episodesHaveThumbnails]);

  // A filtered-down list has its own grouping; jumping back to the first group
  // keeps the range buttons and the rendered slice in agreement.
  useEffect(() => {
    setSelectedEpisodeGroup(0);
  }, [episodeQuery]);

  // Get MAL/AniList IDs from Tatakai API response
  const malId = animeData?.moreInfo?.malId || null;

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    console.debug("[AnimePage] External IDs Debug", {
      routeAnimeId,
      contentAnimeId,
      malId,
      anilistId,
      hasAnimeData: Boolean(animeData),
    });
  }, [routeAnimeId, contentAnimeId, malId, anilistId, Boolean(animeData)]);

  // Fetch highest quality cover from Jikan (MAL large_image_url) when malId is known
  const { data: hqPoster } = useQuery({
    queryKey: ['jikan-cover', malId],
    queryFn: () => fetchJikanCover(malId, animeData?.info?.poster ?? ''),
    enabled: !!malId,
    staleTime: 1000 * 60 * 60 * 24, // 24h — covers don't change often
  });

  const producerNames = useMemo<string[]>(() => {
    const rawProducers = animeData?.moreInfo?.producers;
    const fromPayload = Array.isArray(rawProducers)
      ? rawProducers.map((producer) => String(producer || '').trim()).filter(Boolean)
      : [];

    if (fromPayload.length > 0) {
      return Array.from(new Set(fromPayload));
    }

    const studioText = String(rawProducers || animeData?.moreInfo?.studios || '').trim();
    if (!studioText) return [];

    return Array.from(
      new Set(
        studioText
          .split(',')
          .map((studio) => studio.trim())
          .filter(Boolean)
      )
    );
  }, [animeData?.moreInfo?.producers, animeData?.moreInfo?.studios]);

  const producerRequestCandidates = useMemo(() => {
    const slugifyProducer = (value: string) => {
      return value
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    };

    const studios = String(animeData?.moreInfo?.studios || '').split(',').map(name => name.trim()).filter(Boolean);
    const candidates = new Map<string, string>();
    for (const name of [...studios, ...producerNames]) {
      for (const term of [name, slugifyProducer(name)]) {
        if (term && !candidates.has(term)) candidates.set(term, name);
      }
    }

    return [...candidates];
  }, [animeData?.moreInfo?.studios, producerNames]);

  const { data: producerAnimeData } = useQuery({
    queryKey: ['producer-anime', producerRequestCandidates],
    queryFn: async () => {
      for (const [candidate, name] of producerRequestCandidates) {
        try {
          const response = await fetchProducerAnimes(candidate, 1);
          if (Array.isArray(response?.animes) && response.animes.length > 0) {
            return { ...response, producerName: name };
          }
        } catch {
          // Try the next candidate (slug/raw producer variant).
        }
      }

      return null;
    },
    enabled: producerRequestCandidates.length > 0,
    staleTime: 1000 * 60 * 5,
    retry: 1,
  });

  const producerAnimes = useMemo(() => {
    const currentId = String(contentAnimeId || '').trim().toLowerCase();
    const rows = Array.isArray(producerAnimeData?.animes) ? producerAnimeData.animes : [];

    return rows
      .filter((anime) => String(anime?.id || '').trim().toLowerCase() !== currentId)
      .slice(0, 6);
  }, [producerAnimeData?.animes, contentAnimeId]);
  

  const isNative = useIsNativeApp(); // Any native app (desktop or mobile)
  const isDesktopApp = useIsDesktopApp(); // Only Electron/Tauri
  const isMobileNative = useIsMobileApp(); // Only Capacitor (Android/iOS)
  const isMobile = useIsMobile(); // Screen width based check

  useEffect(() => {
    const title = animeData?.info?.name;
    if (!title) return;
    setViewingRpc({
      animeTitle: title,
      animeImageUrl: animeData?.info?.poster,
      animeUrl: `https://tatakai.app/anime/${contentAnimeId}`,
    });
    return () => {
      clearDiscordRpc();
    };
  }, [animeData?.info?.name, animeData?.info?.poster, contentAnimeId]);
  
  // Show sidebar on desktop (web or app), but not on mobile (web or app)
  const showSidebar = !isMobile;
  
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);

  // ── Mature-content gate ──────────────────────────────────────────────────────
  const { settings: contentSafetySettings, updateSettings: updateContentSafetySettings } =
    useContentSafetySettings();
  const [allowAdultForSession, setAllowAdultForSession] = useState(false);

  // handleDownloadEpisode removed as per user request to only keep season download here

  // Use HiAnime seasons directly - they have proper season titles like "Season 1", "Season 2", etc.
  const allSeasons = Array.isArray(seasonsData) ? seasonsData : [];

  // Start at the first aired episode (unaired entries are schedule-only).
  const handleWatchNow = () => {
    if (sourceContext) { sourceContext.open(); return; }
    const firstAired = episodesData?.episodes.find((e) => !isEpisodeUnaired(e));
    const target = firstAired ?? episodesData?.episodes[0];
    if (target) {
      navigate(`/watch/${encodeURIComponent(target.episodeId)}`);
    }
  };

  const handleEpisodeClick = (episodeId: string) => {
    // Unaired entries are listed for schedule visibility but must never reach
    // the player: with no legitimate streams, resolution can fall back to an
    // unrelated title's sources (reported as another show playing instead).
    const ep = episodesData?.episodes.find((e) => e.episodeId === episodeId);
    if (isEpisodeUnaired(ep)) return;
    navigate(`/watch/${encodeURIComponent(episodeId)}`);
  };

  const info = animeData?.info;
  useRecordTitleVisit(
    !sourceContext && !animeError && !loadingInfo ? info?.name : undefined,
    info?.poster,
    Boolean(animeData?.isAdult),
  );
  const moreInfo = animeData?.moreInfo;

  const relatedAnime = useMemo<AnimeCard[]>(() => {
    if (!info || !moreInfo) return [];
    const relations = (moreInfo.relations || []) as MediaRelation[];
    const seen = new Set<string>();
    return relations
      .map((rel) => {
        const id = String(rel.id || '').trim();
        if (!id) return null;
        if (String(contentAnimeId || '') === id) return null;
        if (seen.has(id)) return null;
        
        const isManga = rel.format && ['MANGA', 'ONE_SHOT', 'NOVEL'].includes(rel.format as any);
        if (isManga) return null;

        seen.add(id);
        return {
          id,
          name: rel.titleEnglish ?? rel.titleRomaji ?? "Untitled",
          poster: rel.coverImage || info.poster,
          type: rel.format || undefined,
          episodes: { sub: 0, dub: 0 },
          mediaType: 'anime',
        } as any;
      })
      .filter(Boolean) as AnimeCard[];
  }, [moreInfo, info, contentAnimeId]);

  const relatedManga = useMemo<AnimeCard[]>(() => {
    if (!info || !moreInfo) return [];
    const relations = (moreInfo.relations || []) as MediaRelation[];
    const seen = new Set<string>();
    return relations
      .map((rel) => {
        const id = String(rel.id || '').trim();
        if (!id) return null;
        if (String(contentAnimeId || '') === id) return null;
        if (seen.has(id)) return null;

        const isManga = rel.format && ['MANGA', 'ONE_SHOT', 'NOVEL'].includes(rel.format as any);
        if (!isManga) return null;

        seen.add(id);
        return {
          id,
          name: rel.titleEnglish ?? rel.titleRomaji ?? "Untitled",
          poster: rel.coverImage || info.poster,
          type: rel.format || undefined,
          episodes: { sub: 0, dub: 0 },
          mediaType: 'manga',
        } as any;
      })
      .filter(Boolean) as AnimeCard[];
  }, [moreInfo, info, contentAnimeId]);

  const genreSeeds = useMemo(
    () => (moreInfo?.genres || []).filter(Boolean).slice(0, 2),
    [moreInfo?.genres]
  );
  const { data: recommendationRows, isLoading: loadingSimilarRecommendations } = useQuery({
    queryKey: ["anime-recommendations", contentAnimeId, genreSeeds.join("|")],
    queryFn: async () => {
      if (genreSeeds.length === 0) return [] as AnimeCard[];
      const result = await contentGraph.search({
        genres: genreSeeds,
        page: 1,
        perPage: 12,
        sortBy: "POPULARITY_DESC",
        isAdult: false,
      });
      return result.media.map(toAnimeCard);
    },
    enabled: genreSeeds.length > 0,
    staleTime: 5 * 60 * 1000,
  });

  // AniList's crowd-curated picks for this exact title (mirror-proxied, never direct).
  const includeAdultRecs = !!contentSafetySettings?.showAdultEverywhere;
  const { recommendations: anilistRecs, isLoading: loadingAniListRecommendations } = useAniListRecommendations(parsedAniListId, {
    mediaType: "ANIME",
    includeAdult: includeAdultRecs,
    limit: isMobile ? 12 : 24,
  });
  // The app's own personalized engine (same source as the Recommendations page).
  const { recommendations: engineRecs, isLoading: loadingPersonalizedRecommendations } = useRecommendationEngine({ limit: isMobile ? 12 : 24 });
  const loadingRecommendations = loadingSimilarRecommendations || loadingAniListRecommendations || loadingPersonalizedRecommendations;

  // Merge AniList (primary) + engine (personalized) + genre-search (fallback),
  // deduped by id and with the current title removed.
  const recommendedAnimes = useMemo<AnimeCard[]>(() => {
    const currentId = String(contentAnimeId || "");
    const seen = new Set<string>();
    const out: AnimeCard[] = [];
    const push = (card: AnimeCard | null | undefined) => {
      if (!card) return;
      const id = String(card.id || "").trim();
      if (!id || id === currentId || seen.has(id)) return;
      seen.add(id);
      out.push(card);
    };

    for (const r of anilistRecs) {
      push({
        id: String(r.anilistId),
        name: r.title,
        jname: r.jtitle,
        poster: r.poster,
        type: r.format ?? undefined,
        rating: r.averageScore ? (r.averageScore / 10).toFixed(1) : undefined,
        episodes: { sub: 0, dub: 0 },
        malId: r.malId ?? undefined,
        anilistId: r.anilistId,
        isAdult: r.isAdult,
        year: r.seasonYear ?? undefined,
        mediaType: "anime",
      } as AnimeCard);
    }

    for (const rec of engineRecs) {
      const a = rec.anime;
      push({
        id: String(a.id),
        name: a.title,
        poster: a.poster ?? "",
        type: a.format ?? undefined,
        rating: a.averageScore ? (a.averageScore / 10).toFixed(1) : undefined,
        episodes: { sub: 0, dub: 0 },
        malId: a.malId ?? undefined,
        anilistId: a.anilistId ?? undefined,
        year: a.year ?? undefined,
        mediaType: "anime",
      } as AnimeCard);
    }

    for (const row of recommendationRows || []) {
      push({ ...(row as AnimeCard), mediaType: "anime" } as AnimeCard);
    }

    return out.slice(0, isMobile ? 10 : 14);
  }, [anilistRecs, engineRecs, recommendationRows, contentAnimeId, isMobile]);

  useEffect(() => {
    setSelectedEpisodeGroup(0);
  }, [contentAnimeId]);

  if (cinema && !animeData && !loadingInfo) {
    return <div className="cinema-page cinema-width cinema-empty" role="alert">
      <p>{uiI18n.t('app.failed_to_load_af14db26')}</p>
      <Link to="/browse" className="cinema-primary">{uiI18n.t('app.go_back_home_6b131224')}</Link>
    </div>;
  }

  if (loadingInfo) return <PageLoader />;

  if (!animeData) {
    // Diagnostics: surface exactly why the lookup failed for this route id so
    // "certain anime" failures are inspectable in the console.
    console.warn('[AnimePage] Anime details not available', {
      routeAnimeId,
      resolvedAnilistId: anilistId,
      error: animeError instanceof Error ? animeError.message : animeError,
      hint: 'Set localStorage.tatakaiMediaDebug="1" and reload for the full [getMedia] resolution trace.',
    });
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-medium mb-2">{uiI18n.t('app.anime_details_not_available_c1c40973')}</h1>
          <p className="text-muted-foreground mb-4">{uiI18n.t('app.we_couldn_t_retrieve_the_information_for_this_an_81c6f502')}</p>
          {import.meta.env.DEV && animeError instanceof Error && (
            <pre className="text-xs text-destructive/80 max-w-md mx-auto mb-4 whitespace-pre-wrap break-words">
              {uiI18n.t('app.id_i18n_value_0_i18n_value_1_d09e28bf', { value0: routeAnimeId, value1: animeError.message })}
            </pre>
          )}
          <button onClick={() => navigate("/")} className="px-6 py-2 bg-primary text-primary-foreground rounded-full hover:brightness-110">
            {uiI18n.t('app.go_back_home_6b131224')}
          </button>
        </div>
      </div>
    );
  }

  const totalEpisodes = episodesData?.episodes?.length || 0;
  const matchedEpisodes = filteredEpisodes.length;
  const isFilteringEpisodes = episodeQuery.trim().length > 0;
  // The search box appears at the point the plain grid stops being scannable.
  const showEpisodeToolbar = totalEpisodes > EPISODES_PER_GROUP || episodesHaveThumbnails;
  const hasEpisodeGroups = matchedEpisodes > EPISODES_PER_GROUP;
  const activeEpisodeGroup = Math.min(selectedEpisodeGroup, Math.max(episodeGroups.length - 1, 0));
  const visibleEpisodes = episodeGroups[activeEpisodeGroup] || filteredEpisodes;

  // Drop the alias that already reads as the page heading so the list doesn't
  // start by repeating the title above it.
  const titleAliases = ((moreInfo?.titleAliases as string[] | undefined) ?? []).filter(
    (alias) => alias.toLowerCase() !== String(info?.name ?? '').toLowerCase()
  );

  if (!info || !moreInfo) return null;

  const requiresAdultWarning =
    Boolean(animeData.isAdult) &&
    contentSafetySettings.warnBeforeAdultOpen &&
    !allowAdultForSession;

  if (requiresAdultWarning) {
    return (
      <div className="catalog-page detail-page min-h-screen bg-background text-foreground overflow-x-hidden">
        <Background quiet />
        <main
          className={cn(
            "relative z-10 py-8 max-w-[980px] mx-auto pb-24",
            isDesktopApp ? "px-4" : "pl-6 md:pl-32 pr-6",
          )}
        >
          <AdultWarningGate
            title={info.name}
            mediaLabel="anime"
            onBack={() => navigate('/browse')}
            onContinue={() => setAllowAdultForSession(true)}
            onAlwaysShow={() => {
              updateContentSafetySettings({
                showAdultEverywhere: true,
                warnBeforeAdultOpen: false,
              });
              setAllowAdultForSession(true);
            }}
          />
        </main>
        <MobileNav />
      </div>
    );
  }

  const relatedTitle = createRelatedTitle({
    kind: 'anime',
    ids: [contentAnimeId, routeAnimeId, info.id],
    anilistId: parsedAniListId,
    names: [...previewTitles, ...titleAliases],
    includeNsfw: includeAdultRecs,
  });
  const studioCatalogTitle = uiI18n.t('app.more_from_i18n_value_0_85f565d6', { value0: producerAnimeData?.producerName || producerNames[0] || 'this producer' });

  const metadata = (
      <Helmet>
        <title>{info.name} {uiI18n.t('app.anime_on_tatakai_168819b7')}</title>
        <meta name="description" content={info.description?.slice(0, 160) || `Track ${info.name}, rate it, and add it to your lists on Tatakai.`} />
        <meta property="og:title" content={`${info.name} — Anime on Tatakai`} />
        <meta property="og:description" content={info.description?.slice(0, 160) || `Track and discuss ${info.name} on Tatakai — the otaku community.`} />
        <meta property="og:image" content={info.poster} />
        <meta property="og:type" content="video.other" />
        <meta property="og:url" content={`${window.location.origin}/anime/${contentAnimeId}`} />
        <meta property="og:site_name" content="Tatakai" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={`${info.name} — Anime on Tatakai`} />
        <meta name="twitter:description" content={info.description?.slice(0, 100) || `${info.name} on Tatakai`} />
        <meta name="twitter:image" content={info.poster} />
        <link rel="canonical" href={`${window.location.origin}/anime/${contentAnimeId}`} />
        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@type": "TVSeries",
            name: info.name,
            url: `${window.location.origin}/anime/${contentAnimeId}`,
            ...(info.description ? { description: info.description.slice(0, 5000) } : {}),
            ...(info.poster ? { image: info.poster } : {}),
            isPartOf: { "@type": "WebSite", name: "Tatakai", url: "https://tatakai.app" },
          })}
        </script>
      </Helmet>
  );
  const downloadDialog = (isMobileNative || isDesktopApp) && episodesData && (
    <SeasonDownloadModal
      isOpen={isDownloadModalOpen}
      onClose={() => setIsDownloadModalOpen(false)}
      episodes={episodesData.episodes}
      animeName={info.name}
      posterUrl={info.poster}
      animeId={contentAnimeId}
      anilistId={anilistId ? Number(anilistId) || null : null}
      malId={malId ? Number(malId) || null : null}
    />
  );

  const schedule = nextEpisodeSchedule?.airingISOTimestamp && (
    <NextEpisodeSchedule
      animeId={contentAnimeId!}
      animeName={info.name}
      animePoster={info.poster}
      anilistId={Number(anilistId || moreInfo.anilistId) || null}
      airingTime={nextEpisodeSchedule.airingISOTimestamp}
      nextEpisodeNumber={nextEpisodeSchedule.episode || (info.stats.episodes.sub || info.stats.episodes.dub || 0) + 1}
      dayOfWeek={nextEpisodeSchedule.dayOfWeek}
      episodeTitle={nextEpisodeSchedule.title}
      overview={nextEpisodeSchedule.overview}
      thumbnail={nextEpisodeSchedule.image}
    />
  );

  if (cinema) {
    return <>
      {metadata}
      <CinemaAnimePage
        anime={animeData}
        animeId={contentAnimeId || info.id}
        poster={hqPoster || info.poster}
        episodes={episodesData?.episodes}
        loadingEpisodes={loadingEpisodes}
        anilistId={anilistId || moreInfo.anilistId}
        malId={malId || moreInfo.malId}
        relatedAnime={relatedAnime}
        relatedManga={relatedManga}
        recommendations={recommendedAnimes}
        studioCatalog={producerAnimes.length ? { title: studioCatalogTitle, animes: producerAnimes } : undefined}
        loadingRecommendations={loadingRecommendations}
        relatedTitle={relatedTitle}
        schedule={schedule}
        onEpisode={handleEpisodeClick}
        onDownload={downloadDialog ? () => setIsDownloadModalOpen(true) : undefined}
      />
      {downloadDialog}
    </>;
  }

  return (
    <>
      {metadata}
      <div className="catalog-page detail-page min-h-screen bg-background text-foreground overflow-x-hidden">
        {/* Video Background Hero */}
        <VideoBackground
          animeId={contentAnimeId!}
          poster={info.poster}
          anilistId={sourceContext ? undefined : parsedAniListId}
          titles={previewTitles}
        >
          <main className={cn(
            "relative z-10 pr-6 py-6 max-w-[1600px] mx-auto pb-24 md:pb-6",
            isDesktopApp ? "pl-6" : "pl-6 md:pl-32" // Original web padding
          )}>
            {sourceContext?.header}
            {/* Back Button */}
            <button
              onClick={() => navigate('/browse')}
              className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors min-h-11 md:min-h-0 mb-4 md:mb-8"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>{uiI18n.t('app.back_b52b36b7')}</span>
            </button>

            {/* Hero Section */}
            <AnimeDetailHero className="mobile-detail-hero">
              {/* Poster */}
              <AnimeDetailPoster className="mobile-detail-poster relative">
                <img
                  src={hqPoster ?? getProxiedImageUrl(info.poster)}
                  alt={info.name}
                  className="w-full aspect-[2/3] object-cover"
                />
                <MediaPreviewButton url={hqPoster || info.poster} alt={info.name} />
              </AnimeDetailPoster>

              {/* Info */}
              <AnimeDetailContent>
                <div>
                  <AnimeDetailTitle className="mobile-detail-title">
                    {info.name}
                  </AnimeDetailTitle>
                  <MobileDetailQuickActions target="anime-episodes-section" label={uiI18n.t('app.episodes_49d641ba')}>
                    <AnimeDetailPrimaryAction
                      className="w-full justify-center"
                      onClick={handleWatchNow}
                      disabled={sourceContext ? !sourceContext.canOpen : loadingEpisodes || !episodesData?.episodes[0]}
                    >
                      <Play className="h-4 w-4 fill-background" />
                      {sourceContext?.resume ? 'Resume' : uiI18n.t('app.watch_now_fe70cb6e')}
                    </AnimeDetailPrimaryAction>
                  </MobileDetailQuickActions>
                  <ExtensionSlot slotId="anime-details-after-title" props={{ anime: animeData }} />

                  {/* Provenance badge (all visitors) + admin edit button */}
                  <div className="flex flex-wrap items-center gap-2 mb-4">
                    {moreInfo?.inDb ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {uiI18n.t('app.in_tatakai_db_41c5d242')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted text-muted-foreground text-xs font-medium">
                        <Database className="w-3.5 h-3.5" />
                        {uiI18n.t('app.not_in_db_yet_f43185d4')}
                      </span>
                    )}
                    {isAdmin && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1.5 text-xs"
                        onClick={() => setEditOpen(true)}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        {uiI18n.t('app.edit_content_0eea86f9')}
                      </Button>
                    )}
                  </div>

                  {isAdmin && moreInfo && (
                    <ContentEditSheet
                      open={editOpen}
                      onOpenChange={setEditOpen}
                      mediaType="anime"
                      title={info.name}
                      id={
                        (moreInfo.anilistId ? String(moreInfo.anilistId) : "") ||
                        moreInfo.tatakaiId ||
                        routeAnimeId ||
                        ""
                      }
                      initial={{
                        title_romaji: moreInfo.titleRomaji ?? "",
                        title_english: moreInfo.titleEnglish ?? "",
                        title_native: moreInfo.titleNative ?? "",
                        description: info.description ?? "",
                        cover_image_large: moreInfo.coverImageLarge ?? "",
                        cover_image_medium: moreInfo.coverImageMedium ?? "",
                        banner_image: moreInfo.bannerImage ?? "",
                        trailer_url: moreInfo.trailerUrl ?? "",
                        format: moreInfo.formatRaw ?? "",
                        status: moreInfo.statusRaw ?? "",
                        source: moreInfo.source ?? "",
                        country_of_origin: moreInfo.countryOfOrigin ?? "",
                        rating: moreInfo.rating ?? "",
                        season: moreInfo.season ?? "",
                        season_year: moreInfo.seasonYear ?? "",
                        episodes: moreInfo.episodesTotal ?? "",
                        duration: moreInfo.durationMin ?? "",
                        episode_sub_count: moreInfo.episodeSubCount ?? "",
                        episode_dub_count: moreInfo.episodeDubCount ?? "",
                        average_score: moreInfo.averageScore ?? "",
                        mean_score: moreInfo.meanScore ?? "",
                        popularity: moreInfo.popularity ?? "",
                        favourites: moreInfo.favourites ?? "",
                        genres: (moreInfo.genres ?? []).join(", "),
                      } satisfies Partial<EditableColumns>}
                    />
                  )}


                  {/* Stats */}
                  <div className="flex flex-wrap gap-4 mb-6">
                    <TatakaiAnimeViews animeId={contentAnimeId} variant="detail" />
                    {info.stats.rating && (
                      <DetailTooltip content={uiI18n.t('detailUi.rating')}>
                        <div tabIndex={0} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber/20 text-amber">
                          <Star className="w-4 h-4 fill-amber" />
                          <span className="font-medium">{info.stats.rating}</span>
                        </div>
                      </DetailTooltip>
                    )}
                    <DetailTooltip content={uiI18n.t('detailUi.format')}>
                      <div tabIndex={0} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-muted">
                        <Tv className="w-4 h-4" />
                        <span>{info.stats.type}</span>
                      </div>
                    </DetailTooltip>
                    <DetailTooltip content={uiI18n.t('detailUi.duration')}>
                      <div tabIndex={0} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-muted">
                        <Clock className="w-4 h-4" />
                        <span>{info.stats.duration}</span>
                      </div>
                    </DetailTooltip>
                    <DetailTooltip content={uiI18n.t('detailUi.subEpisodes')}>
                      <div tabIndex={0} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary/20 text-primary">
                        <Film className="w-4 h-4" />
                        <span>{uiI18n.t('app.sub_7c63b7df')} {info.stats.episodes.sub}</span>
                      </div>
                    </DetailTooltip>
                    {info.stats.episodes.dub > 0 && (
                      <DetailTooltip content={uiI18n.t('detailUi.dubEpisodes')}>
                        <div tabIndex={0} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-secondary/20 text-secondary">
                          <Film className="w-4 h-4" />
                          <span>{uiI18n.t('app.dub_61fd0276')} {info.stats.episodes.dub}</span>
                        </div>
                      </DetailTooltip>
                    )}
                  </div>

                  {/* Genres */}
                  <div className="flex flex-wrap gap-2 mb-4">
                    {moreInfo.genres?.map((genre, index) => (
                      <DetailTooltip key={`${genre}-${index}`} content={uiI18n.t('detailUi.browseGenre', { genre })}>
                        <button type="button"

                          onClick={() => navigate(`/genre/${genre.toLowerCase()}`)}
                          className="px-3 py-1 rounded-full border border-border text-sm cursor-pointer hover:bg-muted transition-colors"
                        >
                          {genre}
                        </button>
                      </DetailTooltip>
                    ))}
                  </div>

                  {/* Tags */}
                  {animeTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mb-6">
                      <span className="text-xs normal-case tracking-normal text-muted-foreground font-medium mr-1 flex items-center gap-1">
                        <Tag className="w-3 h-3 text-primary" />
                        {uiI18n.t('app.tags_b5ddd4e8')}
                      </span>
                      {animeTags.slice(0, 16).map((tag: any) => (
                        <DetailTag tag={tag} mediaType="anime"
                          key={tag.id || tag.name}
                          type="button"
                          onClick={() => navigate(`/search?animeTag=${encodeURIComponent(tag.name)}&type=anime`)}
                          className="px-2.5 py-0.5 rounded-full bg-white/5 hover:bg-primary/20 border border-white/10 hover:border-primary/40 text-xs text-muted-foreground hover:text-primary transition-[color,background-color,border-color,opacity] flex items-center gap-1 group"
                        >
                          <span>{tag.name}</span>
                          {typeof tag.rank === 'number' && (
                            <span className="text-xs text-muted-foreground/60 group-hover:text-primary/70">
                              {tag.rank}%
                            </span>
                          )}
                        </DetailTag>
                      ))}
                    </div>
                  )}

                  {/* Description */}
                  <AnimeDetailDescription>
                    {info.description}
                  </AnimeDetailDescription>

                  {/* Also known as — AniList titles + synonyms + ani.zip's localized
                      titles. Collapsed by default because popular shows can carry
                      15+ aliases and they would otherwise bury the synopsis. */}
                  {titleAliases.length > 0 && (
                    <details className="mt-4 group">
                      <summary className="text-xs normal-case tracking-normal text-muted-foreground cursor-pointer hover:text-foreground transition-colors list-none inline-flex items-center gap-1">
                        {uiI18n.t('app.also_known_as_3ffda41e')}
                        <span className="text-xs opacity-60">({titleAliases.length})</span>
                      </summary>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {titleAliases.map((alias) => (
                          <span
                            key={alias}
                            className="px-2 py-0.5 rounded-md bg-muted/60 text-xs text-muted-foreground"
                          >
                            {alias}
                          </span>
                        ))}
                      </div>
                    </details>
                  )}
                </div>

                {/* More Info */}
                <AnimeDetailFacts>
                  {moreInfo.aired && (
                    <div>
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.aired_7487695a')}</span>
                      <p className="font-medium flex items-center gap-2 mt-1">
                        <Calendar className="w-4 h-4" />
                        {moreInfo.aired}
                      </p>
                    </div>
                  )}
                  {moreInfo.status && (
                    <div>
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.status_bae7d5be')}</span>
                      <p className="font-medium mt-1">{moreInfo.status}</p>
                    </div>
                  )}
                  {moreInfo.studios && (
                    <div>
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.studios_97f7c6f7')}</span>
                      <p 
                        className="font-medium mt-1 hover:text-primary cursor-pointer transition-colors"
                        onClick={() => navigate(`/search/producer/${encodeURIComponent(moreInfo.studios)}`)}
                      >
                        {moreInfo.studios}
                      </p>
                    </div>
                  )}
                  {(moreInfo.season || moreInfo.year) && (
                    <div>
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.season_62255f56')}</span>
                      <p className="font-medium mt-1 capitalize">{moreInfo.season} {moreInfo.year}</p>
                    </div>
                  )}
                  {moreInfo.source && (
                    <div>
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.source_6da13add')}</span>
                      <p className="font-medium mt-1 capitalize">{String(moreInfo.source).toLowerCase().replace(/_/g, " ")}</p>
                    </div>
                  )}
                  {moreInfo.duration && moreInfo.duration !== "Unknown" && (
                    <div>
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.duration_1370004d')}</span>
                      <p className="font-medium mt-1 flex items-center gap-2"><Clock className="w-4 h-4" />{moreInfo.duration}</p>
                    </div>
                  )}
                  {moreInfo.countryOfOrigin && (
                    <div>
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.country_d523ebbd')}</span>
                      <p className="font-medium mt-1">{moreInfo.countryOfOrigin}</p>
                    </div>
                  )}
                  {typeof moreInfo.meanScore === "number" && moreInfo.meanScore > 0 && (
                    <div>
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.mean_score_7062f0d8')}</span>
                      <p className="font-medium mt-1">{moreInfo.meanScore}%</p>
                    </div>
                  )}
                  {typeof moreInfo.popularity === "number" && moreInfo.popularity > 0 && (
                    <div>
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.popularity_be6c200f')}</span>
                      <p className="font-medium mt-1">#{moreInfo.popularity.toLocaleString(uiI18n.language)}</p>
                    </div>
                  )}
                  {typeof moreInfo.favourites === "number" && moreInfo.favourites > 0 && (
                    <div>
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.favourites_e6ccc0fd')}</span>
                      <p className="font-medium mt-1">{moreInfo.favourites.toLocaleString(uiI18n.language)}</p>
                    </div>
                  )}
                  {moreInfo.endDate && (
                    <div>
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.ended_90303d8d')}</span>
                      <p className="font-medium mt-1 flex items-center gap-2"><Calendar className="w-4 h-4" />{moreInfo.endDate}</p>
                    </div>
                  )}
                  {producerNames.length > 0 && (
                    <div className="col-span-2 md:col-span-3">
                      <span className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.producers_a44fa04f')}</span>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {producerNames.map((producer) => (
                          <DetailTooltip key={producer} content={uiI18n.t('detailUi.browseProducer', { producer })}>
                            <button
                              type="button"
                              onClick={() => navigate(`/search/producer/${encodeURIComponent(producer)}`)}
                              className="px-3 py-1 rounded-full border border-border text-sm hover:bg-muted transition-colors"
                            >
                              {producer}
                            </button>
                          </DetailTooltip>
                        ))}
                      </div>
                    </div>
                  )}
                </AnimeDetailFacts>

                {/* AniList rankings (highest rated / most popular, all-time + seasonal) */}
                {Array.isArray(moreInfo.rankings) && moreInfo.rankings.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {moreInfo.rankings
                      .slice()
                      .sort((a, b) => (a.allTime === b.allTime ? a.rank - b.rank : a.allTime ? -1 : 1))
                      .slice(0, 6)
                      .map((ranking) => (
                        <span
                          key={ranking.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary capitalize"
                          title={ranking.context}
                        >
                          {ranking.type === 'RATED' ? <Star className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                          #{ranking.rank} {ranking.context}
                        </span>
                      ))}
                  </div>
                )}

                {/* Action Buttons */}
                <AnimeDetailActions>
                  {sourceContext?.actions}
                  <AnimeDetailPrimaryAction
                    className="hidden md:flex"
                    onClick={handleWatchNow}
                    disabled={sourceContext ? !sourceContext.canOpen : loadingEpisodes || !episodesData?.episodes[0]}
                  >
                    <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-background" />
                    {sourceContext?.resume ? 'Resume' : uiI18n.t('app.watch_now_fe70cb6e')}
                  </AnimeDetailPrimaryAction>
                  <WatchlistButton
                    animeId={contentAnimeId!}
                    animeName={info.name}
                    animePoster={info.poster}
                    variant="icon"
                    malId={malId || moreInfo.malId || null}
                    anilistId={anilistId || moreInfo.anilistId || null}
                  />
                  <AddToPlaylistButton
                    animeId={contentAnimeId!}
                    animeName={info.name}
                    animePoster={info.poster}
                    variant="icon"
                  />
                  <ShareButton
                    animeId={contentAnimeId!}
                    animeName={info.name}
                    animePoster={info.poster}
                    description={info.description}
                  />
                  <OpenInAppButton size="lg" className="h-12 sm:h-14 rounded-full" label={uiI18n.t('app.open_in_app_07d911ac')} />
                  <DetailTooltip content={uiI18n.t('app.watch_together_195732a6')}>
                    <button
                      onClick={() => navigate(`/isshoni?anime=${encodeURIComponent(contentAnimeId!)}&title=${encodeURIComponent(info.name)}&poster=${encodeURIComponent(info.poster)}`)}
                      className="group flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--isshoni-accent))] text-black ring-1 ring-inset ring-white/25 shadow-[0_10px_30px_-8px_hsl(var(--isshoni-accent)/0.6)] transition-[color,background-color,border-color,opacity]  hover:bg-[hsl(var(--isshoni-accent)/0.9)] hover:shadow-[0_0_28px_hsl(var(--isshoni-accent)/0.5)] active:scale-95"
                      aria-label={uiI18n.t('app.start_a_watch_together_party_c96182e8')}
                    >
                      <Users className="w-5 h-5 transition-transform " />
                    </button>
                  </DetailTooltip>

                  {(isMobileNative || isDesktopApp) && (
                    <DetailTooltip content={uiI18n.t('app.download_season_37e47278')}>
                      <button aria-label={uiI18n.t('app.download_season_37e47278')}
                        onClick={() => setIsDownloadModalOpen(true)}
                        className="h-14 w-14 rounded-full bg-primary/20 hover:bg-primary/30 text-primary flex items-center justify-center transition-[color,background-color,border-color,opacity] "
                      >
                        <Download className="w-6 h-6" />
                      </button>
                    </DetailTooltip>
                  )}
                </AnimeDetailActions>
              </AnimeDetailContent>
            </AnimeDetailHero>
          </main>
        </VideoBackground>

        <main
          className={cn(
            "relative z-10 pr-6 max-w-[1600px] mx-auto pb-24 md:pb-6",
            isDesktopApp ? "pl-6" : "pl-6 md:pl-32",
          )}
        >
          {/* Next Episode Schedule - for airing anime */}
          {schedule}

          {/* Episodes */}
<div id="anime-episodes-section" className="detail-entry-section">
{sourceContext ? sourceContext.entries : (          <section className="mb-16">
            <div className="flex flex-col gap-4 mb-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-medium">{uiI18n.t('app.episodes_49d641ba')}</h2>
                <div className="flex w-full flex-wrap items-center gap-3 md:w-auto">
                  <span className="text-sm text-muted-foreground">
                    {isFilteringEpisodes
                      ? uiI18n.t('app.i18n_value_0_of_i18n_value_1_fc894332', { value0: matchedEpisodes, value1: totalEpisodes })
                      : uiI18n.t('app.i18n_value_0_total_83839703', { value0: totalEpisodes })}
                  </span>

                  {showEpisodeToolbar && (
                    <>
                      <div className="relative flex-1 md:flex-none">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                        <input
                          type="search"
                          value={episodeQuery}
                          onChange={(event) => setEpisodeQuery(event.target.value)}
                          placeholder={uiI18n.t('app.search_number_or_title_d78dfd53')}
                          aria-label={uiI18n.t('app.search_episodes_53e727c8')}
                          className="h-11 md:h-9 w-full min-w-0 md:w-60 pl-8 pr-3 rounded-full bg-muted/50 border border-border text-base md:text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                      </div>
                      <SlidingTabList className="flex items-center rounded-full border border-border overflow-hidden">
                        <button
                          onClick={() => setEpisodeLayout("grid")}
                          aria-label={uiI18n.t('app.thumbnail_view_8ab530e9')}
                          aria-pressed={episodeLayout === "grid"}
                          className={cn(
                            "px-3 h-11 md:h-9 transition-colors",
                            episodeLayout === "grid"
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted/50 text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <LayoutGrid className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setEpisodeLayout("compact")}
                          aria-label={uiI18n.t('app.compact_view_e3719eae')}
                          aria-pressed={episodeLayout === "compact"}
                          className={cn(
                            "px-3 h-11 md:h-9 transition-colors",
                            episodeLayout === "compact"
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted/50 text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <List className="w-4 h-4" />
                        </button>
                      </SlidingTabList>
                    </>
                  )}
                </div>
              </div>
              {hasEpisodeGroups && (
                <div className="detail-entry-groups flex flex-wrap gap-2">
                  {episodeGroups.map((group, index) => {
                    // Labelled by the episode numbers actually in the group rather
                    // than by slice arithmetic — with a search active the groups no
                    // longer line up with 1-24, 25-48, …
                    const start = group[0]?.number ?? index * EPISODES_PER_GROUP + 1;
                    const end = group[group.length - 1]?.number ?? start;
                    const isActive = index === activeEpisodeGroup;

                    return (
                      <button
                        key={`${start}-${end}-${index}`}
                        onClick={() => setSelectedEpisodeGroup(index)}
                        aria-pressed={isActive}
                        className={`px-4 py-2 rounded-full text-sm font-medium transition-[color,background-color,border-color,opacity] border ${isActive
                          ? "bg-primary text-primary-foreground border-primary shadow-lg shadow-primary/20"
                          : "bg-muted/50 text-muted-foreground border-border hover:bg-muted hover:text-foreground"}`}
                      >
                        {start}-{end}
                      </button>
                    );
                  })}
                </div>
              )}
              {hasEpisodeGroups && (
                <p className="text-xs text-muted-foreground">
                  {uiI18n.t('app.showing_163d8174')} {visibleEpisodes.length} {uiI18n.t('app.of_de04fa0e')} {matchedEpisodes}
                  {isFilteringEpisodes ? uiI18n.t('app.matching_episodes_971fc34f') : uiI18n.t('app.episodes_d5e17736')}
                </p>
              )}
            </div>
            {loadingEpisodes ? (
              <div className="grid grid-cols-4 md:grid-cols-8 lg:grid-cols-12 gap-2">
                {Array.from({ length: 12 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 rounded-lg" />
                ))}
              </div>
            ) : !episodesData ? null : visibleEpisodes.length === 0 ? (
              <GlassPanel quiet className="p-6 text-center text-sm text-muted-foreground">
                {uiI18n.t('app.no_episode_matches_60efd06a')}{episodeQuery.trim()}".
              </GlassPanel>
            ) : episodeLayout === "grid" ? (
              /* Thumbnail cards. The screencap, air date, runtime and synopsis all
                 come from ani.zip, which is also what decides the numbering here. */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {visibleEpisodes.map((ep, index) => (
                  <ContextMenu key={`${ep.episodeId}-${index}`}>
                    <ContextMenuTrigger>
                      <DetailTooltip content={ep.hasAired === false ? uiI18n.t('app.i18n_value_0_not_yet_aired_23234e78', { value0: ep.title }) : ep.title}>
                        <button aria-label={ep.hasAired === false ? uiI18n.t('app.i18n_value_0_not_yet_aired_23234e78', { value0: ep.title }) : ep.title}
                          onClick={() => handleEpisodeClick(ep.episodeId)}
                          disabled={ep.hasAired === false}
                          aria-disabled={ep.hasAired === false}
                          className={cn(
                            "group w-full text-left rounded-xl overflow-hidden border bg-muted/30 transition-[color,background-color,border-color,opacity] hover:border-primary/60 hover:bg-muted/60 disabled:cursor-not-allowed disabled:hover:border-white/15 disabled:hover:bg-muted/30",
                            ep.isFiller
                              ? "border-orange/40"
                              : ep.hasAired === false
                                ? "border-dashed border-white/15 opacity-70"
                                : "border-border"
                          )}
                        >
                          <div className="relative aspect-video bg-muted/60 overflow-hidden">
                            {ep.image ? (
                              <img
                                src={ep.image}
                                alt={ep.title}
                                loading="lazy"
                                className="w-full h-full object-cover transition-transform duration-300 "
                                onError={(event) => {
                                  event.currentTarget.style.visibility = "hidden";
                                }}
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Tv className="w-7 h-7 text-muted-foreground/40" />
                              </div>
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-xs font-medium backdrop-blur-sm">
                              {uiI18n.t('app.ep_00c1bff9')} {ep.number}
                            </span>
                            {ep.isFiller && (
                              <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-orange/90 text-black text-xs font-medium normal-case tracking-normal">
                                {uiI18n.t('app.filler_e0a62127')}
                              </span>
                            )}
                            {ep.hasAired === false ? (
                              <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-primary/90 text-primary-foreground text-xs font-medium normal-case tracking-normal">
                                {uiI18n.t('app.upcoming_523baab9')}
                              </span>
                            ) : (
                              <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                <span className="w-11 h-11 rounded-full bg-primary/90 flex items-center justify-center shadow-lg">
                                  <Play className="w-5 h-5 text-primary-foreground ml-0.5" />
                                </span>
                              </span>
                            )}
                          </div>
                          <div className="p-3 space-y-1.5">
                            <p className="text-sm font-medium leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                              {ep.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              {ep.airDate && (
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3 h-3" />
                                  {ep.airDate}
                                </span>
                              )}
                              {ep.runtime ? (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {ep.runtime}m
                                </span>
                              ) : null}
                            </div>
                            {ep.overview && (
                              <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">
                                {ep.overview}
                              </p>
                            )}
                          </div>
                        </button>
                      </DetailTooltip>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      <ContextMenuItem
                        onClick={() => handleEpisodeClick(ep.episodeId)}
                        disabled={ep.hasAired === false}
                        className="gap-2 cursor-pointer"
                      >
                        <Play className="w-4 h-4" />
                        {ep.hasAired === false ? uiI18n.t('app.not_yet_aired_031c663f') : uiI18n.t('app.play_episode_806e6dd8')}
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-4 md:grid-cols-8 lg:grid-cols-12 gap-2">
                {visibleEpisodes.map((ep, index) => (
                  <ContextMenu key={`${ep.episodeId}-${index}`}>
                    <ContextMenuTrigger>
                      <HoverCard openDelay={220} closeDelay={80}>
                        <HoverCardTrigger asChild>
                          <DetailTooltip content={ep.hasAired === false ? uiI18n.t('app.i18n_value_0_not_yet_aired_23234e78', { value0: ep.title }) : ep.title}>
                            <button aria-label={ep.hasAired === false ? uiI18n.t('app.i18n_value_0_not_yet_aired_23234e78', { value0: ep.title }) : ep.title}
                              onClick={() => handleEpisodeClick(ep.episodeId)}
                              disabled={ep.hasAired === false}
                              aria-disabled={ep.hasAired === false}
                              className={`h-12 w-full rounded-lg font-medium transition-[color,background-color,border-color,opacity]  relative disabled:cursor-not-allowed disabled: ${ep.isFiller
                                ? "bg-orange/20 text-orange hover:bg-orange/30"
                                : ep.hasAired === false
                                  // Dated in the future: still listed (ani.zip knows
                                  // about it) but visibly not playable yet.
                                  ? "bg-muted/40 text-muted-foreground border border-dashed border-white/15 hover:bg-muted/60"
                                  : "bg-muted hover:bg-primary hover:text-primary-foreground"}`}
                            >
                              {ep.number}
                            </button>
                          </DetailTooltip>
                        </HoverCardTrigger>
                        <HoverCardContent side="top" className="w-72 p-0 overflow-hidden">
                          {ep.image && (
                            <img
                              src={ep.image}
                              alt={ep.title}
                              loading="lazy"
                              className="w-full aspect-video object-cover"
                              onError={(event) => { event.currentTarget.style.display = 'none'; }}
                            />
                          )}
                          <div className="p-3 space-y-1.5">
                            <p className="text-sm font-medium leading-snug">
                              {ep.number}. {ep.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              {ep.airDate && (
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3 h-3" />
                                  {ep.airDate}
                                </span>
                              )}
                              {ep.runtime ? (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {ep.runtime}m
                                </span>
                              ) : null}
                              {ep.hasAired === false && (
                                <span className="text-primary font-medium">{uiI18n.t('app.not_yet_aired_031c663f')}</span>
                              )}
                              {ep.isFiller && <span className="text-orange font-medium">{uiI18n.t('app.filler_e0a62127')}</span>}
                            </div>
                            {ep.overview && (
                              <p className="text-xs text-muted-foreground leading-relaxed line-clamp-5 pt-1">
                                {ep.overview}
                              </p>
                            )}
                            {/* The native title is the one worth showing beside the
                                English one; the other ~12 languages would just be noise. */}
                            {ep.titles?.ja && ep.titles.ja !== ep.title && (
                              <p className="text-xs text-muted-foreground/80 pt-1">{ep.titles.ja}</p>
                            )}
                          </div>
                        </HoverCardContent>
                      </HoverCard>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      {/* Download Episode removed from context menu */}
                      <ContextMenuItem
                        onClick={() => handleEpisodeClick(ep.episodeId)}
                        disabled={ep.hasAired === false}
                        className="gap-2 cursor-pointer"
                      >
                        <Play className="w-4 h-4" />
                        {ep.hasAired === false ? uiI18n.t('app.not_yet_aired_031c663f') : uiI18n.t('app.play_episode_806e6dd8')}
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                ))}
              </div>
            )}
          </section>)}
          </div>

          {/* Watch Order / Seasons Section */}
          {allSeasons.length > 1 && (
            <section className="mb-16">
              <div className="flex items-center gap-2.5 mb-5">
                <div className="w-1.5 h-5 md:h-6 rounded-full bg-primary" />
                <h2 className="font-display text-xl md:text-2xl font-medium tracking-tight text-white flex items-center gap-2">
                  {uiI18n.t('app.watch_order_7aadca87')}
                </h2>
              </div>

              <div className="relative group/rail">
                {/* Left Carousel Button */}
                <button
                  type="button"
                  onClick={() => {
                    watchOrderScrollRef.current?.scrollBy({ left: -450, behavior: 'smooth' });
                  }}
                  aria-label={uiI18n.t('app.scroll_left_2c9e5a60')}
                  className="absolute -left-3 top-1/2 -translate-y-8 z-20 w-10 h-10 rounded-full bg-black/80 hover:bg-black text-white border border-white/10 flex items-center justify-center opacity-0 group-hover/rail:opacity-100 transition-[color,background-color,border-color,opacity] shadow-xl backdrop-blur-md"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                {/* Cards Rail */}
                <div
                  ref={watchOrderScrollRef}
                  className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide scroll-smooth"
                >
                  {allSeasons.map((season) => (
                    <Link
                      key={season.id}
                      to={`/anime/${season.id}`}
                      className={cn(
                        "group flex-shrink-0 w-60 sm:w-64 md:w-72 block transition-transform",
                        season.isCurrent && "pointer-events-none"
                      )}
                    >
                      <div className={cn(
                        "relative aspect-[16/9] w-full rounded-2xl overflow-hidden bg-muted/40 transition-[color,background-color,border-color,opacity] duration-300",
                        season.isCurrent
                          ? "ring-2 ring-white ring-offset-2 ring-offset-background"
                          : " hover:ring-2 hover:ring-white/40"
                      )}>
                        <img
                          src={getProxiedImageUrl(season.poster)}
                          alt={season.name}
                          loading="lazy"
                          className="w-full h-full object-cover transition-transform duration-500 "
                        />
                        {/* Dark gradient overlay */}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/30" />

                        {/* Classification / Status badge — top-left */}
                        <div className="absolute top-2.5 left-2.5">
                          {season.isCurrent ? (
                            <span className="px-2.5 py-1 rounded-md bg-white text-black text-xs font-medium normal-case tracking-normal shadow-md">
                              {uiI18n.t('app.current_e6303ccf')}
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-md bg-black/80 text-white text-xs font-medium normal-case tracking-normal backdrop-blur-md border border-white/10 shadow-md">
                              {season.classification || uiI18n.t('app.season_i18n_value_0_cf2c99e5', { value0: season.seasonNumber })}
                            </span>
                          )}
                        </div>

                        {/* Episode count badge — bottom-right */}
                        {season.episodeCount && (
                          <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/80 text-white text-xs font-medium normal-case tracking-normal backdrop-blur-md border border-white/10 shadow-md">
                            {season.episodeCount} {uiI18n.t('app.eps_65884e31')}
                          </div>
                        )}
                      </div>

                      {/* Title & Metadata below card */}
                      <div className="mt-2.5 px-1">
                        <h4
                          className={cn(
                            "text-sm font-medium truncate transition-colors",
                            season.isCurrent ? "text-primary" : "text-foreground group-hover:text-primary"
                          )}
                          title={season.name}
                        >
                          {season.name}
                        </h4>
                        <div className="flex items-center gap-1.5 mt-1 text-xs text-muted-foreground font-medium">
                          <span>{season.format || uiI18n.t('app.tv_56ab49a5')}</span>
                          {season.year && (
                            <>
                              <span>·</span>
                              <span>{season.year}</span>
                            </>
                          )}
                          {season.rating && (
                            <>
                              <span>·</span>
                              <span className="flex items-center gap-1 text-amber-400">
                                <Star className="w-3 h-3 fill-amber-400 text-amber-400 inline" />
                                <span>{season.rating}</span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>

                {/* Right Carousel Button */}
                <button
                  type="button"
                  onClick={() => {
                    watchOrderScrollRef.current?.scrollBy({ left: 450, behavior: 'smooth' });
                  }}
                  aria-label={uiI18n.t('app.scroll_right_2994b49c')}
                  className="absolute -right-3 top-1/2 -translate-y-8 z-20 w-10 h-10 rounded-full bg-black/80 hover:bg-black text-white border border-white/10 flex items-center justify-center opacity-85 group-hover/rail:opacity-100 transition-[color,background-color,border-color,opacity] shadow-xl backdrop-blur-md"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </section>
          )}


          {/* Official streaming episode previews (AniList streamingEpisodes) */}
          {Array.isArray(moreInfo.streamingEpisodes) && moreInfo.streamingEpisodes.length > 0 && (
            <section className="mb-16">
              <div className="flex items-center gap-2.5 mb-5">
                <div className="w-1.5 h-5 md:h-6 rounded-full bg-primary" />
                <h2 className="font-display text-xl md:text-2xl font-medium tracking-tight text-white flex items-center gap-2">
                  {uiI18n.t('app.official_streams_70f0a531')}
                </h2>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-3 -mx-1 px-1">
                {moreInfo.streamingEpisodes
                  .filter((ep) => ep.url)
                  .slice(0, 24)
                  .map((ep, index) => (
                    <a
                      key={`${ep.url}-${index}`}
                      href={ep.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={ep.title || ep.site || uiI18n.t('app.watch_d91ebf58')}
                      className="group flex-shrink-0 w-44 rounded-xl overflow-hidden border border-border bg-card hover:border-primary/40 transition-colors"
                    >
                      {ep.thumbnail ? (
                        <div className="relative aspect-video overflow-hidden">
                          <img
                            src={ep.thumbnail}
                            alt={ep.title || ''}
                            loading="lazy"
                            className="w-full h-full object-cover  transition-transform"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/30 transition-colors">
                            <Play className="w-8 h-8 text-white opacity-0 group-hover:opacity-100 fill-white transition-opacity" />
                          </div>
                        </div>
                      ) : (
                        <div className="aspect-video flex items-center justify-center bg-muted">
                          <Play className="w-8 h-8 text-muted-foreground" />
                        </div>
                      )}
                      <div className="p-2.5">
                        <p className="text-xs font-medium line-clamp-2">{ep.title || uiI18n.t('app.episode_8669aa56')}</p>
                        {ep.site && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                            <ExternalLinkIcon className="w-3 h-3" />
                            {ep.site}
                          </p>
                        )}
                      </div>
                    </a>
                  ))}
              </div>
            </section>
          )}

          {/* Relation Tree */}
          {moreInfo.relations && moreInfo.relations.length > 0 && (
            <section className="mb-16">
              <div className="flex items-center gap-2.5 mb-5">
                <div className="w-1.5 h-5 md:h-6 rounded-full bg-primary" />
                <h2 className="font-display text-xl md:text-2xl font-medium tracking-tight text-white flex items-center gap-2">
                  {uiI18n.t('app.series_tree_31ecaced')}
                </h2>
              </div>
              <RelationTree relations={moreInfo.relations} />
            </section>
          )}

          {/* Characters */}
          {info.characterVoiceActor && info.characterVoiceActor.length > 0 && (
            <section className="mb-16">
              <h2 className="font-display text-2xl font-medium mb-6 flex items-center gap-2">
                <Users className="w-5 h-5 text-primary" />
                {uiI18n.t('app.characters_b6f59f08')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {info.characterVoiceActor.slice(0, 12).map((cva, index) => (
                  <GlassPanel quiet
                    key={`${cva.character.id}-${index}`} 
                    className="p-3 flex items-center gap-3 hover:bg-white/10 transition-[color,background-color,border-color,opacity] cursor-pointer group"
                    onClick={() => navigate(`/character/${cva.character.id}?name=${encodeURIComponent(cva.character.name)}`)}
                  >
                    <img 
                      src={getProxiedImageUrl(cva.character.poster) || "/placeholder.svg"} 
                      alt={cva.character.name}
                      className="w-14 h-14 rounded-full object-cover border border-white/10  transition-transform"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm truncate group-hover:text-primary transition-colors">{cva.character.name}</p>
                      <p className="text-xs text-muted-foreground normal-case tracking-normal">{cva.character.cast || uiI18n.t('app.character_ee9946c8')}</p>
                    </div>
                    <CharacterQuickFavorite item={{ kind:'character', id:String(cva.character.id), name:cva.character.name, poster:cva.character.poster }} className="relative z-40 grid size-9 shrink-0 place-items-center rounded-full border border-border bg-card text-card-foreground" />
                    {cva.voiceActor.name !== "Unknown" && (
                       <div className="text-right border-l border-white/10 pl-3 hidden sm:block">
                          <p className="text-xs text-muted-foreground normal-case tracking-normal">{uiI18n.t('app.voice_3091c844')}</p>
                          <p className="text-xs font-medium truncate max-w-[80px]">{cva.voiceActor.name}</p>
                       </div>
                    )}
                  </GlassPanel>
                ))}
              </div>
            </section>
          )}

          {/* Staff */}
          {moreInfo.staff && moreInfo.staff.length > 0 && (
            <section className="mb-16">
              <h2 className="font-display text-2xl font-medium mb-6 flex items-center gap-2">
                <PenTool className="w-5 h-5 text-primary" />
                {uiI18n.t('app.staff_a4730a22')}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {moreInfo.staff.map((s, index) => (
                  <GlassPanel quiet key={`${s.id}-${index}`} className="p-3 flex items-center gap-3 hover:bg-white/10 transition-colors">
                    <img 
                      src={getProxiedImageUrl(s.imageUrl) || "/placeholder.svg"} 
                      alt={s.name}
                      className="w-10 h-10 rounded-full object-cover border border-white/10"
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-xs truncate">{s.name}</p>
                      <p className="text-xs text-muted-foreground normal-case tracking-normal">{s.role || uiI18n.t('app.staff_a4730a22')}</p>
                    </div>
                  </GlassPanel>
                ))}
              </div>
            </section>
          )}

          <AnimeStills malId={Number(malId || moreInfo.malId) || undefined} title={info.name} />

          <section className="mb-16">
            <RatingsSection animeId={contentAnimeId!} />
          </section>

          <section className="mb-16">
            <EpisodeComments
              animeId={contentAnimeId!}
              animeName={info.name}
              fallbackEpisodeId={episodesData?.episodes?.[0]?.episodeId}
              topPreview
            />
          </section>

          {producerAnimes.length > 0 && (
            <AnimeGrid
              animes={producerAnimes}
              title={studioCatalogTitle}
              railLabel={studioCatalogTitle}
            />
          )}
          {relatedAnime.length > 0 && (
            <AnimeGrid animes={relatedAnime.slice(0, 6)} title={uiI18n.t('app.related_anime_9464e1db')} />
          )}
          {relatedManga.length > 0 && (
            <AnimeGrid animes={relatedManga.slice(0, 6)} title={uiI18n.t('app.related_manga_2f034b0a')} />
          )}
          <RelatedTitlePanel
            title={relatedTitle}
            loadingRecommendations={loadingRecommendations}
            recommendations={recommendedAnimes.length > 0 ? (
              <AnimeGrid animes={recommendedAnimes} railLabel={uiI18n.t('app.recommendations_4faa65b5')} />
            ) : null}
          />
        </main>

        {!showSidebar && <MobileNav />}

        {downloadDialog}
      </div>
    </>
  );
}


