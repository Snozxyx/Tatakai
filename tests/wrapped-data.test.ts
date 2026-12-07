import { expect, test } from "bun:test";
import {
  buildWrappedData,
  demoWrappedData,
} from "../src/components/wrapped/wrappedData";
import type { WatchHistoryItem } from "../src/lib/continueWatching";
const row = (overrides: Partial<WatchHistoryItem>): WatchHistoryItem =>
  ({
    id: "1",
    anime_id: "a",
    anime_name: "A story",
    anime_poster: null,
    episode_id: "ep1",
    progress_seconds: 1200,
    duration_seconds: 1440,
    completed: false,
    watched_at: "2026-07-10T12:00:00",
    ...overrides,
  } as WatchHistoryItem);
test("annual recap excludes other years and counts progress rather than full duration", () => {
  const data = buildWrappedData(
    [
      row({}),
      row({
        id: "2",
        episode_id: "ep2",
        progress_seconds: 2400,
        duration_seconds: 1800,
        completed: true,
      }),
      row({ id: "old", watched_at: "2025-07-01T10:00:00" }),
      row({ id: "next", watched_at: "2027-01-01T10:00:00" }),
    ],
    "Dreamer"
  );
  expect(data.episodes).toBe(2);
  expect(data.anime).toBe(1);
  expect(data.hours).toBe(1);
  expect(data.completed).toBe(1);
  expect(data.months[6]).toBe(2);
  expect(data.favourites[0].episodes).toBe(2);
  expect(data.genres).toEqual([]);
  expect(data.characters).toEqual([]);
  expect(data.demo).toBe(false);
});
test("empty history has no invented habits, genres, or preferences", () => {
  const data = buildWrappedData([], "New friend");
  expect(data.episodes).toBe(0);
  expect(data.favourites).toEqual([]);
  expect(data.activeHour).toBe("Still to come");
  expect(data.personality).toBe("A New Beginning");
  expect(data.months.reduce((a, b) => a + b, 0)).toBe(0);
});
test("demo monthly counts and genre shares are internally consistent", () => {
  expect(demoWrappedData.months.reduce((a, b) => a + b, 0)).toBe(
    demoWrappedData.episodes
  );
  expect(demoWrappedData.genres.reduce((a, b) => a + b.percent, 0)).toBe(100);
});

test("monthly highlights and first/latest titles follow local calendar dates", () => {
  const data = buildWrappedData(
    [
      row({
        id: "late",
        anime_id: "b",
        anime_name: "Last",
        watched_at: "2026-12-31T23:59:00",
      }),
      row({
        id: "first",
        anime_name: "First",
        watched_at: "2026-01-01T00:01:00",
      }),
      row({ id: "middle", watched_at: "2026-01-02T15:00:00" }),
      row({ id: "third", watched_at: "2026-01-03T15:00:00" }),
    ],
    "Reader"
  );
  expect(data.firstAnime).toBe("First");
  expect(data.latestAnime).toBe("Last");
  expect(data.longestStreak).toBe(3);
  expect(data.activeDays).toBe(4);
  expect(data.months[0]).toBe(3);
  expect(data.monthlyHighlights[0]?.episodes).toBe(3);
  expect(data.monthlyHighlights[1]).toBeNull();
});
test("streaks survive DST calendar changes without relying on elapsed hours", () => {
  const data = buildWrappedData(
    [
      row({ watched_at: "2026-03-07T13:00:00" }),
      row({ id: "2", watched_at: "2026-03-08T13:00:00" }),
      row({ id: "3", watched_at: "2026-03-09T13:00:00" }),
    ],
    "Reader"
  );
  expect(data.longestStreak).toBe(3);
});
test("genre coverage uses matched titles and allows overlapping genres", () => {
  const data = buildWrappedData(
    [
      row({ anime_id: "anilist:1", anilist_id: 1 }),
      row({ id: "2", anime_id: "anilist:2", anilist_id: 2 }),
      row({ id: "3", anime_id: "extension:3" }),
    ],
    "Reader",
    {
      metadata: [
        {
          anilist_id: 1,
          genres: ["Fantasy", "Fantasy", "Adventure"],
          studios: ["Studio A"],
          format: "MOVIE",
        },
        { anilist_id: 2, genres: ["Fantasy", "Adventure"], format: "TV" },
      ],
    }
  );
  expect(data.metadataMatched).toBe(2);
  expect(data.genres).toEqual([
    { name: "Fantasy", percent: 100 },
    { name: "Adventure", percent: 100 },
  ]);
  expect(data.studios[0]).toEqual({ name: "Studio A", count: 1 });
  expect(data.formats.map((f) => f.count)).toEqual([1, 1]);
});
test("personal ratings stay distinct from most watched and community scores", () => {
  const data = buildWrappedData(
    [row({ anime_id: "anilist:1", anilist_id: 1, anime_name: "My choice" })],
    "Reader",
    {
      ratings: [
        { anime_id: "1", rating: 5, created_at: "2026-07-01" },
        { anime_id: "unknown", rating: 5 },
        { anime_id: "1", rating: 10 },
        { anime_id: "1", rating: 4, created_at: "2025-01-01" },
      ],
      characters: [{ character_name: "My favourite", character_image: null }],
    }
  );
  expect(data.highestRated).toEqual({ title: "My choice", rating: 5 });
  expect(data.characters[0].name).toBe("My favourite");
});
test("reading snapshots split media before alias merging and never infer annual reads", () => {
  const saved = (overrides: any) => ({
    manga_id: "1",
    manga_title: "Manga",
    format: "manga",
    anilist_id: 1,
    mal_id: null,
    status: "reading",
    last_chapter_number: 40,
    updated_at: "2026-12-01",
    ...overrides,
  });
  const data = buildWrappedData([], "Reader", {
    reading: [
      saved({}),
      saved({
        manga_id: "alias",
        updated_at: "2026-12-02",
        last_chapter_number: 44,
      }),
      saved({
        format: "novel",
        manga_title: "Novel",
        last_chapter_number: 12,
        status: "completed",
      }),
      saved({
        manga_id: "unknown",
        anilist_id: null,
        format: "unknown",
        last_chapter_number: 5,
      }),
    ],
  });
  expect(data.manga.total).toBe(2);
  expect(data.manga.progress).toBe(49);
  expect(data.novels.total).toBe(1);
  expect(data.novels.progress).toBe(12);
  expect(data.novels.completed).toBe(1);
  expect(data.manga.formats.find((f) => f.name === "unknown")?.count).toBe(1);
  expect(data.episodes).toBe(0);
  expect(data.personality).toBe("The Word Wanderer");
});
test("one missing optional source does not erase core anime data", () => {
  const data = buildWrappedData([row({})], "Reader", { readingState: "error" });
  expect(data.episodes).toBe(1);
  expect(data.manga.state).toBe("error");
  expect(data.novels.state).toBe("error");
  expect(data.genres).toEqual([]);
});

