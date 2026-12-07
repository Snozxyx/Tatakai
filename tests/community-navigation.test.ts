import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { communitySection } from '../src/lib/communityNavigation';

test('community tools and shared detail routes keep their navigation section', () => {
  for (const path of ['/community', '/community/c/anime', '/community/c/anime/settings', '/community/c/anime/information', '/community/forum/post-1']) expect(communitySection(path)).toBe('community');
  expect(communitySection('/community/bookmarks')).toBe('bookmarks');
  for (const path of ['/playlists', '/playlists/', '/playlist/list-1', '/p/shared-list']) expect(communitySection(path)).toBe('playlists');
  for (const path of ['/tierlists', '/tierlists/edit/list-1', '/tierlist/shared-list']) expect(communitySection(path)).toBe('tierlists');
  for (const path of ['/isshoni', '/isshoni/room/room-1']) expect(communitySection(path)).toBe('watch-together');
  for (const path of ['/', '/search', '/profile', '/community-guidelines', '/community-rules', '/playlists-other', '/playlisting', '/tierlists-other', '/isshoni-other', '/adult/manga']) expect(communitySection(path)).toBeNull();
});

test('the mounted layout keeps one community rail through navigation and browser history', () => {
  const result = spawnSync(process.execPath, ['tests/fixtures/community-navigation.tsx'], { cwd: process.cwd(), encoding: 'utf8', timeout: 30000 });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || String(result.error));
  expect(result.stdout).toContain('COMMUNITY_NAVIGATION_OK');
}, 35000);
