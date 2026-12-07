import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, CalendarDays, MessageCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useLatestAnimeEpisode } from '@/components/anime/LatestEpisodes';
import { useAniZipMapping } from '@/hooks/api/useAniZipMapping';
import { useDiscoverMedia } from '@/hooks/api/useDiscover';
import { useOnlinePresence } from '@/hooks/api/usePresence';
import { useMotionPreference } from '@/hooks/ui/useMotionPreference';
import { useVisibleAutoplay } from '@/hooks/ui/useVisibleAutoplay';
import { toAnimeCard } from '@/core/content/types';
import { contentModePath, getAdultMode } from '@/lib/adultMode';
import type { AnimeCard, HomeData, TopAnime, TrendingAnime } from '@/types/anime';
import { cinemaAnimePath } from './animePath';
import { CinemaLoading } from './CinemaLoading';
import { CinemaPoster } from './CinemaMedia';

type RankingCard = AnimeCard | TopAnime | TrendingAnime;
const periods = ['today', 'week', 'month'] as const;

function movie(item: RankingCard) {
  return (item.tvMetadata?.type || item.type || '').toUpperCase() === 'MOVIE';
}

function RankedPoster({ item }: { item: RankingCard }) {
  const { ref, visible } = useVisibleAutoplay();
  const { data } = useAniZipMapping(item, visible);
  const artwork = data?.artwork?.poster;
  return <article ref={ref} className="cinema-ranked-poster">
    <CinemaPoster
      item={{ ...item, ...item.tvMetadata, poster: artwork || item.poster }}
      fallbackPoster={item.poster}
    />
  </article>;
}

function PosterShelf({ items, children }: { items: RankingCard[]; children: ReactNode }) {
  const { t } = useTranslation();
  const reducedMotion = useMotionPreference();
  const track = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ back: false, forward: false });

  useEffect(() => {
    const row = track.current;
    if (!row) return;
    const update = () => {
      const position = Math.abs(row.scrollLeft);
      const next = { back: position > 2, forward: position < row.scrollWidth - row.clientWidth - 2 };
      setScroll(previous => previous.back === next.back && previous.forward === next.forward ? previous : next);
    };
    update();
    row.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(row);
    return () => { observer.disconnect(); row.removeEventListener('scroll', update); };
  }, [items.length]);

  function page(direction: number) {
    const row = track.current;
    if (!row) return;
    const flow = getComputedStyle(row).direction === 'rtl' ? -1 : 1;
    row.scrollBy({ left: direction * flow * row.clientWidth, behavior: reducedMotion ? 'instant' : 'smooth' });
  }

  return <>
    <div className="cinema-section-heading">
      {children}
      {(scroll.back || scroll.forward) && <div className="cinema-shelf-controls">
        <button type="button" className="cinema-circle" aria-label={t('cinema.scrollBack')} disabled={!scroll.back} onClick={() => page(-1)}><ChevronLeft size={17} /></button>
        <button type="button" className="cinema-circle" aria-label={t('cinema.scrollForward')} disabled={!scroll.forward} onClick={() => page(1)}><ChevronRight size={17} /></button>
      </div>}
    </div>
    <div ref={track} className="cinema-poster-shelf" tabIndex={scroll.back || scroll.forward ? 0 : undefined}>
      {items.map(item => <RankedPoster key={item.id} item={item} />)}
    </div>
  </>;
}

