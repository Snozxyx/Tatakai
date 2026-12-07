import { expect, test } from 'bun:test';
import { mediaLanguageScore, normalizeMediaLanguage, preferredSubtitleTrack } from '../src/lib/mediaLanguage';
import { applySubtitleTextTracks, resolveSubtitleSelection, uniqueSubtitleTracks } from '../src/core/player/subtitle-selection';
import { mangaChapterSourcesInLanguage, preferredMangaLanguage } from '../src/lib/reader/mangaSourceSelection';

test('normalizes regional aliases and preserves distinctions between regional dubs', () => {
  expect(normalizeMediaLanguage('es-la')).toBe('es-419');
  expect(normalizeMediaLanguage('Español (España)')).toBe('es-ES');
  expect(normalizeMediaLanguage('Portuguese (Brazil)')).toBe('pt-BR');
  expect(mediaLanguageScore('es-ES', 'es-419')).toBe(0);
  expect(mediaLanguageScore('es', 'es-419')).toBe(1);
  expect(preferredMangaLanguage('pt_br')).toBe('pt-BR');
});

test('chooses full subtitles by locale and preserves explicit tracks and off', () => {
  const tracks = [
    { lang: 'es-419', label: 'Signs and songs', url: '/signs' },
    { lang: 'en', url: '/english' },
    { lang: 'es', url: '/generic' },
    { lang: 'es-419', label: 'CC', url: '/caption' },
    { lang: 'es-419', url: '/full' },
  ];
  expect(preferredSubtitleTrack(tracks, 'auto', 'es-419')).toBe(tracks[4]);
  expect(preferredSubtitleTrack(tracks.slice(0, 4), 'auto', 'es-419')).toBe(tracks[3]);
  expect(preferredSubtitleTrack(tracks, 'es-ES', 'en')).toBe(tracks[2]);
  expect(resolveSubtitleSelection(tracks, 'sub:/english', 'auto', 'es-419')).toBe('sub:/english');
  expect(resolveSubtitleSelection(tracks, 'sub:/missing', 'auto', 'es-419')).toBe('sub:/full');
  expect(resolveSubtitleSelection(tracks, 'off', 'auto', 'es-419')).toBe('off');
  expect(uniqueSubtitleTracks([{ ...tracks[4], originalUrl: '/original' }, { ...tracks[4], url: '/proxy', originalUrl: '/original' }])).toHaveLength(1);
});

test('keeps only one subtitle track active and leaves metadata timing tracks alone', () => {
  const original = { kind: 'subtitles', mode: 'showing' };
  const translated = { kind: 'subtitles', mode: 'showing' };
  const metadata = { kind: 'metadata', mode: 'hidden' };
  const video = { textTracks: [original, translated, metadata], querySelectorAll: () => [
    { dataset: { subtitleSelection: 'sub:original' }, track: original },
    { dataset: { subtitleSelection: 'sub:translated' }, track: translated },
  ] } as unknown as HTMLVideoElement;
  applySubtitleTextTracks(video, 'sub:translated', 'en');
  expect(original.mode).toBe('disabled');
  expect(translated.mode).toBe('hidden');
  applySubtitleTextTracks(video, 'off', 'en');
  expect(translated.mode).toBe('disabled');
  expect(metadata.mode).toBe('hidden');
});

test('chapter failover honors the reading locale and reports a gap for sibling-only editions', () => {
  const sources = [
    { provider: 'mangadex', chapterKey: 'mangadex:1', language: 'es-ES' },
    { provider: 'other', chapterKey: 'other:1', language: 'es' },
    { provider: 'latino', chapterKey: 'latino:1', language: 'es-la' },
  ];
  expect(mangaChapterSourcesInLanguage(sources, 'es-419').map(source => source.provider)).toEqual(['latino', 'other']);
  expect(mangaChapterSourcesInLanguage(sources, 'pt-BR')).toEqual([]);
});
