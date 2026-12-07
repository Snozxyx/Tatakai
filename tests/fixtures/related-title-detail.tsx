import { mock } from 'bun:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import en from '../../src/locales/en.json';
import { createRelatedTitle } from '../../src/lib/relatedTitle';

const { window } = new JSDOM('<main id="root"></main>', { pretendToBeVisual: true });
Object.assign(globalThis, {
  window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  IS_REACT_ACT_ENVIRONMENT: true,
});

let hasMatches = true;
const tier = { id: 'tier', title: 'A matching tier list' };
const trending = { tier: false, playlist: false, posts: false };
const post = (title: string) => ({ kind: 'post', post: { id: 'post', title } });
mock.module('../../src/hooks/user/useTierLists', () => ({
  useRelatedTierLists: () => ({ isSuccess: true, data: { pages: [{ items: hasMatches ? [tier] : [] }] } }),
  usePublicTierLists: (_limit: number, enabled: boolean) => {
    trending.tier = enabled;
    return { data: [{ ...tier, title: 'A trending tier list' }] };
  },
}));
mock.module('../../src/hooks/user/usePlaylist', () => ({
  useRelatedPlaylists: () => ({ isSuccess: true, data: { pages: [{ items: [] }] } }),
  useDiscoverPlaylists: ({ enabled }: { enabled: boolean }) => {
    trending.playlist = enabled;
    return { data: [{ id: 'playlist', name: 'A trending playlist' }] };
  },
}));
mock.module('../../src/hooks/community/useFeed', () => ({
  useFeed: (_tab: string, { titlePosts }: { titlePosts: { sort: string; enabled?: boolean } }) => {
    if (titlePosts.sort === 'trending') {
      trending.posts = !!titlePosts.enabled;
      return { data: { pages: [[post('A trending post')]] } };
    }
    return { isSuccess: true, data: { pages: [hasMatches ? [post('A matching post')] : []] } };
  },
}));
mock.module('../../src/components/tierlist/TierListCard', () => ({
  TierListCard: ({ tierList }: { tierList: typeof tier }) => <a href="/tierlist/share">{tierList.title}</a>,
}));
mock.module('../../src/components/playlist/PlaylistCard', () => ({
  PlaylistCard: ({ playlist }: { playlist: { name: string } }) => <a href="/playlist/id">{playlist.name}</a>,
}));
mock.module('../../src/components/community/feed/PostCard', () => ({
  PostCard: ({ post }: { post: { title: string } }) => <a href="/community/forum/post">{post.title}</a>,
}));
mock.module('../../src/components/UnifiedMediaCard', () => ({ UnifiedMediaCard: () => null }));
mock.module('../../src/components/media/HorizontalCardRail', () => ({
  HorizontalCardRail: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const { createRoot } = await import('react-dom/client');
const { RelatedTitlePanel } = await import('../../src/components/media/RelatedTitlePanel');
const i18n = createInstance();
await i18n.init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });

const root = createRoot(document.getElementById('root')!);
const title = createRelatedTitle({ kind: 'novel', ids: ['77'], names: ['Fixture novel'] });
const render = () => act(async () => root.render(
  <I18nextProvider i18n={i18n}>
    <button id="chapter">Chapter 1</button>
    <RelatedTitlePanel title={title} recommendations={<a href="/novel/88">Recommended novel</a>} />
  </I18nextProvider>
));
const headings = () => [...document.querySelectorAll('h3')].map(heading => heading.textContent?.toLowerCase());

try {
  await render();
  const chapter = document.getElementById('chapter');
  assert.equal(document.querySelector('[role="tablist"]'), null);
  assert.deepEqual(headings(), ['tier lists', 'trending playlists', 'recommendations', 'community posts']);
  assert.deepEqual(trending, { tier: false, playlist: true, posts: false });
  assert.ok(document.querySelector('.scrollable-rows-viewport')?.classList.contains('lg:grid-cols-2'));
  assert.equal(document.querySelector('a[href="/community/forum/post"]')?.textContent, 'A matching post');

  hasMatches = false;
  await render();
  assert.deepEqual(headings(), ['trending tier lists', 'trending playlists', 'recommendations', 'trending posts']);
  assert.deepEqual(trending, { tier: true, playlist: true, posts: true });
  assert.equal(document.getElementById('chapter'), chapter);
  assert.ok(document.querySelector('a[href="/novel/88"]'));
} finally {
  await act(async () => root.unmount());
  window.close();
}
