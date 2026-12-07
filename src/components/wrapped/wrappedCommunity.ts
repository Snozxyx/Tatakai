import { computeReputation } from "../../core/profile/reputation";
import type { WrappedCommunity } from "./wrappedData";

export const WRAPPED_COMMUNITY_BANNER = "/assets/logo/crimson-sakura-banner.png";
export interface WrappedCommunityIdentity {
  username?: string | null;
  bannerUrl?: string | null;
}
export interface WrappedCommunityCounts {
  followers: number;
  following: number;
  comments: number;
  posts: number;
  upvotes: number;
}

export function pendingWrappedCommunity(
  identity: WrappedCommunityIdentity,
  state: "loading" | "error"
): WrappedCommunity {
  return {
    state, username: identity.username || null,
    bannerUrl: identity.bannerUrl || WRAPPED_COMMUNITY_BANNER,
    reputation: null, followers: null, following: null,
    comments: null, posts: null, upvotes: null,
  };
}

/** Same bounded reputation formula and UTC day convention as profile analytics.
 * These are lifetime/current signals; they are never presented as yearly gains. */
export function buildWrappedCommunity(
  history: { watched_at: string }[],
  counts: WrappedCommunityCounts,
  ratingsCount: number,
  identity: WrappedCommunityIdentity = {}
): WrappedCommunity {
  const days = [...new Set(history.map((row) => {
    const date = new Date(row.watched_at);
    return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
  }).filter((day): day is string => !!day))].sort();
  let longestStreak = 0, streak = 0;
  days.forEach((day, i) => {
    streak = i && Date.parse(day) - Date.parse(days[i - 1]) === 86400000 ? streak + 1 : 1;
    longestStreak = Math.max(longestStreak, streak);
  });
  const reputation = computeReputation({
    episodes: history.length, longestStreak, ratingsCount,
    commentsCount: counts.comments, forumPosts: counts.posts,
    forumUpvotes: counts.upvotes, followers: counts.followers,
  }).score;
  return {
    state: "ready", username: identity.username || null,
    bannerUrl: identity.bannerUrl || WRAPPED_COMMUNITY_BANNER,
    reputation, ...counts,
  };
}

export async function fetchWrappedCommunityCounts(
  userId: string, signal: AbortSignal
): Promise<WrappedCommunityCounts> {
  const { supabase } = await import("@/integrations/supabase/client");
  const [followers, following, comments] = await Promise.all([
    supabase.from("user_follows").select("id", { count: "exact", head: true })
      .eq("following_id", userId).abortSignal(signal),
    supabase.from("user_follows").select("id", { count: "exact", head: true })
      .eq("follower_id", userId).abortSignal(signal),
    supabase.from("comments").select("id", { count: "exact", head: true })
      .eq("user_id", userId).abortSignal(signal),
  ]);
  for (const response of [followers, following, comments]) {
    if (response.error) throw response.error;
  }
  let posts = 0, upvotes = 0;
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.from("forum_posts")
      .select("id,upvotes").eq("user_id", userId).eq("is_deleted", false)
      .order("id").range(offset, offset + 499).abortSignal(signal);
    if (error) throw error;
    posts += data?.length || 0;
    upvotes += (data || []).reduce((sum, post) => sum + Math.max(0, post.upvotes || 0), 0);
    if (!data || data.length < 500) break;
  }
  return { followers: followers.count ?? 0, following: following.count ?? 0,
    comments: comments.count ?? 0, posts, upvotes };
}
