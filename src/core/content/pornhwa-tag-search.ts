import { adultApi, type AdultPage } from '@/lib/adultApi';
import { getAdultMode } from '@/lib/adultMode';
import type { MangaSearchResult } from '@/types/manga';
import type { MangaSearchOptions } from './manga-client';
import type { MangaTagOption } from './manga-tag-search';

interface PornhwaTag {
  id: number;
  name: string;
  type: 'genre' | 'chapter' | 'character';
  synonyms: string[];
}

export async function getPornhwaTagOptions(): Promise<MangaTagOption[]> {
  const tags = await adultApi<PornhwaTag[]>('tags', { source: 'pornhwadb' });
  const counts = new Map<string, number>();
  for (const tag of tags) {
    const name = tag.name.toLowerCase();
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  return tags.map(tag => ({
    id: tag.id,
    // The upstream reuses names across genres, scenes and character traits.
    name: (counts.get(tag.name.toLowerCase()) || 0) > 1 ? `${tag.name} (${tag.type})` : tag.name,
    category: { genre: 'Genres', chapter: 'Chapter tags', character: 'Character tags' }[tag.type],
    description: tag.synonyms.join(', ') || undefined,
    isAdult: true,
  }));
}

export async function searchPornhwaTags(query: string, page: number, limit: number, tagIds: number[], options: MangaSearchOptions): Promise<MangaSearchResult> {
  if (getAdultMode() !== 'adult') throw new Error('Enable Adult Mode to search PornhwaDB tags.');
  const country = options.origin || ({ manhwa: 'KR', manhua: 'CN', manga: 'JP', comics: 'US' }[options.mangaType || '']);
  const result = await adultApi<AdultPage>('search', {
    kind: 'manga', source: 'pornhwadb', q: query || undefined,
    page: String(page), limit: String(limit), tagIds: tagIds.length ? tagIds.join(',') : undefined,
    genre: options.genre, sort: options.sort, origin: country,
    status: options.statuses?.join(','),
    minYear: options.minYear ? String(options.minYear) : undefined,
    minScore: options.minScore ? String(options.minScore) : undefined,
    minChapters: options.minChapters ? String(options.minChapters) : undefined,
  });
  return {
    query, page, currentPage: result.pageInfo.currentPage, limit, source: 'pornhwadb',
    total: result.pageInfo.total, totalIsApproximate: false, hasNextPage: result.pageInfo.hasNextPage,
    partial: false, failedProviders: [],
    results: result.media.map(media => ({
      id: media.anilistId ? String(media.anilistId) : media.tatakaiId,
      mediaType: 'manhwa', format: media.format, anilistId: media.anilistId, malId: media.malId,
      canonicalTitle: media.titleEnglish || media.titleRomaji || media.titleNative || 'Untitled',
      title: { english: media.titleEnglish, romaji: media.titleRomaji, native: media.titleNative },
      poster: media.coverImageLarge || null, banner: media.bannerImage, description: media.description,
      status: media.status || 'unknown', year: media.startDate?.year ?? null, score: media.averageScore ?? null,
      popularity: null, adult: true, chapters: media.chapters ?? null, volumes: null,
      providersAvailable: [], matchConfidence: 1, originLanguage: 'KR', readingDirection: 'ltr', providerSource: 'PornhwaDB',
    })),
  };
}
