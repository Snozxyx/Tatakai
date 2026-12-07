import { useState, type ReactNode } from 'react';
import { ArrowLeft, CalendarDays, Download, Play, Star, Users } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AddToPlaylistButton } from '@/components/playlist/AddToPlaylistButton';
import { OpenInAppButton } from '@/components/common/OpenInAppButton';
import { RatingsSection } from '@/components/anime/RatingsSection';
import { AnimeStills } from '@/components/anime/AnimeStills';
import { ShareButton } from '@/components/anime/ShareButton';
import { WatchlistButton } from '@/components/anime/WatchlistButton';
import { EpisodeComments } from '@/components/video/EpisodeComments';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RelatedTitlePanel } from '@/components/media/RelatedTitlePanel';
import { HorizontalCardRail } from '@/components/media/HorizontalCardRail';
import type { RelatedTitle } from '@/lib/relatedTitle';
import { ExtensionSlot } from '@/core/extensions/ExtensionSlot';
import { useContinueWatching } from '@/hooks/user/useWatchHistory';
import { contentModePath } from '@/lib/adultMode';
import { isEpisodeUnaired } from '@/lib/api';
import type { AnimeCard, AnimeInfo, EpisodeData } from '@/types/anime';
import { CinemaEpisodeList } from './CinemaEpisodeList';
import { CinemaImage, CinemaPoster, CinemaTitle } from './CinemaMedia';

type CinemaAnimePageProps = {
  anime: AnimeInfo;
  animeId: string;
  poster: string;
  episodes?: EpisodeData[];
  loadingEpisodes: boolean;
  anilistId?: number | null;
  malId?: number | null;
  relatedAnime: AnimeCard[];
  relatedManga: AnimeCard[];
  recommendations: AnimeCard[];
  studioCatalog?: { title: string; animes: AnimeCard[] };
  loadingRecommendations: boolean;
  relatedTitle: RelatedTitle;
  onEpisode(id: string): void;
  onDownload?: () => void;
  schedule?: ReactNode;
};

