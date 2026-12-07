import { getPreferredTitleLanguage, selectMediaTitle } from '@/lib/titleLanguage';
import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { applyEpisodeAvailability } from '@/lib/episodeAvailability';
import { mergeEpisodeLists } from '@/lib/mergeEpisodeLists';
import { contentGraph, toAnimeCard, toAnimeSearchCard, toHomeData } from "@/core";
import { trackEvent } from "@/core/analytics/AnalyticsService";
import type { MediaFormat, MediaSeason, MediaStatus, SearchFilters, TatakaiMedia } from "@/core";
import { fetchEpisodeServers } from "@/lib/api";
import { fetchAniZipMapping, type AniZipEpisode, type AniZipMapping } from "@/lib/mapping/anizip";
import { resolveApiV3Base } from "@/lib/api/backendOrigin";
import { useContentSafetySettings } from "@/hooks/user/useContentSafetySettings";
import { filterAdultAnime } from "@/lib/contentSafety";
import { MEDIA_METADATA_STALE_TIME } from '@/lib/cache/mediaMetadataCache';
import type {
  AnimeInfo,
  EpisodeData,
  EpisodeServer,
  HomeData,
  NextEpisodeSchedule,
  SearchResult,
  StreamingData,
} from "@/types/anime";

export type AnimeSearchFilters = {
  type?: string;
  status?: string;
  rated?: string;
  score?: string;
  season?: string;
  language?: string;
  sort?: string;
  genres?: string[];
  tags?: string[];
  startDate?: string;
  endDate?: string;
  minRating?: number;
  maxRating?: number;
  minReleaseYear?: number;
  maxReleaseYear?: number;
  minEpisodes?: number;
  maxEpisodes?: number;
  isAdult?: boolean;
};

const FORMAT_MAP: Record<string, MediaFormat> = {
  tv: 'TV',
  movie: 'MOVIE',
  ova: 'OVA',
  ona: 'ONA',
  special: 'SPECIAL',
  music: 'MUSIC',
};

const STATUS_MAP: Record<string, MediaStatus> = {
  'currently-airing': 'RELEASING',
  'finished-airing': 'FINISHED',
  'not-yet-aired': 'NOT_YET_RELEASED',
  cancelled: 'CANCELLED',
  hiatus: 'HIATUS',
};

const SORT_MAP: Record<string, SearchFilters['sortBy']> = {
  score: 'SCORE_DESC',
  score_desc: 'SCORE_DESC',
  title_asc: 'TITLE_ROMAJI',
  title_romaji: 'TITLE_ROMAJI',
  start_date_desc: 'START_DATE_DESC',
  popularity_desc: 'POPULARITY_DESC',
  trending_desc: 'TRENDING_DESC',
  'name-a-z': 'TITLE_ROMAJI',
  'released-date': 'START_DATE_DESC',
  'recently-added': 'START_DATE_DESC',
  'recently-updated': 'TRENDING_DESC',
};

function normalizeGenres(genres?: string[] | string): string[] | undefined {
  if (!genres) return undefined;
  if (Array.isArray(genres)) return genres.filter(Boolean);
  const single = String(genres).trim();
  return single ? [single] : undefined;
}

function buildSearchFilters(query: string, page: number, filters: AnimeSearchFilters = {}): SearchFilters {
  const formatKey = String(filters.type || '').toLowerCase();
  const statusKey = String(filters.status || '').toLowerCase();
  const sortKey = String(filters.sort || '').toLowerCase();
  const format = FORMAT_MAP[formatKey];
  const status = STATUS_MAP[statusKey];
  const sortBy = SORT_MAP[sortKey] || (!query.trim() && filters.tags?.length ? 'POPULARITY_DESC' : undefined);
  const minRating = typeof filters.minRating === 'number' && filters.minRating > 0
    ? Math.round(filters.minRating * 10)
    : undefined;
  const maxRating = typeof filters.maxRating === 'number' && filters.maxRating > 0
    ? Math.round(filters.maxRating * 10)
    : undefined;
  const minYear = typeof filters.minReleaseYear === 'number' && filters.minReleaseYear > 0
    ? Math.round(filters.minReleaseYear)
    : undefined;
  const maxYear = typeof filters.maxReleaseYear === 'number' && filters.maxReleaseYear > 0
    ? Math.round(filters.maxReleaseYear)
    : undefined;
  const minEpisodes = typeof filters.minEpisodes === 'number' && filters.minEpisodes > 0
    ? Math.round(filters.minEpisodes)
    : undefined;
  const maxEpisodes = typeof filters.maxEpisodes === 'number' && filters.maxEpisodes > 0
    ? Math.round(filters.maxEpisodes)
    : undefined;
  const seasonKey = String(filters.season || '').trim().toUpperCase();
  const season = (['WINTER', 'SPRING', 'SUMMER', 'FALL'] as const).includes(seasonKey as never)
    ? (seasonKey as MediaSeason)
    : undefined;

  const rating = minRating != null || maxRating != null
    ? { min: minRating, max: maxRating }
    : undefined;
  const year = minYear != null || maxYear != null
    ? { min: minYear, max: maxYear }
    : undefined;
  const episodes = minEpisodes != null || maxEpisodes != null
    ? { min: minEpisodes, max: maxEpisodes }
    : undefined;

  return {
    query,
    page,
    perPage: 24,
    genres: normalizeGenres(filters.genres),
    tags: normalizeGenres(filters.tags),
    format: format ? [format] : undefined,
    status: status ? [status] : undefined,
    season: season ? [season] : undefined,
    sortBy,
    isAdult: filters.isAdult,
    rating,
    year,
    episodes,
  };
}