function AnimeRankings({ home }: { home: HomeData }) {
  const { t } = useTranslation();
  const id = useId();
  const [period, setPeriod] = useState<typeof periods[number]>('week');
  const labels = {
    today: home.rankingLabels?.today ?? t('cinema.daily'),
    week: home.rankingLabels?.week ?? t('cinema.weekly'),
    month: home.rankingLabels?.month ?? t('cinema.monthly'),
  };
  const ranked = home.top10Animes[period].filter(item => !movie(item));
  const items = (ranked.length ? ranked : home.trendingAnimes.filter(item => !movie(item))).slice(0, 12);
  const picker = <DropdownMenu>
    <DropdownMenuTrigger className="cinema-ranking-period" aria-label={t('cinema.rankingPeriod') + ', ' + labels[period]}>
      {labels[period]}<ChevronDown size={15} aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuContent className="cinema-ranking-menu" align="start">
      <DropdownMenuRadioGroup value={period} onValueChange={value => {
        const selected = periods.find(option => option === value);
        if (selected) setPeriod(selected);
      }}>
        {periods.map(option => <DropdownMenuRadioItem key={option} value={option}>{labels[option]}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>;

  return <section className="cinema-width cinema-home-section" aria-labelledby={id}>
    <PosterShelf items={items}>
      <h2 id={id}><Trans i18nKey="cinema.rankedAnimeHeading" components={{ period: picker }} /></h2>
      <Link to={contentModePath('/genre')}>{t('cinema.viewAll')}<ChevronRight size={15} /></Link>
    </PosterShelf>
    {!items.length && <p className="cinema-empty">{t('cinema.noRankedTitles')}</p>}
  </section>;
}

function MovieRankings({ home }: { home: HomeData }) {
  const { t } = useTranslation();
  const id = useId();
  const { ref, visible } = useVisibleAutoplay();
  const adult = getAdultMode() === 'adult';
  const { data, isLoading } = useDiscoverMedia({ filters: { format: ['MOVIE'] }, enabled: visible && !adult });
  const bundled = [...home.top10Animes.week, ...home.trendingAnimes, ...home.mostPopularAnimes].filter(movie);
  const queried = (data?.media ?? []).filter(item => item.format === 'MOVIE').map(toAnimeCard);
  const unique = new Map<string, RankingCard>();
  for (const item of [...queried, ...bundled]) if (item.id && !unique.has(item.id)) unique.set(item.id, item);
  const items = [...unique.values()].slice(0, 12);
  return <section ref={ref} className="cinema-width cinema-home-section" aria-labelledby={id}>
    <PosterShelf items={items}>
      <h2 id={id}>{t('cinema.topWeeklyMovies')}</h2>
      <Link to={contentModePath('/genre?format=MOVIE')}>{t('cinema.viewAll')}<ChevronRight size={15} /></Link>
    </PosterShelf>
    {!items.length && (isLoading ? <CinemaLoading /> : <p className="cinema-empty">{t('cinema.noRankedTitles')}</p>)}
  </section>;
}

export function CinemaRankings({ home, movies = false }: { home: HomeData; movies?: boolean }) {
  return movies ? <MovieRankings home={home} /> : <AnimeRankings home={home} />;
}

export function CinemaHomeActivity() {
  const { t, i18n } = useTranslation();
  const sessions = useOnlinePresence();
  return <nav className="cinema-width cinema-home-activity" aria-label={t('cinema.activity')}>
    {sessions.length > 0 && <span className="cinema-activity-online"><strong>{sessions.length.toLocaleString(i18n.language)}</strong>{t('app.online_2dbc2fd2')}</span>}
    <Link to="/community"><MessageCircle size={14} />{t('cinema.openCommunity')}</Link>
    <Link to="/calendar"><CalendarDays size={14} />{t('nav.calendar')}</Link>
  </nav>;
}

function LatestCard({ anime }: { anime: AnimeCard }) {
  const { t } = useTranslation();
  const { ref, visible } = useVisibleAutoplay();
  const { data } = useLatestAnimeEpisode(anime, visible);
  const episode = data?.number || anime.episodes.sub || anime.episodes.dub;
  const href = episode
    ? contentModePath(`/watch/${encodeURIComponent(`${anime.id}?ep=${episode}`)}`)
    : cinemaAnimePath(anime);
  return <article ref={ref}>
    <CinemaPoster item={{ ...anime, poster: data?.image || anime.poster }} href={href} fallbackPoster={anime.poster} landscape>
      {episode > 0 && <span>{t('app.ep_00c1bff9')} {episode}{data?.title ? ` · ${data.title}` : ''}</span>}
    </CinemaPoster>
  </article>;
}

export function CinemaLatestEpisodes({ animes }: { animes: AnimeCard[] }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  return <section id="latest-episodes" tabIndex={-1} className="cinema-width cinema-home-section" aria-labelledby="cinema-latest-heading">
    <div className="cinema-section-heading">
      <h2 id="cinema-latest-heading">{t('cinema.latestEpisodes')}</h2>
      {animes.length > 12 && <button type="button" className="cinema-section-link" aria-controls="cinema-latest-grid" aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}>{t(expanded ? 'cinema.showFewer' : 'cinema.viewAll')}<ChevronRight size={15} /></button>}
    </div>
    <div id="cinema-latest-grid" className="cinema-latest-grid">
      {animes.slice(0, expanded ? undefined : 12).map(anime => <LatestCard key={anime.id} anime={anime} />)}
    </div>
  </section>;
}
