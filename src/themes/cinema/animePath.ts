import { buildPreferredAnimeRouteId } from '@/lib/animeIdMapping';
import { contentModePath } from '@/lib/adultMode';

export function cinemaAnimePath(item: { id: string; name?: string; anilistId?: number | null; malId?: number | null }) {
  return contentModePath(`/anime/${encodeURIComponent(buildPreferredAnimeRouteId(item) || item.id)}`);
}
