import { expect, test } from "bun:test";
import { buildWrappedCommunity, pendingWrappedCommunity, WRAPPED_COMMUNITY_BANNER } from "../src/components/wrapped/wrappedCommunity";
import { computeReputation } from "../src/core/profile/reputation";

test("community uses the existing reputation formula with lifetime signals and exact follow totals", () => {
  const history = ["2025-12-30", "2025-12-31", "2026-01-01", "2026-06-01"].map((day) => ({ watched_at: `${day}T12:00:00Z` }));
  const counts = { followers: 1234, following: 28, comments: 46, posts: 12, upvotes: 73 };
  const data = buildWrappedCommunity(history, counts, 31, { username: "reader", bannerUrl: "https://example.com/banner.jpg" });
  expect(data.reputation).toBe(computeReputation({ episodes: 4, longestStreak: 3, ratingsCount: 31,
    commentsCount: 46, forumPosts: 12, forumUpvotes: 73, followers: 1234 }).score);
  expect(data.followers).toBe(1234);
  expect(data.following).toBe(28);
  expect(data.username).toBe("reader");
  expect(data.bannerUrl).toBe("https://example.com/banner.jpg");
});

test("a new community has real zeros while loading and errors retain unknown values", () => {
  expect(buildWrappedCommunity([], { followers: 0, following: 0, comments: 0, posts: 0, upvotes: 0 }, 0).reputation).toBe(0);
  for (const state of ["loading", "error"] as const) {
    const data = pendingWrappedCommunity({}, state);
    expect(data.reputation).toBeNull();
    expect(data.followers).toBeNull();
    expect(data.following).toBeNull();
    expect(data.bannerUrl).toBe(WRAPPED_COMMUNITY_BANNER);
  }
});
