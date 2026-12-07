import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ContinueWatching } from '@/components/anime/ContinueWatching';
import { LocalContinueWatching } from '@/components/anime/LocalContinueWatching';
import { HomeCustomization } from '@/components/customization/HomeCustomization';
import { LibraryComparisonWidget } from '@/components/home/LibraryComparisonWidget';
import { WrappedHomeWidget } from '@/components/home/WrappedHomeWidget';
import { ExtensionContinue } from '@/components/extensions/ExtensionContinue';
import { ExtensionSlot } from '@/core/extensions/ExtensionSlot';
import { useHomeData } from '@/hooks/api/useAnimeData';
import { useMotionPreference } from '@/hooks/ui/useMotionPreference';
import { setBrowsingRpc } from '@/lib/discordRpc';
import { CinemaHomeActivity, CinemaLatestEpisodes, CinemaRankings } from './CinemaHomeShelves';
import { CinemaSpotlight } from './CinemaSpotlight';
import { CinemaLoading } from './CinemaLoading';

export default function CinemaHomePage() {
  const { t } = useTranslation();
  const { data, isLoading, error, refetch } = useHomeData();
  const { hash, key } = useLocation();
  const navigate = useNavigate();
  const reducedMotion = useMotionPreference();

  const ready = Boolean(data);
  useEffect(() => { setBrowsingRpc('Anime'); }, []);
  useEffect(() => {
    if (hash !== '#latest-episodes' || !ready) return;
    const target = document.getElementById('latest-episodes');
    if (!target) {
      navigate('/calendar', { replace: true });
      return;
    }
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' });
  }, [hash, key, navigate, ready, reducedMotion]);

  if (!data && isLoading) return <CinemaLoading page />;
  if (!data) return <div className="cinema-page cinema-width cinema-empty" role="alert">
    {error ? <>
      <p>{t('app.something_went_wrong_loading_your_home_feed_e34817d4')}</p>
      <button className="cinema-primary" onClick={() => void refetch()}>{t('app.try_again_042c862e')}</button>
    </> : null}
  </div>;

  return <div className="cinema-page cinema-home">
    <HomeCustomization pageId="anime-home" sections={[
      { id: 'spotlight', label: t('cinema.featured', 'Featured anime'), available: data.spotlightAnimes.length > 0, node: <CinemaSpotlight items={data.spotlightAnimes} /> },
      { id: 'site-activity', label: t('cinema.activity'), node: <CinemaHomeActivity /> },
      { id: 'wrapped-2026', label: 'Your Wrapped 2026', preservePresentation: true, node: <div className="cinema-width cinema-home-section"><WrappedHomeWidget /></div> },
      { id: 'library-comparison', label: 'Friends’ Library Comparison', preservePresentation: true, node: <div className="cinema-width cinema-home-section"><LibraryComparisonWidget /></div> },
      { id: 'continue-watching', label: t('cinema.continueWatching', 'Continue watching'), collection: true, node: <div className="cinema-width cinema-home-section"><ContinueWatching /></div> },
      { id: 'local-continue', label: t('cinema.offline', 'Offline viewing'), collection: true, node: <div className="cinema-width"><LocalContinueWatching /></div> },
      { id: 'top10', label: t('cinema.topAnime'), collection: true, node: <CinemaRankings home={data} /> },
      { id: 'top-movies', label: t('cinema.topWeeklyMovies'), collection: true, node: <CinemaRankings home={data} movies /> },
      { id: 'latest-episodes', label: t('cinema.latestEpisodes'), collection: true, available: data.latestEpisodeAnimes.length > 0, node: <CinemaLatestEpisodes animes={data.latestEpisodeAnimes} /> },
      { id: 'extension-home-top', label: t('cinema.extensions', 'Extension widgets'), node: <div className="cinema-width"><ExtensionSlot slotId="home-top" /></div> },
      { id: 'extension-continue', label: t('cinema.providerContinue', 'Provider continue watching'), node: <div className="cinema-width"><ExtensionContinue kind="watch" /></div> },
    ]} />
  </div>;
}
