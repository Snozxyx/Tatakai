import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, Play } from 'lucide-react';
import { useContinueWatching, useRemoveWatchHistory } from '@/hooks/user/useWatchHistory';
import type { WatchHistoryItem } from '@/lib/continueWatching';
import { getProxiedImageUrl } from '@/lib/api';
import { fetchAniZipMapping } from '@/lib/mapping/anizip';
import { ResumeHistoryCard } from '@/components/shared/ResumeHistoryCard';
import { peekFromAnime } from '@/components/media/quickPeekStore';
import i18n from '@/lib/i18n';

function formatTimeLeft(remainingSeconds: number) {
  if (remainingSeconds <= 0) return i18n.t('discover.almostFinished');

  const minutes = Math.ceil(remainingSeconds / 60);

  if (minutes < 60) return i18n.t('discover.minutesLeft', { count: minutes });

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return i18n.t('discover.hoursLeft', { hours, minutes: remainingMinutes });
}

function resolveAnilistId(animeId: string): number | null {
  const raw = String(animeId || '').trim();
  const prefixed = raw.match(/^anilist[:_-]?(\d+)$/i);
  if (prefixed?.[1]) return Number(prefixed[1]);
  if (/^\d+$/.test(raw)) return Number(raw);
  return null;
}

const LocalContinueCard = memo(function LocalContinueCard({
  item,
  onRemove,
  onOpen,
}: {
  item: WatchHistoryItem;
  onRemove: (animeId: string) => Promise<void>;
  onOpen: (item: WatchHistoryItem) => void;
}) {
  useUiTranslation();
  const progressSeconds = Math.max(0, Number(item.progress_seconds) || 0);
  const { t } = useTranslation();
  const durationSeconds = Math.max(0, Number(item.duration_seconds) || 0);
  const percent =
    durationSeconds > 0
      ? Math.min(100, Math.round((progressSeconds / durationSeconds) * 100))
      : null;
  const timeLeft =
    durationSeconds > 0 ? formatTimeLeft(durationSeconds - progressSeconds) : null;

  const anilistId = item.anilist_id ?? resolveAnilistId(item.anime_id);
  const { data: episodeDetail } = useQuery({
    queryKey: ['local-continue-episode-detail', anilistId ?? item.anime_id, item.episode_number],
    queryFn: async () => {
      if (!anilistId) return null;
      try {
        const mapping = await fetchAniZipMapping(anilistId);
        return mapping?.byNumber.get(item.episode_number) ?? null;
      } catch {
        return null;
      }
    },
    enabled: anilistId != null,
    staleTime: 10 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: false,
  });

  const poster = item.anime_poster ? getProxiedImageUrl(item.anime_poster) : '/placeholder.svg';
  const thumb = episodeDetail?.image ? getProxiedImageUrl(episodeDetail.image) : poster;
  const epTitle = episodeDetail?.title ?? null;

  return (
    <ResumeHistoryCard
      title={item.anime_name}
      onRemove={() => onRemove(item.anime_id)}
      media={peekFromAnime(
        { id: item.anime_id, name: item.anime_name, poster: item.anime_poster },
        `/anime/${item.anime_id}`,
      )}
    >
      <div
        data-mobile-poster-card
        className="group relative flex w-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02] transition-all duration-300 hover:border-primary/40 hover:bg-white/[0.04] active:scale-[0.99]"
        onClick={() => onOpen(item)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(item);
          }
        }}
      >
        {/* Landscape episode thumbnail */}
        <div className="relative aspect-video w-full overflow-hidden bg-white/[0.04]">
          <img
            src={thumb}
            alt={epTitle ? t('migration.episodeTitle', { number: item.episode_number, title: epTitle }) : t('migration.animeEpisode', { name: item.anime_name, number: item.episode_number })}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />

          <span className="absolute left-2 top-2 rounded-md bg-black/70 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-white backdrop-blur-sm">
            {t('migration.episodeShort')} {item.episode_number}
          </span>
          {timeLeft && (
            <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-[10px] font-bold text-white/85 backdrop-blur-sm group-focus-within/history:right-12 [@media(hover:hover)]:group-hover/history:right-12">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {timeLeft}
            </span>
          )}

          <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-300 group-hover:opacity-100">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl">
              <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />
            </span>
          </span>

          {epTitle && (
            <p className="absolute inset-x-2 bottom-6 line-clamp-1 text-[11px] font-semibold text-white/90 drop-shadow-md">
              {epTitle}
            </p>
          )}

          {percent !== null && (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-white/15" aria-hidden="true">
              <div
                className="h-full bg-gradient-to-r from-primary to-secondary transition-[width] duration-500"
                style={{ width: `${percent}%` }}
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 p-3">
          <img src={poster} alt="" loading="lazy" className="h-10 w-8 shrink-0 rounded-md object-cover" />
          <div className="min-w-0 flex-1">
            <h3 className="line-clamp-1 text-[13px] font-bold leading-tight text-white/90 transition-colors group-hover:text-primary">
              {item.anime_name}
            </h3>
            <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-white/50">
              <span className="truncate">
                {t('anime.episode')} {item.episode_number}
                {epTitle ? uiI18n.t('app.i18n_value_0_723b674d', { value0: epTitle }) : ''}
              </span>
              {percent !== null && <span className="shrink-0 tabular-nums font-bold text-white/60">{percent}%</span>}
            </div>
            <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-primary">
              {t('discover.resume')}
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </ResumeHistoryCard>
  );
});

export function LocalContinueWatching() {
  useUiTranslation();
  const { t } = useTranslation();
  const { data: items } = useContinueWatching(true);
  const { mutateAsync: removeHistory } = useRemoveWatchHistory();
  const navigate = useNavigate();

  if (items.length === 0) return null;

  const handleOpen = (item: WatchHistoryItem) => {
    const progressSeconds = Math.max(0, Math.floor(Number(item.progress_seconds) || 0));
    navigate(`/watch/${encodeURIComponent(item.episode_id)}?t=${progressSeconds}`);
  };

  return (
    <section className="mb-12" aria-labelledby="local-continue-watching-heading">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border/70 bg-card">
            <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              {t('discover.localQueue')}
            </p>
            <h2
              id="local-continue-watching-heading"
              className="font-display text-xl font-bold tracking-tight md:text-2xl"
            >
              {t('discover.continueWatching')}
            </h2>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          {t('discover.pickUpWhereLeftOff')}
        </p>
      </div>

      <div data-mobile-home-rail="resume" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((item) => (
          <LocalContinueCard key={item.anime_id} item={item} onRemove={removeHistory} onOpen={handleOpen} />
        ))}
      </div>
    </section>
  );
}