test("taxonomy counts distinct catalog titles and labels, supports JSON tags, and separates media", () => {
  const title = {
    tatakai_id: "anime-1", anilist_id: 1, mal_id: null, kind: "anime" as const, format: "TV",
    genres: ["Fantasy", "Fantasy", " fantasy ", "Adventure"],
    tags: [{ name: "Magic" }, { name: " magic " }, "Found Family", null, { name: 12 }],
  };
  const data = buildWrappedData([row({ anime_id: "extension:1" })], "Reader", {
    catalog: [title, title, { ...title, tatakai_id: "anime-2", genres: ["Fantasy"], tags: ["Magic"] },
      { ...title, tatakai_id: "manga-1", kind: "manga", format: "MANGA", genres: ["Romance"], tags: ["School"] },
      { ...title, tatakai_id: "novel-1", kind: "novels", format: "NOVEL", genres: ["Mystery"], tags: { bad: true } }],
  });
  expect(data.taxonomy.anime.titlesMatched).toBe(2);
  expect(data.metadataMatched).toBe(2);
  expect(data.taxonomy.anime.genreCount).toBe(2);
  expect(data.taxonomy.anime.tagCount).toBe(2);
  expect(data.taxonomy.anime.topTerms.find((t) => t.kind === "genre" && t.count === 2)).toBeDefined();
  expect(data.taxonomy.anime.topTerms.find((t) => t.kind === "tag" && t.count === 2)?.name).toBe("magic");
  expect(data.taxonomy.manga.genreCount).toBe(1);
  expect(data.taxonomy.manga.tagCount).toBe(1);
  expect(data.taxonomy.novels.tagCount).toBe(0);
  expect(data.taxonomy.novels.topTerms[0].name).toBe("Mystery");
});

test("missing catalog metadata keeps honest zero counts and preserves the failure state", () => {
  const data = buildWrappedData([row({})], "Reader", { taxonomyState: "error" });
  expect(data.episodes).toBe(1);
  expect(data.taxonomy.state).toBe("error");
  expect(data.taxonomy.anime).toEqual({ titlesMatched: 0, genreCount: 0, tagCount: 0, topTerms: [] });
});

test("canonical anime metadata supports extension and MAL matches without requiring an AniList id", () => {
  const data = buildWrappedData([row({ anime_id: "extension:1" })], "Reader", {
    catalog: [{ tatakai_id: "canonical", anilist_id: null, mal_id: 1, kind: "anime", format: "MOVIE", genres: ["Fantasy"], tags: [], studios: ["Studio A"] }],
  });
  expect(data.metadataMatched).toBe(1);
  expect(data.genres).toEqual([{ name: "Fantasy", percent: 100 }]);
  expect(data.studios).toEqual([{ name: "Studio A", count: 1 }]);
});