const MAX_API_EPISODE_PAGES = 25;

function buildEpisodeId(baseId: string, episodeNumber: number): string {
  return `${baseId}?ep=${episodeNumber}`;
}

function normalizeEpisodeTitle(rawTitle?: string | null, number?: number): string {
  const cleaned = String(rawTitle || '').trim();
  if (cleaned) return cleaned;
  if (number) return uiI18n.t('app.episode_i18n_value_0_f05acda8', { value0: number });
  return uiI18n.t('app.episode_8669aa56');
}

function normalizeTitle(value?: string | null): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

function formatToJikanType(format?: MediaFormat): string | undefined {
  const map: Partial<Record<MediaFormat, string>> = {
    TV: 'TV',
    TV_SHORT: 'TV',
    MOVIE: 'Movie',
    OVA: 'OVA',
    ONA: 'ONA',
    SPECIAL: 'Special',
    MUSIC: 'Music',
  };
  return format ? map[format] : undefined;
}

/** Resolve MAL id via TatakaiAPI search (no direct browser→Jikan calls). */
async function resolveMalIdFromSearch(media: TatakaiMedia): Promise<number | null> {
  if (media.malId && media.malId > 0) return media.malId;

  const titleCandidates = [media.titleEnglish, media.titleRomaji, media.titleNative]
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  const queryTitle = titleCandidates[0];
  if (!queryTitle) return null;

  const search = await contentGraph.search({
    query: queryTitle,
    page: 1,
    perPage: 10,
  }).catch(() => null);
  const rows = search?.media ?? [];
  if (rows.length === 0) return null;

  const normalizedTitles = titleCandidates.map(normalizeTitle).filter(Boolean);
  const targetYear = media.startDate?.year;
  const targetType = formatToJikanType(media.format);

  let bestScore = -1;
  let bestId: number | null = null;

  for (const row of rows) {
    const rowTitles = [row.titleEnglish, row.titleRomaji, row.titleNative]
      .map(normalizeTitle)
      .filter(Boolean);
    let score = 0;

    for (const title of normalizedTitles) {
      for (const candidate of rowTitles) {
        if (candidate === title) score += 5;
        else if (candidate.includes(title) || title.includes(candidate)) score += 3;
      }
    }

    if (targetYear && row.startDate?.year === targetYear) score += 2;
    if (targetType && row.format && formatToJikanType(row.format)?.toLowerCase() === targetType.toLowerCase()) {
      score += 1;
    }

    const malId = row.malId ?? null;
    if (score > bestScore && malId) {
      bestScore = score;
      bestId = malId;
    }
  }

  if (bestScore <= 0) {
    return rows.length === 1 ? rows[0]?.malId ?? null : null;
  }

  return bestId;
}

// Detect mobile for longer cache times
const isMobileNative = typeof window !== 'undefined' &&
  (window as any).Capacitor?.isNativePlatform?.() || false;

// Mobile uses longer stale times to reduce API calls and improve perceived speed
const STALE_TIME = {
  home: isMobileNative ? 15 * 60 * 1000 : 5 * 60 * 1000, // 15 min mobile, 5 min web
  anime: isMobileNative ? 30 * 60 * 1000 : 10 * 60 * 1000, // 30 min mobile
  episodes: isMobileNative ? 15 * 60 * 1000 : 5 * 60 * 1000,
  search: isMobileNative ? 5 * 60 * 1000 : 2 * 60 * 1000,
};