export default function CinemaAnimePage({
  anime, animeId, poster, episodes = [], loadingEpisodes, anilistId, malId,
  relatedAnime, relatedManga, recommendations, studioCatalog, loadingRecommendations, relatedTitle, onEpisode, onDownload, schedule,
}: CinemaAnimePageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  const { data: progress } = useContinueWatching();
  const { info, moreInfo } = anime;
  const aired = episodes.filter(episode => !isEpisodeUnaired(episode));
  const resume = progress?.find(item => item.progress_seconds > 0 && aired.some(episode => episode.episodeId === item.episode_id));
  const first = aired[0];
  const target = resume?.episode_id ?? first?.episodeId;
  const synopsis = info.description?.replace(/<[^>]*>/g, '') ?? '';
  const score = Number(moreInfo.averageScore);
  const rating = score > 0 ? (score > 10 ? score / 10 : score).toFixed(1) : undefined;
  const facts = [
    [t('cinema.format', 'Format'), info.stats.type],
    [t('app.episodes_49d641ba'), episodes.length],
    [t('cinema.duration', 'Duration'), moreInfo.duration || info.stats.duration],
    [t('cinema.aired', 'Aired'), moreInfo.aired],
    [t('cinema.status', 'Status'), moreInfo.status],
    [t('cinema.studio', 'Studio'), moreInfo.studios],
  ];

  function watch() {
    if (resume) {
      navigate(contentModePath(`/watch/${encodeURIComponent(resume.episode_id)}?t=${Math.floor(resume.progress_seconds)}`));
    } else if (target) {
      onEpisode(target);
    }
  }

  return <div className="cinema-page cinema-detail">
    <div className="cinema-detail-backdrop" aria-hidden="true">
      <CinemaImage src={moreInfo.bannerImage} fallback={poster} className="cinema-backdrop" eager />
      <div className="cinema-backdrop-shade" />
    </div>
    <div className="cinema-width cinema-detail-inner">
      <Link className="cinema-circle cinema-detail-back" to={contentModePath('/genre')} aria-label={t('morpher.browse')}><ArrowLeft size={20} /></Link>
      <aside className="cinema-detail-aside">
        <CinemaImage src={poster} fallback={info.poster} className="cinema-detail-poster" eager />
        <dl className="cinema-facts">{facts.filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </aside>
      <div className="cinema-detail-body">
        <CinemaTitle title={info.name} logo={moreInfo.titleLogo || moreInfo.logo} />
        <div className="cinema-pills">
          {rating && <span className="cinema-score"><Star size={13} fill="currentColor" />{rating}</span>}
          {moreInfo.seasonYear && <span><CalendarDays size={13} />{moreInfo.seasonYear}</span>}
          {!!episodes.length && <span>{t('cinema.episodeCount', { count: episodes.length })}</span>}
          {info.stats.type && <span>{info.stats.type}</span>}
          {moreInfo.genres?.slice(0, 4).map(genre => <span key={genre}>{genre}</span>)}
        </div>
        {synopsis && <div>
          <p className="cinema-synopsis" data-expanded={expanded}>{synopsis}</p>
          {synopsis.length > 120 && <button type="button" className="cinema-expand" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
            {expanded ? t('cinema.less', 'Less') : t('morpher.more')}
          </button>}
        </div>}
        <ExtensionSlot slotId="anime-details-after-title" props={{ anime }} />
        <div className="cinema-actions">
          <button type="button" className="cinema-primary" onClick={watch} disabled={!target || loadingEpisodes}>
            <Play size={20} fill="currentColor" aria-hidden="true" />{resume ? t('cinema.resume', 'Resume') : t('app.watch_now_fe70cb6e')}
          </button>
          <WatchlistButton animeId={animeId} animeName={info.name} animePoster={info.poster} malId={malId} anilistId={anilistId} variant="icon" />
          <AddToPlaylistButton animeId={animeId} animeName={info.name} animePoster={info.poster} variant="icon" />
          <ShareButton animeId={animeId} animeName={info.name} animePoster={info.poster} description={info.description} />
          <Link className="cinema-circle" to={{ pathname: '/isshoni', search: new URLSearchParams({ anime: animeId, title: info.name, poster: info.poster }).toString() }}
            aria-label={t('app.watch_together_195732a6')}><Users size={20} /></Link>
          {onDownload && <button className="cinema-circle" type="button" onClick={onDownload} aria-label={t('app.download_season_37e47278')}><Download size={19} /></button>}
          <OpenInAppButton className="rounded-full px-3" />
        </div>
        <Tabs defaultValue="episodes" className="cinema-detail-tabs">
          <TabsList aria-label={t('cinema.aboutTitle', 'About this title')}>
            <TabsTrigger value="episodes">{t('app.episodes_49d641ba')} <small>{episodes.length}</small></TabsTrigger>
            <TabsTrigger value="details">{t('cinema.details', 'Details')}</TabsTrigger>
            <TabsTrigger value="stills">{t('stills.screenshots', 'Screenshots')}</TabsTrigger>
            {relatedAnime.length > 0 && <TabsTrigger value="related">{t('app.related_anime_9464e1db')}</TabsTrigger>}
            {relatedManga.length > 0 && <TabsTrigger value="manga">{t('app.related_manga_2f034b0a')}</TabsTrigger>}
            <TabsTrigger value="comments">{t('cinema.comments', 'Comments')}</TabsTrigger>
          </TabsList>
          <TabsContent value="episodes">{schedule}<CinemaEpisodeList poster={poster} loading={loadingEpisodes}
            episodes={episodes.map(episode => ({ ...episode, id: episode.episodeId, unaired: isEpisodeUnaired(episode), filler: episode.isFiller }))} onSelect={onEpisode} /></TabsContent>
          <TabsContent value="details"><dl className="cinema-facts cinema-tab-facts">{facts.filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><RatingsSection animeId={animeId} /></TabsContent>
          <TabsContent value="related"><div className="cinema-poster-grid">{relatedAnime.map(item => <CinemaPoster key={item.id} item={item} />)}</div></TabsContent>
          <TabsContent value="stills"><AnimeStills malId={malId} title={info.name} /></TabsContent>
          <TabsContent value="manga"><div className="cinema-poster-grid">{relatedManga.map(item => <CinemaPoster key={item.id} item={item} href={contentModePath(`/manga/${encodeURIComponent(item.id)}`)} />)}</div></TabsContent>
          <TabsContent value="comments"><EpisodeComments animeId={animeId} animeName={info.name} fallbackEpisodeId={first?.episodeId} topPreview /></TabsContent>
        </Tabs>
        {studioCatalog && (
          <section className="my-8 min-w-0 space-y-3">
            <h3 className="font-display text-xl font-semibold">{studioCatalog.title}</h3>
            <HorizontalCardRail label={studioCatalog.title}>
              {studioCatalog.animes.map(item => <CinemaPoster key={item.id} item={item} />)}
            </HorizontalCardRail>
          </section>
        )}
        <RelatedTitlePanel title={relatedTitle} loadingRecommendations={loadingRecommendations}
          recommendations={recommendations.length > 0 ? (
            <HorizontalCardRail label={t('app.recommendations_4faa65b5')}>
              {recommendations.map(item => <CinemaPoster key={item.id} item={item} />)}
            </HorizontalCardRail>
          ) : null} />
      </div>
    </div>
  </div>;
}
