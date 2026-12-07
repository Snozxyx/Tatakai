import { z } from "zod";
import type { WrappedData } from "./wrappedData";

const text = z.string().max(1000);
const count = z.number().finite().nonnegative();
const image = text.transform((value) => {
  if (/^\/wrapped\/[a-z0-9-]+\.webp$/.test(value)) return value;
  if (value === "/assets/logo/crimson-sakura-banner.png") return value;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !url.hostname.includes(".") ||
      /^(localhost$|127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
        url.hostname
      ) ||
      /\.(local|internal|localhost)$/.test(url.hostname) ||
      url.username ||
      url.password ||
      /\/api\/|\/storage\/v1\/object\/(?!public\/)/i.test(url.pathname) ||
      [...url.searchParams.keys()].some((k) =>
        /token|sign|credential|auth|password|expires|^sig$|^key$|^referer$/i.test(
          k
        )
      )
    )
      return "/wrapped/sky.webp";
    if (url.hostname === "wsrv.nl" || url.hostname === "images.weserv.nl")
      return "/wrapped/sky.webp"; // unwrap before validation below
    return url.href;
  } catch {
    return "/wrapped/sky.webp";
  }
});
const format = z.object({ name: text, count });
const taxonomySummary = z.object({
  state: z.enum(["ready", "error"]).optional(),
  titlesMatched: count,
  genreCount: count,
  tagCount: count,
  topTerms: z.array(z.object({ name: text, count, kind: z.enum(["genre", "tag"]) })).max(4),
});
const emptySummary = { titlesMatched: 0, genreCount: 0, tagCount: 0, topTerms: [] };
const memory = z.object({
  title: text,
  image,
  episodes: count,
  note: text.optional(),
});
const reading = z.object({
  state: z.literal("ready"),
  total: count,
  reading: count,
  completed: count,
  onHold: count,
  progress: count,
  formats: z.array(format).max(20),
  titles: z
    .array(
      z.object({
        title: text,
        image,
        chapter: count.nullable(),
        status: text,
        updatedAt: text,
      })
    )
    .max(20),
});
export const wrappedSnapshotSchema = z.object({
  version: z.literal(1),
  posterUrl: z
    .string()
    .url()
    .refine((value) => {
      try {
        const url = new URL(value);
        return (
          url.protocol === "https:" &&
          !url.username &&
          !url.password &&
          /\/storage\/v1\/object\/public\/user-media\//.test(url.pathname) &&
          ![...url.searchParams.keys()].some((key) =>
            /token|sign|credential|auth|password|expires|^sig$|^key$/.test(key)
          )
        );
      } catch {
        return false;
      }
    })
    .optional(),
  data: z.object({
    year: z.literal(2026),
    name: text,
    demo: z.literal(false),
    episodes: count,
    anime: count,
    hours: count,
    completed: count,
    personality: text,
    description: text,
    genres: z.array(z.object({ name: text, percent: count })).max(100),
    favourites: z.array(memory).max(20),
    characters: z.array(z.object({ name: text, anime: text, image })).max(20),
    months: z.array(count).length(12),
    monthlyHighlights: z.array(memory.nullable()).length(12),
    activeHour: text,
    activeDay: text,
    activeDays: count,
    longestStreak: count,
    busiestDate: text.nullable(),
    firstAnime: text.nullable(),
    latestAnime: text.nullable(),
    metadataMatched: count,
    studios: z.array(format).max(100),
    formats: z.array(format).max(20),
    highestRated: z.object({ title: text, rating: count }).nullable(),
    taxonomy: z.object({
      state: z.enum(["ready", "error"]),
      anime: taxonomySummary,
      manga: taxonomySummary,
      novels: taxonomySummary,
    }).default({ state: "ready", anime: emptySummary, manga: emptySummary, novels: emptySummary }),
    community: z.object({
      state: z.enum(["ready", "error"]),
      username: text.nullable(),
      bannerUrl: image,
      reputation: count.max(100).nullable(),
      followers: count.nullable(),
      following: count.nullable(),
      comments: count.nullable(),
      posts: count.nullable(),
      upvotes: count.nullable(),
    }).refine((value) => value.state === "error" || [value.reputation, value.followers, value.following,
      value.comments, value.posts, value.upvotes].every((count) => count !== null), "Ready community stats need real counts")
      .nullable().default(null),
    manga: reading,
    novels: reading,
  }),
});
import { originalImageUrl } from "@/lib/media/imageUrl";
export function createWrappedSnapshot(data: WrappedData, posterUrl?: string) {
  // JSON allowlist strips any future private fields. Never save raw source rows.
  const clean = structuredClone(data);
  if (clean.community) clean.community.bannerUrl = originalImageUrl(clean.community.bannerUrl);
  for (const entry of [
    ...clean.favourites,
    ...clean.characters,
    ...clean.monthlyHighlights.filter(Boolean),
    ...clean.manga.titles,
    ...clean.novels.titles,
  ]) {
    if (entry) entry.image = originalImageUrl(entry.image);
  }
  return wrappedSnapshotSchema.parse({
    version: 1,
    data: clean,
    ...(posterUrl ? { posterUrl } : {}),
  });
}
export const wrappedShareUrl = (username: string) =>
  `https://tatakai.app/wrapped/@${encodeURIComponent(username)}`;