function mediaToAnimeInfo(m: TatakaiMedia, mapping: AniZipMapping | null = null): AnimeInfo {
  const statusLabel = m.status === 'RELEASING'
    ? uiI18n.t('app.currently_airing_024e7049')
    : m.status === 'FINISHED'
      ? uiI18n.t('app.finished_355bcc57')
      : m.status === 'NOT_YET_RELEASED'
        ? uiI18n.t('app.upcoming_523baab9')
        : m.status === 'CANCELLED'
          ? uiI18n.t('app.cancelled_a1bf92ef')
          : m.status === 'HIATUS'
            ? uiI18n.t('app.on_hiatus_f3705c90')
            : uiI18n.t('app.unknown_bc7819b3');

  // AniList's own titles first (they match what the rest of the UI shows), then
  // AniList synonyms, then ani.zip's ~14 localized titles. Deduped
  // case-insensitively so "Solo Leveling" doesn't appear three times.
  const titleAliases = dedupeStrings([
    m.titleEnglish,
    m.titleRomaji,
    m.titleNative,
    ...(m.synonyms ?? []),
    ...(mapping?.aliases ?? []),
  ]);

  return {
    isAdult: m.isAdult,
    info: {
      id: m.anilistId && m.anilistId > 0
        ? String(m.anilistId)
        : m.malId
          ? `mal:${m.malId}`
          : m.tatakaiId || "",
      name: selectMediaTitle(m),
      poster: m.coverImageLarge ?? m.coverImageMedium ?? "",
      description: m.description ?? "",
      stats: {
        rating: m.averageScore ? (m.averageScore / 10).toFixed(1) : "N/A",
        quality: "HD",
        episodes: {
          sub: m.episodeSubCount ?? m.episodes ?? 0,
          dub: m.episodeDubCount ?? 0,
        },
        type: m.format ?? "TV",
        duration: m.duration ? `${m.duration}m` : "Unknown",
      },
      promotionalVideos: m.trailerUrl ? [{ get title() { return uiI18n.t('app.trailer_26013bcc'); }, source: m.trailerUrl, thumbnail: "" }] : [],
      characterVoiceActor: m.characters?.map(c => ({
        character: {
          id: String(c.id),
          poster: c.imageUrl ?? "",
          name: c.name,
          cast: c.role ?? "",
        },
        voiceActor: {
          id: "unknown",
          poster: "",
          name: "Unknown",
          cast: "",
        }
      })) || [],
    },
    moreInfo: {
      aired: m.startDate ? `${m.startDate.year}-${m.startDate.month}-${m.startDate.day}` : "Unknown",
      endDate: m.endDate?.year ? `${m.endDate.year}-${m.endDate.month ?? 1}-${m.endDate.day ?? 1}` : null,
      genres: m.genres ?? [],
      tags: m.tags ?? [],
      status: statusLabel,
      studios: (m.studios ?? []).map(s => s.name).join(", "),
      // Structured studios keep isMain/siteUrl so the page can badge the main
      // studio and link out; the flat `studios` string above stays for callers
      // that only render a label.
      studioList: m.studios ?? [],
      duration: m.duration ? `${m.duration}m` : "Unknown",
      malId: m.malId || null,
      anilistId: m.anilistId,
      // Previously-unsurfaced catalog fields (ask: light up the info page).
      season: m.season ?? null,
      seasonYear: m.seasonYear ?? null,
      year: m.seasonYear ?? m.startDate?.year ?? null,
      source: m.source ?? null,
      countryOfOrigin: m.countryOfOrigin ?? null,
      averageScore: m.averageScore ?? null,
      meanScore: m.meanScore ?? null,
      popularity: m.popularity ?? null,
      favourites: m.favourites ?? null,
      episodesTotal: m.episodes ?? null,
      rankings: m.rankings ?? [],
      streamingEpisodes: m.streamingEpisodes ?? [],
      relations: m.relations ?? [],
      staff: m.staff ?? [],
      externalLinks: m.externalLinks ?? [],
      nextAiringEpisode: m.nextAiringEpisode ?? null,
      // Provenance: `tatakai` means this record is served from our own DB.
      sourceApi: m.source_api ?? null,
      inDb: m.source_api === "tatakai" || Boolean(m.tatakaiId),
      tatakaiId: m.tatakaiId ?? null,
      // Raw column values (unmapped) so the admin content editor can prefill the
      // exact stored fields rather than display-formatted derivatives.
      titleRomaji: m.titleRomaji ?? null,
      titleEnglish: m.titleEnglish ?? null,
      titleNative: m.titleNative ?? null,
      coverImageLarge: m.coverImageLarge ?? null,
      coverImageMedium: m.coverImageMedium ?? null,
      bannerImage: m.bannerImage ?? null,
      trailerUrl: m.trailerUrl ?? null,
      formatRaw: m.format ?? null,
      statusRaw: m.status ?? null,
      rating: m.rating ?? null,
      durationMin: m.duration ?? null,
      episodeSubCount: m.episodeSubCount ?? null,
      episodeDubCount: m.episodeDubCount ?? null,
      mapping: (m as { mapping?: unknown }).mapping ?? null,
      titleAliases,
      localizedTitles: mapping?.titles ?? {},
      mappedIds: mapping ? { ...mapping.ids } : {},
      aniZipArtwork: mapping?.artwork ?? null,
    },
  };
}

