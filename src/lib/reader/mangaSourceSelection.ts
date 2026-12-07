import type { MangaChapterSource } from "@/types/manga";
import { mediaLanguageScore, normalizeMediaLanguage, PILOT_MEDIA_LANGUAGES } from '@/lib/mediaLanguage';

export const MANGA_READING_LANGUAGES = ['en', 'jp', 'kr', 'zh', 'es', 'pt', ...PILOT_MEDIA_LANGUAGES] as const;
export type PreferredMangaLanguage = 'auto' | typeof MANGA_READING_LANGUAGES[number];

export function preferredMangaLanguage(value: unknown): PreferredMangaLanguage {
  const locale = normalizeMediaLanguage(typeof value === 'string' ? value : '');
  const key = locale === 'ja' ? 'jp' : locale === 'ko' ? 'kr' : locale;
  return MANGA_READING_LANGUAGES.find(option => option === key) ?? 'auto';
}

// Keep chapter navigation on the same reliability order as MangaPage. Raw
// extension order is discovery order, not a quality signal, and can put a
// source that returns stale/blocked image URLs ahead of a healthy source.
const MANGA_PROVIDER_RELIABILITY = [
  "mangadex",
  "mangapill",
  "mangakatana",
  "weebcentral",
  "nelomanga",
  "comick",
  "atsu",
  "webtoons",
  "demonicscans",
];

export function providerReliabilityRank(provider?: string | null): number {
  const idx = MANGA_PROVIDER_RELIABILITY.indexOf(String(provider || "").toLowerCase());
  return idx === -1 ? MANGA_PROVIDER_RELIABILITY.length : idx;
}

export function sortMangaChapterSources(
  sources?: MangaChapterSource[] | null,
): MangaChapterSource[] {
  return [...(sources || [])]
    .filter((source) => Boolean(source?.provider && source?.chapterKey))
    .sort(
      (left, right) =>
        providerReliabilityRank(left.provider) - providerReliabilityRank(right.provider),
    );
}

export function pickMangaChapterSource(
  sources: MangaChapterSource[] | null | undefined,
  preferProvider?: string | null,
  lockProvider = false,
  language?: string,
): MangaChapterSource | null {
  const ordered = mangaChapterSourcesInLanguage(sources, language, lockProvider ? preferProvider : undefined);
  const first = ordered[0];
  if (!first || (lockProvider && !preferProvider)) return null;
  const score = mediaLanguageScore(first.language, language);
  return ordered.find(source => source.provider === preferProvider && mediaLanguageScore(source.language, language) === score) ?? first;
}

export function mangaChapterSourcesInLanguage(sources?: MangaChapterSource[] | null, language?: string, lockedProvider?: string | null) {
  const expected = normalizeMediaLanguage(language);
  const available = sortMangaChapterSources(sources).filter(source => !lockedProvider || source.provider === lockedProvider);
  if (!expected) return available;
  return available
    .filter(source => mediaLanguageScore(source.language, expected) > 0)
    .sort((first, second) => mediaLanguageScore(second.language, expected) - mediaLanguageScore(first.language, expected));
}

export function nextMangaChapterSource(
  sources: MangaChapterSource[] | null | undefined,
  current?: {
    provider?: string | null;
    chapterKey?: string | null;
    providerChapterId?: string | null;
  },
): MangaChapterSource | null {
  const ordered = sortMangaChapterSources(sources);
  if (!ordered.length) return null;
  const different = ordered.find(
    (source) =>
      source.provider !== current?.provider ||
      source.chapterKey !== current?.chapterKey ||
      (source.providerChapterId || "") !== (current?.providerChapterId || ""),
  );
  return different || ordered[0];
}
