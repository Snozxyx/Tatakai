import { wrappedArtworkCandidates } from "./artworkSources";
import type { WatchHistoryItem } from "@/lib/continueWatching";
import { mergeReadlistAliases } from "@/lib/reader/readlistDisplay";
import type { MangaReadlistItem } from "@/hooks/user/useMangaReadlist";
export interface Memory {
  title: string;
  image: string;
  episodes: number;
  note?: string;
}
export interface ReadingSummary {
  state: "ready" | "loading" | "error";
  total: number;
  reading: number;
  completed: number;
  onHold: number;
  progress: number;
  formats: { name: string; count: number }[];
  titles: {
    title: string;
    image: string;
    chapter: number | null;
    status: string;
    updatedAt: string;
  }[];
}
export interface WrappedExtras {
  reading?: MangaReadlistItem[];
  readingState?: ReadingSummary["state"];
  metadata?: {
    anilist_id: number;
    genres?: string[] | null;
    studios?: string[] | null;
    format?: string | null;
  }[];
  catalog?: WrappedCatalogTitle[];
  taxonomyState?: "ready" | "loading" | "error";
  taxonomyStates?: Partial<Record<WrappedMediaKind, "ready" | "loading" | "error">>;
  characters?: { character_name: string; character_image: string | null }[];
  ratings?: { anime_id?: string; rating: number; created_at?: string }[];
  community?: WrappedCommunity | null;
}
export interface WrappedCommunity {
  state: "ready" | "loading" | "error";
  username: string | null;
  bannerUrl: string;
  reputation: number | null;
  followers: number | null;
  following: number | null;
  comments: number | null;
  posts: number | null;
  upvotes: number | null;
}
export type WrappedMediaKind = "anime" | "manga" | "novels";
export interface WrappedCatalogTitle {
  kind: WrappedMediaKind;
  tatakai_id: string;
  anilist_id: number | null;
  mal_id: number | null;
  format: string | null;
  genres?: string[] | null;
  tags?: unknown;
  studios?: string[] | null;
}
export interface TaxonomyTerm {
  name: string;
  count: number;
  kind: "genre" | "tag";
}
export interface TaxonomySummary {
  state?: "ready" | "loading" | "error";
  titlesMatched: number;
  genreCount: number;
  tagCount: number;
  topTerms: TaxonomyTerm[];
}
export interface WrappedTaxonomy {
  state: "ready" | "loading" | "error";
  anime: TaxonomySummary;
  manga: TaxonomySummary;
  novels: TaxonomySummary;
}
export interface WrappedData {
  year: number;
  name: string;
  demo: boolean;
  episodes: number;
  anime: number;
  hours: number;
  completed: number;
  personality: string;
  description: string;
  genres: { name: string; percent: number }[];
  favourites: Memory[];
  characters: { name: string; anime: string; image: string }[];
  months: number[];
  monthlyHighlights: (Memory | null)[];
  activeHour: string;
  activeDay: string;
  activeDays: number;
  longestStreak: number;
  busiestDate: string | null;
  firstAnime: string | null;
  latestAnime: string | null;
  metadataMatched: number;
  studios: { name: string; count: number }[];
  formats: { name: string; count: number }[];
  highestRated: { title: string; rating: number } | null;
  taxonomy: WrappedTaxonomy;
  community: WrappedCommunity | null;
  manga: ReadingSummary;
  novels: ReadingSummary;
}
const emptyTaxonomySummary = (): TaxonomySummary => ({
  titlesMatched: 0,
  genreCount: 0,
  tagCount: 0,
  topTerms: [],
});
export const emptyWrappedTaxonomy = (
  state: WrappedTaxonomy["state"] = "ready"
): WrappedTaxonomy => ({
  state,
  anime: emptyTaxonomySummary(),
  manga: emptyTaxonomySummary(),
  novels: emptyTaxonomySummary(),
});
const catalogTags = (value: unknown) => {
  if (!Array.isArray(value)) return [] as string[];
  return value
    .map((entry) =>
      typeof entry === "string"
        ? entry
        : entry && typeof entry === "object" && !("isMediaSpoiler" in entry && entry.isMediaSpoiler) && !("isGeneralSpoiler" in entry && entry.isGeneralSpoiler) && "name" in entry && typeof entry.name === "string"
        ? entry.name
        : ""
    )
    .map((name) => name.trim())
    .filter(Boolean);
};
function summarizeTaxonomy(rows: WrappedCatalogTitle[]): TaxonomySummary {
  const titles = new Map<string, WrappedCatalogTitle>();
  for (const row of rows) {
    const key = row.tatakai_id || `${row.anilist_id ?? ""}:${row.mal_id ?? ""}`;
    if (key) titles.set(key, row);
  }
  const genres = new Map<string, string>();
  const tags = new Map<string, string>();
  const terms = new Map<string, TaxonomyTerm>();
  for (const row of titles.values()) {
    const uniqueLabels = (names: string[]) => [...new Map(names
      .map((name) => name.trim()).filter(Boolean)
      .map((name) => [name.toLowerCase(), name])).values()];
    const titleGenres = uniqueLabels(row.genres || []);
    const titleTags = uniqueLabels(catalogTags(row.tags));
    for (const [kind, values, all] of [
      ["genre", titleGenres, genres],
      ["tag", titleTags, tags],
    ] as const) {
      for (const name of values) {
        const normalized = name.toLowerCase();
        if (!all.has(normalized)) all.set(normalized, name);
        const termKey = `${kind}:${normalized}`;
        const term = terms.get(termKey);
        if (term) term.count++;
        else terms.set(termKey, { name, count: 1, kind });
      }
    }
  }
  return {
    titlesMatched: titles.size,
    genreCount: genres.size,
    tagCount: tags.size,
    topTerms: ["genre", "tag"].flatMap((kind) => [...terms.values()]
      .filter((term) => term.kind === kind)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 2)),
  };
}
const art = (name: string) => `/wrapped/${name}.webp`;
const cover = (source: string) => wrappedArtworkCandidates(source)[0] || source;
export function buildReadingSummary(
  rows: MangaReadlistItem[],
  novel: boolean,
  state: ReadingSummary["state"] = "ready"
): ReadingSummary {
  // Split media kinds before alias merging: manga and novel tracker IDs can collide.
  const items = mergeReadlistAliases(
    rows.filter((r) => (r.format === "novel") === novel)
  );
  const formats = new Map<string, number>();
  for (const row of items) {
    const format = ["manga", "manhwa", "comic", "novel"].includes(row.format)
      ? row.format
      : "unknown";
    formats.set(format, (formats.get(format) || 0) + 1);
  }
  return {
    state,
    total: items.length,
    reading: items.filter((r) => r.status === "reading").length,
    completed: items.filter((r) => r.status === "completed").length,
    onHold: items.filter((r) => r.status === "on_hold").length,
    progress: items.reduce(
      (sum, r) =>
        sum +
        (Number.isFinite(Number(r.last_chapter_number))
          ? Math.max(0, Number(r.last_chapter_number))
          : 0),
      0
    ),
    formats: [...formats].map(([name, count]) => ({ name, count })),
    titles: items
      .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
      .slice(0, 3)
      .map((r) => ({
        title: r.manga_title,
        image: cover(r.manga_poster || art(novel ? "novels" : "manga")),
        chapter: r.last_chapter_number,
        status: r.status,
        updatedAt: r.updated_at,
      })),
  };
}
const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(date.getDate()).padStart(2, "0")}`;
const calendarDay = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
const animeId = (r: WatchHistoryItem) =>
  r.anilist_id ||
  (/^(?:anilist:)?\d+$/.test(r.anime_id)
    ? Number(r.anime_id.replace("anilist:", ""))
    : null);
/** Latest saved episode progress, not an append-only viewing-session log. */
export function buildWrappedData(
  history: WatchHistoryItem[],
  name: string,
  extras: WrappedExtras = {}
): WrappedData {
  const year = 2026,
    rows = history
      .filter((r) => new Date(r.watched_at).getFullYear() === year)
      .sort((a, b) => Date.parse(a.watched_at) - Date.parse(b.watched_at));
  const months = Array<number>(12).fill(0),
    hours = Array<number>(24).fill(0),
    days = Array<number>(7).fill(0),
    daily = new Map<string, number>();
  const monthly = Array.from({ length: 12 }, () => new Map<string, Memory>()),
    titles = new Map<string, Memory>(),
    ids = new Map<string, number | null>();
  let seconds = 0;
  rows.forEach((r) => {
    const date = new Date(r.watched_at);
    months[date.getMonth()]++;
    hours[date.getHours()]++;
    days[date.getDay()]++;
    const key = dayKey(date);
    daily.set(key, (daily.get(key) || 0) + 1);
    seconds += Math.max(
      0,
      Math.min(r.progress_seconds || 0, r.duration_seconds || Infinity)
    );
    ids.set(r.anime_id, animeId(r));
    const item = titles.get(r.anime_id) || {
      title: r.anime_name || "Untitled memory",
      image: cover(r.anime_poster || art("hero")),
      episodes: 0,
    };
    item.episodes++;
    titles.set(r.anime_id, item);
    const month = monthly[date.getMonth()],
      memory = month.get(r.anime_id) || { ...item, episodes: 0 };
    memory.episodes++;
    month.set(r.anime_id, memory);
  });
  const dates = [
    ...new Set(rows.map((r) => calendarDay(new Date(r.watched_at)))),
  ].sort((a, b) => a - b);
  let longestStreak = 0,
    streak = 0;
  dates.forEach((date, i) => {
    streak = i && date === dates[i - 1] + 1 ? streak + 1 : 1;
    longestStreak = Math.max(streak, longestStreak);
  });
  const metadata = new Map((extras.metadata || []).map((m) => [m.anilist_id, m]));
  const animeMetadata = extras.catalog
    ? [...new Map(extras.catalog.filter((m) => m.kind === "anime").map((m) => [m.tatakai_id, m])).values()]
    : [...new Set(ids.values())].flatMap((id) => id && metadata.has(id) ? [metadata.get(id)!] : []);
  const genres = new Map<string, number>(),
    studios = new Map<string, number>(),
    formats = new Map<string, number>();
  let metadataMatched = 0;
  animeMetadata.forEach((m) => {
    metadataMatched++;
    new Set(m.genres || []).forEach((g) =>
      genres.set(g, (genres.get(g) || 0) + 1)
    );
    new Set(m.studios || []).forEach((s) =>
      studios.set(s, (studios.get(s) || 0) + 1)
    );
    if (m.format) {
      const label =
        m.format === "MOVIE"
          ? "Films"
          : m.format === "TV"
          ? "TV series"
          : "Other formats";
      formats.set(label, (formats.get(label) || 0) + 1);
    }
  });
  const rated = (extras.ratings || [])
    .filter(
      (r) =>
        r.rating >= 1 &&
        r.rating <= 5 &&
        (!r.created_at || new Date(r.created_at).getFullYear() === year)
    )
    .map((r) => {
      const key = [...ids.keys()].find(
        (k) => k === r.anime_id || String(ids.get(k)) === String(r.anime_id)
      );
      return key ? { title: titles.get(key)!.title, rating: r.rating } : null;
    })
    .filter((r): r is NonNullable<typeof r> => !!r)
    .sort((a, b) => b.rating - a.rating);
  const peakHour = hours.indexOf(Math.max(...hours)),
    personality = !rows.length
      ? extras.reading?.some((r) => r.format === "novel")
        ? "The Word Wanderer"
        : extras.reading?.length
        ? "The Page Turner"
        : "A New Beginning"
      : peakHour >= 22 || peakHour < 5
      ? "The Night Owl"
      : titles.size > 30
      ? "The Explorer"
      : "The Storykeeper";
  return {
    year,
    name,
    demo: false,
    episodes: rows.length,
    anime: titles.size,
    hours: Math.round(seconds / 3600),
    completed: rows.filter((r) => r.completed).length,
    personality,
    description:
      rows.length || extras.reading?.length
        ? "Every world you visited left something behind. These are the stories you chose to make part of yours."
        : "Your next favourite world is still waiting. Start watching, and your story will grow here.",
    genres: [...genres]
      .map(([name, count]) => ({
        name,
        percent: Math.round((count / metadataMatched) * 100),
      }))
      .sort((a, b) => b.percent - a.percent)
      .slice(0, 4),
    metadataMatched,
    studios: [...studios]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3),
    formats: [...formats].map(([name, count]) => ({ name, count })),
    highestRated: rated[0] || null,
    community: extras.community || null,
    taxonomy: {
      state: extras.taxonomyState || "ready",
      anime: { ...summarizeTaxonomy(
        (extras.catalog || []).filter((m) => m.kind === "anime")
      ), ...(extras.taxonomyStates?.anime ? { state: extras.taxonomyStates.anime } : {}) },
      manga: { ...summarizeTaxonomy(
        (extras.catalog || []).filter((m) => m.kind === "manga")
      ), ...(extras.taxonomyStates?.manga ? { state: extras.taxonomyStates.manga } : {}) },
      novels: { ...summarizeTaxonomy(
        (extras.catalog || []).filter((m) => m.kind === "novels")
      ), ...(extras.taxonomyStates?.novels ? { state: extras.taxonomyStates.novels } : {}) },
    },
    favourites: [...titles.values()]
      .sort((a, b) => b.episodes - a.episodes)
      .slice(0, 5),
    characters: (extras.characters || []).slice(0, 3).map((c) => ({
      name: c.character_name,
      image: cover(c.character_image || art("sky")),
      anime: "Saved favourite",
    })),
    months,
    monthlyHighlights: monthly.map(
      (m) => [...m.values()].sort((a, b) => b.episodes - a.episodes)[0] || null
    ),
    activeHour: rows.length
      ? `${peakHour % 12 || 12} ${peakHour >= 12 ? "PM" : "AM"}`
      : "Still to come",
    activeDay: rows.length
      ? [
          "Sunday",
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
        ][days.indexOf(Math.max(...days))]
      : "Still to come",
    activeDays: daily.size,
    longestStreak,
    busiestDate: [...daily].sort((a, b) => b[1] - a[1])[0]?.[0] || null,
    firstAnime: rows[0]?.anime_name || null,
    latestAnime: rows[rows.length - 1]?.anime_name || null,
    manga: buildReadingSummary(
      extras.reading || [],
      false,
      extras.readingState
    ),
    novels: buildReadingSummary(
      extras.reading || [],
      true,
      extras.readingState
    ),
  };
}
const demoFavourites: Memory[] = [
  {
    title: "Howl’s Moving Castle",
    image: art("howl"),
    episodes: 12,
    note: "The world you kept coming back to.",
  },
  {
    title: "Spirited Away",
    image: art("chihiro"),
    episodes: 8,
    note: "A little courage. A whole other world.",
  },
  {
    title: "Ponyo",
    image: art("ponyo"),
    episodes: 5,
    note: "Some stories feel like coming home.",
  },
];
const demoReading = (novel: boolean): ReadingSummary => ({
  state: "ready",
  total: novel ? 12 : 34,
  reading: novel ? 4 : 9,
  completed: novel ? 6 : 19,
  onHold: novel ? 2 : 4,
  progress: novel ? 218 : 1864,
  formats: novel
    ? [{ name: "novel", count: 12 }]
    : [
        { name: "manga", count: 22 },
        { name: "manhwa", count: 9 },
        { name: "comic", count: 3 },
      ],
  titles: (novel
    ? ["Spice and Wolf", "Violet Evergarden", "The Apothecary Diaries"]
    : ["Frieren", "Witch Hat Atelier", "Yotsuba&!"]
  ).map((title, i) => ({
    title,
    image: art(`${novel ? "novel" : "manga"}-${i + 1}`),
    chapter: [38, 16, 24][i],
    status: i === 1 ? "completed" : "reading",
    updatedAt: "2026-12-01T12:00:00",
  })),
});
export const demoWrappedData: WrappedData = {
  year: 2026,
  name: "A fellow dreamer",
  demo: true,
  episodes: 1240,
  anime: 86,
  hours: 496,
  completed: 1128,
  personality: "The Dreamer",
  description:
    "You find magic in the ordinary. A quiet sky, an impossible world, a story that stays long after the credits.",
  genres: [
    { name: "Fantasy", percent: 38 },
    { name: "Adventure", percent: 27 },
    { name: "Slice of life", percent: 21 },
    { name: "Romance", percent: 14 },
  ],
  favourites: demoFavourites,
  characters: [
    { name: "Howl & Sophie", anime: "Howl’s Moving Castle", image: art("sky") },
    {
      name: "Chihiro & Haku",
      anime: "Spirited Away",
      image: art("coast-character"),
    },
  ],
  months: [64, 78, 105, 88, 114, 96, 152, 138, 110, 92, 121, 82],
  monthlyHighlights: Array.from({ length: 12 }, (_, i) => ({
    ...demoFavourites[i % 3],
    episodes: 18 + i * 2,
  })),
  activeHour: "10 PM",
  activeDay: "Saturday",
  activeDays: 248,
  longestStreak: 23,
  busiestDate: "2026-07-18",
  firstAnime: "Spirited Away",
  latestAnime: "Howl’s Moving Castle",
  metadataMatched: 86,
  studios: [
    { name: "Studio Ghibli", count: 14 },
    { name: "Kyoto Animation", count: 9 },
    { name: "Madhouse", count: 7 },
  ],
  formats: [
    { name: "Films", count: 24 },
    { name: "TV series", count: 62 },
  ],
  highestRated: { title: "Spirited Away", rating: 5 },
  community: {
    state: "ready", username: "dreamer", bannerUrl: "/assets/logo/crimson-sakura-banner.png",
    reputation: 78, followers: 128, following: 64, comments: 96, posts: 18, upvotes: 240,
  },
  taxonomy: {
    state: "ready",
    anime: {
      titlesMatched: 86,
      genreCount: 11,
      tagCount: 38,
      topTerms: [
        { name: "Fantasy", count: 42, kind: "genre" },
        { name: "Adventure", count: 31, kind: "genre" },
        { name: "Magic", count: 22, kind: "tag" },
      ],
    },
    manga: {
      titlesMatched: 34,
      genreCount: 9,
      tagCount: 26,
      topTerms: [
        { name: "Fantasy", count: 18, kind: "genre" },
        { name: "Adventure", count: 14, kind: "genre" },
        { name: "Found Family", count: 9, kind: "tag" },
      ],
    },
    novels: {
      titlesMatched: 12,
      genreCount: 6,
      tagCount: 17,
      topTerms: [
        { name: "Fantasy", count: 7, kind: "genre" },
        { name: "Romance", count: 5, kind: "genre" },
        { name: "Coming of Age", count: 4, kind: "tag" },
      ],
    },
  },
  manga: demoReading(false),
  novels: demoReading(true),
};
