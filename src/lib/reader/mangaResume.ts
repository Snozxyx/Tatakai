import type { MappedMangaChapter } from '@/types/manga';
import { normalizeMediaLanguage } from '@/lib/mediaLanguage';
import { pickMangaChapterSource } from './mangaSourceSelection';

type ReadingPosition = {
  last_chapter_key: string | null;
  last_chapter_number: number | null;
  last_provider: string | null;
  last_language: string | null;
  last_page_index: number;
  total_pages: number | null;
};

export function hasFinishedChapter(position: Pick<ReadingPosition, 'last_page_index' | 'total_pages'>): boolean {
  return position.total_pages != null && position.total_pages > 0 &&
    position.last_page_index + 1 >= position.total_pages;
}

export function nextMangaChapter(position: ReadingPosition, chapters: MappedMangaChapter[]) {
  if (!hasFinishedChapter(position)) return null;

  const ordered = [...chapters].sort((a, b) => a.canonicalOrder - b.canonicalOrder);
  const exact = ordered.findIndex(chapter => chapter.sources?.some(source => source.chapterKey === position.last_chapter_key));
  const current = exact >= 0 || position.last_chapter_number == null
    ? exact
    : ordered.findIndex(chapter => chapter.chapterNumber === position.last_chapter_number);
  const chapter = current >= 0 ? ordered[current + 1] : undefined;
  if (!chapter) return null;

  const savedSource = ordered[current].sources?.find(source => source.chapterKey === position.last_chapter_key);
  const language = normalizeMediaLanguage(position.last_language) || normalizeMediaLanguage(savedSource?.language);
  const source = pickMangaChapterSource(chapter.sources, position.last_provider || savedSource?.provider, false, language);
  return source ? { chapter, source } : null;
}

export function buildMangaReaderQuery(options: {
  chapterKey: string;
  provider?: string | null;
  providerChapterId?: string | null;
  chapterNumber?: number | null;
  chapterTitle?: string | null;
  page?: number;
  language?: string | null;
}) {
  const params = new URLSearchParams({ chapterKey: options.chapterKey });
  const language = normalizeMediaLanguage(options.language);
  if (language) params.set('lang', language);
  if (options.provider) params.set('provider', options.provider);
  if (options.providerChapterId) params.set('providerChapterId', options.providerChapterId);
  if (options.chapterNumber != null && Number.isFinite(options.chapterNumber)) {
    params.set('chapterNumber', String(options.chapterNumber));
  }
  if (options.chapterTitle) params.set('chapterTitle', options.chapterTitle);
  params.set('page', String(Math.max(0, options.page ?? 0)));
  return params.toString();
}
