export type CommunitySection = 'community' | 'bookmarks' | 'watch-together' | 'tierlists' | 'playlists';

/** Route ownership also covers shared items, editors, and watch rooms. */
export function communitySection(pathname: string): CommunitySection | null {
  if (/^\/community\/bookmarks(?:\/|$)/.test(pathname)) return 'bookmarks';
  if (/^\/community(?:\/|$)/.test(pathname)) return 'community';
  if (/^\/isshoni(?:\/|$)/.test(pathname)) return 'watch-together';
  if (/^\/(?:tierlists|tierlist)(?:\/|$)/.test(pathname)) return 'tierlists';
  if (/^\/(?:playlists|playlist|p)(?:\/|$)/.test(pathname)) return 'playlists';
  return null;
}