/** Trim, drop empties, and dedupe case-insensitively while keeping first-seen order. */
function dedupeStrings(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const text = String(value ?? '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

async function fetchDbEpisodes(media: TatakaiMedia, baseId: string): Promise<EpisodeData[]> {
  const id = media.tatakaiId || (media.anilistId ? String(media.anilistId) : baseId);
  const rows = await contentGraph.getDbEpisodes(id);
  if (rows.length === 0) return [];
  return rows
    .sort((a, b) => a.episodeNumber - b.episodeNumber)
    .map((row) => ({
      episodeId: buildEpisodeId(baseId, row.episodeNumber),
      number: row.episodeNumber,
      title: normalizeEpisodeTitle(row.title, row.episodeNumber),
      isFiller: Boolean(row.isFiller),
      image: row.image,
      overview: row.overview,
      airDateUtc: row.airDateUtc,
      runtime: row.runtime,
    }));
}

// ── ani.zip episode enrichment ────────────────────────────────────────────────

/** Shape an ani.zip episode into an `EpisodeData`, keeping the enrichment fields. */
function aniZipToEpisodeData(entry: AniZipEpisode, baseId: string, isFiller = false): EpisodeData {
  return {
    episodeId: buildEpisodeId(baseId, entry.number),
    number: entry.number,
    title: normalizeEpisodeTitle(entry.title, entry.number),
    isFiller,
    overview: entry.overview ?? undefined,
    image: entry.image ?? undefined,
    airDate: entry.airDate ?? undefined,
    airDateUtc: entry.airDateUtc ?? undefined,
    runtime: entry.runtime ?? undefined,
    titles: Object.keys(entry.titles).length > 0 ? entry.titles : undefined,
    hasAired: entry.hasAired,
    isSpecial: entry.isSpecial || undefined,
    absoluteNumber: entry.absoluteNumber ?? undefined,
    seasonNumber: entry.seasonNumber ?? undefined,
  };
}

/** Build the episode list purely from ani.zip. Used when every other tier is empty. */
function episodesFromAniZip(mapping: AniZipMapping | null, baseId: string): EpisodeData[] {
  if (!mapping) return [];
  return mapping.episodes.map((entry) => aniZipToEpisodeData(entry, baseId));
}

/**
 * Layer ani.zip detail over an episode list that came from somewhere else.
 *
 * The existing list owns identity — `episodeId` and `isFiller` decide playback
 * and are left alone. ani.zip only fills gaps and supplies fields no other
 * source has (air date, synopsis, screencap, localized titles). Its title wins
 * over a placeholder like "Episode 7" but never over a real title we already
 * had, since the earlier tiers are closer to what the user's provider will show.
 */
function mergeAniZipEpisodes(episodes: EpisodeData[], mapping: AniZipMapping | null): EpisodeData[] {
  if (!mapping || mapping.byNumber.size === 0) return episodes;

  return episodes.map((episode) => {
    const entry = mapping.byNumber.get(episode.number);
    if (!entry) return episode;

    const isPlaceholderTitle = !episode.title || /^episode\s*\d*$/i.test(episode.title.trim());

    return {
      ...episode,
      title: isPlaceholderTitle && entry.title ? entry.title : episode.title,
      overview: episode.overview ?? entry.overview ?? undefined,
      image: entry.image || episode.image || undefined,
      airDate: episode.airDate ?? entry.airDate ?? undefined,
      airDateUtc: episode.airDateUtc ?? entry.airDateUtc ?? undefined,
      runtime: episode.runtime ?? entry.runtime ?? undefined,
      titles: episode.titles ?? (Object.keys(entry.titles).length > 0 ? entry.titles : undefined),
      hasAired: episode.hasAired ?? entry.hasAired,
      absoluteNumber: episode.absoluteNumber ?? entry.absoluteNumber ?? undefined,
      seasonNumber: episode.seasonNumber ?? entry.seasonNumber ?? undefined,
    };
  });
}

/** Server-mediated Jikan episodes via TatakaiAPI (never call api.jikan.moe from the browser). */
async function fetchMalEpisodesViaApi(malId: number, baseId: string): Promise<EpisodeData[]> {
  const episodes: EpisodeData[] = [];
  let page = 1;
  let hasNext = true;

  while (hasNext && page <= MAX_API_EPISODE_PAGES) {
    const res = await contentGraph.getMalEpisodesPage(malId, page);
    for (const row of res.episodes) {
      const number = Number(row?.mal_id);
      if (!Number.isFinite(number) || number <= 0) continue;
      episodes.push({
        episodeId: buildEpisodeId(baseId, number),
        number,
        title: normalizeEpisodeTitle(row?.title, number),
        isFiller: Boolean(row?.filler),
        airDateUtc: row.aired || undefined,
      });
    }
    hasNext = res.hasNextPage;
    page += 1;
  }

  return mergeEpisodeLists(episodes);
}

function computeNextAiringFromBroadcast(broadcast?: {
  day?: string | null;
  time?: string | null;
  timezone?: string | null;
}): { airingTime?: string; dayOfWeek?: string } | null {
  if (!broadcast?.day || !broadcast?.time) return null;

  const dayToken = String(broadcast.day || '').toLowerCase();
  const dayKey = dayToken.replace(/s$/i, '');
  const dayMap: Record<string, number> = {
    sunday: 0,
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6,
  };
  const targetDay = dayMap[dayKey];
  if (targetDay === undefined) return null;

  const timeParts = String(broadcast.time || '').split(':');
  const hour = Number(timeParts[0]);
  const minute = Number(timeParts[1]);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;

  const now = new Date();

  // Calculate the next target date in JST (UTC+9)
  // 1. Get current time in JST
  const jstNow = new Date(now.getTime() + (now.getTimezoneOffset() * 60000) + (9 * 3600000));

  const targetJst = new Date(jstNow);
  targetJst.setHours(hour, minute, 0, 0);

  const delta = (targetDay - targetJst.getDay() + 7) % 7;
  if (delta === 0 && targetJst.getTime() <= jstNow.getTime()) {
    targetJst.setDate(targetJst.getDate() + 7);
  } else {
    targetJst.setDate(targetJst.getDate() + delta);
  }

  // 2. Convert targetJst back to UTC
  const utcTime = targetJst.getTime() - (9 * 3600000);
  const targetDate = new Date(utcTime);

  return {
    airingTime: targetDate.toISOString(),
    dayOfWeek: broadcast.day || undefined,
  };
}

export function useHomeData() {
  useUiTranslation();
  const { settings } = useContentSafetySettings();
  const showAdult = settings.showAdultEverywhere;
  return useQuery({
    queryKey: ["home", showAdult, settings.adultCategories, getPreferredTitleLanguage()],
    placeholderData: previous => previous,
    queryFn: async () => {
      const bundle = await contentGraph.getHomePage();
      return toHomeData(bundle);
    },
    retry: false,
    staleTime: STALE_TIME.home,
    gcTime: isMobileNative ? 60 * 60 * 1000 : 30 * 60 * 1000, // 1 hour cache on mobile
    // `getHomePage` bundles every rail and can't filter server-side, so hide
    // mature titles on read. Reactive to the toggle without refetching.
    select: (home: HomeData) => filterHomeDataAdult(home, showAdult),
  });
}

/** Drop mature titles from every home rail unless the user opted to see them. */
function filterHomeDataAdult(home: HomeData, showAdult: boolean): HomeData {
  if (showAdult) return home;
  return {
    ...home,
    latestEpisodeAnimes: filterAdultAnime(home.latestEpisodeAnimes, showAdult),
    spotlightAnimes: filterAdultAnime(home.spotlightAnimes, showAdult),
    topAiringAnimes: filterAdultAnime(home.topAiringAnimes, showAdult),
    topUpcomingAnimes: filterAdultAnime(home.topUpcomingAnimes, showAdult),
    trendingAnimes: filterAdultAnime(home.trendingAnimes, showAdult),
    mostPopularAnimes: filterAdultAnime(home.mostPopularAnimes, showAdult),
    mostFavoriteAnimes: filterAdultAnime(home.mostFavoriteAnimes, showAdult),
    latestCompletedAnimes: filterAdultAnime(home.latestCompletedAnimes, showAdult),
    top10Animes: {
      today: filterAdultAnime(home.top10Animes.today, showAdult),
      week: filterAdultAnime(home.top10Animes.week, showAdult),
      month: filterAdultAnime(home.top10Animes.month, showAdult),
    },
  };
}

export function useAnimeInfo(animeId: string | undefined) {
  useUiTranslation();
  return useQuery({
    queryKey: ["anime", animeId, getPreferredTitleLanguage()],
    placeholderData: (previous, previousQuery) => previousQuery?.queryKey[1] === animeId ? previous : undefined,
    queryFn: async (): Promise<AnimeInfo> => {
      if (!animeId) throw new Error(uiI18n.t('app.anime_id_is_required_5696eadf'));
      const media = await contentGraph.getMedia(animeId);
      const mapping = await fetchAniZipMapping(media.anilistId);

      if (import.meta.env.DEV) {
        const tmdbLink = media.externalLinks?.find(l => l.site.toLowerCase() === 'tmdb' || l.url.includes('themoviedb.org'));
        const tmdbId = tmdbLink?.url.split('/').pop() || null;

        console.debug("[useAnimeInfo] Media Mapping Debug", {
          tatakaiId: media.tatakaiId,
          anilistId: media.anilistId,
          malId: media.malId,
          tmdbId,
          externalLinks: media.externalLinks,
          title: media.titleEnglish || media.titleRomaji,
        });
      }

      return mediaToAnimeInfo(media, mapping);
    },
    enabled: !!animeId,
    staleTime: MEDIA_METADATA_STALE_TIME,
    gcTime: isMobileNative ? 60 * 60 * 1000 : 30 * 60 * 1000,
  });
}

export function episodesQuery(animeId: string | undefined) {
  return {
    queryKey: ["episodes", animeId],
    queryFn: async (): Promise<{ totalEpisodes: number; episodes: EpisodeData[]; specials: EpisodeData[] }> => {
      if (!animeId) throw new Error(uiI18n.t('app.anime_id_is_required_5696eadf'));
      const media = await contentGraph.getMedia(animeId);
      const baseId = media.tatakaiId || animeId;
      let episodes: EpisodeData[] = [];

      // Fetch both indexes even when ani.zip has rows: its latest episode can
      // lag behind the provider indexes now exposed by TatakaiAPI. Tracker rows
      // retain their identities while API rows fill metadata and number gaps.
      const [mapping, apiEpisodes] = await Promise.all([
        fetchAniZipMapping(media.anilistId).catch(() => null),
        fetchDbEpisodes(media, baseId).catch(() => []),
      ]);
      episodes = mergeEpisodeLists(episodesFromAniZip(mapping, baseId), apiEpisodes);

      // If both indexes are empty, try the server-mediated MAL episode index.
      if (episodes.length === 0) {
        let resolvedMalId = media.malId ?? null;
        if (!resolvedMalId) {
          resolvedMalId = await resolveMalIdFromSearch(media);
        }
        if (resolvedMalId) {
          episodes = await fetchMalEpisodesViaApi(resolvedMalId, baseId);
        }
      }

      // Finally, build count-based placeholders from the AniList episode total.
      if (episodes.length === 0) {
        const count = Math.min(media.episodes ?? 0, 2000);
        episodes = Array.from({ length: count }, (_, i) => ({
          episodeId: buildEpisodeId(baseId, i + 1),
          number: i + 1,
          get title() { return uiI18n.t('app.episode_i18n_value_0_f05acda8', { value0: i + 1 }); },
          isFiller: false,
        }));
      }

      // Whichever tier produced the list, ani.zip fills in what it lacks.
      episodes = applyEpisodeAvailability(mergeAniZipEpisodes(episodes, mapping), media.nextAiringEpisode);

      if (import.meta.env.DEV) {
        console.debug("[useEpisodes] Episodes loaded", {
          animeId,
          tatakaiId: media.tatakaiId,
          count: episodes.length,
          aniZip: mapping ? { episodes: mapping.episodes.length, specials: mapping.specials.length } : null,
        });
      }

      return {
        totalEpisodes: Math.max(mapping?.episodeCount ?? 0, media.episodeSubCount ?? 0,
          media.episodes ?? 0, episodes.length, ...episodes.map(episode => episode.number)),
        episodes: episodes,
        specials: mapping ? mapping.specials.map((entry) => aniZipToEpisodeData(entry, baseId)) : [],
      };
    },
    enabled: !!animeId,
    staleTime: STALE_TIME.episodes,
    gcTime: isMobileNative ? 60 * 60 * 1000 : 30 * 60 * 1000,
  };
}

export function useEpisodes(animeId: string | undefined) {
  useUiTranslation();
  return useQuery(episodesQuery(animeId));
}

export function useEpisodeServers(episodeId: string | undefined) {
  useUiTranslation();
  return useQuery({
    queryKey: ["servers", episodeId],
    queryFn: async (): Promise<{ sub: EpisodeServer[]; dub: EpisodeServer[] }> => {
      if (!episodeId) return { sub: [], dub: [] };
      return fetchEpisodeServers(episodeId);
    },
    enabled: !!episodeId,
  });
}

export function useStreamingSources(
  episodeId: string | undefined,
  server: string = "hd-2",
  category: string = "sub"
) {
  useUiTranslation();
  return useQuery({
    queryKey: ["sources", episodeId, server, category],
    queryFn: async (): Promise<StreamingData> => {
      // Direct streaming source resolution would happen here
      return {
        headers: { Referer: "", "User-Agent": "" },
        sources: [],
        subtitles: [],
        tracks: [],
        providerServers: [],
        anilistID: null,
        malID: null,
      };
    },
    enabled: !!episodeId,
  });
}

export function useSearch(query: string, page: number = 1, filters: AnimeSearchFilters = {}) {
  useUiTranslation();
  return useQuery({
    queryKey: ["search", query, page, filters, getPreferredTitleLanguage()],
    queryFn: async (): Promise<SearchResult> => {
      const result = await contentGraph.search(buildSearchFilters(query, page, filters));
      const animes = result.media.map(media => toAnimeSearchCard(media, query));
      return {
        animes,
        mostPopularAnimes: animes,
        currentPage: result.pageInfo.currentPage,
        totalPages: result.pageInfo.lastPage,
        hasNextPage: result.pageInfo.hasNextPage,
        searchQuery: query,
      };
    },
    enabled: query.length > 0,
    staleTime: STALE_TIME.search,
  });
}

export function useInfiniteSearch(
  query: string,
  filters: AnimeSearchFilters = {},
  enabled: boolean = true,
  allowEmptyQuery: boolean = false
) {
  useUiTranslation();
  return useInfiniteQuery({
    queryKey: ["search-infinite", query, filters, getPreferredTitleLanguage()],
    queryFn: async ({ pageParam = 1 }): Promise<SearchResult> => {
      const result = await contentGraph.search(buildSearchFilters(query, Number(pageParam), filters));
      const animes = result.media.map(media => toAnimeSearchCard(media, query));
      return {
        animes,
        mostPopularAnimes: animes,
        currentPage: result.pageInfo.currentPage,
        totalPages: result.pageInfo.lastPage,
        hasNextPage: result.pageInfo.hasNextPage,
        searchQuery: query,
      };
    },
    getNextPageParam: (lastPage: SearchResult) => {
      if (!lastPage || !lastPage.hasNextPage) return undefined;
      return lastPage.currentPage + 1;
    },
    initialPageParam: 1,
    enabled: enabled && (query.length > 0 || allowEmptyQuery),
    staleTime: STALE_TIME.search,
  });
}

export function useGenreAnimes(genre: string | undefined, page: number = 1) {
  useUiTranslation();
  const { settings } = useContentSafetySettings();
  const showAdult = settings.showAdultEverywhere;
  return useQuery({
    queryKey: ["genre", genre, page, showAdult, getPreferredTitleLanguage()],
    queryFn: async (): Promise<SearchResult> => {
      const result = await contentGraph.search({
        page,
        perPage: 24,
        genres: genre ? [genre.replace(/-/g, " ")] : undefined,
        isAdult: showAdult ? undefined : false,
      });
      return {
        animes: result.media.map(toAnimeCard),
        mostPopularAnimes: result.media.map(toAnimeCard),
        currentPage: result.pageInfo.currentPage,
        totalPages: result.pageInfo.lastPage,
        hasNextPage: result.pageInfo.hasNextPage,
        searchQuery: genre ?? "",
      };
    },
    enabled: !!genre,
    staleTime: STALE_TIME.search,
  });
}

export function useInfiniteGenreAnimes(genre: string | undefined) {
  useUiTranslation();
  const { settings } = useContentSafetySettings();
  const showAdult = settings.showAdultEverywhere;
  return useInfiniteQuery({
    queryKey: ["genre-infinite", genre, showAdult, getPreferredTitleLanguage()],
    queryFn: ({ pageParam = 1 }) =>
      contentGraph.search({
        page: Number(pageParam),
        perPage: 24,
        genres: genre ? [genre.replace(/-/g, " ")] : undefined,
        isAdult: showAdult ? undefined : false,
      }).then((result): SearchResult => ({
        animes: result.media.map(toAnimeCard),
        mostPopularAnimes: result.media.map(toAnimeCard),
        currentPage: result.pageInfo.currentPage,
        totalPages: result.pageInfo.lastPage,
        hasNextPage: result.pageInfo.hasNextPage,
        searchQuery: genre ?? "",
      })),
    getNextPageParam: (lastPage: SearchResult) => {
      if (!lastPage || !lastPage.hasNextPage) return undefined;
      return lastPage.currentPage + 1;
    },
    initialPageParam: 1,
    enabled: !!genre,
    staleTime: STALE_TIME.search,
  });
}

export function useNextEpisodeSchedule(animeId: string | undefined) {
  useUiTranslation();
  return useQuery({
    queryKey: ["next-episode-schedule", animeId],
    queryFn: async (): Promise<NextEpisodeSchedule | null> => {
      if (!animeId) return null;
      const media = await contentGraph.getMedia(animeId);

      // Next-episode data is fetched LIVE from real AniList (never our
      // mirror/DB) — the airing schedule drifts (delays, breaks, late slots)
      // faster than the mirror is refreshed. `getMedia` above is used only to
      // resolve identity (anilistId/malId) and for the ani.zip/Jikan fallbacks.
      const live = media.anilistId ? await contentGraph.getNextAiring(media.anilistId) : null;

      // Gate on the live status when we have it, else the stored one.
      const status = live?.status ?? media.status;
      if (status !== 'RELEASING') {
        return null;
      }

      const liveNext = live?.nextAiringEpisode;
      if (liveNext?.airingAt && liveNext?.episode) {
        return {
          airingAt: liveNext.airingAt,
          timeUntilAiring: liveNext.timeUntilAiring ?? 0,
          episode: liveNext.episode,
          airingISOTimestamp: new Date(liveNext.airingAt * 1000).toISOString(),
        };
      }

      let resolvedMalId = media.malId ?? null;

      // ani.zip carries a real dated schedule per episode, so it answers this
      // exactly when AniList's `nextAiringEpisode` is missing — which happens
      // for shows AniList tracks loosely (split cours, late-announced slots).
      // The Jikan broadcast path below can only *derive* a time from a weekday
      // string, so try the concrete date first.
      const mapping = await fetchAniZipMapping(media.anilistId);
      const upcoming = mapping?.nextEpisode;
      if (upcoming?.airDateUtc) {
        const airingMs = Date.parse(upcoming.airDateUtc);
        if (Number.isFinite(airingMs)) {
          return {
            airingAt: Math.floor(airingMs / 1000),
            timeUntilAiring: Math.max(0, Math.floor((airingMs - Date.now()) / 1000)),
            episode: upcoming.number,
            airingISOTimestamp: new Date(airingMs).toISOString(),
            title: upcoming.title ?? undefined,
            overview: upcoming.overview ?? undefined,
            image: upcoming.image ?? undefined,
          };
        }
      }

      if (!resolvedMalId) {
        resolvedMalId = await resolveMalIdFromSearch(media);
      }

      if (resolvedMalId) {
        const jikan = await contentGraph.getMalAnimeFull(resolvedMalId);
        const broadcast = jikan?.broadcast ?? undefined;
        const schedule = computeNextAiringFromBroadcast(broadcast ?? undefined);

        if (import.meta.env.DEV) {
          console.debug("[useNextEpisodeSchedule] Jikan broadcast (via TatakaiAPI)", {
            animeId,
            malId: resolvedMalId,
            broadcast,
            schedule,
          });
        }

        if (schedule?.airingTime) {
          const baseEpisode = media.episodeSubCount ?? media.episodes ?? 0;
          if (!baseEpisode) return null;
          return {
            airingAt: Math.floor(new Date(schedule.airingTime).getTime() / 1000),
            timeUntilAiring: Math.max(0, Math.floor((new Date(schedule.airingTime).getTime() - Date.now()) / 1000)),
            episode: baseEpisode + 1,
            airingISOTimestamp: schedule.airingTime,
            dayOfWeek: schedule.dayOfWeek,
          };
        }
      }

      return null;
    },
    enabled: !!animeId,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export type EpisodeSearchHit = {
  animeId: string;
  anilistId: number | null;
  malId: number | null;
  animeName: string;
  animePoster: string | null;
  episodeTitle: string;
  episodeThumbnail: string | null;
  episodeUrl: string | null;
  _matchType: 'episode';
};

/**
 * Search episode titles via TatakaiAPI `/content/search/episodes`.
 * Returns anime + episode-title hits, marked with `_matchType: "episode"`.
 * Only fires when `query` is at least 3 characters.
 */
export function useEpisodeTitleSearch(query: string, enabled = true) {
  useUiTranslation();
  return useQuery({
    queryKey: ['episode-title-search', query],
    queryFn: async (): Promise<EpisodeSearchHit[]> => {
      if (!query || query.trim().length < 3) return [];
      const params = new URLSearchParams({ q: query.trim(), perPage: '10' });
      const res = await fetch(`${resolveApiV3Base()}/content/search/episodes?${params}`);
      if (!res.ok) return [];
      const json = await res.json();
      return Array.isArray(json?.data) ? json.data : [];
    },
    enabled: enabled && query.trim().length >= 3,
    staleTime: 60 * 1000,
    retry: false,
  });
}
