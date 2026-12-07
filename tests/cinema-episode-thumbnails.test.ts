import { expect, test } from 'bun:test';
import { latestRegularAniZipEpisode } from '../src/hooks/api/useAniZipMapping';
import type { AniZipEpisode } from '../src/lib/mapping/anizip';

function episode(number: number, options: Partial<AniZipEpisode> = {}): AniZipEpisode {
  return {
    key: String(number), number, isSpecial: false, seasonNumber: null, seasonEpisodeNumber: null,
    absoluteNumber: null, title: null, titles: {}, overview: null,
    image: 'https://example.org/episode-' + number + '.jpg',
    airDate: null, airDateUtc: null, runtime: null, rating: null, tvdbId: null, anidbEid: null, hasAired: true,
    ...options,
  };
}

function mapping(episodes: AniZipEpisode[]) {
  return { episodes, byNumber: new Map(episodes.map(row => [row.number, row])) };
}

test('latest shelf uses the aired regular episode screenshot and skips specials and upcoming releases', () => {
  const aired = episode(3, { airDate: '2026-02-21' });
  const older = episode(2, { airDate: '2026-02-14' });
  const extra = episode(9, { airDate: '2026-02-24', isSpecial: true });
  const upcoming = episode(4, { airDate: '2026-02-28', hasAired: false });
  expect(latestRegularAniZipEpisode(mapping([upcoming, aired, extra, older]), 4)).toBe(aired);
});

test('an undated thumbnail is used only for the matching aired episode', () => {
  const known = episode(2);
  const future = episode(3, { hasAired: false });
  const rows = mapping([known, future]);
  expect(latestRegularAniZipEpisode(rows, 2)).toBe(known);
  expect(latestRegularAniZipEpisode(rows, 3)).toBeNull();
  expect(latestRegularAniZipEpisode(rows, 4)).toBeNull();
});
