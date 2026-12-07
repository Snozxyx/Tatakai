import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageCircle } from 'lucide-react';
import { CommunityPostGrid } from '@/components/community/feed/CommunityPostGrid';
import { HomeSectionHeading } from '@/components/home/HomeSectionHeading';
import { PlaylistCard } from '@/components/playlist/PlaylistCard';
import { TierListCard } from '@/components/tierlist/TierListCard';
import { UnifiedMediaCard, type UnifiedMediaCardProps } from '@/components/UnifiedMediaCard';
import { Button } from '@/components/ui/button';
import { useFeed } from '@/hooks/community/useFeed';
import { useDiscoverPlaylists, useRelatedPlaylists } from '@/hooks/user/usePlaylist';
import { usePublicTierLists, useRelatedTierLists } from '@/hooks/user/useTierLists';
import { RELATED_COLLECTION_PAGE_SIZE } from '@/lib/relatedCollectionPage';
import type { RelatedTitle } from '@/lib/relatedTitle';
import { HorizontalCardRail } from './HorizontalCardRail';

type ResultsQuery = {
  isLoading: boolean;
  isError: boolean;
  isFetchNextPageError?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  isRefetching: boolean;
  fetchNextPage?: () => Promise<unknown>;
  refetch: () => Promise<unknown>;
};

function RelatedResults({ label, empty, query, hasItems, children, icon }: {
  label: string;
  empty: string;
  query: ResultsQuery;
  hasItems: boolean;
  children: ReactNode;
  icon?: ReactNode;
}) {
  const { t } = useTranslation();
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="space-y-3">
      {icon
        ? <HomeSectionHeading id={heading} as="h3" size="sub" icon={icon} title={label} />
        : <h3 id={heading} className="font-display text-xl font-semibold">{label}</h3>}
      {hasItems && children}
      {query.isLoading && <p role="status" className="text-sm text-muted-foreground">{t('discovery.loading')}</p>}
      {query.isError && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-muted-foreground">{t('detailRelated.loadError')}</p>
          <Button variant="outline" size="sm" aria-describedby={heading}
            disabled={query.isFetchingNextPage || query.isRefetching}
            onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage?.() : query.refetch())}>
            {t('common.retry')}
          </Button>
        </div>
      )}
      {!query.isLoading && !query.isError && !hasItems && (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
      {query.hasNextPage && !query.isError && (
        <Button variant="outline" size="sm" aria-describedby={heading}
          disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage?.()}>
          {t(query.isFetchingNextPage ? 'discovery.loading' : 'discovery.loadMore')}
        </Button>
      )}
    </section>
  );
}

interface RelatedTitlePanelProps {
  title: RelatedTitle;
  recommendations?: ReactNode;
  loadingRecommendations?: boolean;
}

export function RelatedTitlePanel({ title, recommendations, loadingRecommendations }: RelatedTitlePanelProps) {
  const { t } = useTranslation();
  const recommendationHeading = useId();
  const relatedTierLists = useRelatedTierLists(title);
  const relatedPlaylists = useRelatedPlaylists(title);
  const relatedPosts = useFeed('foryou', { titlePosts: { sort: 'related', title } });

  const hasIds = title.ids.length > 0;
  const showTrendingTierLists = !hasIds || (relatedTierLists.isSuccess && relatedTierLists.data.pages[0]?.items.length === 0);
  const showTrendingPlaylists = !hasIds || (relatedPlaylists.isSuccess && relatedPlaylists.data.pages[0]?.items.length === 0);
  const showTrendingPosts = (!hasIds && title.names.length === 0) || (relatedPosts.isSuccess && relatedPosts.data.pages[0]?.length === 0);
  const trendingTierLists = usePublicTierLists(RELATED_COLLECTION_PAGE_SIZE, showTrendingTierLists);
  const trendingPlaylists = useDiscoverPlaylists({ limit: RELATED_COLLECTION_PAGE_SIZE, enabled: showTrendingPlaylists });
  const trendingPosts = useFeed('foryou', {
    titlePosts: { sort: 'trending', includeNsfw: title.includeNsfw, enabled: showTrendingPosts },
  });

  const tierLists = showTrendingTierLists
    ? trendingTierLists.data
    : relatedTierLists.data?.pages.flatMap(page => page.items);
  const playlists = showTrendingPlaylists
    ? trendingPlaylists.data
    : relatedPlaylists.data?.pages.flatMap(page => page.items);
  const posts = showTrendingPosts ? trendingPosts : relatedPosts;
  const visiblePosts = posts.data?.pages.flatMap(page => page.flatMap(item => item.kind === 'post' && !item.post.is_deleted
    ? [item.post]
    : [])) ?? [];
  const tierListsLabel = t(showTrendingTierLists ? 'detailRelated.trendingTierLists' : 'app.tier_lists_86752701');
  const postsLabel = t(showTrendingPosts ? 'detailRelated.trendingPosts' : 'animeDetail.communityPosts');

  return (
    <div className="my-8 min-w-0 space-y-8">
      <RelatedResults label={tierListsLabel}
        empty={t('detailRelated.noTierLists')} query={showTrendingTierLists ? trendingTierLists : relatedTierLists}
        hasItems={!!tierLists?.length}>
        <HorizontalCardRail label={tierListsLabel} wide>
          {tierLists?.map(tierList => <TierListCard key={tierList.id} tierList={tierList} />)}
        </HorizontalCardRail>
      </RelatedResults>
      <RelatedResults label={t(showTrendingPlaylists ? 'detailRelated.trendingPlaylists' : 'app.playlists_77b69f32')}
        empty={t('detailRelated.noPlaylists')} query={showTrendingPlaylists ? trendingPlaylists : relatedPlaylists}
        hasItems={!!playlists?.length}>
        <div className="grid grid-cols-2 gap-3 lg:gap-5 xl:grid-cols-3 2xl:grid-cols-4">
          {playlists?.map(playlist => <PlaylistCard key={playlist.id} playlist={playlist} author={playlist.author} showActions={false} />)}
        </div>
      </RelatedResults>
      <section aria-labelledby={recommendationHeading} className="space-y-3">
        <h3 id={recommendationHeading} className="font-display text-xl font-semibold">{t('app.recommendations_4faa65b5')}</h3>
        {recommendations ?? (
          <p role={loadingRecommendations ? 'status' : undefined} className="text-sm text-muted-foreground">
            {t(loadingRecommendations ? 'discovery.loading' : 'detailRelated.noRecommendations')}
          </p>
        )}
      </section>
      <RelatedResults label={postsLabel} empty={t('detailRelated.noPosts')} query={posts}
        hasItems={visiblePosts.length > 0} icon={<MessageCircle className="size-[18px] text-primary" />}>
        <CommunityPostGrid label={postsLabel} posts={visiblePosts} inline />
      </RelatedResults>
    </div>
  );
}

export function RelatedReadingRecommendations({ items }: { items: UnifiedMediaCardProps['item'][] }) {
  const { t } = useTranslation();
  return (
    <HorizontalCardRail label={t('app.recommendations_4faa65b5')}>
      {items.map(item => <UnifiedMediaCard key={item.id} item={item} className="h-full" />)}
    </HorizontalCardRail>
  );
}
