import { useQuery } from '@tanstack/react-query';
import { fetchAniZipMapping, type AniZipEpisode, type AniZipMapping } from '@/lib/mapping/anizip';
import { episodeAirTime } from '@/lib/episodeAvailability';

export function useAniZipMapping(item: { id: string; anilistId?: number }, enabled = true) {
  const explicitId = item.anilistId ?? 0;
  const match = /^(?:anilist[:_-])?(\d+)$/i.exec(item.id.trim());
  const id = Number.isSafeInteger(explicitId) && explicitId > 0 ? explicitId : Number(match?.[1] || 0);
  return useQuery({
    queryKey: ['anime-anizip-mapping', id],
    queryFn: () => fetchAniZipMapping(id),
    enabled: enabled && Number.isSafeInteger(id) && id > 0,
    staleTime: 10 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: false,
  });
}

/** Prefer a dated, aired regular episode. Specials have their own identity. */
export function latestRegularAniZipEpisode(mapping?: Pick<AniZipMapping, 'episodes' | 'byNumber'> | null, catalogEpisode?: number) {
  if (!mapping) return null;
  let last: AniZipEpisode | null = null;
  let lastAirTime = -Infinity;
  for (const episode of mapping.episodes) {
    if (episode.isSpecial || episode.hasAired !== true) continue;
    const airTime = episodeAirTime(episode);
    if (airTime == null || airTime < lastAirTime || (airTime === lastAirTime && episode.number < (last?.number ?? 0))) continue;
    last = episode;
    lastAirTime = airTime;
  }
  if (last) return last;
  const known = catalogEpisode ? mapping.byNumber.get(catalogEpisode) : undefined;
  return known && !known.isSpecial && known.hasAired === true ? known : null;
}
