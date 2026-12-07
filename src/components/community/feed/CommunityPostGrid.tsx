import { PostCard } from './PostCard';
import { ScrollableRows } from '@/components/ui/ScrollableRows';
import type { FeedPost } from '@/hooks/community/useFeed';

export function CommunityPostGrid({ label, posts, inline = false }: {
  label: string;
  posts: FeedPost[];
  inline?: boolean;
}) {
  return (
    <div data-mobile-community className="min-w-0">
      <ScrollableRows label={label} role={inline ? 'group' : 'region'} className="grid items-start gap-4 lg:grid-cols-2">
        {posts.map(post => (
          <div key={post.id} className="min-w-0">
            <PostCard post={post} inline={inline} />
          </div>
        ))}
      </ScrollableRows>
    </div>
  );
}
