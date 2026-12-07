import { describe, expect, test } from 'bun:test';
import { hasFinishedEpisode, isNewerOrBetter, latestWatchedSeries, watchResumeItem, type WatchHistoryItem } from '../src/lib/continueWatching';
import { buildMangaReaderQuery, hasFinishedChapter, nextMangaChapter } from '../src/lib/reader/mangaResume';
import type { EpisodeData } from '../src/types/anime';
import type { MangaChapterSource, MappedMangaChapter } from '../src/types/manga';

function watched(overrides: Partial<WatchHistoryItem> = {}): WatchHistoryItem {
  return {
    id: 'history-1', user_id: 'viewer', anime_id: 'series', anime_name: 'Series', anime_poster: null,
    episode_id: 'series?ep=1', episode_number: 1, progress_seconds: 320, duration_seconds: 1200,
    completed: false, watched_at: '2026-12-06T00:00:00Z', anilist_id: null, mal_id: null,
    ...overrides,
  };
}

function episode(number: number, hasAired?: boolean): EpisodeData {
  return { episodeId: `series?ep=${number}`, number, title: `Episode ${number}`, isFiller: false, hasAired };
}

describe('Continue Watching', () => {
  test('recognizes legacy backups and explicit completions without a known duration', () => {
    expect(hasFinishedEpisode(1200, 1200)).toBe(true);
    expect(hasFinishedEpisode(1080, 1200)).toBe(true);
    expect(hasFinishedEpisode(1079, 1200)).toBe(false);
    expect(hasFinishedEpisode(1200, 0)).toBe(false);
    expect(hasFinishedEpisode(0, 0, true)).toBe(true);
  });

  test('keeps completion over a competing write or delayed seed, while allowing a later replay', () => {
    const finished = watched({ completed: true, progress_seconds: 1080 });
    const competing = watched({ progress_seconds: 1100, duration_seconds: 1400, watched_at: '2026-12-06T00:00:00.100Z' });
    const seed = watched({ progress_seconds: 0, duration_seconds: 0, watched_at: '2026-12-06T00:00:10Z' });
    const replay = watched({ progress_seconds: 45, watched_at: '2026-12-06T00:00:12Z' });
    expect(isNewerOrBetter(competing, finished)).toBe(false);
    expect(isNewerOrBetter(finished, competing)).toBe(true);
    expect(isNewerOrBetter(seed, finished)).toBe(false);
    expect(isNewerOrBetter(replay, finished)).toBe(true);
  });

  test('a completed episode uses the catalog ID and starts the successor at zero', () => {
    const oldId = watched({ episode_id: 'old-route?ep=1', completed: true });
    expect(watchResumeItem(oldId, [episode(1), episode(2)])).toMatchObject({
      episode_id: 'series?ep=2', episode_number: 2, progress_seconds: 0, duration_seconds: null,
    });
    expect(watchResumeItem(watched(), [episode(1), episode(2)])).toMatchObject({
      episode_id: 'series?ep=1', progress_seconds: 320,
    });
  });

  test('a finale suppresses an earlier partial episode and unaired episodes are unavailable', () => {
    const finale = watched({ id: 'history-2', episode_id: 'series?ep=2', episode_number: 2,
      completed: true, watched_at: '2026-12-06T00:01:00Z' });
    expect(latestWatchedSeries([watched(), finale])).toEqual([finale]);
    expect(watchResumeItem(finale, [episode(1), episode(2)])).toBeNull();
    expect(watchResumeItem(finale, [episode(1), episode(2), episode(3, false)])).toBeNull();
    expect(watchResumeItem(finale, [episode(1), episode(2), episode(3, true)])?.episode_number).toBe(3);
  });
});

const saved = {
  last_chapter_key: 'preferred:25.5', last_chapter_number: 25.5,
  last_provider: 'preferred', last_language: null, last_page_index: 13, total_pages: 14,
};

function source(provider: string, chapter: number, language: string): MangaChapterSource {
  return { provider, chapterKey: `${provider}:${chapter}`, providerChapterId: `/chapters/${chapter}?lang=${language}`,
    language, scanlator: null, releaseDate: null };
}

function chapter(chapterNumber: number, canonicalOrder: number, sources: MangaChapterSource[]): MappedMangaChapter {
  return { chapterNumber, canonicalOrder, chapterTitle: `Chapter ${chapterNumber}`, volume: null, sources };
}

describe('Continue Reading', () => {
  const extra = chapter(25.5, 1, [source('preferred', 25.5, 'es-419')]);
  const next = chapter(26, 2, [source('preferred', 26, 'es-ES'), source('fallback', 26, 'es-419')]);

  test('advances from page 14 of chapter 25.5 to page 1 of chapter 26 in the saved language', () => {
    const target = nextMangaChapter(saved, [next, extra]);
    expect(target?.chapter).toBe(next);
    expect(target?.source.provider).toBe('fallback');
    if (!target) throw new Error('Missing next chapter');
    const query = buildMangaReaderQuery({
      ...target.source, chapterNumber: target.chapter.chapterNumber, chapterTitle: target.chapter.chapterTitle,
    });
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
      chapterKey: 'fallback:26', provider: 'fallback', providerChapterId: '/chapters/26?lang=es-419',
      chapterNumber: '26', chapterTitle: 'Chapter 26', page: '0', lang: 'es-419',
    });
  });

  test('preserves the saved provider when it still offers the right language', () => {
    const sameProvider = chapter(26, 2, [source('mangadex', 26, 'es-419'), source('preferred', 26, 'es-419')]);
    expect(nextMangaChapter(saved, [extra, sameProvider])?.source.provider).toBe('preferred');
  });

  test('keeps partial progress and never guesses a destination after the last chapter', () => {
    expect(hasFinishedChapter({ ...saved, last_page_index: 12 })).toBe(false);
    expect(hasFinishedChapter({ ...saved, total_pages: null })).toBe(false);
    expect(nextMangaChapter({ ...saved, last_page_index: 12 }, [extra, next])).toBeNull();
    expect(nextMangaChapter(saved, [extra])).toBeNull();
    expect(nextMangaChapter(saved, [next])).toBeNull();
    expect(nextMangaChapter(saved, [extra, chapter(26, 2, [])])).toBeNull();
  });
});
